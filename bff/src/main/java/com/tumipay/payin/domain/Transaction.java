package com.tumipay.payin.domain;

/** The transfer observed on the network for an order. {@code reverted} means a reorg removed it. */
public record Transaction(
    String txHash, long block, String from, Amount amount, int confirmations, boolean reverted) {

  Transaction withConfirmations(int total) {
    return new Transaction(txHash, block, from, amount, total, reverted);
  }

  Transaction revert() {
    return new Transaction(txHash, block, from, amount, confirmations, true);
  }
}
