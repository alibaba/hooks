import { cleanup, renderHook } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, test, vi } from 'vitest';

import useRafTimeout from '../index';

interface ParamsObj {
  fn: (...arg: any) => any;
  delay: number | undefined;
}

const setUp = ({ fn, delay }: ParamsObj) => renderHook(() => useRafTimeout(fn, delay));

const FRAME_TIME = 16.7;
describe('useRafTimeout', () => {
  beforeAll(() => {
    vi.useFakeTimers();
  });
  afterEach(cleanup);
  afterAll(() => {
    vi.restoreAllMocks();
  });

  test('timeout should work', () => {
    const callback = vi.fn();
    setUp({ fn: callback, delay: FRAME_TIME });
    expect(callback).not.toHaveBeenCalled();
    vi.advanceTimersByTime(FRAME_TIME * 2.5);
    expect(callback).toHaveBeenCalledTimes(1);
  });

  test('timeout should stop when delay is undefined', () => {
    const delay: number | undefined = undefined;
    const callback = vi.fn();
    setUp({ fn: callback, delay });
    expect(callback).not.toHaveBeenCalled();
    vi.advanceTimersByTime(FRAME_TIME * 1.5);
    expect(callback).not.toHaveBeenCalled();
  });

  test('timeout should be clear', () => {
    const callback = vi.fn();

    const hook = setUp({ fn: callback, delay: FRAME_TIME });
    expect(callback).not.toHaveBeenCalled();

    hook.result.current();
    vi.advanceTimersByTime(FRAME_TIME * 2.5);
    expect(callback).toHaveBeenCalledTimes(0);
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
