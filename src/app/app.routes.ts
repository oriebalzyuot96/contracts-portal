import { CanDeactivateFn, Routes } from '@angular/router';
import type { ContractFormComponent } from './features/contracts/form/contract-form.component';

const leaveForm: CanDeactivateFn<ContractFormComponent> = form => (form.hasUnsavedChanges() ? form.confirmLeave() : true);

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'contracts' },
  {
    path: 'contracts',
    title: 'Contracts',
    loadComponent: () => import('./features/contracts/list/contracts-page.component').then(m => m.ContractsPageComponent),
  },
  {
    path: 'contracts/new',
    title: 'New contract',
    canDeactivate: [leaveForm],
    loadComponent: () => import('./features/contracts/form/contract-form.component').then(m => m.ContractFormComponent),
  },
  {
    path: 'contracts/:id/edit',
    title: 'Edit contract',
    canDeactivate: [leaveForm],
    loadComponent: () => import('./features/contracts/form/contract-form.component').then(m => m.ContractFormComponent),
  },
  {
    path: 'contracts/:id',
    title: 'Contract',
    loadComponent: () => import('./features/contracts/details/contract-details.component').then(m => m.ContractDetailsComponent),
  },
  {
    path: 'users',
    title: 'User management',
    loadComponent: () => import('./features/users/page/users-page.component').then(m => m.UsersPageComponent),
  },
  {
    path: '**',
    title: 'Not found',
    loadComponent: () => import('./features/not-found/not-found.component').then(m => m.NotFoundComponent),
  },
];
