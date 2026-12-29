package com.tumipay.payin.domain;

/** The transfer observed on the network for an order. */
public record Transaction(String txHash, long block, String from, Amount amount, int confirmations) {

  Transaction withConfirmations(int total) {
    return new Transaction(txHash, block, from, amount, total);
  }
}
