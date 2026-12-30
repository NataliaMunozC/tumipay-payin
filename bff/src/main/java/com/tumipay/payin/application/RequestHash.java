package com.tumipay.payin.application;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;

/**
 * SHA-256 of a validated creation request, to tell a retry from other data under the same key. A new
 * field of the command must be added here.
 */
final class RequestHash {

  static String of(CreatePayinCommand command) {
    CreatePayinCommand.Payer payer = command.payer();
    StringBuilder text = new StringBuilder();
    for (Object value :
        new Object[] {
          command.clientOrderId(),
          command.amount(),
          command.asset(),
          command.network(),
          command.countryCode(),
          payer.documentType(),
          payer.documentNumber(),
          payer.name(),
          payer.email(),
          command.description(),
          command.expirationMinutes(),
          command.webhookUrl(),
          command.sourceWalletAddress()
        }) {
      // The length before each value keeps ("ab", "c") different from ("a", "bc").
      if (value == null) {
        text.append('-');
      } else {
        String string = value.toString();
        text.append(string.length()).append(':').append(string);
      }
    }
    try {
      byte[] digest =
          MessageDigest.getInstance("SHA-256")
              .digest(text.toString().getBytes(StandardCharsets.UTF_8));
      return HexFormat.of().formatHex(digest);
    } catch (NoSuchAlgorithmException e) {
      throw new IllegalStateException("Every Java platform has SHA-256", e);
    }
  }
}
