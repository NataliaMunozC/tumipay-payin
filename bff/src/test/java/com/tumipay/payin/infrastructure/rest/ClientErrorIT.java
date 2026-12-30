package com.tumipay.payin.infrastructure.rest;

import static org.assertj.core.api.Assertions.assertThat;

import com.tumipay.payin.TestcontainersConfiguration;
import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.MethodSource;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.yaml.snakeyaml.Yaml;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/** Over real HTTP and without a session, as the payment page sends its errors. */
@SpringBootTest(webEnvironment = WebEnvironment.RANDOM_PORT)
@Import(TestcontainersConfiguration.class)
@ExtendWith(OutputCaptureExtension.class)
class ClientErrorIT {

  private static final String TRACE = "4bf92f3577b34da6a3ce929d0e0e4736";
  /** Stands for a link token or data of the payer. */
  private static final String SECRET = "zulema.privada@example.com";

  private final HttpClient http = HttpClient.newHttpClient();
  private final ObjectMapper json = new ObjectMapper();

  @LocalServerPort private int port;

  @Test
  @DisplayName("[ERR 1.1] [ERR 1.2] an error of the payment page is one line of the log")
  void writesTheError(CapturedOutput output) throws Exception {
    HttpResponse<String> response =
        report(
            """
            {"name": "ApiError", "code": "INTERNAL_ERROR", "trace_id": "%s", "route": "/pay/:token"}
            """
                .formatted(TRACE));

    assertThat(response.statusCode()).isEqualTo(204);
    assertThat(response.body()).isEmpty();
    assertThat(response.headers().allValues("set-cookie"))
        .noneMatch(cookie -> cookie.startsWith("JSESSIONID"));
    JsonNode line = onlyError(output);
    assertThat(line.get("level").asString()).isEqualTo("WARN");
    assertThat(line.get("error_name").asString()).isEqualTo("ApiError");
    assertThat(line.get("error_code").asString()).isEqualTo("INTERNAL_ERROR");
    assertThat(line.get("error_trace_id").asString()).isEqualTo(TRACE);
    assertThat(line.get("page_route").asString()).isEqualTo("/pay/:token");
  }

  @Test
  @DisplayName("[ERR 1.1] an error without code or trace id is logged too")
  void writesAnErrorWithoutCode(CapturedOutput output) throws Exception {
    assertThat(
            report("{\"name\":\"TypeError\",\"code\":null,\"trace_id\":null,\"route\":\"UNKNOWN\"}")
                .statusCode())
        .isEqualTo(204);

    JsonNode line = onlyError(output);
    assertThat(line.get("error_name").asString()).isEqualTo("TypeError");
    assertThat(line.path("error_code").isString()).isFalse();
    assertThat(line.path("error_trace_id").isString()).isFalse();
  }

  @ParameterizedTest(name = "[ERR 1.4] the route {0} is accepted")
  @MethodSource("routesOfTheContract")
  void acceptsEveryRoute(String route) throws Exception {
    assertThat(report("{\"name\":\"Error\",\"route\":\"" + route + "\"}").statusCode())
        .isEqualTo(204);
  }

  /** Read from the contract, so that a new page cannot be forgotten in the BFF. */
  static List<String> routesOfTheContract() throws IOException {
    JsonNode contract =
        new ObjectMapper()
            .valueToTree(
                new Yaml().load(Files.readString(Path.of("..", "contracts", "openapi.yaml"))));
    return contract.at("/components/schemas/ClientRoute/enum").valueStream()
        .map(JsonNode::asString)
        .toList();
  }

  @Test
  @DisplayName("[ERR 1.3] without a valid XSRF token nothing is logged")
  void needsTheXsrfToken(CapturedOutput output) throws Exception {
    String body = "{\"name\":\"TypeError\",\"route\":\"/login\"}";

    for (String token : new String[] {null, "wrong-token"}) {
      HttpResponse<String> response = report(body, token);
      assertThat(response.statusCode()).isEqualTo(403);
      assertThat(json.readTree(response.body()).get("code").asString()).isEqualTo("CSRF_INVALID");
    }
    assertThat(errors(output)).isEmpty();
  }

