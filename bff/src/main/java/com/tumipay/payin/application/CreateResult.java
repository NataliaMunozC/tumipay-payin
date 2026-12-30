package com.tumipay.payin.application;

import com.tumipay.payin.domain.PayinStatus;
import java.util.UUID;

/** The order of a creation request. {@code repeated} is true if an earlier request created it. */
public record CreateResult(UUID payinId, String linkToken, PayinStatus status, boolean repeated) {}
