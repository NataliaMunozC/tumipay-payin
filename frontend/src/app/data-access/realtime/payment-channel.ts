import { Injectable } from '@angular/core';
import { defer, map, merge, Observable, retry, Subject, timer } from 'rxjs';
import { PaymentView } from '../api/models/payment-view';

/** A new view, or the news that the channel was lost and is being retried. */
export type ChannelEvent = { view: PaymentView } | 'down';

/** Two heartbeats of the BFF, which arrive every 15 seconds, and some margin. */
const SILENCE_MS = 35_000;
/** The last one repeats. */
const RETRY_SECONDS = [1, 2, 4, 8, 16, 30];

/** The real-time channel of `contracts/events.md`. */
@Injectable({ providedIn: 'root' })
export class PaymentChannel {
  /** Never ends by itself: it retries until it is unsubscribed, which closes everything. */
  watch(token: string): Observable<ChannelEvent> {
    return defer(() => {
      const down$ = new Subject<'down'>();
      const views$ = connect(token).pipe(
        map((view) => ({ view })),
        retry({
          // `EventSource` retries too, but always after the same time.
          delay: (_, failures) => {
            down$.next('down');
            return timer(RETRY_SECONDS[Math.min(failures, RETRY_SECONDS.length) - 1] * 1000);
          },
          resetOnSuccess: true,
        }),
      );
      return merge(down$, views$);
    });
  }
}

/** One connection. It fails if the channel is lost, silent or sends something unreadable. */
function connect(token: string): Observable<PaymentView> {
  return new Observable((subscriber) => {
    const source = new EventSource(`/api/pay/${encodeURIComponent(token)}/events`);
    let silence: ReturnType<typeof setTimeout>;
    const waitForMessage = () => {
      clearTimeout(silence);
      silence = setTimeout(() => subscriber.error(new Error('Silent channel')), SILENCE_MS);
    };

    source.addEventListener('heartbeat', waitForMessage);
    source.addEventListener('payment', (message: MessageEvent<string>) => {
      waitForMessage();
      const view = readView(message.data);
      if (view) {
        subscriber.next(view);
      } else {
        subscriber.error(new Error('Unreadable message'));
      }
    });
    source.addEventListener('error', () => subscriber.error(new Error('Lost channel')));
    waitForMessage();

    return () => {
      clearTimeout(silence);
      source.close();
    };
  });
}

function readView(data: string): PaymentView | null {
  try {
    const view = JSON.parse(data) as PaymentView | null;
    return typeof view?.version === 'number' ? view : null;
  } catch {
    return null;
  }
}
