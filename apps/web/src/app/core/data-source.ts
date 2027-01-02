import type { HttpResourceRef } from '@angular/common/http';
import { computed, effect, linkedSignal, type Signal, signal, type WritableSignal } from '@angular/core';
import { Sort } from '../ui/sort';
import type { Page, Query } from './api';
import { debounce } from './debounce';
import { urlState } from './url-state';

type Filters = Record<string, string>;

/**
 * Where a table takes its rows from. The table, its headings, the filter bar and the pages know only this, so a
 * list read page by page (`serverSource`) and one held whole in the browser (`localSource`) look and work the same.
 * See docs/design.md, "Tables".
 */
export interface DataSource<T, F extends Filters = Filters, S = undefined> {
  /** Rows of the current page. The old ones stay until the next ones come, also after a failed read. */
  readonly rows: Signal<readonly T[]>;
  /** Rows on all pages; undefined until the first answer. */
  readonly total: Signal<number | undefined>;
  /** Sums of the whole filtered list, when it has them. */
  readonly totals: Signal<S | undefined>;
  readonly loading: Signal<boolean>;
  readonly error: Signal<unknown>;
  /** Nothing saved yet, as opposed to nothing found. */
  readonly blank: Signal<boolean>;

  readonly sort: Sort;
  readonly page: WritableSignal<number>;
  readonly pageSize: number;
  /** What is typed in the search field; asked for once typing pauses. */
  readonly text: WritableSignal<string>;
  readonly filters: Signal<F>;
  /** How many filters are set, without the search. */
  readonly active: Signal<number>;
  /** Changes with a new filter, search or scope, not with a page, an order or a reload. */
  readonly filterKey: Signal<string>;
  set(change: Partial<F>): void;
  /** Empties the search and every filter; the order stays. */
  clear(): void;

  readonly id: (row: T) => number;
  readonly canChange: (row: T) => boolean;
  /** Ids of the rows on all pages that may be changed, for the current search, filters and scope. */
  matching(): Promise<number[]>;
  /** Reads the data again after a change; the page, the order, the filters and the rows on screen stay. */
  reload(): void;
}

