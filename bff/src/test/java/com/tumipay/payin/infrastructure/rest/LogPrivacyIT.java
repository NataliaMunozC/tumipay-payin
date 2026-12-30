package com.tumipay.payin.infrastructure.rest;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.awaitility.Awaitility.await;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import com.tumipay.payin.TestcontainersConfiguration;
import com.tumipay.payin.infrastructure.security.DemoMerchant;
import io.opentelemetry.sdk.common.CompletableResultCode;
import io.opentelemetry.sdk.trace.SdkTracerProvider;
import io.opentelemetry.sdk.trace.data.SpanData;
import io.opentelemetry.sdk.trace.export.SpanExporter;
import jakarta.servlet.Filter;
import java.io.IOException;
import java.net.Socket;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Collection;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.micrometer.tracing.test.autoconfigure.AutoConfigureTracing;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.webmvc.test.autoconfigure.MockMvcPrint;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.http.converter.HttpMessageNotWritableException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/** What the BFF writes about each request: to its log, and to the spans that it would export. */
@SpringBootTest(
    webEnvironment = WebEnvironment.RANDOM_PORT,
    properties = {
      "management.tracing.sampling.probability=1.0",
      // A channel that the browser left is noticed, and its span ends, at the next heartbeat.
      "payin.channel.heartbeat=200ms"
    })
// When a test fails it would print the request, and the next test would find those values.
@AutoConfigureMockMvc(print = MockMvcPrint.NONE)
@AutoConfigureTracing
@Import({TestcontainersConfiguration.class, LogPrivacyIT.Doubles.class})
@ExtendWith(OutputCaptureExtension.class)
class LogPrivacyIT {

  private static final String NAME = "Zulema Privada";
  private static final String DOCUMENT = "987654321012";
  private static final String EMAIL = "zulema.privada@example.com";
  private static final Duration WAIT = Duration.ofSeconds(3);
  /** In the message of an exception, as a library could do. */
  private static final String SECRET = "secret-in-a-message";

  private static final String ORDER =
      """
      {"client_order_id": "%s", "amount": "%s", "asset": "USDC", "network": "POLYGON",
       "country_code": "CO", "payer": {"document_type": "CC", "document_number": "987654321012",
       "name": "Zulema Privada", "email": "zulema.privada@example.com"}}
      """;

  @TestConfiguration(proxyBeanMethods = false)
  static class Doubles {

    @Bean
    RecordedSpans recordedSpans() {
      return new RecordedSpans();
    }

    /** Runs after the filters of the BFF, and only for this header. */
    @Bean
    Filter brokenFilter() {
      return (request, response, chain) -> {
        if (((jakarta.servlet.http.HttpServletRequest) request).getHeader("X-Break") != null) {
          throw new IllegalStateException(SECRET);
        }
        chain.doFilter(request, response);
      };
    }

    @Bean
    BrokenController brokenController() {
      return new BrokenController();
    }
  }

  @RestController
  static class BrokenController {

    /** One of the errors that Spring answers by itself with a 500. */
    @GetMapping("/api/broken")
    String fail() {
      throw new HttpMessageNotWritableException(SECRET);
    }
  }

  static class RecordedSpans implements SpanExporter {

    private final List<SpanData> spans = new CopyOnWriteArrayList<>();

    @Override
    public CompletableResultCode export(Collection<SpanData> batch) {
      spans.addAll(batch);
      return CompletableResultCode.ofSuccess();
    }

    @Override
    public CompletableResultCode flush() {
      return CompletableResultCode.ofSuccess();
    }

    @Override
    public CompletableResultCode shutdown() {
      return CompletableResultCode.ofSuccess();
    }
  }

  @Autowired MockMvc mvc;
  @Autowired JdbcClient jdbc;
  @Autowired RecordedSpans recorded;
  @Autowired List<SpanExporter> exporters;
  @Autowired SdkTracerProvider tracing;
  @LocalServerPort int port;

