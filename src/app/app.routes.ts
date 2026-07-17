import { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: '',
    loadComponent: () => import('./pages/writers/writers.page').then((m) => m.WritersPage),
    title: 'اہلِ قلم — کالم نگار',
  },
  {
    path: 'writer/:writerId',
    loadComponent: () => import('./pages/writer/writer.page').then((m) => m.WriterPage),
    title: 'کالم نگار',
  },
  {
    path: 'writer/:writerId/column/:columnId',
    loadComponent: () => import('./pages/writer/writer.page').then((m) => m.WriterPage),
    title: 'کالم',
  },
  {
    path: 'login',
    loadComponent: () => import('./pages/login/login.page').then((m) => m.LoginPage),
    title: 'لاگ ان',
  },
  { path: '**', redirectTo: '' },
];
