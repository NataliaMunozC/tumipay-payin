package com.tumipay.payin.application;

import java.util.function.Supplier;

/** Output port: runs work in one database transaction, rolled back if it throws. */
public interface TransactionRunner {

  <T> T run(Supplier<T> work);
}
