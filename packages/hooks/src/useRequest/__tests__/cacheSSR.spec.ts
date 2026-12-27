// @vitest-environment node
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { expect, test, vi } from 'vitest';
import useRequest from '../index';
import * as cacheSubscribe from '../src/utils/cacheSubscribe';

test('SSR reads cached data without subscribing', () => {
  const subscribe = vi.spyOn(cacheSubscribe, 'subscribe');
  function Probe() {
    const { data } = useRequest(async () => 'response', {
      cacheKey: 'ssr-cache-key',
      manual: true,
      getCache: (params) => ({ data: 'cached', params, time: Date.now() }),
    });
    return createElement('div', null, data);
  }

  try {
    expect(renderToString(createElement(Probe))).toBe('<div>cached</div>');
    expect(subscribe).not.toHaveBeenCalled();
  } finally {
    subscribe.mockRestore();
  }
});