  @ParameterizedTest(name = "[ERR 1.4] {0} = {1}")
  @CsvSource(
      delimiter = '|',
      value = {
        "name     | null                                    | REQUIRED",
        "name     | \"\"                                    | REQUIRED",
        "name     | \"zulema.privada@example.com\"          | INVALID_FORMAT",
        "name     | \"Error\\nzulema.privada@example.com\"  | INVALID_FORMAT",
        "name     | \"Error\\n\"                            | INVALID_FORMAT",
        "name     | 5                                       | INVALID_FORMAT",
        "code     | \"zulema.privada@example.com\"          | INVALID_FORMAT",
        "code     | \"\"                                    | INVALID_FORMAT",
        "trace_id | \"zulema.privada@example.com\"          | INVALID_FORMAT",
        "trace_id | \"4bf9\"                                | INVALID_FORMAT",
        "route    | null                                    | REQUIRED",
        "route    | \"/pay/zulema.privada@example.com\"     | UNSUPPORTED_VALUE",
      })
  void rejectsAnInvalidField(String field, String value, String code, CapturedOutput output)
      throws Exception {
    var body = json.createObjectNode().put("name", "TypeError").put("route", "/login");
    body.set(field, json.readTree(value));

    assertRejected(report(body.toString()), field, code);
    assertThat(errors(output)).isEmpty();
    assertThat(output.getAll()).doesNotContain(SECRET);
  }

  @Test
  @DisplayName("[ERR 1.4] a text that is too long is rejected")
  void rejectsLongTexts(CapturedOutput output) throws Exception {
    String body = "{\"name\":\"%s\",\"code\":\"%s\",\"route\":\"/login\"}";

    assertThat(report(body.formatted("a".repeat(64), "A".repeat(64))).statusCode()).isEqualTo(204);
    assertRejected(report(body.formatted("a".repeat(65), "A")), "name", "INVALID_FORMAT");
    assertRejected(report(body.formatted("a", "A".repeat(65))), "code", "INVALID_FORMAT");
    assertThat(errors(output)).hasSize(1);
  }

  private void assertRejected(HttpResponse<String> response, String field, String code) {
    assertThat(response.statusCode()).isEqualTo(400);
    assertThat(response.body()).doesNotContain(SECRET);
    JsonNode error = json.readTree(response.body());
    assertThat(error.get("code").asString()).isEqualTo("VALIDATION_ERROR");
    assertThat(error.get("field_errors")).hasSize(1);
    assertThat(error.get("field_errors").get(0).get("field").asString()).isEqualTo(field);
    assertThat(error.get("field_errors").get(0).get("code").asString()).isEqualTo(code);
  }

  /** The token comes with the first answer of the payment page, whatever its status. */
  private HttpResponse<String> report(String body) throws Exception {
    HttpResponse<String> page =
        http.send(
            HttpRequest.newBuilder(uri("/api/pay/unknown-link-token")).build(),
            HttpResponse.BodyHandlers.ofString());
    String cookie =
        page.headers().allValues("set-cookie").stream()
            .filter(value -> value.startsWith("XSRF-TOKEN="))
            .findFirst()
            .orElseThrow();
    return report(body, cookie.substring(cookie.indexOf('=') + 1).split(";")[0]);
  }

  private HttpResponse<String> report(String body, String token) throws Exception {
    HttpRequest.Builder request =
        HttpRequest.newBuilder(uri("/api/client-errors"))
            .header("Content-Type", "application/json")
            .POST(HttpRequest.BodyPublishers.ofString(body));
    if (token != null) {
      // A wrong token is sent only in the header, as another site would guess it.
      request.header("Cookie", "XSRF-TOKEN=" + (token.equals("wrong-token") ? "real" : token));
      request.header("X-XSRF-TOKEN", token);
    }
    return http.send(request.build(), HttpResponse.BodyHandlers.ofString());
  }

  private URI uri(String path) {
    return URI.create("http://localhost:" + port + path);
  }

  private JsonNode onlyError(CapturedOutput output) {
    assertThat(errors(output)).hasSize(1);
    return errors(output).getFirst();
  }

  /** The log is written before the answer, so there is nothing to wait for. */
  private List<JsonNode> errors(CapturedOutput output) {
    return output
        .getOut()
        .lines()
        .filter(line -> line.startsWith("{"))
        .map(json::readTree)
        .filter(line -> line.has("error_name"))
        .toList();
  }
}
