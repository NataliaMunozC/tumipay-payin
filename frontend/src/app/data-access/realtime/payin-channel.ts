import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { followChannel } from './event-channel';

/** The version of the order, or the news that the channel was lost and is being retried. */
export type PayinChannelEvent = { version: number } | 'down';

/** The channel of the detail of the console, in `contracts/events.md`. */
@Injectable({ providedIn: 'root' })
export class PayinChannel {
  watch(payinId: string): Observable<PayinChannelEvent> {
    return followChannel({
      url: `/api/payins/${encodeURIComponent(payinId)}/events`,
      message: 'change',
      read: (content) => {
        const version = (content as { version?: unknown } | null)?.version;
        return typeof version === 'number' ? { version } : null;
      },
    });
  }
}
