package com.tumipay.payin.application;

public final class GetPaymentViewService implements GetPaymentView {

  private final PayinRepository payins;
  private final PaymentViews views;

  public GetPaymentViewService(PayinRepository payins, PaymentViews views) {
    this.payins = payins;
    this.views = views;
  }

  @Override
  public PaymentView byToken(String token) {
    return views.of(payins.findByToken(token).orElseThrow(PayinNotFoundException::new));
  }
}
