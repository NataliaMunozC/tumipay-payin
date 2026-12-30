import { defer, merge, Observable, retry, Subject, timer } from 'rxjs';

/** Two heartbeats of the BFF, which arrive every 15 seconds, and some margin. */
const SILENCE_MS = 35_000;
/** The last one repeats. */
const RETRY_SECONDS = [1, 2, 4, 8, 16, 30];

export interface ChannelSource<T> {
  url: string;
  /** Name of the messages of `contracts/events.md` that carry data. */
  message: string;
  /** Reads the content of a message, or returns `null` if it is not valid. */
  read: (content: unknown) => T | null;
}

/**
 * Follows a real-time channel. It gives each message, and `down` when the channel is lost and each
 * time a retry fails. Never ends by itself: it retries until it is unsubscribed, which closes
 * everything.
 */
export function followChannel<T>(source: ChannelSource<T>): Observable<T | 'down'> {
  return defer(() => {
    const down$ = new Subject<'down'>();
    const messages$ = connect(source).pipe(
      retry({
        // `EventSource` retries too, but always after the same time.
        delay: (_, failures) => {
          down$.next('down');
          return timer(RETRY_SECONDS[Math.min(failures, RETRY_SECONDS.length) - 1] * 1000);
        },
        resetOnSuccess: true,
      }),
    );
    return merge(down$, messages$);
  });
}

/** One connection. It fails if the channel is lost, silent or sends something unreadable. */
function connect<T>({ url, message, read }: ChannelSource<T>): Observable<T> {
  return new Observable((subscriber) => {
    const source = new EventSource(url);
    let silence: ReturnType<typeof setTimeout>;
    const waitForMessage = () => {
      clearTimeout(silence);
      silence = setTimeout(() => subscriber.error(new Error('Silent channel')), SILENCE_MS);
    };

    source.addEventListener('heartbeat', waitForMessage);
    source.addEventListener(message, ({ data }: MessageEvent<string>) => {
      waitForMessage();
      const content = read(parse(data));
      if (content) {
        subscriber.next(content);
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

function parse(data: string): unknown {
  try {
    return JSON.parse(data);
  } catch {
    return null;
  }
}
