import { ActivatedRouteSnapshot } from '@angular/router';

/** As in the BFF logs, for what happens before any route is open. */
export const UNKNOWN_ROUTE = 'UNKNOWN';

/** For example `/pay/:token`, never the current URL. */
export function routePattern(root: ActivatedRouteSnapshot): string {
  const paths: string[] = [];
  for (let route = root.firstChild; route; route = route.firstChild) {
    if (route.routeConfig?.path) {
      paths.push(route.routeConfig.path);
    }
  }
  return root.firstChild ? `/${paths.join('/')}` : UNKNOWN_ROUTE;
}
