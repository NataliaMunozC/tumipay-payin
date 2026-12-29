package com.tumipay.payin.infrastructure.simulator;

import com.tumipay.payin.application.ApplyPayinEvent;
import com.tumipay.payin.application.FieldError;
import com.tumipay.payin.application.FieldErrorCode;
import com.tumipay.payin.application.PayinNotFoundException;
import com.tumipay.payin.application.PayinRepository;
import com.tumipay.payin.application.ValidationException;
import com.tumipay.payin.domain.Payin;
import com.tumipay.payin.domain.PayinEvent;
import com.tumipay.payin.domain.PayinStatus;
import java.security.SecureRandom;
import java.util.HexFormat;
import java.util.List;
import java.util.UUID;
import org.springframework.context.annotation.Profile;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

/**
 * Stands in for the Pay-in service and the network: turns a request into one event, with made-up
 * addresses and hashes. It exists only in the {@code dev} profile.
 */
@RestController
@Profile("dev")
class SimulatorController {

  record EventRequest(String type, Integer count) {}

  record Result(PayinStatus status, int version, int confirmations) {

    static Result of(Payin payin) {
      int confirmations = payin.transaction() == null ? 0 : payin.transaction().confirmations();
      return new Result(payin.status(), payin.version(), confirmations);
    }
  }

  private final ApplyPayinEvent applyPayinEvent;
  private final PayinRepository payins;
  private final SecureRandom random = new SecureRandom();

  SimulatorController(ApplyPayinEvent applyPayinEvent, PayinRepository payins) {
    this.applyPayinEvent = applyPayinEvent;
    this.payins = payins;
  }

  @PostMapping("/api/simulator/payins/{payin_id}/events")
  Result apply(@PathVariable("payin_id") UUID payinId, @RequestBody EventRequest request) {
    return Result.of(applyPayinEvent.apply(payinId, toEvent(payinId, request)));
  }

  private PayinEvent toEvent(UUID payinId, EventRequest request) {
    if (request.type() == null) {
      throw invalid("type", FieldErrorCode.REQUIRED);
    }
    return switch (request.type()) {
      case "ASSIGN_ADDRESS" -> new PayinEvent.AddressAssigned(hex(20));
      case "DETECT_PAYMENT" -> paymentOf(payinId);
      case "ADD_CONFIRMATIONS" -> confirmations(request.count());
      case "SETTLE" -> new PayinEvent.Settled();
      default -> throw invalid("type", FieldErrorCode.UNSUPPORTED_VALUE);
    };
  }

  /** A transfer of the exact amount. The amount never changes, so reading it needs no lock. */
  private PayinEvent paymentOf(UUID payinId) {
    Payin payin = payins.findForUpdate(payinId).orElseThrow(PayinNotFoundException::new);
    long block = 1L + random.nextInt(Integer.MAX_VALUE);
    return new PayinEvent.PaymentDetected(hex(32), block, hex(20), payin.amount().value());
  }

  private static PayinEvent confirmations(Integer count) {
    if (count == null) {
      throw invalid("count", FieldErrorCode.REQUIRED);
    }
    if (count < 1) {
      throw invalid("count", FieldErrorCode.OUT_OF_RANGE);
    }
    return new PayinEvent.ConfirmationsAdded(count);
  }

  private String hex(int bytes) {
    byte[] value = new byte[bytes];
    random.nextBytes(value);
    return "0x" + HexFormat.of().formatHex(value);
  }

  private static ValidationException invalid(String field, FieldErrorCode code) {
    return new ValidationException(List.of(new FieldError(field, code)));
  }
}
