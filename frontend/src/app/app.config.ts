import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { ApplicationConfig, ErrorHandler, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter } from '@angular/router';
import { routes } from './app.routes';
import { AppErrorHandler } from './core/app-error-handler';
import { errorInterceptor } from './core/error.interceptor';
import { traceInterceptor } from './core/trace.interceptor';
import { provideWebVitals } from './core/web-vitals';

export const appConfig: ApplicationConfig = {
  providers: [
    // Sends to the handler the errors that happen outside Angular and the rejected promises.
    provideBrowserGlobalErrorListeners(),
    { provide: ErrorHandler, useClass: AppErrorHandler },
    provideRouter(routes),
    provideWebVitals(),
    // In this order: the error interceptor reads the traceparent that the first one adds.
    provideHttpClient(withInterceptors([traceInterceptor, errorInterceptor]))
  ]
};
