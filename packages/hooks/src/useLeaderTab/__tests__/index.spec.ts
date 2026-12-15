import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import useLeaderTab from '../index';

interface Waiter {
  name: string;
  callback: (lock: Lock | null) => unknown;
  resolve: (value: unknown) => void;
  reject: (reason: unknown) => void;
  aborted: boolean;
  granted: boolean;
}

interface RequestRecord {
  name: string;
  mode?: string;
  signal?: AbortSignal;
}

class FakeLockManager {
  requests: RequestRecord[] = [];
  private holders = new Map<string, Waiter>();
  private queues = new Map<string, Waiter[]>();

  request<T>(name: string, optionsOrCallback: unknown, maybeCallback?: unknown): Promise<T> {
    const options = (typeof optionsOrCallback === 'function' ? {} : optionsOrCallback || {}) as {
      mode?: string;
      signal?: AbortSignal;
    };
    const callback = (
      typeof optionsOrCallback === 'function' ? optionsOrCallback : maybeCallback
    ) as (lock: Lock | null) => T | PromiseLike<T>;
    this.requests.push({ name, mode: options.mode, signal: options.signal });

    return new Promise<T>((resolve, reject) => {
      const aborted = new Error('Aborted');
      aborted.name = 'AbortError';
      if (options.signal?.aborted) {
        reject(aborted);
        return;
      }
      const waiter: Waiter = {
        name,
        callback,
        resolve: resolve as (value: unknown) => void,
        reject,
        aborted: false,
        granted: false,
      };
      options.signal?.addEventListener('abort', () => {
        if (waiter.granted) {
          return;
        }
        waiter.aborted = true;
        reject(aborted);
        this.pump(name);
      });
      const queue = this.queues.get(name) ?? [];
      queue.push(waiter);
      this.queues.set(name, queue);
      this.pump(name);
    });
  }

  isHeld(name: string) {
    return this.holders.has(name);
  }

  private pump(name: string) {
    if (this.holders.has(name)) {
      return;
    }
    const queue = this.queues.get(name);
    while (queue && queue.length > 0) {
      const waiter = queue.shift() as Waiter;
      if (waiter.aborted) {
        continue;
      }
      waiter.granted = true;
      this.holders.set(name, waiter);
      let result: unknown;
      try {
        result = waiter.callback(null);
      } catch (error) {
        this.holders.delete(name);
        waiter.reject(error);
        continue;
      }
      Promise.resolve(result).then(
        (value) => {
          if (this.holders.get(name) === waiter) {
            this.holders.delete(name);
            waiter.resolve(value);
            this.pump(name);
          }
        },
        (error) => {
          if (this.holders.get(name) === waiter) {
            this.holders.delete(name);
            waiter.reject(error);
            this.pump(name);
          }
        },
      );
      return;
    }
  }
}

let originalLocks: PropertyDescriptor | undefined;

function installLocks(locks: unknown) {
  Object.defineProperty(navigator, 'locks', {
    configurable: true,
    value: locks,
  });
}

beforeEach(() => {
  originalLocks = Object.getOwnPropertyDescriptor(navigator, 'locks');
});

afterEach(() => {
  cleanup();
  if (originalLocks) {
    Object.defineProperty(navigator, 'locks', originalLocks);
  } else {
    Reflect.deleteProperty(navigator, 'locks');
  }
});

