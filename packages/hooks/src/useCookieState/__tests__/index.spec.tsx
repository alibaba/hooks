import { act, renderHook } from '@testing-library/react';
import Cookies from 'js-cookie';
import { describe, expect, test } from 'vitest';
import type { Options } from '../index';
import useCookieState from '../index';

describe('useCookieState', () => {
  const setUp = (key: string, options?: Options) =>
    renderHook(() => {
      const [state, setState] = useCookieState(key, options);
      return {
        state,
        setState,
      } as const;
    });

  test('getKey should work', () => {
    const COOKIE = 'test-key';
    const hook = setUp(COOKIE, {
      defaultValue: 'A',
    });
    expect(hook.result.current.state).toBe('A');
    act(() => {
      hook.result.current.setState('B');
    });
    expect(hook.result.current.state).toBe('B');
    const anotherHook = setUp(COOKIE, {
      defaultValue: 'A',
    });
    expect(anotherHook.result.current.state).toBe('B');
    act(() => {
      anotherHook.result.current.setState('C');
    });
    expect(anotherHook.result.current.state).toBe('C');
    expect(hook.result.current.state).toBe('B');
    expect(Cookies.get(COOKIE)).toBe('C');
  });

  test('should support undefined', () => {
    const COOKIE = 'test-boolean-key-with-undefined';
    const hook = setUp(COOKIE, {
      defaultValue: 'undefined',
    });
    expect(hook.result.current.state).toBe('undefined');
    act(() => {
      hook.result.current.setState(undefined);
    });
    expect(hook.result.current.state).toBeUndefined();
    const anotherHook = setUp(COOKIE, {
      defaultValue: 'false',
    });
    expect(anotherHook.result.current.state).toBe('false');
    expect(Cookies.get(COOKIE)).toBeUndefined();
    act(() => {
      // @ts-expect-error
      hook.result.current.setState();
    });
    expect(hook.result.current.state).toBeUndefined();
    expect(Cookies.get(COOKIE)).toBeUndefined();
  });

  test('should support empty string', () => {
    Cookies.set('test-key-empty-string', '');
    expect(Cookies.get('test-key-empty-string')).toBe('');
    const COOKIE = 'test-key-empty-string';
    const hook = setUp(COOKIE, {
      defaultValue: 'hello',
    });
    expect(hook.result.current.state).toBe('');
  });

  test.each([false, true])(
    'reads and updates only the active cookie after a key change (StrictMode: %s)',
    (reactStrictMode) => {
      Cookies.set('light-theme', 'day');
      Cookies.set('dark-theme', 'night');
      const { result, rerender, unmount } = renderHook(
        (key: string) => useCookieState(key, { defaultValue: () => 'auto' }),
        { initialProps: 'light-theme', reactStrictMode },
      );
      try {
        const [, update] = result.current;
        expect(result.current[0]).toBe('day');
        rerender('dark-theme');
        expect(result.current[0]).toBe('night');
        expect(result.current[1]).toBe(update);
        act(() => update((theme) => `${theme}-custom`));
        expect(result.current[0]).toBe('night-custom');
        expect(Cookies.get('dark-theme')).toBe('night-custom');
        expect(Cookies.get('light-theme')).toBe('day');

        rerender('missing-theme');
        expect(result.current[0]).toBe('auto');
        expect(Cookies.get('missing-theme')).toBeUndefined();
        rerender('dark-theme');
        expect(result.current[0]).toBe('night-custom');
        act(() => update(undefined));
        expect(result.current[0]).toBeUndefined();
        expect(Cookies.get('dark-theme')).toBeUndefined();
        expect(Cookies.get('light-theme')).toBe('day');
        rerender('light-theme');
        expect(result.current[0]).toBe('day');
      } finally {
        unmount();
        Cookies.remove('light-theme');
        Cookies.remove('dark-theme');
        Cookies.remove('missing-theme');
      }
    },
  );

  test.each([
    { name: 'hook options', options: { path: '/account' }, updateOptions: undefined },
    { name: 'update options', options: { path: '/' }, updateOptions: { path: '/account' } },
    { name: 'only update options', options: undefined, updateOptions: { path: '/account' } },
  ])('should remove a cookie with a custom path from $name', ({ options, updateOptions }) => {
    const key = 'custom-path-cookie';
    const url = window.location.href;
    const attributes = { path: '/account' };
    window.history.replaceState(null, '', '/account');

    try {
      const hook = setUp(key, options);

      act(() => {
        hook.result.current.setState('saved', updateOptions);
      });
      expect(Cookies.get(key)).toBe('saved');

      act(() => {
        hook.result.current.setState(undefined, updateOptions);
      });
      expect(hook.result.current.state).toBeUndefined();
      expect(Cookies.get(key)).toBeUndefined();
    } finally {
      Cookies.remove(key, attributes);
      window.history.replaceState(null, '', url);
    }
  });

  test('should support function updater', () => {
    const COOKIE = 'test-func-updater';
    const hook = setUp(COOKIE, {
      defaultValue: () => 'hello world',
    });
    expect(hook.result.current.state).toBe('hello world');
    act(() => {
      hook.result.current.setState((state) => `${state}, zhangsan`);
    });
    expect(hook.result.current.state).toBe('hello world, zhangsan');
  });

  test('using the same cookie name', () => {
    const COOKIE_NAME = 'test-same-cookie-name';
    const { result: result1 } = setUp(COOKIE_NAME, { defaultValue: 'A' });
    const { result: result2 } = setUp(COOKIE_NAME, { defaultValue: 'B' });
    expect(result1.current.state).toBe('A');
    expect(result2.current.state).toBe('B');
    act(() => {
      result1.current.setState('C');
    });
    expect(result1.current.state).toBe('C');
    expect(result2.current.state).toBe('B');
    expect(Cookies.get(COOKIE_NAME)).toBe('C');
    act(() => {
      result2.current.setState('D');
    });
    expect(result1.current.state).toBe('C');
    expect(result2.current.state).toBe('D');
    expect(Cookies.get(COOKIE_NAME)).toBe('D');
  });

  test.each([false, true])(
    'should chain functional updates within the same batch (StrictMode: %s)',
    (reactStrictMode) => {
      const COOKIE = 'test-batched-func-updater';
      Cookies.remove(COOKIE);
      try {
        const { result, unmount } = renderHook(
          () => useCookieState(COOKIE, { defaultValue: '0' }),
          {
            reactStrictMode,
          },
        );
        act(() => {
          result.current[1]((prev) => String(Number(prev) + 1));
          result.current[1]((prev) => String(Number(prev) + 1));
          result.current[1]((prev) => String(Number(prev) + 1));
        });
        expect(result.current[0]).toBe('3');
        expect(Cookies.get(COOKIE)).toBe('3');
        unmount();
      } finally {
        Cookies.remove(COOKIE);
      }
    },
  );
});