interface Options<T, F extends Filters> {
  /** `key` or `-key`, as the list endpoints take it. */
  order?: string;
  pageSize?: number;
  /** The filters of the list with their empty values. */
  filters?: F;
  /** Keeps filters, search and order in the address: for the main list of a screen. */
  address?: boolean;
  /** The one thing the list is about, e.g. `{ account: id() }`; a change starts empty, from the first page. */
  scope?: () => Query;
  id?: (row: T) => number;
  canChange?: (row: T) => boolean;
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** What is picked over a table: the same for every source. */
function choices<T, F extends Filters>(o: Options<T, F>) {
  const empty = { ...o.filters } as F;
  const keys = Object.keys(empty);
  const start: Filters = { ...empty, q: '', sort: o.order ?? '' };
  // The same choices again are no change, so the list is not read twice.
  const equal = (a: Filters, b: Filters) => Object.keys(start).every((k) => a[k] === b[k]);
  const state = o.address ? urlState(start, { push: keys }) : signal(start, { equal });
  const query = computed(() => state()['q'].trim());
  const text = linkedSignal<string, string>({
    source: query,
    computation: (q, before) => (before && before.value.trim() === q ? before.value : q),
  });
  debounce(text, { set: (q) => state.update((s) => ({ ...s, q })) });
  const filters = computed(() => Object.fromEntries(keys.map((k) => [k, state()[k]])) as F, { equal: same });
  const scope = computed(() => o.scope?.() ?? {}, { equal: same });
  const filterKey = computed(() => JSON.stringify([query(), filters(), scope()]));
  const sort = new Sort(o.order, {
    get: () => state()['sort'],
    set: (order) => state.update((s) => ({ ...s, sort: order })),
  });
  return {
    sort,
    text,
    query,
    filters,
    scope,
    filterKey,
    active: computed(() => Object.values(filters()).filter(Boolean).length),
    page: linkedSignal<string, number>({
      source: () => `${filterKey()} ${sort.order()}`,
      computation: () => 1,
    }),
    set: (change: Partial<F>) => state.update((s) => ({ ...s, ...change })),
    clear: () => {
      text.set('');
      state.update((s) => ({ ...s, ...empty, q: '' }));
    },
    id: o.id ?? ((row: T) => (row as { id: number }).id),
    canChange: o.canChange ?? ((row: T) => !!(row as { canChange?: boolean }).canChange),
  };
}

/** Rows equal to the ones already shown stay the same objects, so the table draws again only what changed. */
function reuse<T>(before: readonly T[], now: readonly T[], id: (row: T) => number): T[] {
  const old = new Map(before.map((r) => [id(r), r]));
  return now.map((r) => {
    const o = old.get(id(r));
    return o !== undefined && same(o, r) ? o : r;
  });
}

/**
 * The one place that keeps what is on screen: the last answer of the same scope, while the next one loads, after a
 * failed read, and instead of an answer `hold` refuses. Another scope starts empty.
 */
function kept<P extends { items: readonly T[] }, T>(
  answer: () => P | undefined,
  scope: () => unknown,
  id: (row: T) => number,
  hold: (answer: P) => boolean,
) {
  return linkedSignal<{ answer: P | undefined; scope: unknown }, P | undefined>({
    source: () => ({ answer: answer(), scope: scope() }),
    computation: (now, before) => {
      const old = before && before.source.scope === now.scope ? before.value : undefined;
      if (!now.answer || (old && hold(now.answer))) return old;
      return old ? { ...now.answer, items: reuse(old.items, now.answer.items, id) } : now.answer;
    },
  });
}

const lastPage = (total: number, size: number) => Math.max(1, Math.ceil(total / size));

/**
 * A list endpoint (`ListSpec`), read page by page. `read` makes the request itself, so `npm run lint` still checks
 * the type of its answer: `serverSource((query) => getPage<Operation>(() => ({ url: 'investments/operations',
 * query: query() })), { … })`. Call it while the component is created.
 */
export function serverSource<T, F extends Filters = Filters, S = undefined>(
  read: (query: () => Query) => HttpResourceRef<(Page<T> & { totals?: S }) | undefined>,
  o: Options<T, F> & {
    /** Reads the ids of every row that may be changed, for the given search, filters and scope. */
    ids?: (query: Query) => Promise<number[]>;
  } = {},
): DataSource<T, F, S> {
  const pageSize = o.pageSize ?? 50;
  const c = choices(o);
  const asked = computed<Query>(() => ({ q: c.query(), ...c.filters(), ...c.scope() }));
  const query = computed<Query>(() => ({ ...asked(), page: c.page(), pageSize, sort: c.sort.order() }), {
    equal: same,
  });
  const answer = read(query);
  /** The shown page is gone after a removal: its empty answer is not drawn, the last page is asked for. */
  const gone = (a: Page<T>) => !a.items.length && a.total > 0 && a.page > 1;
  effect(() => {
    const a = answer.value();
    if (a && gone(a)) c.page.set(lastPage(a.total, pageSize));
  });
  const shown = kept(answer.value, c.scope, c.id, gone);
  const total = computed(() => shown()?.total);
  return {
    ...c,
    pageSize,
    total,
    rows: computed(() => shown()?.items ?? []),
    totals: computed(() => shown()?.totals),
    loading: answer.isLoading,
    error: answer.error,
    blank: computed(() => total() === 0 && !c.active() && !c.query()),
    matching: async () => {
      if (!o.ids) throw new Error('this list reads no ids');
      return o.ids(asked());
    },
    reload: () => void answer.reload(),
  };
}

/** Rows that are already here: filtered, sorted and cut into pages in the browser. */
export function localSource<T, F extends Filters = Filters>(
  all: () => readonly T[] | undefined,
  o: Options<T, F> & {
    /** What a column compares when it is not the property of its name. */
    by?: Record<string, (row: T) => string | number | boolean | null | undefined>;
    /** Whether a row stays for the filters and the search. */
    keep?: (row: T, filters: F, query: string) => boolean;
    /** The read that gives `all`: its loading, error and reload. */
    from?: { isLoading: () => boolean; error: () => unknown; reload: () => unknown };
  } = {},
): DataSource<T, F, undefined> {
  const pageSize = o.pageSize ?? Infinity;
  const c = choices(o);
  const shown = kept(
    () => {
      const items = all();
      return items && { items };
    },
    c.scope,
    c.id,
    () => false,
  );
  const found = computed(() => {
    const rows = shown()?.items;
    const keep = o.keep;
    return rows && keep ? rows.filter((r) => keep(r, c.filters(), c.query())) : rows;
  });
  const total = computed(() => found()?.length);
  const last = computed(() => lastPage(total() ?? 0, pageSize));
  effect(() => {
    if (c.page() > last()) c.page.set(last());
  });
  return {
    ...c,
    pageSize,
    total,
    rows: computed(() => {
      const sorted = c.sort.rows(found() ?? [], o.by);
      const page = Math.min(c.page(), last());
      return pageSize === Infinity ? sorted : sorted.slice((page - 1) * pageSize, page * pageSize);
    }),
    totals: signal(undefined),
    loading: computed(() => o.from?.isLoading() ?? false),
    error: computed(() => o.from?.error()),
    blank: computed(() => shown()?.items.length === 0),
    matching: async () => (found() ?? []).filter(c.canChange).map(c.id),
    reload: () => void o.from?.reload(),
  };
}
