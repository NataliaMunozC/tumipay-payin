import { Routes } from '@angular/router';
import { sessionGuard } from './core/session.guard';

export const routes: Routes = [
  {
    path: 'login',
    loadComponent: () => import('./features/login/login.page').then((m) => m.LoginPage),
  },
  {
    path: 'payins/new',
    canActivate: [sessionGuard],
    loadComponent: () =>
      import('./features/create-payin/create-payin.page').then((m) => m.CreatePayinPage),
  },
  { path: '', pathMatch: 'full', redirectTo: 'payins/new' },
];
