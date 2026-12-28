import { act, renderHook } from '@testing-library/react';
import { createElement, useEffect } from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, test, vi } from 'vitest';
import type { Options } from '../index';
import { createUseStorageState } from '../index';

class TestStorage implements Storage {
  [name: string]: any;

  length = 0;

  _values = new Map<string, string>();

  clear(): void {
    this._values.clear();
    this.length = 0;
  }

  getItem(key: string): string | null {
    return this._values.get(key) || null;
  }

  key(index: number): string | null {
    if (index >= this._values.size) {
      return null;
    }

    return Array.from(this._values.keys())[index];
  }

  removeItem(key: string): void {
    if (this._values.delete(key)) {
      this.length -= 1;
    }
  }

  setItem(key: string, value: string): void {
    if (!this._values.has(key)) {
      this.length += 1;
    }

    this._values.set(key, value);
  }
}

interface StorageStateProps<T> extends Pick<Options<T>, 'defaultValue'> {
  key: string;
}

describe('useStorageState', () => {
  test('should use the default for raw empty strings without reporting a JSON error', () => {
    const key = 'default-parser-empty-string';
    localStorage.setItem(key, '');
    const onError = vi.fn();
    const useStorageState = createUseStorageState(() => localStorage);
    const { result, unmount } = renderHook(() =>
      useStorageState(key, { defaultValue: 'fallback', onError }),
    );

    try {
      expect(result.current[0]).toBe('fallback');
      expect(onError).not.toHaveBeenCalled();
    } finally {
      unmount();
      localStorage.removeItem(key);
    }
  });

  test.each([false, true])(
    'should deserialize stored empty strings with effect initialization %s',
    (getInitialValueInEffect) => {
      const key = 'empty-string';
      localStorage.setItem(key, '');
      const deserializer = vi.fn((value: string) => value);
      const useStorageState = createUseStorageState(() => localStorage);
      const { result, unmount } = renderHook(() =>
        useStorageState(key, {
          defaultValue: 'fallback',
          deserializer,
          getInitialValueInEffect,
        }),
      );

      expect(result.current[0]).toBe('');
      expect(deserializer).toHaveBeenCalledWith('');
      unmount();
      localStorage.removeItem(key);
    },
  );

  test('should sync empty strings with custom serialization', () => {
    const key = 'sync-empty-string';
    const useStorageState = createUseStorageState(() => localStorage);
    const options = {
      defaultValue: 'fallback',
      serializer: (value: string) => value,
      deserializer: (value: string) => value,
      listenStorageChange: true,
    };
    const first = renderHook(() => useStorageState(key, options));
    const second = renderHook(() => useStorageState(key, options));

    act(() => first.result.current[1](''));

    expect(localStorage.getItem(key)).toBe('');
    expect(first.result.current[0]).toBe('');
    expect(second.result.current[0]).toBe('');
    first.unmount();
    second.unmount();
    localStorage.removeItem(key);
  });

  const setUp = <T>(props: StorageStateProps<T>) => {
    const storage = new TestStorage();
    const useStorageState = createUseStorageState(() => storage);

    return renderHook(
      ({ key, defaultValue }: StorageStateProps<T>) => {
        const [state, setState] = useStorageState(key, { defaultValue });

        return { state, setState };
      },
      {
        initialProps: props,
      },
    );
  };

  test('should get defaultValue for a given key', () => {
    const hook = setUp({ key: 'key1', defaultValue: 'value1' });
    expect(hook.result.current.state).toBe('value1');

    hook.rerender({ key: 'key2', defaultValue: 'value2' });
    expect(hook.result.current.state).toBe('value2');
  });

  test('should get default and set value for a given key', () => {
    const hook = setUp({ key: 'key', defaultValue: 'defaultValue' });
    expect(hook.result.current.state).toBe('defaultValue');
    act(() => {
      hook.result.current.setState('setValue');
    });
    expect(hook.result.current.state).toBe('setValue');
    hook.rerender({ key: 'key' });
    expect(hook.result.current.state).toBe('setValue');
  });

  test('should remove value for a given key', () => {
    const hook = setUp({ key: 'key' });
    act(() => {
      hook.result.current.setState('value');
    });
    expect(hook.result.current.state).toBe('value');
    act(() => {
      hook.result.current.setState(undefined);
    });
    expect(hook.result.current.state).toBeUndefined();

    act(() => hook.result.current.setState('value'));
    expect(hook.result.current.state).toBe('value');
    act(() => hook.result.current.setState(undefined));
    expect(hook.result.current.state).toBeUndefined();
  });

  test.each([false, true])(
    'should use stored preferences for updates on mount and key change (StrictMode: %s)',
    (reactStrictMode) => {
      const storage = new TestStorage();
      storage.setItem('preferences', JSON.stringify({ theme: 'dark' }));
      const useStorageState = createUseStorageState(() => storage);

      const { result, rerender, unmount } = renderHook(
        ({ key, locale }) => {
          const [preferences, setPreferences] = useStorageState<Record<string, string>>(key, {
            defaultValue: {},
            getInitialValueInEffect: true,
          });
          useEffect(() => {
            setPreferences((prev) => ({ ...prev, locale }));
          }, [locale, setPreferences]);
          return preferences;
        },
        { initialProps: { key: 'preferences', locale: 'en' }, reactStrictMode },
      );

      const expected = { theme: 'dark', locale: 'en' };
      expect(result.current).toEqual(expected);
      expect(storage.getItem('preferences')).toBe(JSON.stringify(expected));

      storage.setItem('other', JSON.stringify({ theme: 'light' }));
      rerender({ key: 'other', locale: 'fr' });
      const other = { theme: 'light', locale: 'fr' };
      expect(result.current).toEqual(other);
      expect(storage.getItem('other')).toBe(JSON.stringify(other));
      expect(storage.getItem('preferences')).toBe(JSON.stringify(expected));
      unmount();
    },
  );

  test('should apply a functional update to a storage event in the same batch', () => {
    const storage = new TestStorage();
    const useStorageState = createUseStorageState(() => storage);
    const { result, unmount } = renderHook(
      () => {
        const [, write] = useStorageState<number>('count');
        const [, writeOther] = useStorageState<number>('other');
        const [count, update] = useStorageState('count', {
          defaultValue: () => 0,
          getInitialValueInEffect: true,
          listenStorageChange: true,
        });
        return { count, write, writeOther, update };
      },
      { reactStrictMode: true },
    );

    act(() => {
      result.current.write(5);
      // An event for another key must not reload an unrelated change.
      storage.setItem('count', '10');
      result.current.writeOther(1);
      result.current.update((prev = 0) => prev + 1);
    });
    expect(result.current.count).toBe(6);
    expect(storage.getItem('count')).toBe('6');
    unmount();
  });

  test('should keep the default when storage access is denied on mount', () => {
    const denied = new Error('Storage access denied');
    const useStorageState = createUseStorageState(() => {
      throw denied;
    });
    const onError = vi.fn();
    const { result, unmount } = renderHook(
      () =>
        useStorageState('key', {
          defaultValue: 'fallback',
          getInitialValueInEffect: true,
          onError,
        }),
      { reactStrictMode: true },
    );
    expect(result.current[0]).toBe('fallback');
    expect(onError).toHaveBeenCalledWith(denied);
    unmount();
  });

  test('should report read and write errors during a mount update', () => {
    const storage = new TestStorage();
    storage.setItem('count', 'invalid JSON');
    const full = new Error('Storage full');
    vi.spyOn(storage, 'setItem').mockImplementation(() => {
      throw full;
    });
    const onError = vi.fn();
    const useStorageState = createUseStorageState(() => storage);
    const { result, unmount } = renderHook(
      () => {
        const [count, update] = useStorageState('count', {
          defaultValue: 1,
          getInitialValueInEffect: true,
          onError,
        });
        useEffect(() => {
          update((prev = 0) => prev + 1);
        }, [update]);
        return count;
      },
      { reactStrictMode: true },
    );
    expect(result.current).toBe(2);
    expect(onError).toHaveBeenCalledWith(expect.any(SyntaxError));
    expect(onError).toHaveBeenCalledWith(full);
    unmount();
  });

  test('should not read storage in SSR when getInitialValueInEffect is true', () => {
    const storage = new TestStorage();
    storage.setItem('key', JSON.stringify('stored-value'));
    const getItemSpy = vi.spyOn(storage, 'getItem');
    const useStorageState = createUseStorageState(() => storage);

    const Demo = () => {
      const [state] = useStorageState('key', {
        defaultValue: 'default-value',
        getInitialValueInEffect: true,
      });

      return createElement('span', null, state);
    };

    const html = renderToString(createElement(Demo));

    expect(html).toContain('default-value');
    expect(getItemSpy).not.toHaveBeenCalled();
  });

  test('should read storage in SSR when getInitialValueInEffect is false', () => {
    const storage = new TestStorage();
    storage.setItem('key', JSON.stringify('stored-value'));
    const getItemSpy = vi.spyOn(storage, 'getItem');
    const useStorageState = createUseStorageState(() => storage);

    const Demo = () => {
      const [state] = useStorageState('key', {
        defaultValue: 'default-value',
      });

      return createElement('span', null, state);
    };

    const html = renderToString(createElement(Demo));

    expect(html).toContain('stored-value');
    expect(getItemSpy).toHaveBeenCalledWith('key');
  });
});
