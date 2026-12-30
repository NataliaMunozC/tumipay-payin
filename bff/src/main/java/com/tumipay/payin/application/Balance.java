package com.tumipay.payin.application;

import java.math.BigInteger;

/** What the ledger says that the merchant has in one asset, in minor units. */
public record Balance(String asset, BigInteger amount, int decimals) {}
