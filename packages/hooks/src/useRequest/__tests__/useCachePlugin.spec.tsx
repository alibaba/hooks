import { useLayoutEffect, useRef, useState } from 'react';
import { describe, expect, test, vi } from 'vitest';
import { request } from '../../utils/testingHelpers';
import { act, render, renderHook } from '../../utils/tests';
import useRequest, { clearCache } from '../index';

describe('useCachePlugin', () => {
  vi.useFakeTimers();

  const setup = (
    service: Parameters<typeof useRequest>[0],
    options: Parameters<typeof useRequest>[1],
  ) => renderHook(() => useRequest(service, options));

  const testCacheKey = async (options: any) => {
    const hook = setup(request, options);
    expect(hook.result.current.loading).toBe(true);
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    expect(hook.result.current.loading).toBe(false);
    expect(hook.result.current.data).toBe('success');
    hook.unmount();
  };

  test('useRequest cacheKey should work', async () => {
    await testCacheKey({
      cacheKey: 'testCacheKey',
    });

    vi.advanceTimersByTime(100);

    const hook2 = setup(request, {
      cacheKey: 'testCacheKey',
    });
    expect(hook2.result.current.loading).toBe(true);
    expect(hook2.result.current.data).toBe('success');
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    expect(hook2.result.current.loading).toBe(false);
  });

  test.each([false, true])(
    'a pending request should not overwrite a different cacheKey (strict: %s)',
    async (reactStrictMode) => {
      const keyA = `project-a-${reactStrictMode}`;
      const keyB = `project-b-${reactStrictMode}`;
      const options = { manual: true, staleTime: -1 };
      const peer = renderHook(() => useRequest(request, { ...options, cacheKey: keyB }), {
        reactStrictMode,
      });
      act(() => peer.result.current.mutate('project B'));

      const onSuccess = vi.fn();
      const hook = renderHook(
        (cacheKey: string) => useRequest(request, { ...options, cacheKey, onSuccess }),
        { initialProps: keyA, reactStrictMode },
      );
      act(() => hook.result.current.run(1));
      hook.rerender(keyB);
      expect(hook.result.current.data).toBe('project B');
      await act(async () => {
        vi.advanceTimersByTime(1000);
      });

      expect(onSuccess).toHaveBeenCalledWith('success', [1]);
      expect(hook.result.current.loading).toBe(false);
      expect(hook.result.current.data).toBe('project B');
      expect(peer.result.current.data).toBe('project B');
      await act(async () => {
        await expect(hook.result.current.runAsync(2)).resolves.toBe('project B');
      });
      hook.unmount();
      peer.unmount();
      clearCache([keyA, keyB]);
    },
  );

  test('a request started without caching should stay uncached when the key is restored', async () => {
    const setCache = vi.fn();
    const hook = renderHook(
      (cacheKey?: string) =>
        useRequest(request, { manual: true, cacheKey, setCache, getCache: () => undefined }),
      { initialProps: 'project' },
    );
    act(() => hook.result.current.run(1));
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    expect(setCache).toHaveBeenCalledTimes(1);

    hook.rerender(undefined);
    act(() => hook.result.current.run(1));
    hook.rerender('project');
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    expect(setCache).toHaveBeenCalledTimes(1);
    hook.unmount();
  });

  test.each(['another-key', undefined])(
    'does not revive an earlier cache write after switching to %s and back',
    async (otherKey) => {
      const setCache = vi.fn();
      const hook = renderHook(
        (cacheKey?: string) =>
          useRequest(request, { manual: true, cacheKey, setCache, getCache: () => undefined }),
        { initialProps: 'original-key' },
      );
      act(() => hook.result.current.run(1));
      hook.rerender(otherKey);
      hook.rerender('original-key');
      await act(async () => {
        vi.advanceTimersByTime(1000);
      });
      expect(hook.result.current.loading).toBe(false);
      expect(setCache).not.toHaveBeenCalled();
      hook.unmount();
    },
  );

  test('distinguishes identical arguments when onSuccess starts another request', async () => {
    const setCache = vi.fn();
    const onSuccess = vi.fn();
    const hook = renderHook(() =>
      useRequest(request, {
        manual: true,
        cacheKey: 'same-arguments',
        onSuccess,
        setCache,
        getCache: () => undefined,
      }),
    );
    onSuccess.mockImplementationOnce(() => hook.result.current.run(1));
    act(() => hook.result.current.run(1));
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    expect(onSuccess).toHaveBeenCalledTimes(1);
    expect(setCache).not.toHaveBeenCalled();
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    expect(onSuccess).toHaveBeenCalledTimes(2);
    expect(setCache).toHaveBeenCalledTimes(1);
    expect(setCache).toHaveBeenCalledWith({
      data: 'success',
      params: [1],
      time: expect.any(Number),
    });

    act(() => hook.result.current.run(1));
    hook.unmount();
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    expect(setCache).toHaveBeenCalledTimes(1);
  });

  test('can publish a mutation before subscribing without superseding a pending write', async () => {
    const cacheKey = 'early-mutation';
    const hook = renderHook(() => {
      useLayoutEffect(() => {
        if (result.data === undefined) {
          result.run(1);
          result.mutate('optimistic');
        }
      });
      const result = useRequest(request, { cacheKey, manual: true });
      return result;
    });
    const peer = setup(request, { cacheKey, manual: true });
    expect(peer.result.current.data).toBe('optimistic');
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    expect(peer.result.current.data).toBe('success');
    hook.unmount();
    peer.unmount();
    clearCache(cacheKey);
  });

  test('useRequest staleTime should work', async () => {
    await testCacheKey({
      cacheKey: 'testStaleTime',
      staleTime: 3000,
    });

    vi.advanceTimersByTime(1000);

    const hook2 = setup(request, {
      cacheKey: 'testStaleTime',
      staleTime: 3000,
    });
    expect(hook2.result.current.loading).toBe(false);
    expect(hook2.result.current.data).toBe('success');
    hook2.unmount();

    vi.advanceTimersByTime(3001);

    const hook3 = setup(request, {
      cacheKey: 'testStaleTime',
      staleTime: 3000,
    });
    expect(hook3.result.current.loading).toBe(true);
    expect(hook3.result.current.data).toBe('success');

    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    expect(hook3.result.current.loading).toBe(false);
  });

  test('useRequest default staleTime should never treat cached data as fresh', async () => {
    const service = vi.fn(request);
    const cacheKey = 'testDefaultStaleTime';
    const hook = setup(service, { cacheKey, manual: true });

    await act(async () => {
      hook.result.current.run(1);
      vi.advanceTimersByTime(1000);
    });
    expect(service).toHaveBeenCalledTimes(1);

    // The cache entry was written at this exact millisecond: it must still be stale.
    act(() => {
      hook.result.current.mutate('local');
      hook.result.current.refresh();
    });
    expect(service).toHaveBeenCalledTimes(2);
    expect(hook.result.current.data).toBe('local');
    expect(hook.result.current.loading).toBe(true);

    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    expect(hook.result.current.data).toBe('success');
    expect(hook.result.current.loading).toBe(false);
    hook.unmount();
    clearCache(cacheKey);
  });

  test.each([
    { staleTime: 0, elapsed: 0, loading: true },
    { staleTime: 3000, elapsed: 3000, loading: false },
    { staleTime: 3000, elapsed: 3001, loading: true },
    { staleTime: -1, elapsed: 3001, loading: false },
  ])(
    'useRequest should respect staleTime $staleTime on remount after $elapsed ms',
    async ({ staleTime, elapsed, loading }) => {
      const cacheKey = `testRemount-${staleTime}-${elapsed}`;
      const first = setup(request, { cacheKey, manual: true });
      act(() => first.result.current.mutate('local'));
      first.unmount();
      vi.advanceTimersByTime(elapsed);

      const service = vi.fn(request);
      const hook = renderHook(() => {
        const result = useRequest(service, { cacheKey, staleTime });
        // The mount effect can change loading before renderHook returns.
        const initial = useRef(result).current;
        return { initial, data: result.data, loading: result.loading };
      });
      expect(hook.result.current.initial).toMatchObject({ data: 'local', loading });
      expect(hook.result.current).toMatchObject({ data: 'local', loading });
      if (loading) {
        expect(service).toHaveBeenCalled();
      } else {
        expect(service).not.toHaveBeenCalled();
      }

      await act(async () => {
        vi.advanceTimersByTime(1000);
      });
      expect(hook.result.current.data).toBe(loading ? 'success' : 'local');
      expect(hook.result.current.loading).toBe(false);
      hook.unmount();
      clearCache(cacheKey);
    },
  );

  test('useRequest should keep cached data fresh through a positive staleTime', async () => {
    const service = vi.fn(request);
    const cacheKey = 'testStaleTimeExpire';
    const hook = setup(service, { cacheKey, staleTime: 3000, manual: true });

    await act(async () => {
      hook.result.current.run(1);
      vi.advanceTimersByTime(1000);
    });
    expect(service).toHaveBeenCalledTimes(1);

    act(() => {
      vi.advanceTimersByTime(3000);
      hook.result.current.refresh();
    });
    expect(service).toHaveBeenCalledTimes(1);
    expect(hook.result.current.loading).toBe(false);

    act(() => {
      vi.advanceTimersByTime(1);
      hook.result.current.refresh();
    });
    expect(service).toHaveBeenCalledTimes(2);
    expect(hook.result.current.loading).toBe(true);

    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    expect(hook.result.current.data).toBe('success');
    expect(hook.result.current.loading).toBe(false);
    hook.unmount();
    clearCache(cacheKey);
  });

  test('useRequest cacheTime should work', async () => {
    await testCacheKey({
      cacheKey: 'testCacheTime',
      cacheTime: 5000,
    });

    vi.advanceTimersByTime(1000);

    const hook2 = setup(request, {
      cacheKey: 'testCacheTime',
      cacheTime: 5000,
    });
    expect(hook2.result.current.loading).toBe(true);
    expect(hook2.result.current.data).toBe('success');
    hook2.unmount();

    vi.advanceTimersByTime(5001);

    const hook3 = setup(request, {
      cacheKey: 'testCacheTime',
      cacheTime: 5000,
    });
    expect(hook3.result.current.loading).toBe(true);
    expect(hook3.result.current.data).toBeUndefined();

    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    expect(hook3.result.current.loading).toBe(false);
    expect(hook3.result.current.data).toBe('success');
  });

  test('clearCache should work', async () => {
    await testCacheKey('testClearCache');

    clearCache('testClearCache');
    const hook2 = setup(request, {
      cacheKey: 'testClearCache',
    });
    expect(hook2.result.current.loading).toBe(true);
    expect(hook2.result.current.data).toBeUndefined();
  });

  test('clearCache/setCache should work', async () => {
    const cacheKey = 'testClearCacheSetCache';
    const options = {
      cacheKey,
      cacheTime: 3000,
    };

    await testCacheKey(options);

    clearCache(cacheKey);

    const hook2 = setup(request, options);
    expect(hook2.result.current.loading).toBe(true);
    expect(hook2.result.current.data).toBeUndefined();

    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    expect(hook2.result.current.loading).toBe(false);
    expect(hook2.result.current.data).toBe('success');
    hook2.unmount();

    vi.advanceTimersByTime(2000);

    const hook3 = setup(request, options);
    expect(hook3.result.current.loading).toBe(true);
    expect(hook3.result.current.data).toBe('success');
    hook3.unmount();
  });

  test('setCache/getCache should work', async () => {
    const cacheKey = `setCacheKey`;
    await testCacheKey({
      cacheKey,
      setCache: (data: JSON) => localStorage.setItem(cacheKey, JSON.stringify(data)),
      getCache: () => JSON.parse(localStorage.getItem(cacheKey) || '{}'),
    });

    vi.advanceTimersByTime(1000);
    const hook2 = setup(request, {
      cacheKey,
      setCache: (data) => localStorage.setItem(cacheKey, JSON.stringify(data)),
      getCache: () => JSON.parse(localStorage.getItem(cacheKey) || '{}'),
    });
    expect(hook2.result.current.loading).toBe(true);
    expect(hook2.result.current.data).toBe('success');

    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    expect(hook2.result.current.loading).toBe(false);
  });

  test('cache should work when change data immediately', async () => {
    const { result } = setup(request, {
      cacheKey: 'mutateCacheKey',
    });
    act(() => {
      result.current.mutate(1);
    });
    expect(result.current.data).toBe(1);
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    expect(result.current.loading).toBe(false);
    expect(result.current.data).toBe('success');
  });

  //github.com/alibaba/hooks/issues/1859
  test('error should reset with activeKey', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    let res = {} as any;
    const TestComponent = () => {
      const [key, setKey] = useState<number>(1);
      const { data, error } = useRequest(() => request(key), {
        refreshDeps: [key],
        cacheKey: String(key),
        staleTime: 300000,
      });
      res = {
        data,
        error,
        setKey,
      };
      return null;
    };

    render(<TestComponent />);

    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    expect(res.error).toBeUndefined();

    act(() => res.setKey(0));
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });

    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    expect(errSpy).toHaveBeenCalled();
    expect(res.error).not.toBeUndefined();

    act(() => res.setKey(1));
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    expect(res.error).toBeUndefined();

    errSpy.mockRestore();
  });
});
