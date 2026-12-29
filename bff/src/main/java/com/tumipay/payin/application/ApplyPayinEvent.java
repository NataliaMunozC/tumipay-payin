package com.tumipay.payin.application;

import com.tumipay.payin.domain.Payin;
import com.tumipay.payin.domain.PayinEvent;
import java.util.UUID;

/** Input port: what a Pay-in service uses to report that something happened to an order. */
public interface ApplyPayinEvent {

  /**
   * Applies the event and stores the result.
   *
   * @throws PayinNotFoundException if there is no such order
   * @throws com.tumipay.payin.domain.InvalidTransitionException if the event does not apply
   */
  Payin apply(UUID payinId, PayinEvent event);
}
