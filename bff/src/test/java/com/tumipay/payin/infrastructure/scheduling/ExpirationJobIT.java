package com.tumipay.payin.infrastructure.scheduling;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;

import com.tumipay.payin.TestcontainersConfiguration;
import com.tumipay.payin.application.ApplyPayinEvent;
import com.tumipay.payin.application.CreatePayin;
import com.tumipay.payin.application.CreatePayinCommand;
import com.tumipay.payin.domain.PayinEvent;
import java.time.Duration;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;

/** The only test with the job on. Its context has its own database, so no other test is affected. */
@SpringBootTest(properties = "payin.expiration.enabled=true")
@Import(TestcontainersConfiguration.class)
class ExpirationJobIT {

  @Autowired CreatePayin createPayin;
  @Autowired ApplyPayinEvent applyPayinEvent;
  @Autowired JdbcClient jdbc;

  @Test
  @DisplayName("[F2 2.1] an overdue order expires by itself within 10 seconds")
  void overdueOrderExpiresByItself() {
    var payer = new CreatePayinCommand.Payer("CC", "1000000", "Payer Demo", "payer@example.com");
    UUID id =
        createPayin
            .create(
                "merchant-1",
                "key-1",
                new CreatePayinCommand(
                    "order-1", "125500000", "USDC", "POLYGON", "CO", payer, null, null, null, null))
            .payinId();
    applyPayinEvent.apply(id, new PayinEvent.AddressAssigned("0xdeposit"));

    jdbc.sql("UPDATE payins SET expires_at = now() WHERE id = ?").param(id).update();

    await()
        .atMost(Duration.ofSeconds(10))
        .untilAsserted(
            () ->
                assertThat(
                        jdbc.sql("SELECT status FROM payins WHERE id = ?")
                            .param(id)
                            .query(String.class)
                            .single())
                    .isEqualTo("EXPIRED"));
  }
}
