import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  type TestRequest,
} from '@angular/common/http/testing';
import { ApplicationRef, Injector, runInInjectionContext, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { describe, expect, it, vi } from 'vitest';
import { getPage, type Query } from './api';
import { localSource, serverSource } from './data-source';

interface Row {
  id: number;
  name: string;
  canChange: boolean;
}
const row = (id: number, name = `row ${id}`): Row => ({ id, name, canChange: id % 2 === 1 });
const typed = () => new Promise((r) => setTimeout(r, 300));
const ids = (rows: readonly Row[]) => rows.map((r) => r.id);

const setUpBed = () => {
  TestBed.configureTestingModule({
    providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
  });
  return { http: TestBed.inject(HttpTestingController), app: TestBed.inject(ApplicationRef) };
};
const inside = <T>(make: () => T) => runInInjectionContext(TestBed.inject(Injector), make);
const params = (call: TestRequest) =>
  Object.fromEntries(call.request.params.keys().map((k) => [k, call.request.params.get(k)]));

describe('serverSource', () => {
  const setUp = (
    extra: { address?: boolean; ids?: (q: Query) => Promise<number[]>; canChange?: (r: Row) => boolean } = {},
  ) => {
    const { http, app } = setUpBed();
    const account = signal(1);
    const source = inside(() =>
      serverSource((query) => getPage<Row, { sum: number }>(() => ({ url: 'rows', query: query() })), {
        order: '-date',
        pageSize: 2,
        filters: { kind: '' },
        scope: () => ({ account: account() }),
        ...extra,
      }),
    );
    /** Answers the one request the source made, and gives what it asked for. */
    const answer = async (items: Row[], total: number, page = 1) => {
      app.tick();
      const call = http.expectOne((r) => r.url === '/api/rows');
      call.flush({ items, total, page, pageSize: 2, totals: { sum: total * 10 } });
      await app.whenStable();
      return params(call);
    };
    /** No request goes out. */
    const quiet = async () => {
      app.tick();
      await app.whenStable();
      http.expectNone((r) => r.url === '/api/rows');
    };
    return { http, app, account, source, answer, quiet };
  };

  it('asks for the page, the order, the filters and the scope, and tells what it got', async () => {
    const { source, answer } = setUp();
    expect(source.total()).toBeUndefined();
    expect(source.loading()).toBe(true);
    expect(await answer([row(1), row(2)], 5)).toEqual({
      account: '1',
      page: '1',
      pageSize: '2',
      sort: '-date',
    });
    expect([ids(source.rows()), source.total(), source.totals()]).toEqual([[1, 2], 5, { sum: 50 }]);
    expect([source.loading(), source.error(), source.blank(), source.pageSize]).toEqual([
      false,
      undefined,
      false,
      2,
    ]);
    source.page.set(2);
    expect(await answer([row(3), row(4)], 5, 2)).toMatchObject({ page: '2' });
    expect(source.page()).toBe(2);
  });

  it('starts from the first page after a new filter, search, order or scope', async () => {
    const { source, answer, account } = setUp();
    await answer([row(1), row(2)], 5);
    const back = async () => {
      source.page.set(2);
      await answer([row(3), row(4)], 5, 2);
    };
    await back();
    source.set({ kind: 'in' });
    expect(await answer([row(3)], 1)).toMatchObject({ page: '1', kind: 'in' });
    expect([source.filters(), source.active()]).toEqual([{ kind: 'in' }, 1]);
    await back();
    source.text.set('  ab ');
    await typed();
    expect(await answer([row(3)], 1)).toMatchObject({ page: '1', q: 'ab' });
    expect(source.text()).toBe('  ab ');
    expect(source.active()).toBe(1);
    await back();
    source.sort.pick('date', true);
    expect(await answer([row(3)], 1)).toMatchObject({ page: '1', sort: 'date' });
    expect(source.sort.order()).toBe('date');
    await back();
    account.set(2);
    expect(await answer([row(3)], 1)).toMatchObject({ page: '1', account: '2' });
  });

  it('makes one request for one choice and none for the same choice again', async () => {
    const { source, answer, quiet, account } = setUp();
    await answer([row(1), row(2)], 5);
    source.set({ kind: 'in' });
    source.page.set(1);
    await answer([row(1)], 1);
    source.set({ kind: 'in' });
    await quiet();
    source.page.set(1);
    await quiet();
    account.set(1);
    await quiet();
    source.text.set('a');
    source.text.set('ab');
    await typed();
    expect(await answer([row(1)], 1)).toMatchObject({ q: 'ab' });
    source.text.set('ab ');
    await typed();
    await quiet();
  });

  it('changes the filter key with a filter, a search or a scope only', async () => {
    const { source, answer, account } = setUp();
    await answer([row(1), row(2)], 5);
    const keys = [source.filterKey()];
    source.page.set(2);
    await answer([row(3), row(4)], 5, 2);
    source.sort.pick('name', false);
    await answer([row(1), row(2)], 5);
    source.reload();
    await answer([row(1), row(2)], 5);
    keys.push(source.filterKey());
    source.set({ kind: 'in' });
    await answer([row(1)], 1);
    keys.push(source.filterKey());
    source.text.set('x');
    await typed();
    await answer([row(1)], 1);
    keys.push(source.filterKey());
    account.set(2);
    await answer([row(1)], 1);
    keys.push(source.filterKey());
    expect(keys[1]).toBe(keys[0]);
    expect(new Set(keys).size).toBe(4);
  });

  it('keeps the page, the order, the filters and the rows through a reload, and redraws only changed rows', async () => {
    const { source, answer, app } = setUp();
    source.set({ kind: 'in' });
    source.sort.pick('name', false);
    await answer([row(1), row(2)], 5);
    source.page.set(2);
    await answer([row(3), row(4)], 5, 2);
    const [three, four] = source.rows();
    const key = source.filterKey();
    source.reload();
    app.tick();
    expect(source.loading()).toBe(true);
    expect(source.rows()).toEqual([three, four]);
    expect(await answer([row(3), row(4, 'renamed'), row(5)], 5, 2)).toMatchObject({
      page: '2',
      sort: 'name',
      kind: 'in',
    });
    expect(source.rows()[0]).toBe(three);
    expect(source.rows()[1]).not.toBe(four);
    expect(source.rows()[1].name).toBe('renamed');
    expect([source.filterKey(), source.page()]).toEqual([key, 2]);
  });

  it('keeps the rows after a failed read and tells the error', async () => {
    const { source, answer, app, http } = setUp();
    await answer([row(1), row(2)], 5);
    expect(ids(source.rows())).toEqual([1, 2]);
    source.reload();
    app.tick();
    http.expectOne((r) => r.url === '/api/rows').flush('no', { status: 500, statusText: 'Fault' });
    await app.whenStable();
    expect(source.error()).toBeTruthy();
    expect([ids(source.rows()), source.total()]).toEqual([[1, 2], 5]);
  });

  it('goes to the last page when the shown one is gone, without an empty table between', async () => {
    const { source, answer, app, http } = setUp();
    await answer([row(1), row(2)], 3);
    source.page.set(2);
    await answer([row(3)], 3, 2);
    source.reload();
    app.tick();
    const seen: number[][] = [];
    http.expectOne((r) => r.url === '/api/rows').flush({ items: [], total: 2, page: 2, pageSize: 2 });
    seen.push(ids(source.rows()));
    await new Promise((r) => setTimeout(r));
    app.tick();
    seen.push(ids(source.rows()));
    expect(source.page()).toBe(1);
    expect(await answer([row(1), row(2)], 2)).toMatchObject({ page: '1' });
    seen.push(ids(source.rows()));
    expect(seen).toEqual([[3], [3], [1, 2]]);
    expect(source.total()).toBe(2);
  });

  it('shows an empty first page as it is', async () => {
    const { source, answer } = setUp();
    await answer([row(1), row(2)], 2);
    source.set({ kind: 'in' });
    await answer([], 0);
    expect([ids(source.rows()), source.total(), source.page()]).toEqual([[], 0, 1]);
  });

  it('starts empty for another scope: rows of the first never stand under the second', async () => {
    const { source, answer, account, app } = setUp();
    await answer([row(1), row(2)], 5);
    account.set(2);
    app.tick();
    expect([ids(source.rows()), source.total(), source.totals()]).toEqual([[], undefined, undefined]);
    await answer([row(7)], 1);
    expect(ids(source.rows())).toEqual([7]);
    account.set(1);
    app.tick();
    expect(source.rows()).toEqual([]);
    await answer([row(1), row(2)], 5);
    expect(ids(source.rows())).toEqual([1, 2]);
  });

  it('tells nothing saved from nothing found', async () => {
    const { source, answer } = setUp();
    await answer([], 0);
    expect(source.blank()).toBe(true);
    source.set({ kind: 'in' });
    await answer([], 0);
    expect(source.blank()).toBe(false);
    source.clear();
    await answer([], 0);
    expect(source.blank()).toBe(true);
    source.text.set('ab');
    await typed();
    await answer([], 0);
    expect(source.blank()).toBe(false);
  });

  it('clears the search and every filter, and keeps the order', async () => {
    const { source, answer } = setUp();
    await answer([row(1)], 1);
    source.sort.pick('name', false);
    source.set({ kind: 'in' });
    await answer([row(1)], 1);
    source.text.set('ab');
    await typed();
    await answer([row(1)], 1);
    source.clear();
    expect(await answer([row(1)], 1)).toEqual({ account: '1', page: '1', pageSize: '2', sort: 'name' });
    expect([source.text(), source.filters(), source.active()]).toEqual(['', { kind: '' }, 0]);
  });

  it('gives the ids of every row that may be changed, for the current choices', async () => {
    const all = vi.fn(async () => [1, 3]);
    const { source, answer } = setUp({ ids: all });
    await answer([row(1), row(2)], 5);
    source.set({ kind: 'in' });
    await answer([row(1)], 1);
    expect(await source.matching()).toEqual([1, 3]);
    expect(all).toHaveBeenCalledWith({ q: '', kind: 'in', account: 1 });
    expect([source.id(row(4)), source.canChange(row(3)), source.canChange(row(4))]).toEqual([4, true, false]);
  });

  it('refuses to guess the ids when the list reads none', async () => {
    const { source, answer } = setUp({ canChange: () => true });
    await answer([row(2)], 1);
    await expect(source.matching()).rejects.toThrow();
    expect(source.canChange(row(2))).toBe(true);
  });

  it('keeps filters, search and order of the main list in the address, and not the page', async () => {
    const { source, answer, app } = setUp({ address: true });
    const router = TestBed.inject(Router);
    await answer([row(1), row(2)], 5);
    source.page.set(2);
    await answer([row(3), row(4)], 5, 2);
    expect(router.url).toBe('/');
    source.set({ kind: 'in' });
    source.sort.pick('name', false);
    await answer([row(1)], 1);
    source.text.set('ab');
    await typed();
    await answer([row(1)], 1);
    expect(router.url).toBe('/?kind=in&sort=name&q=ab');
    await router.navigateByUrl('/?kind=out');
    expect(await answer([row(1)], 1)).toEqual({
      account: '1',
      kind: 'out',
      page: '1',
      pageSize: '2',
      sort: '-date',
    });
    expect(source.text()).toBe('');
  });
});

describe('localSource', () => {
  const setUp = (extra: { pageSize?: number } = {}) => {
    setUpBed();
    const rows = signal<Row[] | undefined>([row(3), row(1), row(2)]);
    const from = { isLoading: signal(false), error: signal<unknown>(undefined), reload: vi.fn() };
    const scope = signal(1);
    const source = inside(() =>
      localSource(() => rows(), {
        order: 'id',
        pageSize: 2,
        filters: { odd: '' },
        keep: (r, f, q) => (!f.odd || r.id % 2 === 1) && r.name.includes(q),
        by: { name: (r) => -r.id },
        scope: () => ({ account: scope() }),
        from,
        ...extra,
      }),
    );
    return { rows, from, scope, source, app: TestBed.inject(ApplicationRef) };
  };

  it('filters, sorts and cuts into pages like the server', async () => {
    const { source } = setUp();
    expect([ids(source.rows()), source.total(), source.totals()]).toEqual([[1, 2], 3, undefined]);
    source.page.set(2);
    expect(ids(source.rows())).toEqual([3]);
    source.sort.pick('id', false);
    expect([source.page(), ids(source.rows())]).toEqual([1, [3, 2]]);
    source.sort.pick('name', false);
    expect(ids(source.rows())).toEqual([3, 2]);
    source.set({ odd: 'yes' });
    expect([ids(source.rows()), source.total(), source.active()]).toEqual([[3, 1], 2, 1]);
    expect(await source.matching()).toEqual([3, 1]);
    source.text.set('row 3');
    await typed();
    expect(ids(source.rows())).toEqual([3]);
    source.clear();
    expect(source.total()).toBe(3);
  });

  it('goes to the last page when rows are gone, without an empty page between', async () => {
    const { source, rows, app } = setUp();
    source.page.set(2);
    expect(ids(source.rows())).toEqual([3]);
    rows.set([row(1), row(2)]);
    expect(ids(source.rows())).toEqual([1, 2]);
    app.tick();
    expect(source.page()).toBe(1);
  });

  it('keeps the rows while they are read again, and starts empty for another scope', () => {
    const { source, rows, scope, from } = setUp();
    const [one] = source.rows();
    rows.set(undefined);
    expect(source.rows()[0]).toBe(one);
    rows.set([row(1), row(2, 'renamed')]);
    expect(source.rows()[0]).toBe(one);
    expect(source.rows()[1].name).toBe('renamed');
    const key = source.filterKey();
    source.reload();
    expect(from.reload).toHaveBeenCalled();
    scope.set(2);
    rows.set(undefined);
    expect([source.rows(), source.total(), source.blank()]).toEqual([[], undefined, false]);
    expect(source.filterKey()).not.toBe(key);
  });

  it('tells loading, errors and nothing saved from its read', () => {
    const { source, rows, from } = setUp();
    from.isLoading.set(true);
    from.error.set('no');
    expect([source.loading(), source.error(), source.blank()]).toEqual([true, 'no', false]);
    rows.set([]);
    expect(source.blank()).toBe(true);
  });

  it('shows every row on one page when it has no pages, and works without options', async () => {
    setUpBed();
    const plain = inside(() => localSource(() => [row(2), row(1)]));
    expect([ids(plain.rows()), plain.pageSize, plain.loading(), plain.error()]).toEqual([
      [2, 1],
      Infinity,
      false,
      undefined,
    ]);
    plain.text.set('nothing');
    await typed();
    expect(plain.total()).toBe(2);
    expect(await plain.matching()).toEqual([1]);
    plain.reload();
  });
});
