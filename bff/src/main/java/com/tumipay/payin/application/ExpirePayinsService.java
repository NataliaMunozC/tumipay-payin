package com.tumipay.payin.application;

import com.tumipay.payin.domain.InvalidTransitionException;
import com.tumipay.payin.domain.PayinEvent;
import java.time.Clock;
import java.util.UUID;

/** Each order expires in its own transaction, so one rejection does not undo the others. */
public final class ExpirePayinsService implements ExpirePayins {

  /** The rest wait for the next run. */
  private static final int BATCH_SIZE = 100;

  private final PayinRepository payins;
  private final ApplyPayinEvent applyPayinEvent;
  private final Clock clock;

  public ExpirePayinsService(PayinRepository payins, ApplyPayinEvent applyPayinEvent, Clock clock) {
    this.payins = payins;
    this.applyPayinEvent = applyPayinEvent;
    this.clock = clock;
  }

  @Override
  public void expire() {
    for (UUID id : payins.findOverdue(clock.instant(), BATCH_SIZE)) {
      try {
        applyPayinEvent.apply(id, new PayinEvent.Expired());
      } catch (InvalidTransitionException paidInTheMeantime) {
        // A transfer arrived after the search: the order no longer has to expire.
      }
    }
  }
}
