import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import useRequest, { clearCache } from '..';

afterEach(() => {
  cleanup();
  clearCache();
});

describe.each([false, true])('changing cache keys (StrictMode: %s)', (reactStrictMode) => {
  const service = vi.fn(async () => 'unused');
  const renderRequest = (initialProps: string) =>
    renderHook(
      (cacheKey?: string) =>
        useRequest(service, { manual: true, staleTime: -1, cacheTime: -1, cacheKey }),
      {
        initialProps,
        reactStrictMode,
      },
    );

  test('follows the current cache key after a cache hit', async () => {
    const first = renderRequest('first-entity');
    const second = renderRequest('second-entity');
    act(() => {
      first.result.current.mutate('first entity');
      second.result.current.mutate('second entity');
    });
    const current = renderRequest('first-entity');
    expect(current.result.current.data).toBe('first entity');
    current.rerender('second-entity');
    await act(async () => {
      await expect(current.result.current.runAsync()).resolves.toBe('second entity');
    });
    expect(current.result.current.data).toBe('second entity');
    expect(service).not.toHaveBeenCalled();

    act(() => first.result.current.mutate('first entity updated'));
    expect(current.result.current.data).toBe('second entity');
    act(() => second.result.current.mutate('second entity updated'));
    expect(current.result.current.data).toBe('second entity updated');

    current.rerender('first-entity');
    expect(current.result.current.data).toBe('first entity updated');
    act(() => second.result.current.mutate('ignored'));
    expect(current.result.current.data).toBe('first entity updated');
    act(() => first.result.current.mutate('back on first'));
    expect(current.result.current.data).toBe('back on first');
  });

  test('unsubscribes when caching is disabled and subscribes when enabled again', () => {
    const publisher = renderRequest('toggle-cache');
    act(() => publisher.result.current.mutate('initial'));
    const current = renderRequest('toggle-cache');
    expect(current.result.current.data).toBe('initial');
    current.rerender(undefined);
    act(() => publisher.result.current.mutate('disabled update'));
    expect(current.result.current.data).toBe('initial');
    current.rerender('toggle-cache');
    expect(current.result.current.data).toBe('disabled update');
    act(() => publisher.result.current.mutate('enabled update'));
    expect(current.result.current.data).toBe('enabled update');
  });

  test('keeps other subscribers active after switching keys and unmounting', () => {
    const publisher = renderRequest('shared-cache');
    const current = renderRequest('previous-cache');
    const other = renderRequest('shared-cache');
    current.rerender('shared-cache');
    act(() => current.result.current.mutate('mutated'));
    expect(other.result.current.data).toBe('mutated');
    current.unmount();
    act(() => publisher.result.current.mutate('still subscribed'));
    expect(other.result.current.data).toBe('still subscribed');
  });
});