  private final String traceId = UUID.randomUUID().toString().replace("-", "");

  private record Reply(int status, String body) {

    JsonNode json() {
      return new ObjectMapper().readTree(body);
    }
  }

  @BeforeEach
  void emptyTables() {
    jdbc.sql(
            "TRUNCATE ledger_entries, idempotency_keys, transactions, payin_status_history, payins")
        .update();
  }

  @ParameterizedTest(name = "[6.5] {0} token")
  @CsvSource({"valid, 200", "unknown, 404"})
  void thePaymentViewDoesNotExposeItsToken(String kind, int status, CapturedOutput output)
      throws Exception {
    String token = kind.equals("valid") ? createdToken() : "unknown-link-token";

    assertThat(fetch("/api/pay/" + token).status()).isEqualTo(status);

    assertRequest(output, "GET", "/api/pay/{token}", status);
    assertThat(serverSpan()).contains("/api/pay/{token}");
    assertNothingExposes(output, token);
  }

  @Test
  @DisplayName("[6.5] the real-time channel does not expose its token")
  void theChannelDoesNotExposeItsToken(CapturedOutput output) throws Exception {
    String token = createdToken();

    try (ChannelClient channel = ChannelClient.open(port, token)) {
      channel.nextPayment();
      await()
          .atMost(WAIT)
          .untilAsserted(
              () ->
                  assertThat(lines(output))
                      .anyMatch(
                          line ->
                              line.path("route").asString("").equals("/api/pay/{token}/events")
                                  && line.path("status").asInt(0) == 200));
    }

    await()
        .atMost(WAIT)
        .untilAsserted(
            () -> assertThat(describe(finishedSpans())).contains("/api/pay/{token}/events"));
    assertNothingExposes(output, token);
  }

  @Test
  @DisplayName("[6.5] a token in a path that matches no route is absent")
  void anUnknownRouteIsNotWritten(CapturedOutput output) throws Exception {
    String token = createdToken();

    assertThat(fetch("/api/pay/" + token + "/extra").status()).isEqualTo(401);

    // Spring Security rejected it, so no controller took part.
    assertRequest(output, "GET", "UNKNOWN", 401);
    serverSpan();
    assertNothingExposes(output, token);
  }

  @Test
  @DisplayName("[6.5] a token in a path that Tomcat cannot parse is absent")
  void anInvalidPathIsNotWritten(CapturedOutput output) throws Exception {
    String token = createdToken();

    try (Socket socket = new Socket("localhost", port)) {
      socket
          .getOutputStream()
          .write(
              ("GET /api/pay/" + token + "|x HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n")
                  .getBytes(StandardCharsets.US_ASCII));
      assertThat(new String(socket.getInputStream().readAllBytes(), StandardCharsets.UTF_8))
          .startsWith("HTTP/1.1 400");
    }

    assertThat(output.getAll()).doesNotContain(token);
  }

  @Test
  @DisplayName("[10.5] the trace id of traceparent is in the request log and in the error")
  void followsTheTraceOfTheBrowser(CapturedOutput output) throws Exception {
    Reply reply = fetch("/api/pay/unknown-link-token");

    assertThat(reply.json().get("trace_id").asString()).isEqualTo(traceId);
    // The same as the id that Spring adds to every line, errors included.
    assertThat(requestLine(output).get("traceId").asString()).isEqualTo(traceId);
  }

  @ParameterizedTest(name = "[10.7] amount {0}: {1}")
  @CsvSource({"125500000, 201", "0, 400"})
  void creatingAnOrderDoesNotExposeThePayer(String amount, int status, CapturedOutput output)
      throws Exception {
    assertThat(create(ORDER.formatted("order-1", amount)).status()).isEqualTo(status);

    assertRequest(output, "POST", "/api/payins", status);
    serverSpan();
    assertNothingExposes(output, NAME, DOCUMENT, EMAIL);
  }

