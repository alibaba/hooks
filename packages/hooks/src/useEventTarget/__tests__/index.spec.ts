import { act, renderHook } from '@testing-library/react';
import { describe, expect, test, vi } from 'vitest';
import useEventTarget from '../index';

describe('useEventTarget', () => {
  test('should work without initial value', async () => {
    const hook = renderHook(() => useEventTarget());
    expect(hook.result.current[0]).toBeUndefined();
    act(() => {
      hook.result.current[1].onChange({ target: { value: 'abc' } });
    });
    expect(hook.result.current[0]).toBe('abc');
  });

  test('should work with initial value', async () => {
    const hook = renderHook(() => useEventTarget({ initialValue: 'abc' }));
    expect(hook.result.current[0]).toBe('abc');
    act(() => {
      hook.result.current[1].onChange({ target: { value: 'def' } });
    });
    expect(hook.result.current[0]).toBe('def');
    act(() => {
      hook.result.current[1].reset();
    });
    expect(hook.result.current[0]).toBe('abc');
  });

  test('should work with transformer', () => {
    const hook = renderHook(() =>
      useEventTarget({
        transformer: (str: string) => str.toUpperCase(),
      }),
    );

    expect(hook.result.current[0]).toBeUndefined();
    act(() => {
      hook.result.current[1].onChange({ target: { value: 'def' } });
    });
    expect(hook.result.current[0]).toBe('DEF');
  });

  test('should be able to transform to any type', () => {
    const hook = renderHook(() =>
      useEventTarget<string, number>({
        transformer: (num: number) => String(num),
      }),
    );
    expect(hook.result.current[0]).toBeUndefined();
    act(() => {
      hook.result.current[1].onChange({ target: { value: 123 } });
    });
    expect(hook.result.current[0]).toBe('123');
  });

  test('should store and reset function values without invoking them', () => {
    const initialValue = vi.fn(() => 'initial');
    const nextValue = vi.fn(() => 'next');
    const hook = renderHook(() => useEventTarget({ initialValue }));
    expect(hook.result.current[0]).toBe(initialValue);
    act(() => hook.result.current[1].onChange({ target: { value: nextValue } }));
    expect(hook.result.current[0]).toBe(nextValue);
    act(() => hook.result.current[1].reset());
    expect(hook.result.current[0]).toBe(initialValue);
    expect(initialValue).not.toHaveBeenCalled();
    expect(nextValue).not.toHaveBeenCalled();
  });

  test('should store a function event value without an initial value', () => {
    const nextValue = vi.fn(() => 'next');
    const hook = renderHook(() => useEventTarget<typeof nextValue>());
    expect(hook.result.current[0]).toBeUndefined();
    act(() => hook.result.current[1].onChange({ target: { value: nextValue } }));
    expect(hook.result.current[0]).toBe(nextValue);
    expect(nextValue).not.toHaveBeenCalled();
  });

  test('should store the function returned by a transformer without invoking it', () => {
    const transformedValue = vi.fn(() => 'transformed');
    const transformer = vi.fn((_value: string) => transformedValue);
    const hook = renderHook(() => useEventTarget({ transformer }));
    expect(hook.result.current[0]).toBeUndefined();
    act(() => hook.result.current[1].onChange({ target: { value: 'abc' } }));
    expect(transformer).toHaveBeenCalledTimes(1);
    expect(transformer).toHaveBeenCalledWith('abc');
    expect(hook.result.current[0]).toBe(transformedValue);
    expect(transformedValue).not.toHaveBeenCalled();
    act(() => hook.result.current[1].reset());
    expect(hook.result.current[0]).toBeUndefined();
  });
});
