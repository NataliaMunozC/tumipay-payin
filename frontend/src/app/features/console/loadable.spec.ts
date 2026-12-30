import { Signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';
import { Loadable, loadable } from './loadable';

describe('loadable', () => {
  let queries$: Subject<string | null>;
  let responses: Subject<number>[];
  let state: Signal<Loadable<number>>;

  beforeEach(() => {
    queries$ = new Subject();
    responses = [];
    state = TestBed.runInInjectionContext(() =>
      loadable(queries$, () => {
        const response = new Subject<number>();
        responses.push(response);
        return response;
      }),
    );
  });

  const succeed = (data: number) => {
    const response = responses.at(-1)!;
    response.next(data);
    response.complete();
  };
  const fail = () => responses.at(-1)!.error(new Error('failed'));

  it('[F3 8.1] is loading before the first response, and then has the data', () => {
    expect(state()).toMatchObject({ data: null, loading: true, failed: false });
    queries$.next('a');
    expect(state()).toMatchObject({ data: null, loading: true, failed: false });

    succeed(1);

    expect(state()).toMatchObject({ data: 1, loading: false, failed: false });
  });

  it('[F3 8.3] an error without data remains while it is retried', () => {
    queries$.next('a');
    fail();
    expect(state()).toMatchObject({ data: null, loading: false, failed: true });

    queries$.next('a');
    expect(state()).toMatchObject({ data: null, loading: true, failed: true });
    succeed(1);

    expect(state()).toMatchObject({ data: 1, loading: false, failed: false });
  });

  it('[F3 8.4] the same query that fails keeps the data, outdated until the next success', () => {
    queries$.next('a');
    succeed(1);

    queries$.next('a');
    fail();
    expect(state()).toMatchObject({ data: 1, loading: false, failed: true });
    queries$.next('a');
    expect(state()).toMatchObject({ data: 1, loading: true, failed: true });
    succeed(2);

    expect(state()).toMatchObject({ data: 2, loading: false, failed: false });
  });

  it('[F3 8.5] another query that fails removes the previous data, and the next one works', () => {
    queries$.next('a');
    succeed(1);

    queries$.next('b');
    fail();
    expect(state()).toMatchObject({ data: null, loading: false, failed: true });

    queries$.next('c');
    succeed(3);
    expect(state()).toMatchObject({ data: 3, loading: false, failed: false });
  });

  it('[F3 8.5] repeating a query that never answered does not keep the data of the previous one', () => {
    queries$.next('a');
    succeed(1);
    queries$.next('b');

    queries$.next('b');
    fail();

    expect(state()).toMatchObject({ data: null, failed: true });
  });

  it('without a query there is nothing to show', () => {
    queries$.next('a');
    succeed(1);

    queries$.next(null);

    expect(state()).toMatchObject({ data: null, loading: false, failed: false });
  });
});