  @ParameterizedTest
  @DisplayName("[10.7] a body that cannot be read does not expose its values")
  @ValueSource(
      strings = {
        "{\"payer\": \"Zulema Privada\"}",
        "{\"payer\": {\"name\": \"Zulema Privada\", \"email\": zulema.privada@example.com}}"
      })
  void anUnreadableBodyDoesNotExposeThePayer(String body, CapturedOutput output) throws Exception {
    assertThat(create(body).status()).isEqualTo(400);

    requestLine(output);
    serverSpan();
    assertNothingExposes(output, NAME, EMAIL);
  }

  @Test
  @DisplayName("[6.5] [10.7] a database failure exposes neither the payer nor the token")
  void aDatabaseFailureExposesNothing(CapturedOutput output) throws Exception {
    jdbc.sql("ALTER TABLE payins ADD CONSTRAINT test_failure CHECK (client_order_id <> 'order-1')")
        .update();
    try {
      Reply reply = create(ORDER.formatted("order-1", "125500000"));

      assertThat(reply.status()).isEqualTo(500);
      assertThat(reply.json().get("trace_id").asString()).isEqualTo(traceId);
    } finally {
      jdbc.sql("ALTER TABLE payins DROP CONSTRAINT test_failure").update();
    }

    assertThat(requestLine(output).get("status").asInt()).isEqualTo(500);
    assertThat(output).contains("org.postgresql.util.PSQLException");
    serverSpan();
    // PostgreSQL quotes the whole row, with the token that was never returned.
    assertNothingExposes(output, NAME, DOCUMENT, EMAIL, "Failing row");
  }

  @Test
  @DisplayName("[10.7] the exceptions of PostgreSQL do not quote the values of the row")
  void databaseExceptionsHaveNoValues() {
    assertThatThrownBy(
            () ->
                jdbc.sql("INSERT INTO payins (merchant_id, payer_name) VALUES ('m', ?)")
                    .param(NAME)
                    .update())
        .rootCause()
        .hasMessageContaining("violates not-null constraint")
        .hasMessageNotContaining(NAME);
  }

  @Test
  @DisplayName("[10.7] an exception in a filter is logged once, without its message")
  void aFailureInAFilterIsLoggedWithoutItsMessage(CapturedOutput output) throws Exception {
    Reply reply = fetch("/api/pay/unknown-link-token", "X-Break", "yes");

    assertThat(reply.status()).isEqualTo(500);
    assertThat(reply.json().get("code").asString()).isEqualTo("INTERNAL_ERROR");
    assertThat(reply.json().get("trace_id").asString()).isEqualTo(traceId);
    assertThat(requestLine(output).get("status").asInt()).isEqualTo(500);
    assertThat(output.getAll()).containsOnlyOnce("java.lang.IllegalStateException");
    serverSpan();
    assertNothingExposes(output, SECRET, "unknown-link-token");
  }

  @Test
  @DisplayName("[10.7] a 500 that Spring answers by itself is logged, without its message")
  void aFailureThatSpringHandlesIsLogged(CapturedOutput output) throws Exception {
    var response =
        mvc.perform(get("/api/broken").header("traceparent", traceparent()).with(merchant()))
            .andReturn()
            .getResponse();

    assertThat(response.getStatus()).isEqualTo(500);
    assertThat(output).contains(HttpMessageNotWritableException.class.getName());
    serverSpan();
    assertNothingExposes(output, SECRET);
  }

  @Test
  @DisplayName("no span leaves the BFF: the only exporter is the one of this test")
  void exportsNoTraces() {
    assertThat(exporters).containsExactly(recorded);
  }

