import { TestBed } from '@angular/core/testing';
import { Subscription } from 'rxjs';
import { FakeEventSource } from '../../../testing/fake-event-source';
import { PayinChannel, PayinChannelEvent } from './payin-channel';

/** The silence limit and the increasing waits are proven by `payment-channel.spec.ts`. */
describe('PayinChannel', () => {
  let events: PayinChannelEvent[];
  let subscription: Subscription;

  beforeEach(() => {
    vi.useFakeTimers();
    FakeEventSource.install();
    events = [];
    subscription = TestBed.inject(PayinChannel)
      .watch('some-id')
      .subscribe((event) => events.push(event));
  });

  afterEach(() => {
    subscription.unsubscribe();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('[F3 6.2] opens the channel of the order and delivers its versions', () => {
    expect(FakeEventSource.latest.url).toBe('/api/payins/some-id/events');

    FakeEventSource.latest.send('change', { version: 2 });
    FakeEventSource.latest.send('heartbeat', { server_time: '2026-12-30T12:00:15Z' });
    FakeEventSource.latest.send('change', { version: 3 });

    expect(events).toEqual([{ version: 2 }, { version: 3 }]);
  });

  it.each<[string, (source: FakeEventSource) => void]>([
    ['is not JSON', (source) => source.sendRaw('change', '{"version":')],
    ['is empty', (source) => source.send('change', null)],
    ['has no version', (source) => source.send('change', { version: '3' })],
  ])('[F3 6.4] a message that %s is a lost channel, opened again after 1 second', (_, lose) => {
    const lost = FakeEventSource.latest;

    lose(lost);

    expect(lost.closed).toBe(true);
    expect(events).toEqual(['down']);
    vi.advanceTimersByTime(999);
    expect(FakeEventSource.instances).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(FakeEventSource.instances).toHaveLength(2);
  });
});
