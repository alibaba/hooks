import { cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import useRafInterval from '../index';

const FRAME_TIME = 16;

describe('useRafInterval immediate cancellation', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    cleanup();
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  test('clear in the immediate callback prevents subsequent callbacks', () => {
    const callback = vi.fn();
    renderHook(() => {
      const clear = useRafInterval(
        () => {
          callback();
          clear();
        },
        FRAME_TIME,
        { immediate: true },
      );
      return clear;
    });

    expect(callback).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(FRAME_TIME * 5);
    expect(callback).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  test('clear in the immediate callback also works in StrictMode', () => {
    const callback = vi.fn();
    renderHook(
      () => {
        const clear = useRafInterval(
          () => {
            callback();
            clear();
          },
          FRAME_TIME,
          { immediate: true },
        );
        return clear;
      },
      { reactStrictMode: true },
    );

    expect(callback).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(FRAME_TIME * 5);
    expect(callback).toHaveBeenCalledTimes(2);
    expect(vi.getTimerCount()).toBe(0);
  });

  test('a delay change restarts an interval cancelled by its immediate callback', () => {
    const callback = vi.fn();
    const hook = renderHook(
      ({ delay }) => {
        const clear = useRafInterval(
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
      { initialProps: { delay: FRAME_TIME } },
    );

    vi.advanceTimersByTime(FRAME_TIME * 5);
    expect(callback).toHaveBeenCalledTimes(1);
    hook.rerender({ delay: FRAME_TIME * 2 });
    expect(callback).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(FRAME_TIME * 2);
    expect(callback).toHaveBeenCalledTimes(3);
    hook.unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  test('an immediate callback exception propagates without leaving an interval', () => {
    const error = new Error('immediate callback failed');
    const callback = vi.fn(() => {
      throw error;
    });

    expect(() =>
      renderHook(() => useRafInterval(callback, FRAME_TIME, { immediate: true })),
    ).toThrow(error);
    expect(callback).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(FRAME_TIME * 5);
    expect(callback).toHaveBeenCalledTimes(1);
  });

  test('an immediate callback can clear and then throw without leaving an interval', () => {
    const error = new Error('immediate callback failed after clear');
    expect(() =>
      renderHook(() => {
        const clear = useRafInterval(
          () => {
            clear();
            throw error;
          },
          FRAME_TIME,
          { immediate: true },
        );
        return clear;
      }),
    ).toThrow(error);
    expect(vi.getTimerCount()).toBe(0);
  });

  test('a normal immediate interval repeats and is cleaned up on unmount', () => {
    const callback = vi.fn();
    const hook = renderHook(() => useRafInterval(callback, FRAME_TIME, { immediate: true }));

    expect(callback).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(FRAME_TIME * 2);
    expect(callback).toHaveBeenCalledTimes(3);
    hook.unmount();
    vi.advanceTimersByTime(FRAME_TIME * 5);
    expect(callback).toHaveBeenCalledTimes(3);
    expect(vi.getTimerCount()).toBe(0);
  });

  test('clear in a periodic callback still cancels the interval', () => {
    const callback = vi.fn();
    renderHook(() => {
      const clear = useRafInterval(() => {
        callback();
        clear();
      }, FRAME_TIME);
      return clear;
    });

    expect(callback).not.toHaveBeenCalled();
    vi.advanceTimersByTime(FRAME_TIME * 5);
    expect(callback).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  test.each([undefined, -1])('delay %s disables the immediate callback', (delay) => {
    const callback = vi.fn();
    const hook = renderHook(
      ({ interval }: { interval: number | undefined }) =>
        useRafInterval(callback, interval, { immediate: true }),
      { initialProps: { interval: delay } },
    );

    vi.advanceTimersByTime(FRAME_TIME * 5);
    expect(callback).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
    hook.rerender({ interval: FRAME_TIME });
    expect(callback).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(FRAME_TIME);
    expect(callback).toHaveBeenCalledTimes(2);
    hook.rerender({ interval: undefined });
    vi.advanceTimersByTime(FRAME_TIME * 5);
    expect(callback).toHaveBeenCalledTimes(2);
    expect(vi.getTimerCount()).toBe(0);
  });

  test('clear in the immediate callback also cancels the setInterval fallback', () => {
    vi.stubGlobal('requestAnimationFrame', undefined);
    vi.stubGlobal('cancelAnimationFrame', undefined);
    const callback = vi.fn();
    renderHook(() => {
      const clear = useRafInterval(
        () => {
          callback();
          clear();
        },
        FRAME_TIME,
        { immediate: true },
      );
      return clear;
    });

    expect(callback).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(FRAME_TIME * 5);
    expect(callback).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  test('an immediate callback exception also leaves no fallback interval', () => {
    vi.stubGlobal('requestAnimationFrame', undefined);
    vi.stubGlobal('cancelAnimationFrame', undefined);
    const error = new Error('fallback immediate callback failed');
    const callback = vi.fn(() => {
      throw error;
    });

    expect(() =>
      renderHook(() => useRafInterval(callback, FRAME_TIME, { immediate: true })),
    ).toThrow(error);
    expect(callback).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(FRAME_TIME * 5);
    expect(callback).toHaveBeenCalledTimes(1);
  });

  test('a normal fallback interval repeats and is cleaned up on unmount', () => {
    vi.stubGlobal('requestAnimationFrame', undefined);
    vi.stubGlobal('cancelAnimationFrame', undefined);
    const callback = vi.fn();
    const hook = renderHook(() => useRafInterval(callback, FRAME_TIME, { immediate: true }));

    expect(callback).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(FRAME_TIME * 2);
    expect(callback).toHaveBeenCalledTimes(3);
    hook.unmount();
    vi.advanceTimersByTime(FRAME_TIME * 5);
    expect(callback).toHaveBeenCalledTimes(3);
    expect(vi.getTimerCount()).toBe(0);
  });
});
