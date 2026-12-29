package com.tumipay.payin.application;

/** How an asset works on one network. */
public record AssetNetwork(String network, int decimals, int requiredConfirmations) {}
