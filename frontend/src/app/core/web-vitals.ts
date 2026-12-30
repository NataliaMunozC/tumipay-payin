import { EnvironmentProviders, inject, InjectionToken, provideAppInitializer } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { filter, take } from 'rxjs';
import { type Metric, onCLS, onINP, onLCP } from 'web-vitals';
import { routePattern } from './route-pattern';

/** The library that measures, replaced in the tests because jsdom has no metrics. */
export const WEB_VITALS = new InjectionToken('WEB_VITALS', {
  factory: () => ({ onCLS, onINP, onLCP }),
});

/**
 * Records the Core Web Vitals of each visit. In production this is the place to send them to a tool
 * such as Prometheus.
 */
export function provideWebVitals(): EnvironmentProviders {
  return provideAppInitializer(() => {
    const vitals = inject(WEB_VITALS);
    const router = inject(Router);
    const currentRoute = () => routePattern(router.routerState.snapshot.root);

    // LCP measures the first screen, but it can be reported after leaving it.
    let firstRoute: string | null = null;
    router.events
      .pipe(
        filter((event) => event instanceof NavigationEnd),
        take(1),
      )
      .subscribe(() => (firstRoute = currentRoute()));

    vitals.onLCP((metric) => recordMetric(metric, firstRoute ?? currentRoute()));
    vitals.onINP((metric) => recordMetric(metric, currentRoute()));
    vitals.onCLS((metric) => recordMetric(metric, currentRoute()));
  });
}

/** Only these fields: the entries of a metric can hold the URL, with the token of the link. */
function recordMetric({ name, value, rating }: Metric, route: string): void {
  console.info(JSON.stringify({ metric: name, value, rating, route }));
}
