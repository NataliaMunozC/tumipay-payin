import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { catchError, map, of } from 'rxjs';
import { SessionService } from './session.service';

/** Lets in a merchant with a session; anyone else goes to the login page. */
export const sessionGuard: CanActivateFn = () => {
  const session = inject(SessionService);
  const loginPage = inject(Router).parseUrl('/login');

  if (session.merchant()) {
    return true;
  }
  // After a reload the memory is empty, but the cookie may still be valid.
  return session.restore().pipe(
    map((merchant) => (merchant ? true : loginPage)),
    catchError(() => of(loginPage)),
  );
};
