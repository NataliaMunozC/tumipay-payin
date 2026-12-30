package com.tumipay.payin.infrastructure.rest;

import static com.tumipay.payin.infrastructure.rest.ConsoleOrders.MERCHANT;
import static com.tumipay.payin.infrastructure.rest.ConsoleOrders.NOON;
import static org.assertj.core.api.Assertions.assertThat;

import com.tumipay.payin.TestcontainersConfiguration;
import com.tumipay.payin.infrastructure.rest.ConsoleOrders.Reply;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.function.IntFunction;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;

@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class PayinPagesIT {

  @Autowired MockMvc mvc;
  @Autowired JdbcClient jdbc;

  private ConsoleOrders orders;

  @BeforeEach
  void emptyTables() {
    orders = new ConsoleOrders(jdbc, mvc);
    orders.clear();
  }

  /** The ids in the order of the list: the newest first. */
  private List<String> add(int count, IntFunction<Instant> date) {
    List<String> ids = new ArrayList<>();
    for (int i = 0; i < count; i++) {
      ids.add(orders.add("order-" + i, date.apply(i)).toString());
    }
    return ids.reversed();
  }

  private static String next(Reply page) {
    return page.body().get("next_after").asString(null);
  }

  private static String previous(Reply page) {
    return page.body().get("previous_before").asString(null);
  }

  @Test
  @DisplayName("[F3 2.2] [F3 2.3] goes through the pages, forward and back, the newest first")
  void goesThroughThePages() throws Exception {
    List<String> ids = add(45, i -> NOON.plusSeconds(i));

    Reply first = orders.list();
    Reply second = orders.list("after", next(first));
    Reply third = orders.list("after", next(second));

    assertThat(first.ids()).isEqualTo(ids.subList(0, 20));
    assertThat(second.ids()).isEqualTo(ids.subList(20, 40));
    assertThat(third.ids()).isEqualTo(ids.subList(40, 45));
    assertThat(previous(first)).isNull();
    assertThat(next(third)).isNull();

    Reply back = orders.list("before", previous(third));
    assertThat(back.ids()).isEqualTo(second.ids());
    assertThat(next(back)).isEqualTo(next(second));
    Reply start = orders.list("before", previous(back));
    assertThat(start.ids()).isEqualTo(first.ids());
    assertThat(previous(start)).isNull();
    assertThat(next(start)).isEqualTo(next(first));
  }

  @Test
  @DisplayName("[F3 2.2] orders with the same date follow their payin_id, also across pages")
  void breaksTiesById() throws Exception {
    // uuidv7 ids grow, so the last one stored has the highest id.
    List<String> ids = add(25, i -> NOON);

    Reply first = orders.list();
    Reply second = orders.list("after", next(first));

    assertThat(first.ids()).isEqualTo(ids.subList(0, 20));
    assertThat(second.ids()).isEqualTo(ids.subList(20, 25));
    assertThat(orders.list("before", previous(second)).ids()).isEqualTo(first.ids());
  }

  @Test
  @DisplayName("[F3 2.3] exactly 20 orders have a single page")
  void twentyOrdersHaveOnePage() throws Exception {
    add(20, i -> NOON.plusSeconds(i));

    Reply page = orders.list();

    assertThat(page.ids()).hasSize(20);
    assertThat(next(page)).isNull();
    assertThat(previous(page)).isNull();
  }

  @Test
  @DisplayName("[F3 2.4] an order created between two pages does not repeat or skip any")
  void aNewOrderDoesNotMoveThePages() throws Exception {
    List<String> ids = add(25, i -> NOON.plusSeconds(i));
    Reply first = orders.list();

    String newest = orders.add("newest", NOON.plusSeconds(100)).toString();

    Reply second = orders.list("after", next(first));
    assertThat(second.ids()).isEqualTo(ids.subList(20, 25));
    Reply back = orders.list("before", previous(second));
    assertThat(back.ids()).isEqualTo(first.ids());
    assertThat(orders.list("before", previous(back)).ids()).containsExactly(newest);
  }

  @Test
  @DisplayName("[F3 2.4] (adjustment) after: the order that marks the position changes its state")
  void afterSurvivesAChangeOfState() throws Exception {
    List<String> ids = add(25, i -> NOON.plusSeconds(i));
    Reply first = orders.list("status", "AWAITING_PAYMENT");

    orders.setStatus(UUID.fromString(next(first)), "DETECTED");

    assertThat(orders.list("status", "AWAITING_PAYMENT", "after", next(first)).ids())
        .isEqualTo(ids.subList(20, 25));
  }

  @Test
  @DisplayName("[F3 2.4] (adjustment) before: the order that marks the position changes its state")
  void beforeSurvivesAChangeOfState() throws Exception {
    List<String> ids = add(25, i -> NOON.plusSeconds(i));
    Reply first = orders.list("status", "AWAITING_PAYMENT");
    Reply second = orders.list("status", "AWAITING_PAYMENT", "after", next(first));

    orders.setStatus(UUID.fromString(previous(second)), "DETECTED");

    assertThat(orders.list("status", "AWAITING_PAYMENT", "before", previous(second)).ids())
        .isEqualTo(ids.subList(0, 20));
  }

  @ParameterizedTest
  @ValueSource(strings = {"after", "before"})
  @DisplayName("[F3 2.7] (adjustment) a position that does not exist gets 400 with its field")
  void rejectsAnUnknownPosition(String name) throws Exception {
    String ofAnother =
        orders.add("another", "order-1", "CREATED", "USDC", "POLYGON", NOON).toString();
    orders.add(MERCHANT, "mine", "CREATED", "USDC", "POLYGON", NOON);

    for (String position : List.of(UUID.randomUUID().toString(), "abc", "", ofAnother)) {
      Reply reply = orders.list(name, position);

      assertThat(reply.status()).as(position).isEqualTo(400);
      assertThat(reply.fieldErrors()).as(position).containsExactly(name);
    }
  }
}
