import { provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';
import { type ApplicationConfig, LOCALE_ID, provideBrowserGlobalErrorListeners } from '@angular/core';
import {
  provideRouter,
  TitleStrategy,
  withComponentInputBinding,
  withInMemoryScrolling,
  withNavigationErrorHandler,
  withRouterConfig,
} from '@angular/router';
import { routes } from './app.routes';
import { sessionInterceptor } from './core/auth';
import { openNewVersion } from './core/new-version';
import { languageInterceptor, provideTexts, spoken } from './core/i18n';
import { provideFocus } from './core/focus';
import { confirmInterceptor } from './core/confirm';
import { settledInterceptor } from './core/settled';
import { provideScroll } from './core/scroll';
import { AppTitle } from './core/title';
import { amountsInterceptor } from './core/amounts';
import { OverlayContainer } from '@angular/cdk/overlay';
import { Overlays } from './ui/overlays';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(
      routes,
      withComponentInputBinding(),
      withInMemoryScrolling(),
      withNavigationErrorHandler(openNewVersion),
      withRouterConfig({ resolveNavigationPromiseOnError: true }),
    ),
    provideScroll(),
    provideFocus(),
    provideTexts(),
    provideHttpClient(
      withFetch(),
      withInterceptors([
        confirmInterceptor,
        sessionInterceptor,
        settledInterceptor,
        languageInterceptor,
        amountsInterceptor,
      ]),
    ),
    { provide: LOCALE_ID, useFactory: spoken },
    { provide: TitleStrategy, useClass: AppTitle },
    { provide: OverlayContainer, useExisting: Overlays },
  ],
};
