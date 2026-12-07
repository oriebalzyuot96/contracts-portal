import { InjectionToken } from '@angular/core';
import type { PageEditPort } from '../models/page-cleanup-page-edit-port.model';

export const PAGE_EDIT_PORT = new InjectionToken<PageEditPort>('PAGE_EDIT_PORT');
