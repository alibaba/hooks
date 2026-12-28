import { act, renderHook } from '@testing-library/react';
import { describe, expect, test } from 'vitest';
import useMap from '../index';

const setup = (initialMap?: Iterable<[any, any]>) => renderHook(() => useMap(initialMap));

describe('useMap', () => {
  test.each([false, true])(
    'restores iterator entries across renders and resets (StrictMode: %s)',
    (reactStrictMode) => {
      const value = { id: 1 };
      const entries = [
        [1, value],
        [2, { id: 2 }],
      ] as const;
      const initial = entries.values();
      const { result, rerender, unmount } = renderHook((input: typeof initial) => useMap(input), {
        initialProps: initial,
        reactStrictMode,
      });
      const [first, { reset, remove }] = result.current;
      expect([...first]).toEqual(entries);
      act(() => remove(1));
      rerender(initial);
      expect(result.current[0].has(1)).toBe(false);
      act(reset);
      const restored = result.current[0];
      expect(restored).not.toBe(first);
      expect([...restored]).toEqual(entries);
      act(reset);
      expect(result.current[0]).not.toBe(restored);
      expect(result.current[0].get(1)).toBe(value);

      const replacement = entries.slice(1).values();
      rerender(replacement);
      // Advancing the supplied iterator must not change the captured defaults.
      replacement.next();
      expect(result.current[0].size).toBe(2);
      act(reset);
      expect([...result.current[0]]).toEqual(entries.slice(1));
      rerender(initial);
      act(reset);
      expect([...result.current[0]]).toEqual(entries);
      unmount();

      const remount = renderHook(() => useMap(initial), { reactStrictMode });
      expect([...remount.result.current[0]]).toEqual(entries);
      remount.unmount();
    },
  );

  test('reads the current entries of a reusable map on reset', () => {
    const initial = new Map([[1, 'one']]);
    const { result, unmount } = renderHook(() => useMap(initial), { reactStrictMode: true });
    initial.set(2, 'two');
    act(result.current[1].reset);
    expect(result.current[0]).toEqual(initial);
    expect(result.current[0]).not.toBe(initial);
    unmount();
  });

  test('should init map and utils', () => {
    const { result } = setup([
      ['foo', 'bar'],
      ['a', 1],
    ]);
    const [map, utils] = result.current;

    expect(Array.from(map)).toEqual([
      ['foo', 'bar'],
      ['a', 1],
    ]);
    expect(utils).toStrictEqual({
      get: expect.any(Function),
      set: expect.any(Function),
      setAll: expect.any(Function),
      remove: expect.any(Function),
      reset: expect.any(Function),
    });
  });

  test('should init empty map if not initial object provided', () => {
    const { result } = setup();
    expect([...result.current[0]]).toEqual([]);

    const { result: result2 } = setup(undefined);
    expect([...result2.current[0]]).toEqual([]);
  });

  test('should get corresponding value for initial provided key', () => {
    const { result } = setup([
      ['foo', 'bar'],
      ['a', 1],
    ]);
    const [, utils] = result.current;

    let value: unknown;
    act(() => {
      value = utils.get('a');
    });

    expect(value).toBe(1);
  });

  test('should get corresponding value for existing provided key', () => {
    const { result } = setup([
      ['foo', 'bar'],
      ['a', 1],
    ]);

    act(() => {
      result.current[1].set('a', 99);
    });

    let value: unknown;
    act(() => {
      value = result.current[1].get('a');
    });

    expect(value).toBe(99);
  });

  test('should get undefined for non-existing provided key', () => {
    const { result } = setup([
      ['foo', 'bar'],
      ['a', 1],
    ]);
    const [, utils] = result.current;

    let value: unknown;
    act(() => {
      value = utils.get('nonExisting');
    });

    expect(value).toBeUndefined();
  });

  test('should set new key-value pair', () => {
    const { result } = setup([
      ['foo', 'bar'],
      ['a', 1],
    ]);
    const [, utils] = result.current;

    act(() => {
      utils.set('newKey', 99);
    });

    expect([...result.current[0]]).toEqual([
      ['foo', 'bar'],
      ['a', 1],
      ['newKey', 99],
    ]);
  });

  test('should override current value if setting existing key', () => {
    const { result } = setup([
      ['foo', 'bar'],
      ['a', 1],
    ]);
    const [, utils] = result.current;

    act(() => {
      utils.set('foo', 'qux');
    });

    expect([...result.current[0]]).toEqual([
      ['foo', 'qux'],
      ['a', 1],
    ]);
  });

  test('should set new map', () => {
    const { result } = setup([
      ['foo', 'bar'],
      ['a', 1],
    ]);
    const [, utils] = result.current;

    act(() => {
      utils.setAll([
        ['foo', 'foo'],
        ['a', 2],
      ]);
    });

    expect([...result.current[0]]).toEqual([
      ['foo', 'foo'],
      ['a', 2],
    ]);

    act(() => {
      // @ts-expect-error Exercise a missing argument from JavaScript.
      utils.setAll();
    });
    expect([...result.current[0]]).toEqual([]);
  });

  test('remove should be work', () => {
    const { result } = setup([['msg', 'hello']]);
    const { remove } = result.current[1];
    expect(result.current[0].size).toBe(1);
    act(() => {
      remove('msg');
    });
    expect(result.current[0].size).toBe(0);

    const { result: result2 } = setup([
      ['foo', 'bar'],
      ['a', 1],
      ['b', 2],
      ['c', 3],
    ]);
    const [, utils] = result2.current;

    act(() => {
      utils.remove('a');
    });

    expect([...result2.current[0]]).toEqual([
      ['foo', 'bar'],
      ['b', 2],
      ['c', 3],
    ]);
  });

  test('reset should be work', () => {
    const { result } = setup([['msg', 'hello']]);
    const { set, reset } = result.current[1];
    act(() => {
      set('text', 'new map');
    });
    expect([...result.current[0]]).toEqual([
      ['msg', 'hello'],
      ['text', 'new map'],
    ]);
    act(() => {
      reset();
    });
    expect([...result.current[0]]).toEqual([['msg', 'hello']]);
  });
});
