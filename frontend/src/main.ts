import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { App } from './app/app';
import { recordError } from './app/core/app-error-handler';

bootstrapApplication(App, appConfig)
  .catch((error: unknown) => recordError(error));
