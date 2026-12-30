/** Stands in for the browser's `EventSource`, which jsdom does not have. */
export class FakeEventSource extends EventTarget {
  /** Every connection since the last `install`, the oldest first. */
  static instances: FakeEventSource[] = [];

  /** Call it before each test. Undo it with `vi.unstubAllGlobals()`. */
  static install(): void {
    FakeEventSource.instances = [];
    vi.stubGlobal('EventSource', FakeEventSource);
  }

  static get latest(): FakeEventSource {
    const latest = FakeEventSource.instances.at(-1);
    if (!latest) {
      throw new Error('No channel was opened');
    }
    return latest;
  }

  static get open(): FakeEventSource[] {
    return FakeEventSource.instances.filter((source) => !source.closed);
  }

  closed = false;

  constructor(readonly url: string) {
    super();
    FakeEventSource.instances.push(this);
  }

  close(): void {
    this.closed = true;
  }

  send(type: 'payment' | 'change' | 'heartbeat', data: unknown): void {
    this.sendRaw(type, JSON.stringify(data));
  }

  sendRaw(type: string, data: string): void {
    this.dispatchEvent(new MessageEvent(type, { data }));
  }

  /** The connection is lost or was never established. */
  fail(): void {
    this.dispatchEvent(new Event('error'));
  }
}
