package com.tumipay.payin.infrastructure.rest;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpHeaders;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/** Reads a payment channel over real HTTP, as {@code EventSource} does in the browser. */
public final class ChannelClient implements AutoCloseable {

  public record Message(String event, String id, String data) {

    public JsonNode json() {
      return new ObjectMapper().readTree(data);
    }
  }

  private final HttpClient http = HttpClient.newHttpClient();
  private final HttpResponse<InputStream> response;
  private final BlockingQueue<Message> messages = new LinkedBlockingQueue<>();
  private volatile boolean ended;

  private ChannelClient(int port, String token) throws IOException, InterruptedException {
    response = http.send(request(port, token), HttpResponse.BodyHandlers.ofInputStream());
    Thread.startVirtualThread(this::read);
  }

  public static ChannelClient open(int port, String token) throws IOException, InterruptedException {
    return new ChannelClient(port, token);
  }

  public static HttpRequest request(int port, String token) {
    return HttpRequest.newBuilder(
            URI.create("http://localhost:" + port + "/api/pay/" + token + "/events"))
        .header("Accept", "text/event-stream")
        .timeout(Duration.ofSeconds(10))
        .build();
  }

  public int status() {
    return response.statusCode();
  }

  public HttpHeaders headers() {
    return response.headers();
  }

  /** Whether the server ended the channel. */
  public boolean ended() {
    return ended;
  }

  /** The next message of that type, skipping the others. Fails if none arrives in time. */
  public Message next(String event, Duration limit) throws InterruptedException {
    long deadline = System.nanoTime() + limit.toNanos();
    while (true) {
      Message message = messages.poll(deadline - System.nanoTime(), TimeUnit.NANOSECONDS);
      if (message == null) {
        throw new AssertionError("No " + event + " message in " + limit);
      }
      if (message.event().equals(event)) {
        return message;
      }
    }
  }

  public Message nextPayment() throws InterruptedException {
    return next("payment", Duration.ofSeconds(5));
  }

  private void read() {
    try (var lines =
        new BufferedReader(new InputStreamReader(response.body(), StandardCharsets.UTF_8))) {
      Map<String, String> fields = new HashMap<>();
      for (String line = lines.readLine(); line != null; line = lines.readLine()) {
        if (line.isEmpty()) {
          messages.add(new Message(fields.get("event"), fields.get("id"), fields.get("data")));
          fields.clear();
        } else {
          int colon = line.indexOf(':');
          fields.merge(
              line.substring(0, colon), line.substring(colon + 1).strip(), (a, b) -> a + "\n" + b);
        }
      }
    } catch (IOException closed) {
      // The test or the server closed the connection.
    }
    ended = true;
  }

  /** Drops the connection, as a browser that leaves. */
  @Override
  public void close() {
    http.shutdownNow();
  }
}
