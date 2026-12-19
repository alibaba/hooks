import { describe, expect, test, vi } from 'vitest';
import { subscribe, trigger } from '../src/utils/cacheSubscribe';

describe('cacheSubscribe', () => {
  test('unsubscribing twice does not remove another listener', () => {
    const first = vi.fn();
    const second = vi.fn();
    const unsubscribeFirst = subscribe('cache-subscribe-test', first);
    subscribe('cache-subscribe-test', second);

    unsubscribeFirst();
    unsubscribeFirst();
    trigger('cache-subscribe-test', 'data');

    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledWith('data');
  });
});
