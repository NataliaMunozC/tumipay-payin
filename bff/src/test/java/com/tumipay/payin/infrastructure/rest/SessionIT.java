package com.tumipay.payin.infrastructure.rest;

import static org.assertj.core.api.Assertions.assertThat;

import com.tumipay.payin.TestcontainersConfiguration;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.stream.Collectors;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.boot.micrometer.tracing.test.autoconfigure.AutoConfigureTracing;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.filter.OncePerRequestFilter;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * Runs on a real port, because Tomcat writes the session cookie. Cookies are copied by hand: an HTTP
 * client may not send {@code Secure} cookies back over plain HTTP.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@AutoConfigureTracing
@ExtendWith(OutputCaptureExtension.class)
@Import({ TestcontainersConfiguration.class, SessionIT.FailingRoutes.class })
class SessionIT {

  private static final String SESSION = "JSESSIONID";
  private static final String XSRF = "XSRF-TOKEN";
  private static final String SECRET = "payer@example.com";

  private final HttpClient http = HttpClient.newHttpClient();
  private final ObjectMapper json = new ObjectMapper();
  private final Map<String, String> cookies = new LinkedHashMap<>();

  private String accept;

  @LocalServerPort
  private int port;

  @Test
  @DisplayName("[1.1] login starts a session, and GET /api/session then returns merchant_name")
  void loginStartsASession() throws Exception {
    send("GET", "/api/session");

    assertThat(post("/api/session").statusCode()).isEqualTo(204);

    HttpResponse<String> session = send("GET", "/api/session");
    assertThat(session.statusCode()).isEqualTo(200);
    assertThat(body(session).get("merchant_name").asString()).isEqualTo("Comercio Demo");
  }

  @Test
  @DisplayName("[1.1] a login that sends an existing session cookie gets a new session id")
  void loginChangesTheSessionId() throws Exception {
    login();
    String first = cookies.get(SESSION);

    assertThat(post("/api/session").statusCode()).isEqualTo(204);

    assertThat(cookies.get(SESSION)).isNotBlank().isNotEqualTo(first);
    cookies.put(SESSION, first);
    assertThat(send("GET", "/api/session").statusCode()).isEqualTo(401);
  }

  @Test
  @DisplayName("[1.2] the session cookie is HttpOnly, Secure and SameSite=Lax")
  void sessionCookieIsProtected() throws Exception {
    send("GET", "/api/session");

    String cookie = post("/api/session").headers()
        .allValues("set-cookie")
        .stream()
        .filter(value -> value.startsWith(SESSION + "="))
        .findFirst()
        .orElseThrow();

    assertThat(cookie).contains("; HttpOnly", "; Secure", "; SameSite=Lax");
  }

  @Test
  @DisplayName("[1.4] a request without a session gets 401 UNAUTHENTICATED")
  void requestWithoutASessionIsRejected() throws Exception {
    HttpResponse<String> session = send("GET", "/api/session");
    assertThat(cookies).containsKey(XSRF);
    HttpResponse<String> other = send("GET", "/api/anything");

    assertError(session, 401, "UNAUTHENTICATED");
    assertError(other, 401, "UNAUTHENTICATED");
    assertThat(cookies).doesNotContainKey(SESSION);
  }

  @Test
  @DisplayName("[1.5] a POST without a valid XSRF token gets 403 CSRF_INVALID")
  void postWithoutAValidXsrfTokenIsRejected() throws Exception {
    send("GET", "/api/session");

    assertError(send("POST", "/api/session", null), 403, "CSRF_INVALID");
    assertError(send("POST", "/api/session", "wrong-token"), 403, "CSRF_INVALID");
    assertThat(cookies).doesNotContainKey(SESSION);
  }

  @Test
  @DisplayName("[1.5] after login and after logout, GET /api/session delivers a token that the next POST accepts")
  void tokenWorksAfterLoginAndLogout() throws Exception {
    login();
    cookies.remove(XSRF);
    send("GET", "/api/session");
    assertThat(post("/api/session").statusCode()).isEqualTo(204);

    assertThat(delete("/api/session").statusCode()).isEqualTo(204);
    cookies.remove(XSRF);
    send("GET", "/api/session");
    assertThat(post("/api/session").statusCode()).isEqualTo(204);
  }

  @Test
  @DisplayName("[1.6] the old cookie is rejected after logout")
  void oldCookieIsRejectedAfterLogout() throws Exception {
    login();
    String old = cookies.get(SESSION);

    assertThat(delete("/api/session").statusCode()).isEqualTo(204);

    cookies.put(SESSION, old);
    assertError(send("GET", "/api/session"), 401, "UNAUTHENTICATED");
  }

  @Test
  @DisplayName("[10.1] trace_id is the trace of the request")
  void traceIdIsTheTraceOfTheRequest() throws Exception {
    String traceId = "4bf92f3577b34da6a3ce929d0e0e4736";
    HttpRequest request = HttpRequest.newBuilder(uri("/api/session"))
        .header("traceparent", "00-" + traceId + "-00f067aa0ba902b7-01")
        .build();

    HttpResponse<String> response = http.send(request, HttpResponse.BodyHandlers.ofString());

    assertThat(body(response).get("trace_id").asString()).isEqualTo(traceId);
  }

