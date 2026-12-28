import { describe, expect, test, vi } from 'vitest';
import { act, renderHook } from '../../utils/tests';
import useRequest, { CancelledError, clearCache } from '../index';
import { getCachePromise } from '../src/utils/cachePromise';

function deferred() {
  let resolve!: (value: string) => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise<string>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('useRequest overlapping cached promises', () => {
  test.each([
    { outcome: 'success', expected: 'new' },
    { outcome: 'failure', expected: 'old' },
    { outcome: 'success then mutate', expected: 'edited' },
  ])(
    'only supersedes an older shared write after a newer publication ($outcome)',
    async ({ outcome, expected }) => {
      const previous = deferred();
      const latest = deferred();
      const service = vi
        .fn<() => Promise<string>>()
        .mockReturnValueOnce(previous.promise)
        .mockReturnValueOnce(latest.promise);
      const options = { manual: true, cacheKey: `shared-response-${outcome}`, cacheTime: -1 };
      const hook = renderHook(() => ({
        owner: useRequest(service, options),
        follower: useRequest(service, options),
        reader: useRequest(service, { ...options, staleTime: -1 }),
      }));
      const { owner, follower, reader } = hook.result.current;

      await act(async () => {
        const superseded = owner.runAsync().catch((error: unknown) => error);
        const shared = follower.runAsync();
        const current = owner.runAsync();
        expect(service).toHaveBeenCalledTimes(2);
        if (outcome === 'failure') {
          latest.reject(new Error('failed'));
          await expect(current).rejects.toThrow('failed');
        } else {
          latest.resolve('new');
          await expect(current).resolves.toBe('new');
          if (outcome === 'success then mutate') {
            follower.mutate('edited');
          }
        }
        previous.resolve('old');
        await expect(superseded).resolves.toBeInstanceOf(CancelledError);
        await expect(shared).resolves.toBe('old');
      });

      expect(hook.result.current.owner.data).toBe(expected);
      expect(hook.result.current.follower.data).toBe(expected);
      expect(hook.result.current.reader.data).toBe(expected);
      await act(async () => {
        await expect(reader.runAsync()).resolves.toBe(expected);
      });
      expect(service).toHaveBeenCalledTimes(2);
      hook.unmount();
      clearCache(options.cacheKey);
    },
  );

  test.each(['resolve', 'reject'] as const)(
    'keeps sharing the current request when a superseded request %ss',
    async (outcome) => {
      const previous = deferred();
      const current = deferred();
      const cacheKey = `overlapping-promises-${outcome}`;
      const service = vi
        .fn()
        .mockReturnValueOnce(previous.promise)
        .mockReturnValueOnce(current.promise)
        .mockResolvedValue('duplicate request');
      const options = { manual: true, cacheKey, cacheTime: 0 };
      const hook = renderHook(() => ({
        first: useRequest(service, options),
        second: useRequest(service, options),
      }));
      let superseded!: Promise<unknown>;
      let pending!: Promise<string>;
      act(() => {
        superseded = hook.result.current.first.runAsync().catch((error) => error);
        pending = hook.result.current.first.runAsync();
      });
      await act(async () => {
        if (outcome === 'resolve') {
          previous.resolve('old result');
        } else {
          previous.reject(new Error('old failure'));
        }
        expect(await superseded).toBeInstanceOf(CancelledError);
      });

      let shared!: Promise<string>;
      act(() => {
        shared = hook.result.current.second.runAsync();
      });
      const callCount = service.mock.calls.length;
      await act(async () => {
        current.resolve('latest result');
        await pending;
        await shared;
      });

      expect(callCount).toBe(2);
      expect(hook.result.current.first.data).toBe('latest result');
      expect(hook.result.current.second.data).toBe('latest result');
      expect(getCachePromise(cacheKey)).toBeUndefined();
      hook.unmount();
    },
  );

  test('lets another hook retry the same key from onError', async () => {
    const error = new Error('request failed');
    const service = vi.fn(async () => 'recovered').mockRejectedValueOnce(error);
    const options = { manual: true, cacheKey: 'retry-from-onError', cacheTime: 0 };
    const retry = renderHook(() => useRequest(service, options));
    let retried: Promise<string> | undefined;
    const first = renderHook(() =>
      useRequest(service, {
        ...options,
        onError: () => {
          retried = retry.result.current.runAsync();
        },
      }),
    );

    await act(async () => {
      await expect(first.result.current.runAsync()).rejects.toBe(error);
      await expect(retried).resolves.toBe('recovered');
    });

    expect(service).toHaveBeenCalledTimes(2);
    expect(getCachePromise(options.cacheKey)).toBeUndefined();
    first.unmount();
    retry.unmount();
  });
});
