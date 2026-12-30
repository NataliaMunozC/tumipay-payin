import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import type { Metric } from 'web-vitals';
import { FakeEventSource } from '../../testing/fake-event-source';
import { appConfig } from '../app.config';
import { WEB_VITALS } from './web-vitals';

const TOKEN = 'secret-link-token';

describe('Web Vitals', () => {
  const report = new Map<string, (metric: Metric) => void>();
  const written = vi.fn<(...values: unknown[]) => void>();

  beforeEach(() => {
    report.clear();
    written.mockReset();
    FakeEventSource.install();
    vi.spyOn(console, 'info').mockImplementation(written);
    const register = (name: string) => (callback: (metric: never) => void) =>
      void report.set(name, callback as (metric: Metric) => void);
    // The real configuration, so that a missing provider fails here.
    TestBed.configureTestingModule({
      providers: [
        ...appConfig.providers,
        provideHttpClientTesting(),
        {
          provide: WEB_VITALS,
          useValue: { onLCP: register('LCP'), onINP: register('INP'), onCLS: register('CLS') },
        },
      ],
    });
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  const measure = (name: string) =>
    report.get(name)!({
      name,
      value: 812.5,
      rating: 'good',
      // What the library also gives, and could carry the URL.
      entries: [{ name: `http://localhost:4200/pay/${TOKEN}` }],
    } as unknown as Metric);
  const records = () => written.mock.calls.map(([text]) => JSON.parse(text as string));

  it('[F4 1.1] captures the three metrics from the start of the application', () => {
    TestBed.inject(Router);

    expect([...report.keys()].sort()).toEqual(['CLS', 'INP', 'LCP']);
  });

  it.each(['LCP', 'INP', 'CLS'])(
    '[F4 1.2] [F4 1.3] writes %s with the route pattern, and never the link token',
    async (name) => {
      await RouterTestingHarness.create(`/pay/${TOKEN}`);

      measure(name);

      expect(records()).toEqual([
        { metric: name, value: 812.5, rating: 'good', route: '/pay/:token' },
      ]);
      expect(JSON.stringify(written.mock.calls)).not.toContain(TOKEN);
    },
  );

  it('[F4 1.4] LCP belongs to the first route, INP and CLS to the one that is open', async () => {
    const harness = await RouterTestingHarness.create(`/pay/${TOKEN}`);
    await harness.navigateByUrl('/login');

    ['LCP', 'INP', 'CLS'].forEach(measure);

    expect(records().map(({ metric, route }) => [metric, route])).toEqual([
      ['LCP', '/pay/:token'],
      ['INP', '/login'],
      ['CLS', '/login'],
    ]);
  });

  it('[F4 1.2] writes a metric that is ready before any route is open', () => {
    TestBed.inject(Router);

    measure('LCP');

    expect(records()).toEqual([{ metric: 'LCP', value: 812.5, rating: 'good', route: 'UNKNOWN' }]);
  });
});
