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
import com.tumipay.payin.domain.Transaction;
import com.tumipay.payin.infrastructure.rest.ApiError;
import com.tumipay.payin.infrastructure.rest.ApiErrors;
import com.tumipay.payin.infrastructure.rest.ErrorCode;
import java.math.BigInteger;
import java.security.SecureRandom;
import java.util.HexFormat;
import java.util.List;
import java.util.UUID;
import java.util.function.Predicate;
import org.springframework.context.annotation.Profile;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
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

  record EventRequest(String type, Integer count, String amount) {}

  record Result(PayinStatus status, int version, int confirmations) {

    static Result of(Payin payin) {
      int confirmations = payin.transaction() == null ? 0 : payin.transaction().confirmations();
      return new Result(payin.status(), payin.version(), confirmations);
    }
  }

  /** There is no transfer or view to repeat yet. */
  private static final class NothingToRepeatException extends RuntimeException {}

  private final ApplyPayinEvent applyPayinEvent;
  private final PayinRepository payins;
  private final RecentUpdates recentUpdates;
  private final ApiErrors errors;
  private final SecureRandom random = new SecureRandom();

  SimulatorController(
      ApplyPayinEvent applyPayinEvent,
      PayinRepository payins,
      RecentUpdates recentUpdates,
      ApiErrors errors) {
    this.applyPayinEvent = applyPayinEvent;
    this.payins = payins;
    this.recentUpdates = recentUpdates;
    this.errors = errors;
  }

  @PostMapping("/api/simulator/payins/{payin_id}/events")
  Result apply(@PathVariable("payin_id") UUID payinId, @RequestBody EventRequest request) {
    if (request.type() == null) {
      throw invalid("type", FieldErrorCode.REQUIRED);
    }
    return Result.of(
        switch (request.type()) {
          case "REPEAT_UPDATE" -> repeatUpdate(payinId, recentUpdates::repeatLast);
          case "REPEAT_PREVIOUS_UPDATE" -> repeatUpdate(payinId, recentUpdates::repeatPrevious);
          default -> applyPayinEvent.apply(payinId, toEvent(payinId, request));
        });
  }

  @ExceptionHandler(NothingToRepeatException.class)
  ResponseEntity<ApiError> nothingToRepeat() {
    return ResponseEntity.status(HttpStatus.CONFLICT)
        .body(errors.of(ErrorCode.INVALID_TRANSITION));
  }

  private PayinEvent toEvent(UUID payinId, EventRequest request) {
    return switch (request.type()) {
      case "ASSIGN_ADDRESS" -> new PayinEvent.AddressAssigned(hex(20));
      case "DETECT_PAYMENT" -> payment(find(payinId), request.amount());
      case "REPEAT_PAYMENT" -> repeatedPayment(find(payinId));
      case "ADD_CONFIRMATIONS" -> confirmations(request.count());
      case "SETTLE" -> new PayinEvent.Settled();
      case "EXPIRE" -> new PayinEvent.Expired();
      case "REORG" -> new PayinEvent.Reorged();
      case "FAIL" -> new PayinEvent.Failed();
      default -> throw invalid("type", FieldErrorCode.UNSUPPORTED_VALUE);
    };
  }

  private Payin repeatUpdate(UUID payinId, Predicate<String> repeat) {
    Payin payin = find(payinId);
    if (!repeat.test(payin.linkToken())) {
      throw new NothingToRepeatException();
    }
    return payin;
  }

  /** Outside a transaction, so the lock ends at once. The event is checked again when applied. */
  private Payin find(UUID payinId) {
    return payins.findForUpdate(payinId).orElseThrow(PayinNotFoundException::new);
  }

  /** A new transfer: of the exact amount, or one minor unit away from it. */
  private PayinEvent payment(Payin payin, String amount) {
    BigInteger expected = payin.amount().value();
    BigInteger received =
        switch (amount == null ? "EXACT" : amount) {
          case "EXACT" -> expected;
          case "LOWER" -> expected.subtract(BigInteger.ONE);
          case "HIGHER" -> expected.add(BigInteger.ONE);
          default -> throw invalid("amount", FieldErrorCode.UNSUPPORTED_VALUE);
        };
    if (received.signum() == 0) {
      throw invalid("amount", FieldErrorCode.OUT_OF_RANGE);
    }
    long block = 1L + random.nextInt(Integer.MAX_VALUE);
    return new PayinEvent.PaymentDetected(hex(32), block, hex(20), received);
  }

  private static PayinEvent repeatedPayment(Payin payin) {
    Transaction last = payin.transaction();
    if (last == null) {
      throw new NothingToRepeatException();
    }
    return new PayinEvent.PaymentDetected(
        last.txHash(), last.block(), last.from(), last.amount().value());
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
