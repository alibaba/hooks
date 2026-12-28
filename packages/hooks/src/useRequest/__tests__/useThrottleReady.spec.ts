import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import useRequest, { CancelledError } from '../index';

describe('throttled requests with ready', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  test('does not queue calls made while ready is false', async () => {
    const service = vi.fn(async () => 'result');
    const hook = renderHook(
      ({ ready }) =>
        useRequest(service, { manual: true, ready, throttleWait: 100, throttleLeading: false }),
      { initialProps: { ready: false } },
    );
    hook.result.current.run();
    const promise = hook.result.current.runAsync();
    expect(vi.getTimerCount()).toBe(0);

    hook.rerender({ ready: true });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(100);
    });

    expect(service).not.toHaveBeenCalled();
    await expect(promise).resolves.toBeUndefined();
  });

  test('cancels a queued call when ready becomes false', async () => {
    const service = vi.fn((value: string) => Promise.resolve(value));
    const hook = renderHook(
      ({ ready }) =>
        useRequest(service, { manual: true, ready, throttleWait: 100, throttleLeading: false }),
      { initialProps: { ready: true } },
    );
    const outcome = hook.result.current.runAsync('stale');

    hook.rerender({ ready: false });
    expect(vi.getTimerCount()).toBe(0);
    await expect(outcome).rejects.toBeInstanceOf(CancelledError);
    hook.rerender({ ready: true });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(100);
    });

    expect(service).not.toHaveBeenCalled();

    await act(async () => {
      const promise = hook.result.current.runAsync('current');
      await vi.advanceTimersByTimeAsync(100);
      await expect(promise).resolves.toBe('current');
    });
    expect(service).toHaveBeenCalledExactlyOnceWith('current');
  });

  test('drops a trailing run without cancelling an in-flight runAsync', async () => {
    const service = vi.fn(
      (value: string) => new Promise<string>((resolve) => setTimeout(() => resolve(value), 150)),
    );
    const log = vi.spyOn(console, 'error');
    const onError = vi.fn();
    const { result, rerender } = renderHook(
      (ready) => useRequest(service, { manual: true, ready, throttleWait: 100, onError }),
      { initialProps: true },
    );

    let active: Promise<string>;
    act(() => {
      active = result.current.runAsync('active');
      result.current.run('stale');
    });
    rerender(false);
    await expect(result.current.runAsync('blocked')).resolves.toBeUndefined();
    expect(result.current.loading).toBe(true);
    rerender(true);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(150);
      await expect(active).resolves.toBe('active');
    });

    expect(service).toHaveBeenCalledExactlyOnceWith('active');
    expect(result.current.data).toBe('active');
    expect(result.current.loading).toBe(false);
    expect(onError).not.toHaveBeenCalled();
    expect(log).not.toHaveBeenCalled();
  });

  test('restarts the automatic trailing window with the new defaultParams', async () => {
    const service = vi.fn(async (value: string) => value);
    const { result, rerender } = renderHook(
      (value) =>
        useRequest(service, {
          ready: !!value,
          defaultParams: [value],
          throttleWait: 100,
          throttleLeading: false,
        }),
      { initialProps: 'stale' },
    );

    act(() => {
      vi.advanceTimersByTime(50);
    });
    rerender('');
    expect(result.current.loading).toBe(false);
    rerender('current');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(50);
    });
    expect(service).not.toHaveBeenCalled();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(50);
    });
    expect(service).toHaveBeenCalledExactlyOnceWith('current');
    expect(result.current.data).toBe('current');
  });

  test('gives a fresh request its own retry after a queued retry is cancelled', async () => {
    const service = vi.fn((value: string) => Promise.reject(new Error(value)));
    const { result, rerender } = renderHook(
      (ready) =>
        useRequest(service, {
          manual: true,
          ready,
          throttleWait: 100,
          retryCount: 1,
          retryInterval: 30,
          onError: vi.fn(),
        }),
      { initialProps: true },
    );

    await act(async () => {
      result.current.run('old');
      await vi.advanceTimersByTimeAsync(40);
    });
    rerender(false);
    rerender(true);
    await act(async () => {
      result.current.run('new');
      await vi.advanceTimersByTimeAsync(200);
    });
    expect(service.mock.calls).toEqual([['old'], ['new'], ['new']]);
  });

  test('settles a queued runAsync on unmount and silently drops a superseded run', async () => {
    const log = vi.spyOn(console, 'error');
    const service = vi.fn(async (value: string) => value);
    const { result, unmount } = renderHook(() =>
      useRequest(service, { manual: true, throttleWait: 100, throttleLeading: false }),
    );
    result.current.run('first');
    const pending = result.current.runAsync('second');
    unmount();
    await expect(pending).rejects.toBeInstanceOf(CancelledError);
    expect(vi.getTimerCount()).toBe(0);
    expect(service).not.toHaveBeenCalled();
    expect(log).not.toHaveBeenCalled();
  });
});
