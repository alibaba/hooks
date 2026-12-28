import { act, cleanup, renderHook } from '@testing-library/react';
import { useLayoutEffect } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import useRequest, { CancelledError, clearCache } from '../index';

describe('throttled requests with changing cache keys', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    cleanup();
    clearCache();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  test.each(['run', 'runAsync'] as const)(
    'does not publish queued %s parameters under a new cache key',
    async (method) => {
      const service = vi.fn(async (value: string) => value);
      const options = { manual: true, cacheTime: -1 };
      const renderReader = () =>
        renderHook(() => useRequest(service, { ...options, cacheKey: 'B' }));
      const subscriber = renderReader();
      act(() => subscriber.result.current.mutate('cached B'));
      const { result, rerender } = renderHook(
        (cacheKey) =>
          useRequest(service, {
            ...options,
            cacheKey,
            throttleLeading: false,
            throttleWait: 100,
            retryCount: 1,
            retryInterval: 20,
          }),
        { initialProps: 'A' },
      );
      const log = vi.spyOn(console, 'error');
      const pending = result.current[method]('A');
      rerender('B');
      expect(vi.getTimerCount()).toBe(0);
      if (method === 'runAsync') {
        await expect(pending).rejects.toBeInstanceOf(CancelledError);
      }
      await act(async () => {
        await vi.advanceTimersByTimeAsync(200);
      });
      expect(service).not.toHaveBeenCalled();
      expect(result.current.data).toBe('cached B');
      expect(subscriber.result.current.data).toBe('cached B');
      expect(renderReader().result.current.data).toBe('cached B');
      expect(log).not.toHaveBeenCalled();
    },
  );

  test('keeps the new call queued earlier in the same commit', async () => {
    const service = vi.fn(async (value: string) => value);
    const { result, rerender } = renderHook(
      (cacheKey) => {
        useLayoutEffect(() => {
          if (cacheKey === 'B') {
            result.current.run('B');
          }
        }, [cacheKey]);
        return useRequest(service, {
          manual: true,
          cacheKey,
          throttleWait: 100,
          throttleLeading: false,
        });
      },
      { initialProps: 'A' },
    );
    const pending = result.current.runAsync('A');
    rerender('B');
    await expect(pending).rejects.toBeInstanceOf(CancelledError);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(100);
    });
    expect(service).toHaveBeenCalledExactlyOnceWith('B');
    expect(result.current.data).toBe('B');
  });

  test.each(['B', undefined])(
    'clears initial loading when switching to %s and back',
    async (nextKey) => {
      const service = vi.fn(async () => 'A');
      const { result, rerender } = renderHook(
        (cacheKey?: string) =>
          useRequest(service, { cacheKey, throttleWait: 100, throttleLeading: false }),
        { initialProps: 'A' },
      );
      rerender(nextKey);
      rerender('A');
      await act(async () => {
        await vi.advanceTimersByTimeAsync(100);
      });
      expect(service).not.toHaveBeenCalled();
      expect(result.current.loading).toBe(false);
    },
  );

  test('gives the new key its own retry after cancelling a queued retry', async () => {
    const service = vi.fn((value: string) => Promise.reject(new Error(value)));
    const { result, rerender } = renderHook(
      (cacheKey) =>
        useRequest(service, {
          manual: true,
          cacheKey,
          throttleWait: 100,
          retryCount: 1,
          retryInterval: 30,
          onError: vi.fn(),
        }),
      { initialProps: 'A' },
    );
    await act(async () => {
      result.current.run('A');
      await vi.advanceTimersByTimeAsync(40);
    });
    rerender('B');
    await act(async () => {
      result.current.run('B');
      await vi.advanceTimersByTimeAsync(200);
    });
    expect(service.mock.calls).toEqual([['A'], ['B'], ['B']]);
  });
});
