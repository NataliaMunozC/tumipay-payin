package com.tumipay.payin.application;

import java.util.List;
import java.util.UUID;

/**
 * One page of the list, the newest order first. {@code nextAfter} and {@code previousBefore} are the
 * positions to ask for the next and the previous page, or null if there is none.
 */
public record PayinPage(List<PayinSummary> items, UUID nextAfter, UUID previousBefore) {}
