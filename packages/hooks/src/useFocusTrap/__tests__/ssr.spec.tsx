// @vitest-environment node
import { renderToString } from 'react-dom/server';
import { describe, expect, test } from 'vitest';
import useFocusTrap from '../index';

describe('useFocusTrap SSR', () => {
  test('renders on the server without touching the DOM', () => {
    const App = () => {
      const ref = useFocusTrap<HTMLDivElement>();
      return <div ref={ref}>content</div>;
    };

    expect(renderToString(<App />)).toBe('<div>content</div>');
  });
});
