
import {
  ApplicationConfig,
  provideBrowserGlobalErrorListeners
} from '@angular/core';

import {
  provideHttpClient,
  withInterceptors
} from '@angular/common/http';

import { provideRouter } from '@angular/router';

import {
  provideTransloco,
  translocoConfig
} from '@jsverse/transloco';

import { TranslocoHttpLoader } from './core/i18n/transloco-loader';
import { csrfInterceptor } from './core/auth/csrf.interceptor';
import { routes } from './app.routes';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),

    provideRouter(routes),

    provideHttpClient(
      withInterceptors([csrfInterceptor])
    ),

    provideTransloco({
      config: translocoConfig({
        availableLangs: ['en', 'pt'],
        defaultLang: 'en',
        fallbackLang: 'en',
        reRenderOnLangChange: true,
        prodMode: false,
        missingHandler: {
          logMissingKey: true,
        },
      }),
      loader: TranslocoHttpLoader,
    }),
  ],
};
