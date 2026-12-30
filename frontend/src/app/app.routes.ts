import { Routes } from '@angular/router';
import { sessionGuard } from './core/session.guard';

export const routes: Routes = [
  {
    path: 'login',
    loadComponent: () => import('./features/login/login.page').then((m) => m.LoginPage),
  },
  {
    // Public: the link itself gives read-only access, without a session.
    path: 'pay/:token',
    loadComponent: () => import('./features/payment/payment.page').then((m) => m.PaymentPage),
  },
  { path: '', pathMatch: 'full', redirectTo: 'payins/new' },
  {
    path: '',
    canActivate: [sessionGuard],
    loadComponent: () => import('./features/console/console.layout').then((m) => m.ConsoleLayout),
    children: [
      {
        path: 'payins',
        loadComponent: () => import('./features/console/payins.page').then((m) => m.PayinsPage),
      },
      {
        path: 'payins/new',
        loadComponent: () =>
          import('./features/create-payin/create-payin.page').then((m) => m.CreatePayinPage),
      },
      {
        // After `payins/new`, which would also match.
        path: 'payins/:id',
        loadComponent: () =>
          import('./features/console/payin-detail.page').then((m) => m.PayinDetailPage),
      },
      {
        path: 'exceptions',
        loadComponent: () =>
          import('./features/console/exceptions.page').then((m) => m.ExceptionsPage),
      },
      {
        path: 'balances',
        loadComponent: () => import('./features/console/balances.page').then((m) => m.BalancesPage),
      },
    ],
  },
];
