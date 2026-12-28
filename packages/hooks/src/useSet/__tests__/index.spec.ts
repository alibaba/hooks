import { act, renderHook } from '@testing-library/react';
import { describe, expect, test } from 'vitest';
import useSet from '../index';

const setUp = <K>(initialSet?: Iterable<K>) => renderHook(() => useSet(initialSet));

describe('useSet', () => {
  test.each([false, true])(
    'restores iterator values across renders and resets (StrictMode: %s)',
    (reactStrictMode) => {
      const entries = [{ id: 1 }, { id: 2 }];
      const initial = entries.values();
      const { result, rerender, unmount } = renderHook((input: typeof initial) => useSet(input), {
        initialProps: initial,
        reactStrictMode,
      });
      const [first, { reset, remove }] = result.current;
      expect([...first]).toEqual(entries);
      act(() => remove(entries[0]));
      rerender(initial);
      expect(result.current[0].has(entries[0])).toBe(false);
      act(reset);
      const restored = result.current[0];
      expect(restored).not.toBe(first);
      expect([...restored]).toEqual(entries);
      act(reset);
      expect(result.current[0]).not.toBe(restored);
      expect(result.current[0].has(entries[0])).toBe(true);

      const replacement = entries.slice(1).values();
      rerender(replacement);
      replacement.next();
      expect(result.current[0].size).toBe(2);
      act(reset);
      expect([...result.current[0]]).toEqual(entries.slice(1));
      rerender(initial);
      act(reset);
      expect([...result.current[0]]).toEqual(entries);
      unmount();

      const remount = renderHook(() => useSet(initial), { reactStrictMode });
      expect([...remount.result.current[0]]).toEqual(entries);
      remount.unmount();
    },
  );

  test('reads the current values of a reusable array on reset', () => {
    const initial = [1];
    const { result, unmount } = renderHook(() => useSet(initial), { reactStrictMode: true });
    initial.push(2);
    act(result.current[1].reset);
    expect([...result.current[0]]).toEqual(initial);
    unmount();
  });

  test('distinguishes iterables that return the same iterator from reusable ones', () => {
    const values = [1, 2];
    const iterator = values.values();
    const once = { [Symbol.iterator]: () => iterator };
    const reusable = { [Symbol.iterator]: () => values.values() };
    const { result, unmount } = renderHook(() => [useSet(once), useSet(reusable)], {
      reactStrictMode: true,
    });
    values.push(3);
    act(() => {
      result.current[0][1].reset();
      result.current[1][1].reset();
    });
    expect([...result.current[0][0]]).toEqual([1, 2]);
    expect([...result.current[1][0]]).toEqual([1, 2, 3]);
    unmount();
  });

  test('should init set and utils', () => {
    const { result } = setUp([1, 2]);
    const [set, utils] = result.current;

    expect(set).toEqual(new Set([1, 2]));
    expect(utils).toStrictEqual({
      add: expect.any(Function),
      remove: expect.any(Function),
      reset: expect.any(Function),
    });
  });

  test('should init empty set if no initial set provided', () => {
    const { result } = setUp();
    expect(result.current[0]).toEqual(new Set());

    const { result: result1 } = setUp(undefined);
    expect(result1.current[0]).toEqual(new Set());
  });

  test('should have an initially provided key', () => {
    const { result } = setUp(['a']);
    const [set] = result.current;

    let value = false;
    act(() => {
      value = set.has('a');
    });

    expect(value).toBe(true);
  });

  test('should have an added key', () => {
    const { result } = setUp();

    act(() => {
      result.current[1].add('newKey');
    });

    let value = false;
    act(() => {
      value = result.current[0].has('newKey');
    });

    expect(value).toBe(true);
  });

  test('should get false for non-existing key', () => {
    const { result } = setUp(['a']);
    const [set] = result.current;

    let value = true;
    act(() => {
      value = set.has('nonExisting');
    });

    expect(value).toBe(false);
  });

  test('should add a new key', () => {
    const { result } = setUp(['oldKey']);
    const [, utils] = result.current;

    act(() => {
      utils.add('newKey');
    });

    expect(result.current[0]).toEqual(new Set(['oldKey', 'newKey']));
  });

  test('should work if setting existing key', () => {
    const { result } = setUp(['oldKey']);
    const [, utils] = result.current;

    act(() => {
      utils.add('oldKey');
    });

    expect(result.current[0]).toEqual(new Set(['oldKey']));
  });

  test('should remove existing key', () => {
    const { result } = setUp([1, 2]);
    const [, utils] = result.current;

    act(() => {
      utils.remove(2);
    });

    expect(result.current[0]).toEqual(new Set([1]));
  });

  test('should do nothing if removing non-existing key', () => {
    const { result } = setUp(['a', 'b']);
    const [, utils] = result.current;

    act(() => {
      utils.remove('nonExisting');
    });

    expect(result.current[0]).toEqual(new Set(['a', 'b']));
  });

  test.each([
    { initial: ['keep'], first: 'add', second: 'remove', expected: ['keep'] },
    { initial: ['keep', 'item'], first: 'remove', second: 'add', expected: ['keep', 'item'] },
  ] as const)(
    'should apply $first then $second to the same key in one batch',
    ({ initial, first, second, expected }) => {
      const { result } = setUp<string>(initial);
      const [originalSet, actions] = result.current;

      act(() => {
        actions[first]('item');
        actions[second]('item');
      });

      expect(result.current[0]).toEqual(new Set(expected));
      expect(originalSet).toEqual(new Set(initial));
    },
  );

  test('should preserve the set reference for no-op updates', () => {
    const { result } = setUp(['item']);
    const [originalSet, actions] = result.current;

    act(() => {
      actions.add('item');
      actions.remove('missing');
    });

    expect(result.current[0]).toBe(originalSet);
  });

  test('should reset to initial set provided', () => {
    const { result } = setUp([1]);
    const [, utils] = result.current;

    act(() => {
      utils.add(2);
    });

    expect(result.current[0]).toEqual(new Set([1, 2]));

    act(() => {
      utils.reset();
    });

    expect(result.current[0]).toEqual(new Set([1]));
  });

  test('should memoized its utils methods', () => {
    const { result } = setUp(['a', 'b']);
    const [, utils] = result.current;
    const { add, remove, reset } = utils;

    act(() => {
      add('foo');
    });

    expect(result.current[1].add).toBe(add);
    expect(result.current[1].remove).toBe(remove);
    expect(result.current[1].reset).toBe(reset);
  });
});