  private void assertRequest(CapturedOutput output, String method, String route, int status) {
    JsonNode line = requestLine(output);
    assertThat(line.get("method").asString()).isEqualTo(method);
    assertThat(line.get("route").asString()).isEqualTo(route);
    assertThat(line.get("status").asInt()).isEqualTo(status);
    assertThat(line.get("level").asString()).isEqualTo("INFO");
  }

  /** The only line of the request. It is written just after the answer, so it can take a moment. */
  private JsonNode requestLine(CapturedOutput output) {
    await().atMost(WAIT).untilAsserted(() -> assertThat(requestLines(output)).hasSize(1));
    return requestLines(output).getFirst();
  }

  private List<JsonNode> requestLines(CapturedOutput output) {
    return lines(output).stream()
        .filter(line -> line.path("trace_id").asString("").equals(traceId))
        .toList();
  }

  /** Fails if a line is not JSON, such as one of a stack trace. */
  private static List<JsonNode> lines(CapturedOutput output) {
    ObjectMapper json = new ObjectMapper();
    return output.getOut().lines().filter(line -> !line.isBlank()).map(json::readTree).toList();
  }

  /** Fails if the request left no span, because then there would be nothing to check. */
  private String serverSpan() {
    await().atMost(WAIT).untilAsserted(() -> assertThat(finishedSpans()).isNotEmpty());
    return describe(finishedSpans());
  }

  private List<SpanData> finishedSpans() {
    tracing.forceFlush().join(5, TimeUnit.SECONDS);
    return recorded.spans.stream()
        .filter(span -> span.getName().startsWith("http "))
        .filter(
            span ->
                span.getTraceId().equals(traceId)
                    || span.getName().endsWith("/events"))
        .toList();
  }

  private void assertNothingExposes(CapturedOutput output, String... values) {
    assertThat(output.getAll()).doesNotContain(values);
    // Every span, also the ones of Spring Security and of other requests.
    assertThat(describe(recorded.spans)).doesNotContain(values);
  }

  private static String describe(List<SpanData> spans) {
    StringBuilder text = new StringBuilder();
    for (SpanData span : spans) {
      text.append(span.getName()).append(span.getAttributes()).append(span.getStatus());
      span.getEvents().forEach(event -> text.append(event.getName()).append(event.getAttributes()));
    }
    return text.toString();
  }

  private String traceparent() {
    return "00-" + traceId + "-00f067aa0ba902b7-01";
  }

  /** Over real HTTP, because Tomcat writes logs too. */
  private Reply fetch(String path, String... headers) throws IOException, InterruptedException {
    HttpRequest.Builder request =
        HttpRequest.newBuilder(URI.create("http://localhost:" + port + path))
            .header("traceparent", traceparent());
    if (headers.length > 0) {
      request.headers(headers);
    }
    try (HttpClient http = HttpClient.newHttpClient()) {
      var response = http.send(request.build(), HttpResponse.BodyHandlers.ofString());
      return new Reply(response.statusCode(), response.body());
    }
  }

  private Reply create(String body) throws Exception {
    var response =
        mvc.perform(
                post("/api/payins")
                    .header("Idempotency-Key", UUID.randomUUID().toString())
                    .header("traceparent", traceparent())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(body)
                    .with(merchant())
                    .with(csrf()))
            .andReturn()
            .getResponse();
    return new Reply(response.getStatus(), response.getContentAsString());
  }

  /** With its own trace, so that it adds no line to the one of the test. */
  private String createdToken() throws Exception {
    mvc.perform(
        post("/api/payins")
            .header("Idempotency-Key", UUID.randomUUID().toString())
            .contentType(MediaType.APPLICATION_JSON)
            .content(ORDER.formatted("order-0", "125500000"))
            .with(merchant())
            .with(csrf()));
    return jdbc.sql("SELECT link_token FROM payins").query(String.class).single();
  }

  private static RequestPostProcessor merchant() {
    return authentication(
        UsernamePasswordAuthenticationToken.authenticated(DemoMerchant.INSTANCE, null, List.of()));
  }
}
