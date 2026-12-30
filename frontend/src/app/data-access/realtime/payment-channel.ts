import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { PaymentView } from '../api/models/payment-view';
import { followChannel } from './event-channel';

/** A new view, or the news that the channel was lost and is being retried. */
export type ChannelEvent = { view: PaymentView } | 'down';

/** The channel of the payment page, in `contracts/events.md`. */
@Injectable({ providedIn: 'root' })
export class PaymentChannel {
  watch(token: string): Observable<ChannelEvent> {
    return followChannel({
      url: `/api/pay/${encodeURIComponent(token)}/events`,
      message: 'payment',
      read: (content) => {
        const view = content as PaymentView | null;
        return typeof view?.version === 'number' ? { view } : null;
      },
    });
  }
}
