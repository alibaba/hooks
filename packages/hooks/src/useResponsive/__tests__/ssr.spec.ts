// @vitest-environment node
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { expect, test } from 'vitest';
import useResponsive, { configResponsive } from '..';

test('can configure breakpoints and render without a window', () => {
  function Probe() {
    const info = useResponsive();
    return createElement('span', null, info?.wide ? 'wide' : 'default');
  }

  configResponsive({ wide: 800 });
  expect(renderToString(createElement(Probe))).toBe('<span>default</span>');
  configResponsive({ small: 0 });
  expect(renderToString(createElement(Probe))).toBe('<span>default</span>');
});
