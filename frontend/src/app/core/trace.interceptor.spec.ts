import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { traceInterceptor } from './trace.interceptor';

describe('traceInterceptor', () => {
  it('[10.4] adds a valid traceparent, different for each request', () => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([traceInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    const http = TestBed.inject(HttpClient);

    http.get('/api/assets').subscribe();
    http.get('/api/session').subscribe();

    const sent = TestBed.inject(HttpTestingController)
      .match(() => true)
      .map((request) => request.request.headers.get('traceparent'));
    expect(sent).toHaveLength(2);
    for (const value of sent) {
      // W3C Trace Context: an id of only zeros is invalid.
      expect(value).toMatch(/^00-(?!0{32})[0-9a-f]{32}-(?!0{16})[0-9a-f]{16}-01$/);
    }
    expect(sent[0]?.split('-')[1]).not.toBe(sent[1]?.split('-')[1]);
    expect(sent[0]?.split('-')[2]).not.toBe(sent[1]?.split('-')[2]);
  });
});