  @Test
  @DisplayName("[10.1] [10.7] an unexpected 500 carries code and trace_id, without the exception text")
  void unexpectedErrorHidesItsText(CapturedOutput output) throws Exception {
    login();

    HttpResponse<String> response = send("GET", "/test/controller-failure");

    assertError(response, 500, "INTERNAL_ERROR");
    assertThat(response.body()).doesNotContain(SECRET, "IllegalStateException");
    assertThat(output).contains("IllegalStateException").doesNotContain(SECRET);
  }

  @Test
  @DisplayName("[10.1] a failure outside the controllers carries code and trace_id too")
  void failureInAFilterUsesTheSameFormat() throws Exception {
    login();

    HttpResponse<String> response = send("GET", "/test/filter-failure");

    assertError(response, 500, "INTERNAL_ERROR");
    assertThat(response.body()).doesNotContain(SECRET, "/test/filter-failure");
  }

  @Test
  @DisplayName("[10.1] an unknown route keeps its status, with code and trace_id")
  void unknownRouteKeepsItsStatus() throws Exception {
    login();

    assertError(send("GET", "/api/anything"), 404, "VALIDATION_ERROR");
  }

  @Test
  @DisplayName("[10.1] [10.7] errors keep the format when the request does not accept JSON")
  void errorsIgnoreTheAcceptHeader(CapturedOutput output) throws Exception {
    login();
    accept = "application/xml";

    assertError(send("GET", "/test/controller-failure"), 500, "INTERNAL_ERROR");
    assertError(send("GET", "/test/filter-failure"), 500, "INTERNAL_ERROR");
    assertError(send("GET", "/api/anything"), 404, "VALIDATION_ERROR");
    // Tomcat logs the exception of the filter with its message; only the controller one is ours.
    assertThat(output).doesNotContain("Request processing failed", "Failure in @ExceptionHandler");
  }

  private void login() throws Exception {
    send("GET", "/api/session");
    assertThat(post("/api/session").statusCode()).isEqualTo(204);
  }

  private HttpResponse<String> post(String path) throws Exception {
    return send("POST", path, cookies.get(XSRF));
  }

  private HttpResponse<String> delete(String path) throws Exception {
    return send("DELETE", path, cookies.get(XSRF));
  }

  private HttpResponse<String> send(String method, String path) throws Exception {
    return send(method, path, null);
  }

  private HttpResponse<String> send(String method, String path, String xsrfToken) throws Exception {
    HttpRequest.Builder request = HttpRequest.newBuilder(uri(path))
        .method(method, HttpRequest.BodyPublishers.noBody());
    if (!cookies.isEmpty()) {
      request.header("Cookie", cookies.entrySet()
          .stream()
          .map(cookie -> cookie.getKey() + "=" + cookie.getValue())
          .collect(Collectors.joining("; ")));
    }
    if (accept != null) {
      request.header("Accept", accept);
    }
    if (xsrfToken != null) {
      request.header("X-XSRF-TOKEN", xsrfToken);
    }
    HttpResponse<String> response = http.send(request.build(), HttpResponse.BodyHandlers.ofString());
    response.headers().allValues("set-cookie").forEach(this::store);
    return response;
  }

  private void store(String header) {
    String[] pair = header.split(";", 2)[0].split("=", 2);
    if (pair[1].isEmpty()) {
      cookies.remove(pair[0]);
    } else {
      cookies.put(pair[0], pair[1]);
    }
  }

  private URI uri(String path) {
    return URI.create("http://localhost:" + port + path);
  }

  private JsonNode body(HttpResponse<String> response) {
    return json.readTree(response.body());
  }

  private void assertError(HttpResponse<String> response, int status, String code) {
    assertThat(response.statusCode()).isEqualTo(status);
    assertThat(body(response).get("code").asString()).isEqualTo(code);
    assertThat(body(response).get("trace_id").asString()).matches("[0-9a-f]{32}");
  }

  /** Routes that fail on purpose: one inside a controller and one before reaching any. */
  @TestConfiguration(proxyBeanMethods = false)
  static class FailingRoutes {

    @Bean
    FailingController failingController() {
      return new FailingController();
    }

    @Bean
    OncePerRequestFilter failingFilter() {
      return new OncePerRequestFilter() {
        @Override
        protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response,
            FilterChain chain) throws ServletException, IOException {
          if (request.getRequestURI().equals("/test/filter-failure")) {
            throw new IllegalStateException(SECRET);
          }
          chain.doFilter(request, response);
        }
      };
    }
  }

  @RestController
  static class FailingController {

    @GetMapping("/test/controller-failure")
    String fail() {
      throw new IllegalStateException(SECRET);
    }
  }
}
