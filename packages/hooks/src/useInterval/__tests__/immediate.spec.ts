import { cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import useInterval from '../index';

describe('useInterval immediate cancellation', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    cleanup();
    vi.clearAllTimers();
    vi.useRealTimers();
  });

  test('clear in the immediate callback prevents subsequent callbacks', () => {
    const callback = vi.fn();
    renderHook(() => {
      const clear = useInterval(
        () => {
          callback();
          clear();
        },
        20,
        { immediate: true },
      );
      return clear;
    });

    expect(callback).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(100);
    expect(callback).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  test('clear in the immediate callback also works in StrictMode', () => {
    const callback = vi.fn();
    renderHook(
      () => {
        const clear = useInterval(
          () => {
            callback();
            clear();
          },
          20,
          { immediate: true },
        );
        return clear;
      },
      { reactStrictMode: true },
    );

    expect(callback).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(100);
    expect(callback).toHaveBeenCalledTimes(2);
    expect(vi.getTimerCount()).toBe(0);
  });

  test('a delay change restarts an interval cancelled by its immediate callback', () => {
    const callback = vi.fn();
    const hook = renderHook(
      ({ delay }) => {
        const clear = useInterval(
          () => {
            callback();
            if (callback.mock.calls.length === 1) {
              clear();
            }
          },
          delay,
          { immediate: true },
        );
        return clear;
      },
      { initialProps: { delay: 20 } },
    );

    vi.advanceTimersByTime(100);
    expect(callback).toHaveBeenCalledTimes(1);
    hook.rerender({ delay: 40 });
    expect(callback).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(40);
    expect(callback).toHaveBeenCalledTimes(3);
    hook.unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  test('an immediate callback exception propagates without leaving an interval', () => {
    const error = new Error('immediate callback failed');
    const callback = vi.fn(() => {
      throw error;
    });

    expect(() => renderHook(() => useInterval(callback, 20, { immediate: true }))).toThrow(error);
    expect(callback).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(100);
    expect(callback).toHaveBeenCalledTimes(1);
  });

  test('an immediate callback can clear and then throw without leaving an interval', () => {
    const error = new Error('immediate callback failed after clear');
    expect(() =>
      renderHook(() => {
        const clear = useInterval(
          () => {
            clear();
            throw error;
          },
          20,
          { immediate: true },
        );
        return clear;
      }),
    ).toThrow(error);
    expect(vi.getTimerCount()).toBe(0);
  });

  test('a normal immediate interval repeats and is cleaned up on unmount', () => {
    const callback = vi.fn();
    const hook = renderHook(() => useInterval(callback, 20, { immediate: true }));

    expect(callback).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(40);
    expect(callback).toHaveBeenCalledTimes(3);
    hook.unmount();
    vi.advanceTimersByTime(100);
    expect(callback).toHaveBeenCalledTimes(3);
    expect(vi.getTimerCount()).toBe(0);
  });

  test('clear in a periodic callback still cancels the interval', () => {
    const callback = vi.fn();
    renderHook(() => {
      const clear = useInterval(() => {
        callback();
        clear();
      }, 20);
      return clear;
    });

    expect(callback).not.toHaveBeenCalled();
    vi.advanceTimersByTime(100);
    expect(callback).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  test.each([undefined, -1])('delay %s disables the immediate callback', (delay) => {
    const callback = vi.fn();
    const hook = renderHook(
      ({ interval }: { interval: number | undefined }) =>
        useInterval(callback, interval, { immediate: true }),
      { initialProps: { interval: delay } },
    );

    vi.advanceTimersByTime(100);
    expect(callback).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
    hook.rerender({ interval: 20 });
    expect(callback).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(20);
    expect(callback).toHaveBeenCalledTimes(2);
    hook.rerender({ interval: undefined });
    vi.advanceTimersByTime(100);
    expect(callback).toHaveBeenCalledTimes(2);
    expect(vi.getTimerCount()).toBe(0);
  });
});
