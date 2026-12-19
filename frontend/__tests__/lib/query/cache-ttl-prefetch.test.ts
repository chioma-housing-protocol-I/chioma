import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  queryCacheTtl,
  resolveCacheTtl,
  getDomainCacheTtl,
} from '@/lib/query/cache-ttl';
import { queryKeys } from '@/lib/query/keys';
import {
  clearPrefetchInFlight,
  getPrefetchInFlightCount,
  prefetchPropertyDetail,
} from '@/lib/query/prefetch';
import { QueryClient } from '@tanstack/react-query';

vi.mock('@/lib/api-client', () => ({
  apiClient: {
    get: vi.fn(),
  },
}));

import { apiClient } from '@/lib/api-client';

describe('queryCacheTtl', () => {
  it('exposes aligned TTLs for query key domains', () => {
    expect(queryCacheTtl.properties.staleTime).toBe(60_000);
    expect(queryCacheTtl.notifications.staleTime).toBe(15_000);
    expect(queryCacheTtl.agreements.staleTime).toBe(
      getDomainCacheTtl('agreements').staleTime,
    );
  });

  it('resolves TTL from a properties detail query key', () => {
    const ttl = resolveCacheTtl(queryKeys.properties.detail('p-1'));
    expect(ttl).toEqual(queryCacheTtl.properties);
  });

  it('resolves TTL from hyphenated payment-methods keys', () => {
    const ttl = resolveCacheTtl(queryKeys.paymentMethods.all);
    expect(ttl).toEqual(queryCacheTtl.paymentMethods);
  });

  it('falls back to default for unknown roots', () => {
    expect(resolveCacheTtl(['unknown-domain', 'x'])).toEqual(
      queryCacheTtl.default,
    );
  });
});

describe('prefetchPropertyDetail', () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    clearPrefetchInFlight();
    vi.clearAllMocks();
  });

  afterEach(() => {
    queryClient.clear();
    clearPrefetchInFlight();
    vi.useRealTimers();
  });

  it('dedupes concurrent prefetch calls for the same id', async () => {
    let resolveGet!: (value: unknown) => void;
    const getPromise = new Promise((resolve) => {
      resolveGet = resolve;
    });
    vi.mocked(apiClient.get).mockReturnValue(getPromise as never);

    const a = prefetchPropertyDetail(queryClient, 'prop-1');
    const b = prefetchPropertyDetail(queryClient, 'prop-1');

    expect(getPrefetchInFlightCount()).toBe(1);
    expect(apiClient.get).toHaveBeenCalledTimes(1);

    resolveGet({ data: { id: 'prop-1', title: 'Loft' } });
    await Promise.all([a, b]);

    expect(
      queryClient.getQueryData(queryKeys.properties.detail('prop-1')),
    ).toEqual({
      id: 'prop-1',
      title: 'Loft',
    });
  });

  it('skips network when cache already has the detail', async () => {
    queryClient.setQueryData(queryKeys.properties.detail('cached'), {
      id: 'cached',
    });
    await prefetchPropertyDetail(queryClient, 'cached');
    expect(apiClient.get).not.toHaveBeenCalled();
  });

  it('deduplicates duplicate fetches within the 60-second property window', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-19T19:10:40.000Z'));

    const key = queryKeys.properties.detail('within-60-seconds');
    const queryFn = vi.fn(async () => ({ id: 'within-60-seconds' }));

    queryClient.setQueryData(key, { id: 'within-60-seconds' });

    await queryClient.fetchQuery({
      queryKey: key,
      queryFn,
      staleTime: 60_000,
    });
    await queryClient.fetchQuery({
      queryKey: key,
      queryFn,
      staleTime: 60_000,
    });

    expect(queryFn).not.toHaveBeenCalled();

    vi.setSystemTime(new Date('2026-12-19T19:11:41.000Z'));
    await queryClient.fetchQuery({
      queryKey: key,
      queryFn,
      staleTime: 60_000,
    });

    expect(queryFn).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });

  it('deduplicates duplicate fetches and serves stale data during revalidation', async () => {
    const key = queryKeys.properties.detail('stale-while-revalidate');
    let resolveFetch!: (value: unknown) => void;
    const fetchPromise = new Promise((resolve) => {
      resolveFetch = resolve;
    });
    const queryFn = vi.fn(() => fetchPromise);

    queryClient.setQueryData(key, { id: 'cached', title: 'Cached title' });
    queryClient.setQueryDefaults(key, { staleTime: 0 });

    const first = queryClient.fetchQuery({ queryKey: key, queryFn });
    const duplicate = queryClient.fetchQuery({ queryKey: key, queryFn });

    expect(queryFn).toHaveBeenCalledTimes(1);
    expect(queryClient.getQueryData(key)).toEqual({
      id: 'cached',
      title: 'Cached title',
    });

    resolveFetch({ id: 'cached', title: 'Fresh title' });
    await Promise.all([first, duplicate]);

    expect(queryClient.getQueryData(key)).toEqual({
      id: 'cached',
      title: 'Fresh title',
    });
  });
});
