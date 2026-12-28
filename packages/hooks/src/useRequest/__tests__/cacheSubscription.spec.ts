import { act, render, renderHook } from '@testing-library/react';
import { createElement, Suspense, useLayoutEffect } from 'react';
import { describe, expect, test, vi } from 'vitest';
import { request } from '../../utils/testingHelpers';
import useRequest, { clearCache } from '../index';
import Fetch from '../src/Fetch';
import * as cacheSubscribe from '../src/utils/cacheSubscribe';

describe('cache subscriptions', () => {
  test('does not subscribe when a suspended render never commits', () => {
    const subscribe = vi.spyOn(cacheSubscribe, 'subscribe');
    const pending = new Promise<void>(() => {});
    function Probe(): never {
      useRequest(request, { cacheKey: 'suspended', manual: true });
      throw pending;
    }

    try {
      const view = render(createElement(Suspense, { fallback: 'waiting' }, createElement(Probe)));
      expect(view.container.textContent).toBe('waiting');
      view.unmount();
      expect(subscribe).not.toHaveBeenCalled();
    } finally {
      subscribe.mockRestore();
    }
  });

  test.each([false, true])(
    'shares updates and unsubscribes (StrictMode: %s)',
    async (reactStrictMode) => {
      const cacheKey = `shared-${reactStrictMode}`;
      const options = { cacheKey, manual: true };
      const service = async () => 'success';
      const reader = renderHook(() => useRequest(service, options), { reactStrictMode });
      const writer = renderHook(() => useRequest(service, options), { reactStrictMode });

      const setState = vi.spyOn(Fetch.prototype, 'setState');
      try {
        const { mutate } = writer.result.current;
        act(() => mutate('updated'));
        expect(reader.result.current.data).toBe('updated');
        expect(setState).toHaveBeenCalledTimes(2);

        clearCache(cacheKey);
        await act(async () => {
          await reader.result.current.runAsync();
        });
        expect(writer.result.current.data).toBe('success');

        reader.unmount();
        writer.unmount();
        act(() => mutate('late update'));
        setState.mockClear();
        cacheSubscribe.trigger(cacheKey, 'after unmount');
        expect(setState).not.toHaveBeenCalled();
      } finally {
        setState.mockRestore();
        clearCache(cacheKey);
      }
    },
  );

  test('catches updates between render and subscription', () => {
    const cacheKey = 'layout-update';
    const options = { cacheKey, manual: true };
    const writer = renderHook(() => useRequest(request, options));
    const reader = renderHook(() => {
      useLayoutEffect(() => writer.result.current.mutate('during commit'), []);
      return useRequest(request, options);
    });
    expect(reader.result.current.data).toBe('during commit');
    reader.unmount();
    writer.unmount();
    clearCache(cacheKey);
  });
});
