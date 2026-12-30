package com.tumipay.payin.infrastructure.observability;

/** Prepares exceptions for the log. */
public final class SafeErrors {

  private SafeErrors() {}

  /** The same types and stack frames. Messages are left out: they may quote the data of a request. */
  public static Throwable withoutMessages(Throwable error) {
    Throwable cause = error.getCause() == null ? null : withoutMessages(error.getCause());
    Throwable copy = new Throwable(error.getClass().getName(), cause);
    copy.setStackTrace(error.getStackTrace());
    return copy;
  }
}