describe('useLeaderTab', () => {
  test('elects one leader per name and promotes the next waiter when it releases', async () => {
    const locks = new FakeLockManager();
    installLocks(locks);

    const first = renderHook(() => useLeaderTab('sync'));
    await waitFor(() => expect(first.result.current).toBe(true));

    const second = renderHook(() => useLeaderTab('sync'));
    await act(async () => {
      await Promise.resolve();
    });
    expect(second.result.current).toBe(false);
    expect(locks.requests).toHaveLength(2);
    expect(locks.requests[0].mode).toBe('exclusive');
    expect(locks.requests[0].signal).toBeInstanceOf(AbortSignal);

    first.unmount();
    await waitFor(() => expect(second.result.current).toBe(true));
    second.unmount();
  });

  test('uses independent locks for different names', async () => {
    installLocks(new FakeLockManager());

    const first = renderHook(() => useLeaderTab('alpha'));
    const second = renderHook(() => useLeaderTab('beta'));

    await waitFor(() => expect(first.result.current).toBe(true));
    await waitFor(() => expect(second.result.current).toBe(true));
  });

  test('participates only while enabled and reports leadership changes', async () => {
    const locks = new FakeLockManager();
    installLocks(locks);
    const onBecomeLeader = vi.fn();
    const onLoseLeader = vi.fn();

    const holder = renderHook(({ enabled }) => useLeaderTab('toggle', { enabled }), {
      initialProps: { enabled: true },
    });
    await waitFor(() => expect(holder.result.current).toBe(true));

    const first = renderHook(
      ({ enabled }) => useLeaderTab('toggle', { enabled, onBecomeLeader, onLoseLeader }),
      { initialProps: { enabled: false } },
    );
    expect(first.result.current).toBe(false);
    expect(locks.requests).toHaveLength(1);

    first.rerender({ enabled: true });
    await act(async () => {
      await Promise.resolve();
    });
    expect(first.result.current).toBe(false);

    holder.rerender({ enabled: false });
    await waitFor(() => expect(first.result.current).toBe(true));
    expect(holder.result.current).toBe(false);
    expect(onBecomeLeader).toHaveBeenCalledTimes(1);
    expect(onLoseLeader).not.toHaveBeenCalled();

    first.rerender({ enabled: false });
    await waitFor(() => expect(first.result.current).toBe(false));
    expect(onLoseLeader).toHaveBeenCalledTimes(1);
    expect(locks.isHeld('toggle')).toBe(false);
  });

  test('releases the old lock and acquires the new one when the name changes', async () => {
    const locks = new FakeLockManager();
    installLocks(locks);

    const first = renderHook(({ name }) => useLeaderTab(name), {
      initialProps: { name: 'one' },
    });
    await waitFor(() => expect(first.result.current).toBe(true));

    const waiter = renderHook(({ name }) => useLeaderTab(name), {
      initialProps: { name: 'one' },
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(waiter.result.current).toBe(false);

    first.rerender({ name: 'two' });
    await waitFor(() => expect(first.result.current).toBe(true));
    await waitFor(() => expect(waiter.result.current).toBe(true));
    expect(locks.isHeld('one')).toBe(true);
    expect(locks.isHeld('two')).toBe(true);
  });

  test('reads the latest callbacks without re-requesting the lock', async () => {
    const locks = new FakeLockManager();
    installLocks(locks);
    const onBecomeOne = vi.fn();
    const onBecomeTwo = vi.fn();
    const onLoseOne = vi.fn();
    const onLoseTwo = vi.fn();

    const hook = renderHook(
      ({ onBecomeLeader, onLoseLeader }) =>
        useLeaderTab('latest', { onBecomeLeader, onLoseLeader }),
      { initialProps: { onBecomeLeader: onBecomeOne, onLoseLeader: onLoseOne } },
    );
    await waitFor(() => expect(hook.result.current).toBe(true));
    expect(onBecomeOne).toHaveBeenCalledTimes(1);

    hook.rerender({ onBecomeLeader: onBecomeTwo, onLoseLeader: onLoseTwo });
    await act(async () => {
      await Promise.resolve();
    });
    expect(locks.requests).toHaveLength(1);
    expect(onBecomeTwo).not.toHaveBeenCalled();

    hook.unmount();
    expect(onLoseOne).not.toHaveBeenCalled();
    expect(onLoseTwo).toHaveBeenCalledTimes(1);
  });

  test('cancels a pending request when unmounted before becoming leader', async () => {
    const locks = new FakeLockManager();
    installLocks(locks);

    const first = renderHook(() => useLeaderTab('pending'));
    await waitFor(() => expect(first.result.current).toBe(true));

    const pending = renderHook(() => useLeaderTab('pending'));
    expect(locks.requests).toHaveLength(2);
    const pendingSignal = locks.requests[1].signal;

    pending.unmount();
    expect(pendingSignal?.aborted).toBe(true);
    first.unmount();
    await act(async () => {
      await Promise.resolve();
    });
    expect(locks.isHeld('pending')).toBe(false);
  });

  test('returns false when the Web Locks API is unavailable', () => {
    Reflect.deleteProperty(navigator, 'locks');
    const { result } = renderHook(() => useLeaderTab('unsupported'));
    expect(result.current).toBe(false);
  });

  test('returns false when the lock request is rejected', async () => {
    installLocks({
      request: vi.fn().mockRejectedValue(new Error('denied')),
    });

    const { result } = renderHook(() => useLeaderTab('rejected'));
    await act(async () => {
      await Promise.resolve();
    });
    expect(result.current).toBe(false);
  });

  test('returns false when the lock request throws', () => {
    installLocks({
      request: vi.fn(() => {
        throw new Error('invalid lock');
      }),
    });

    const { result } = renderHook(() => useLeaderTab('throws'));
    expect(result.current).toBe(false);
  });
});
