import { act, fireEvent, renderHook } from '@testing-library/react';
import { assert, beforeEach, describe, expect, test, vi } from 'vitest';
import useExternal, { type Options } from '../index';

const setup = (path: string, options?: Options) => renderHook(() => useExternal(path, options));

describe('useExternal', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    document.head.innerHTML = '';
  });

  test('should load a script', () => {
    const path = 'https://ahooks.js.org/useExternal/test-external-script.js';
    const { result } = setup(path, {
      js: {
        async: true,
      },
    });
    const script = document.querySelector('script') as HTMLScriptElement;
    expect(result.current).toBe('loading');
    act(() => {
      fireEvent.load(script);
    });
    expect(result.current).toBe('ready');
  });

  test('should load a css', () => {
    const path = 'https://ahooks.js.org/useExternal/bootstrap-badge.css';
    const { result } = setup(path, {
      css: {
        media: 'all',
      },
    });
    const link = document.querySelector('link') as HTMLLinkElement;
    expect(result.current).toBe('loading');
    act(() => {
      fireEvent.load(link);
    });
    expect(result.current).toBe('ready');
  });

  test('status should be unset without path', () => {
    const { result } = setup('');
    expect(result.current).toBe('unset');
  });

  test.each([
    ['js', 'script', 'src'],
    ['css', 'link', 'href'],
  ])('should infer %s resources with a query or fragment', (extension, tag, attribute) => {
    for (const suffix of ['?v=1', '#version', '?file=other.css#version']) {
      const path = `/asset.${extension}${suffix}`;
      const { result, unmount } = setup(path);
      const element = document.querySelector(tag);

      expect(element).not.toBeNull();
      expect(element?.getAttribute(attribute)).toBe(path);
      expect(result.current).toBe('loading');
      act(() => {
        fireEvent.load(element!);
      });
      expect(result.current).toBe('ready');

      unmount();
      expect(document.querySelector(tag)).toBeNull();
    }
  });

  test.each([
    ['js', 'script', 'src'],
    ['css', 'link', 'href'],
  ])('should reuse an existing %s resource with a query', (extension, tag, attribute) => {
    const path = `/existing.${extension}?v=1`;
    const element = document.createElement(tag);
    element.setAttribute(attribute, path);
    document.head.appendChild(element);

    const { result } = setup(path);
    expect(result.current).toBe('ready');
    expect(document.querySelectorAll(tag)).toHaveLength(1);
  });

  test('status should be error when load failed', async () => {
    const { result } = setup('xx.js');
    const script = document.querySelector('script') as HTMLScriptElement;
    act(() => {
      fireEvent.error(script);
    });
    expect(result.current).toBe('error');
  });

  test('should throw error when provide unsupported type', () => {
    const mockSpy = vi.spyOn(console, 'error').mockImplementationOnce(() => {});
    setup('ahooks.ts');
    expect(mockSpy).toHaveBeenCalled();
  });

  test('should not load again when the js exists', () => {
    const path = 'a.js';
    const hook1 = setup(path);
    const script = document.querySelector('script') as HTMLScriptElement;
    act(() => {
      fireEvent.load(script);
    });
    expect(hook1.result.current).toBe('ready');

    const hook2 = setup(path);
    expect(hook2.result.current).toBe('ready');
  });

  test('should not load again when the css exists', () => {
    const path = 'a.css';
    const hook1 = setup(path);
    const link = document.querySelector('link') as HTMLLinkElement;
    act(() => {
      fireEvent.load(link);
    });
    expect(hook1.result.current).toBe('ready');

    const hook2 = setup(path);
    expect(hook2.result.current).toBe('ready');
  });

  describe.each([false, true])('resource ownership (StrictMode: %s)', (reactStrictMode) => {
    test.each(['css', 'js'] as const)(
      'preserves a page-owned %s across path changes and unmounts',
      (type) => {
        const path = `/shell.${type}`;
        const element =
          type === 'css' ? document.createElement('link') : document.createElement('script');
        if (element instanceof HTMLLinkElement) {
          element.rel = 'stylesheet';
          element.href = path;
        } else {
          element.src = path;
        }
        document.head.appendChild(element);
        const mount = () =>
          renderHook((url) => useExternal(url), { initialProps: path, reactStrictMode });
        const first = mount();
        const second = mount();
        expect(first.result.current).toBe('ready');
        expect(second.result.current).toBe('ready');

        first.rerender(`/dialog.${type}`);
        fireEvent.error(element);
        expect(first.result.current).toBe('loading');
        expect(second.result.current).toBe('error');
        fireEvent.load(element);
        expect(second.result.current).toBe('ready');
        first.rerender(path);
        expect(first.result.current).toBe('ready');
        expect(document.querySelectorAll(element.tagName)).toHaveLength(1);
        first.unmount();
        expect(element.isConnected).toBe(true);
        second.unmount();
        expect(element.isConnected).toBe(true);
        expect(document.head.children).toHaveLength(1);

        const third = mount();
        expect(third.result.current).toBe('ready');
        expect(document.querySelector(element.tagName)).toBe(element);
        third.unmount();
        expect(element.isConnected).toBe(true);
      },
    );

    test('keeps inline options and cleanup scoped to the path that acquired the resource', () => {
      const { rerender, unmount } = renderHook(
        (path) => useExternal(path, { js: { async: true }, keepWhenUnused: path === '/keep.js' }),
        { initialProps: '/remove.js', reactStrictMode },
      );
      const first = document.querySelector('script');
      assert.isNotNull(first);
      rerender('/remove.js');
      expect(document.querySelector('script')).toBe(first);
      rerender('/keep.js');
      expect(first.isConnected).toBe(false);
      const kept = document.querySelector('script');
      assert.isNotNull(kept);
      unmount();
      expect(kept.isConnected).toBe(true);
    });

    test('removes a hook-created stylesheet only after its last consumer unmounts', () => {
      const mount = () => renderHook(() => useExternal('/dialog.css'), { reactStrictMode });
      const first = mount();
      const second = mount();
      const element = document.querySelector('link');
      assert.isNotNull(element);
      first.unmount();
      expect(element.isConnected).toBe(true);
      second.unmount();
      expect(element.isConnected).toBe(false);
    });

    test.each(['css', 'js'] as const)(
      'shares a managed %s until the last release and retries a failed load on remount',
      (type) => {
        const path = `/dialog.${type}`;
        const tag = type === 'css' ? 'link' : 'script';
        const mount = () => renderHook(() => useExternal(path), { reactStrictMode });
        const first = mount();
        const second = mount();
        const element = document.querySelector(tag);
        assert.isNotNull(element);
        expect(document.querySelectorAll(tag)).toHaveLength(1);
        fireEvent.error(element);
        expect(first.result.current).toBe('error');
        expect(second.result.current).toBe('error');
        first.unmount();
        expect(element.isConnected).toBe(true);
        second.unmount();
        expect(element.isConnected).toBe(false);

        const retry = mount();
        const replacement = document.querySelector(tag);
        assert.isNotNull(replacement);
        expect(replacement).not.toBe(element);
        expect(retry.result.current).toBe('loading');
        fireEvent.load(replacement);
        expect(retry.result.current).toBe('ready');
        retry.unmount();
        expect(replacement.isConnected).toBe(false);
      },
    );
  });

  test('should remove when not use', () => {
    const { unmount } = setup('b.js');
    const script = document.querySelector('script') as HTMLScriptElement;
    act(() => {
      fireEvent.load(script);
    });
    unmount();
    expect(document.querySelector('script')).toBeNull();
  });
  test('should not remove when keepWhenUnused is true', () => {
    // https://github.com/alibaba/hooks/discussions/2163
    const { result, unmount } = setup('b.js', {
      keepWhenUnused: true,
    });
    const script = document.querySelector('script') as HTMLScriptElement;
    act(() => {
      fireEvent.load(script);
    });
    unmount();
    expect(result.current).toBe('ready');
  });

  test.each([
    ['js', 'script', 'load', 'ready'],
    ['js', 'script', 'error', 'error'],
    ['css', 'link', 'load', 'ready'],
    ['css', 'link', 'error', 'error'],
  ])(
    'retained %s (%s): %s after unmount becomes %s on remount',
    (extension, tag, event, status) => {
      for (const reactStrictMode of [false, true]) {
        const path = `/retained-${event}.${extension}`;
        const first = renderHook(() => useExternal(path, { keepWhenUnused: true }), {
          reactStrictMode,
        });
        const element = document.querySelector(tag)!;
        expect(first.result.current).toBe('loading');

        first.unmount();
        expect(document.querySelector(tag)).toBe(element);
        act(() => {
          fireEvent(element, new Event(event));
        });

        const second = renderHook(() => useExternal(path, { keepWhenUnused: reactStrictMode }), {
          reactStrictMode,
        });
        expect(document.querySelectorAll(tag)).toHaveLength(1);
        expect(document.querySelector(tag)).toBe(element);
        expect(second.result.current).toBe(status);
        second.unmount();
        element.remove();
      }
    },
  );

  test('css preload should work in IE Edge', () => {
    Object.defineProperty(HTMLLinkElement.prototype, 'hideFocus', {
      value: true,
      configurable: true,
    });
    try {
      setup('b.css');
      const link = document.querySelector('link') as HTMLLinkElement;
      act(() => {
        fireEvent.load(link);
      });
      expect(link.rel).toBe('preload');
      expect(link.as).toBe('style');
      expect(setup('b.css').result.current).toBe('ready');
      expect(document.querySelectorAll('link')).toHaveLength(1);
    } finally {
      Reflect.deleteProperty(HTMLLinkElement.prototype, 'hideFocus');
    }
  });

  test('loads a stylesheet when a preload has the same href', () => {
    const preload = document.createElement('link');
    preload.rel = 'preload';
    preload.as = 'style';
    preload.href = '/theme.css';
    document.head.appendChild(preload);

    const { result, unmount } = setup('/theme.css');
    const stylesheet = document.querySelector('link[rel~="stylesheet"][href="/theme.css"]');
    expect(stylesheet).not.toBeNull();
    expect(result.current).toBe('loading');
    act(() => {
      fireEvent.load(stylesheet!);
    });
    expect(result.current).toBe('ready');
    unmount();
    expect(preload.isConnected).toBe(true);
    preload.remove();
  });
});
