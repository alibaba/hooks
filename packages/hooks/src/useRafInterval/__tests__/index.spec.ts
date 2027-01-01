import { cleanup, renderHook } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, test, vi } from 'vitest';
import useRafInterval from '../index';

interface ParamsObj {
  fn: (...arg: any) => any;
  delay: number | undefined;
  options?: { immediate: boolean };
}

const setUp = ({ fn, delay, options }: ParamsObj) =>
  renderHook(() => useRafInterval(fn, delay, options));

const FRAME_TIME = 16;
describe('useRafInterval', () => {
  beforeAll(() => {
    vi.useFakeTimers();
  });
  afterEach(cleanup);
  afterAll(() => {
    vi.restoreAllMocks();
  });

  test('interval should work', () => {
    const callback = vi.fn();
    setUp({ fn: callback, delay: FRAME_TIME });
    expect(callback).not.toHaveBeenCalled();
    vi.advanceTimersByTime(FRAME_TIME * 2.5);
    expect(callback).toHaveBeenCalledTimes(2);
  });

  test('delay is undefined should stop', () => {
    const delay: number | undefined = undefined;
    const callback = vi.fn();
    setUp({ fn: callback, delay });
    expect(callback).not.toHaveBeenCalled();
    vi.advanceTimersByTime(FRAME_TIME * 1.5);
    expect(callback).not.toHaveBeenCalled();
  });

  test('immediate in options should work', () => {
    const callback = vi.fn();
    setUp({ fn: callback, delay: FRAME_TIME, options: { immediate: true } });
    expect(callback).toHaveBeenCalled();
    expect(callback).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(FRAME_TIME * 1.5);
    expect(callback).toHaveBeenCalledTimes(2);
  });

  test('interval should be clear', () => {
    const callback = vi.fn();
    const hook = setUp({ fn: callback, delay: FRAME_TIME });

    expect(callback).not.toHaveBeenCalled();

    hook.result.current();
    vi.advanceTimersByTime(FRAME_TIME * 2.5);
    // not to be called
    expect(callback).toHaveBeenCalledTimes(0);
  });

  test('execute clear in the callback and interval should be clear', () => {
    const callback = vi.fn().mockImplementation(() => hook.result.current());
    const hook = setUp({ fn: callback, delay: FRAME_TIME });

    expect(callback).not.toHaveBeenCalled();

    vi.advanceTimersByTime(FRAME_TIME * 1.5);
    expect(callback).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(FRAME_TIME * 1.5);
    expect(callback).toHaveBeenCalledTimes(1);
  });

  test('can clear a disabled timer and cancel before the delay elapses', () => {
    const callback = vi.fn();
    const disabled = setUp({ fn: callback, delay: undefined });
    disabled.result.current();
    const active = setUp({ fn: callback, delay: 100 });
    vi.advanceTimersByTime(32);
    active.result.current();
    vi.advanceTimersByTime(100);
    expect(callback).not.toHaveBeenCalled();
  });

  test.each(['requestAnimationFrame', 'cancelAnimationFrame'] as const)(
    'clears the fallback when %s is unavailable',
    (missing) => {
      vi.stubGlobal(missing, undefined);
      try {
        const callback = vi.fn();
        const active = setUp({ fn: callback, delay: 50 });
        vi.advanceTimersByTime(50);
        expect(callback).toHaveBeenCalledTimes(1);
        active.unmount();

        callback.mockClear();
        const cleared = setUp({ fn: callback, delay: 50 });
        cleared.result.current();
        const disposed = setUp({ fn: callback, delay: 50 });
        disposed.unmount();
        vi.advanceTimersByTime(100);
        expect(callback).not.toHaveBeenCalled();
        cleared.unmount();
      } finally {
        vi.unstubAllGlobals();
      }
    },
  );
});
