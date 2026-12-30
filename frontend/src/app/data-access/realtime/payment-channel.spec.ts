import { TestBed } from '@angular/core/testing';
import { Subscription } from 'rxjs';
import { FakeEventSource } from '../../../testing/fake-event-source';
import { ChannelEvent, PaymentChannel } from './payment-channel';

const VIEW = { reference: 'PAY-DEMO000001', status: 'DETECTED', version: 3 };
const HEARTBEAT = { server_time: '2026-12-29T12:00:15Z' };

describe('PaymentChannel', () => {
  let events: ChannelEvent[];
  let subscription: Subscription;

  beforeEach(() => {
    vi.useFakeTimers();
    FakeEventSource.install();
    events = [];
    subscription = TestBed.inject(PaymentChannel)
      .watch('demo-token')
      .subscribe((event) => events.push(event));
  });

  afterEach(() => {
    subscription.unsubscribe();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const wait = (ms: number) => vi.advanceTimersByTime(ms);
  const opened = () => FakeEventSource.instances.length;

  /** Loses the current channel and checks that the next one opens exactly after that time. */
  const failAndReopenAfter = (seconds: number) => {
    const before = opened();
    FakeEventSource.latest.fail();
    wait(seconds * 1000 - 1);
    expect(opened()).toBe(before);
    wait(1);
    expect(opened()).toBe(before + 1);
  };

  it('[F2 6.1] opens the channel of the link and delivers its views', () => {
    expect(FakeEventSource.latest.url).toBe('/api/pay/demo-token/events');

    FakeEventSource.latest.send('payment', VIEW);
    FakeEventSource.latest.send('heartbeat', HEARTBEAT);
    FakeEventSource.latest.send('payment', { ...VIEW, version: 4 });

    expect(events).toEqual([{ view: VIEW }, { view: { ...VIEW, version: 4 } }]);
  });

  it.each<[string, (source: FakeEventSource) => void]>([
    ['the connection fails', (source) => source.fail()],
    ['a message is not JSON', (source) => source.sendRaw('payment', '{"version":')],
    ['a message is not a view', (source) => source.send('payment', null)],
    ['a view has no version', (source) => source.send('payment', { status: 'SETTLED' })],
    ['35 seconds pass in silence', () => wait(35_000)],
  ])('[F2 6.4] closes the channel and reports it when %s', (_, lose) => {
    const source = FakeEventSource.latest;

    lose(source);

    expect(source.closed).toBe(true);
    expect(events).toEqual(['down']);
  });

  it('[F2 6.4] any message restarts the 35 seconds', () => {
    wait(34_999);
    FakeEventSource.latest.send('payment', VIEW);
    wait(34_999);
    FakeEventSource.latest.send('heartbeat', HEARTBEAT);
    wait(34_999);
    expect(events).toEqual([{ view: VIEW }]);

    wait(1);

    expect(events).toEqual([{ view: VIEW }, 'down']);
  });

  it('[F2 6.5] retries after 1, 2, 4, 8 and 16 seconds, and then every 30', () => {
    for (const seconds of [1, 2, 4, 8, 16, 30, 30, 30]) {
      failAndReopenAfter(seconds);
      expect(FakeEventSource.open).toHaveLength(1);
    }
  });

  it('[F2 6.6] a view resets the waiting time; a heartbeat alone does not', () => {
    failAndReopenAfter(1);
    failAndReopenAfter(2);

    FakeEventSource.latest.send('heartbeat', HEARTBEAT);
    failAndReopenAfter(4);

    FakeEventSource.latest.send('payment', VIEW);
    failAndReopenAfter(1);
    failAndReopenAfter(2);
  });

  it.each<[string, () => void]>([
    ['open', () => undefined],
    ['waiting to retry', () => FakeEventSource.latest.fail()],
  ])('[F2 6.12] unsubscribing leaves nothing behind while %s', (_, prepare) => {
    prepare();

    subscription.unsubscribe();

    expect(FakeEventSource.open).toEqual([]);
    expect(vi.getTimerCount()).toBe(0);
    const before = opened();
    wait(120_000);
    expect(opened()).toBe(before);
  });
});
