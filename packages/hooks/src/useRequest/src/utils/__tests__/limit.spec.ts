import { describe, expect, it, vi } from 'vitest';
import limit from '../limit';

describe('limit', () => {
  it('recovers after the wrapped function throws', () => {
    vi.useFakeTimers();
    const fn = vi
      .fn()
      .mockImplementationOnce(() => {
        throw new Error('boom');
      })
      .mockImplementation(() => {});
    const limited = limit(fn, 100);
    expect(() => limited()).toThrow('boom');
    limited();
    expect(fn).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(100);
    limited();
    expect(fn).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });
});
