package com.tumipay.payin.infrastructure.rest;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;

import com.tumipay.payin.TestcontainersConfiguration;
import com.tumipay.payin.application.ApplyPayinEvent;
import com.tumipay.payin.application.CreatePayin;
import com.tumipay.payin.application.CreatePayinCommand;
import com.tumipay.payin.application.CreateResult;
import com.tumipay.payin.domain.PayinEvent;
import java.time.Duration;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;

/** A short heartbeat, so that a browser that leaves is noticed without waiting 15 seconds. */
@SpringBootTest(
    webEnvironment = WebEnvironment.RANDOM_PORT,
    properties = "payin.channel.heartbeat=500ms")
@Import(TestcontainersConfiguration.class)
@ExtendWith(OutputCaptureExtension.class)
class PaymentChannelDisconnectIT {

  @Autowired CreatePayin createPayin;
  @Autowired ApplyPayinEvent applyPayinEvent;
  @Autowired SsePaymentUpdates updates;
  @LocalServerPort int port;

  @Test
  @DisplayName("[F2 5.9] [F2 11.4] releases a browser that leaves, silently, and keeps the others")
  void releasesABrowserThatLeaves(CapturedOutput output) throws Exception {
    CreateResult order =
        createPayin.create(
            "demo-merchant",
            "key-1",
            new CreatePayinCommand(
                "order-1",
                "125500000",
                "USDC",
                "POLYGON",
                "CO",
                new CreatePayinCommand.Payer("CC", "1", "Payer", "payer@example.com"),
                null,
                30,
                null,
                null));
    String token = order.linkToken();

    try (ChannelClient stays = ChannelClient.open(port, token)) {
      stays.nextPayment();
      ChannelClient leaves = ChannelClient.open(port, token);
      leaves.nextPayment();
      assertThat(updates.openChannels(token)).isEqualTo(2);

      leaves.close();

      await()
          .atMost(Duration.ofSeconds(3))
          .untilAsserted(() -> assertThat(updates.openChannels(token)).isEqualTo(1));
      stays.next("heartbeat", Duration.ofSeconds(2));
      applyPayinEvent.apply(order.payinId(), new PayinEvent.AddressAssigned("0xdeposit"));
      assertThat(stays.nextPayment().id()).isEqualTo("2");
      assertThat(stays.ended()).isFalse();
    }

    await()
        .atMost(Duration.ofSeconds(3))
        .untilAsserted(() -> assertThat(updates.openChannels(token)).isZero());
    // A payer who closes the page is not an error.
    assertThat(output.getAll()).doesNotContain(token, " ERROR ", " WARN ");
  }
}
