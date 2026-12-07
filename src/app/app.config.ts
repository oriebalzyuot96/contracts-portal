import { provideHttpClient, withFetch } from '@angular/common/http';
import { OVERLAY_DEFAULT_CONFIG } from '@angular/cdk/overlay';
import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import { provideRouter, withComponentInputBinding, withInMemoryScrolling } from '@angular/router';
import { provideTranslateLoader, provideTranslateService } from '@ngx-translate/core';
import { provideLottieOptions } from 'ngx-lottie';
import { routes } from './app.routes';
import { EditorTranslateLoader } from './core/editors/editor-translate-loader';
import { FileHelper } from './core/helpers/file-helper';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes, withComponentInputBinding(), withInMemoryScrolling({ scrollPositionRestoration: 'top' })),
    provideHttpClient(withFetch()),
    provideAnimationsAsync(),
    provideTranslateService({ loader: provideTranslateLoader(EditorTranslateLoader), fallbackLang: 'en' }),
    provideLottieOptions({ player: () => import('lottie-web/build/player/lottie_light') }),
    // The editors' menus are styled through .cdk-overlay-pane, which the popover top layer bypasses.
    { provide: OVERLAY_DEFAULT_CONFIG, useValue: { usePopover: false } },
    FileHelper,
  ],
};
