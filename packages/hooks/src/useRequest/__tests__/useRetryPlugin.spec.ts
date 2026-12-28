import { act, type RenderHookResult, renderHook } from '@testing-library/react';
import { describe, expect, test, vi } from 'vitest';
import { request } from '../../utils/testingHelpers';
import useRequest from '../index';

describe('useRetryPlugin', () => {
  vi.useFakeTimers();

  const setUp = <TData = string, TParams extends any[] = any[]>(
    service: (...args: TParams) => Promise<TData>,
    options?: Parameters<typeof useRequest<TData, TParams>>[1],
  ) => renderHook((o) => useRequest<TData, TParams>(service, o || options));

  let hook: RenderHookResult<any, any>;
  let hook2: RenderHookResult<any, any>;

  test.each(['before', 'after'])(
    'does not retry old params when cacheKey changes %s the rejection',
    async (when) => {
      const error = new Error('offline');
      const service = vi.fn(async (id: string) => id).mockRejectedValueOnce(error);
      const setCache = vi.fn();
      const { result, rerender, unmount } = renderHook(
        (cacheKey: string) =>
          useRequest(service, {
            manual: true,
            retryCount: 1,
            retryInterval: 50,
            cacheKey,
            setCache,
          }),
        { initialProps: 'first' },
      );

      try {
        let request: Promise<string>;
        act(() => {
          request = result.current.runAsync('first');
        });
        if (when === 'before') rerender('second');
        await act(async () => {
          await expect(request).rejects.toBe(error);
        });
        if (when === 'after') rerender('second');
        await act(() => vi.advanceTimersByTimeAsync(50));
        expect(setCache).not.toHaveBeenCalled();
        expect(service.mock.calls).toEqual([['first']]);

        service.mockRejectedValueOnce(error);
        await act(async () => {
          await expect(result.current.runAsync('second')).rejects.toBe(error);
          await vi.advanceTimersByTimeAsync(50);
        });
        expect(service.mock.calls).toEqual([['first'], ['second'], ['second']]);
        expect(result.current.data).toBe('second');
      } finally {
        unmount();
      }
    },
  );

  test.each([0, 1, -1])(
    'cancel in onError stops retries for a terminal error (retryCount: %s)',
    async (retryCount) => {
      const error = new Error('subscription expired');
      const service = vi.fn(() => Promise.reject(error));
      const onFinally = vi.fn();
      const plugin = { onCancel: vi.fn(), onError: vi.fn(), onFinally: vi.fn() };
      const { result, unmount } = renderHook(() =>
        useRequest(
          service,
          {
            manual: true,
            retryCount,
            retryInterval: 50,
            loadingDelay: 20,
            onError: () => result.current.cancel(),
            onFinally,
          },
          [() => plugin],
        ),
      );
      try {
        // Ignore StrictMode's initial effect cleanup.
        plugin.onCancel.mockClear();
        await act(async () => {
          await expect(result.current.runAsync()).rejects.toBe(error);
          expect(vi.getTimerCount()).toBe(0);
          await vi.advanceTimersByTimeAsync(200);
        });
        expect(service).toHaveBeenCalledTimes(1);
        expect(onFinally).toHaveBeenCalledExactlyOnceWith([], undefined, error);
        expect(plugin.onCancel).toHaveBeenCalledTimes(1);
        expect(plugin.onError).not.toHaveBeenCalled();
        expect(plugin.onFinally).not.toHaveBeenCalled();
        expect(result.current.loading).toBe(false);
        expect(result.current.error).toBe(error);
      } finally {
        unmount();
      }
    },
  );

  test('a retry from the failed run cannot restart a replacement started in onError', async () => {
    let finishRecovery!: (value: string) => void;
    const recovery = new Promise<string>((resolve) => {
      finishRecovery = resolve;
    });
    const service = vi.fn((key: string) =>
      key === 'primary' ? Promise.reject(new Error('unavailable')) : recovery,
    );
    const { result, unmount } = setUp(service, {
      manual: true,
      retryCount: 1,
      retryInterval: 50,
      loadingDelay: 20,
      onError: () => result.current.run('fallback'),
    });
    try {
      act(() => result.current.run('primary'));
      await act(async () => {
        await vi.advanceTimersByTimeAsync(100);
      });
      expect(service.mock.calls).toEqual([['primary'], ['fallback']]);
      expect(result.current.loading).toBe(true);
      await act(async () => finishRecovery('available'));
      expect(result.current.data).toBe('available');
      expect(result.current.loading).toBe(false);
    } finally {
      unmount();
    }
  });

  test.each([{ throttleWait: 100 }, { debounceWait: 100 }])(
    'keeps a replacement queued by onError ahead of stale retries with %o',
    async (options) => {
      const failure = new Error('unavailable');
      const service = vi.fn(async (key: string) => key).mockRejectedValueOnce(failure);
      const onFinally = vi.fn();
      const { result, unmount } = setUp(service, {
        ...options,
        manual: true,
        retryCount: 1,
        retryInterval: 50,
        loadingDelay: 20,
        onError: () => result.current.run('fallback'),
        onFinally,
      });

      try {
        await act(async () => {
          const primary = result.current.runAsync('primary');
          const rejected = expect(primary).rejects.toBe(failure);
          await vi.advanceTimersByTimeAsync(300);
          await rejected;
        });
        expect(service.mock.calls).toEqual([['primary'], ['fallback']]);
        expect(onFinally.mock.calls).toEqual([
          [['primary'], undefined, failure],
          [['fallback'], 'fallback', undefined],
        ]);
        expect(result.current.data).toBe('fallback');
        expect(result.current.loading).toBe(false);
      } finally {
        unmount();
      }
    },
  );

  test.each(['onSuccess', 'onFinally'] as const)(
    'does not retry a successful request when %s throws',
    async (callback) => {
      const service = vi.fn(async () => 'saved');
      const error = new Error('callback error');
      const onError = vi.fn();
      const setCache = vi.fn();
      const callbacks = { onSuccess: vi.fn(), onFinally: vi.fn() };
      callbacks[callback].mockImplementation(() => {
        throw error;
      });
      const { result, unmount } = setUp(service, {
        manual: true,
        retryCount: 1,
        retryInterval: 100,
        loadingDelay: 50,
        cacheKey: callback,
        setCache,
        onError,
        ...callbacks,
      });

      try {
        await act(async () => {
          await expect(result.current.runAsync()).rejects.toBe(error);
          await vi.advanceTimersByTimeAsync(100);
        });
        expect(service).toHaveBeenCalledTimes(1);
        expect(callbacks.onSuccess).toHaveBeenCalledTimes(1);
        expect(callbacks.onFinally).toHaveBeenCalledTimes(1);
        expect(callbacks.onFinally).toHaveBeenCalledWith([], 'saved', undefined);
        expect(onError).not.toHaveBeenCalled();
        expect(setCache).toHaveBeenCalledExactlyOnceWith(
          expect.objectContaining({ data: 'saved', params: [] }),
        );
        expect(result.current.data).toBe('saved');
        expect(result.current.error).toBeUndefined();
        expect(result.current.loading).toBe(false);
      } finally {
        unmount();
      }
    },
  );

  test('useRetryPlugin should work', async () => {
    let errorCallback: any;
    act(() => {
      errorCallback = vi.fn();
      hook = setUp(() => request(0), {
        retryCount: 3,
        onError: errorCallback,
      });
    });
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(errorCallback).toHaveBeenCalledTimes(0);

    // 第一次执行失败 (1000ms)
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    expect(errorCallback).toHaveBeenCalledTimes(1);

    // 第一次重试失败 (等待 2000ms 后重试 + 1000ms 执行)
    await act(async () => {
      vi.advanceTimersByTime(3000);
    });
    expect(errorCallback).toHaveBeenCalledTimes(2);

    // 第二次重试失败 (等待 4000ms 后重试 + 1000ms 执行)
    await act(async () => {
      vi.advanceTimersByTime(5000);
    });
    expect(errorCallback).toHaveBeenCalledTimes(3);

    // 第三次重试失败 (等待 8000ms 后重试 + 1000ms 执行)
    await act(async () => {
      vi.advanceTimersByTime(9000);
    });
    expect(errorCallback).toHaveBeenCalledTimes(4);

    // 达到重试次数限制，不再重试
    act(() => {
      vi.advanceTimersByTime(10000);
    });
    expect(errorCallback).toHaveBeenCalledTimes(4);
    hook.unmount();

    // cancel should work
    act(() => {
      errorCallback = vi.fn();
      hook2 = setUp(() => request(0), {
        retryCount: 3,
        onError: errorCallback,
      });
    });
    expect(errorCallback).toHaveBeenCalledTimes(0);

    // 第一次执行失败
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    expect(errorCallback).toHaveBeenCalledTimes(1);

    // 第一次重试失败
    await act(async () => {
      vi.advanceTimersByTime(3000);
    });
    expect(errorCallback).toHaveBeenCalledTimes(2);

    // 取消重试
    act(() => {
      hook2.result.current.cancel();
    });
    act(() => {
      vi.advanceTimersByTime(10000);
    });
    expect(errorCallback).toHaveBeenCalledTimes(2);
    hook2.unmount();
  });

  test('clears a pending retry when retryCount is disabled', async () => {
    const service = vi.fn(async () => {
      throw new Error('failed');
    });
    const hook = renderHook(
      ({ retryCount }) =>
        useRequest(service, {
          manual: true,
          retryCount,
          retryInterval: 100,
          onError: () => {},
        }),
      { initialProps: { retryCount: 2 } },
    );

    await act(async () => {
      await hook.result.current.runAsync().catch(() => {});
    });
    hook.rerender({ retryCount: 0 });
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });

    expect(service).toHaveBeenCalledTimes(1);
    hook.unmount();
  });
});
