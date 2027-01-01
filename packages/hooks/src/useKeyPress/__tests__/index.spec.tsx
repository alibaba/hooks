import { fireEvent, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import useKeyPress from '../index';

const callback = vi.fn();

afterEach(() => {
  callback.mockClear();
});

describe('useKeyPress ', () => {
  test('test single key', async () => {
    const { unmount } = renderHook(() => useKeyPress(['c'], callback));
    fireEvent.keyDown(document, { key: 'c', keyCode: 67 });
    expect(callback.mock.calls.length).toBe(1);
    unmount();
  });

  test('test standard key aliases', async () => {
    const { unmount } = renderHook(() => useKeyPress(['arrowleft', 'escape'], callback));
    fireEvent.keyDown(document, { key: 'ArrowLeft', keyCode: 37 });
    fireEvent.keyDown(document, { key: 'Escape', keyCode: 27 });
    expect(callback.mock.calls.length).toBe(2);
    unmount();
  });

  test('test standard vs legacy key aliases', async () => {
    const aliasCallback = vi.fn();
    const { unmount } = renderHook(() =>
      useKeyPress(
        [
          'control',
          'ctrl',
          'escape',
          'esc',
          'arrowleft',
          'leftarrow',
          'spacebar',
          'space',
          'contextmenu',
          'selectkey',
          'pause',
          'pausebreak',
        ],
        aliasCallback,
      ),
    );

    fireEvent.keyDown(document, { key: 'Control', keyCode: 17, ctrlKey: true });
    fireEvent.keyDown(document, { key: 'Escape', keyCode: 27 });
    fireEvent.keyDown(document, { key: 'ArrowLeft', keyCode: 37 });
    fireEvent.keyDown(document, { key: ' ', keyCode: 32 });
    fireEvent.keyDown(document, { key: 'ContextMenu', keyCode: 93 });
    fireEvent.keyDown(document, { key: 'Pause', keyCode: 19 });

    // each event should match once (first alias hit)
    expect(aliasCallback.mock.calls.length).toBe(6);
    unmount();
  });

  test('test modifier key', async () => {
    const { unmount } = renderHook(() => useKeyPress(['ctrl'], callback));
    fireEvent.keyDown(document, { key: 'ctrl', keyCode: 17, ctrlKey: true });
    expect(callback.mock.calls.length).toBe(1);
    unmount();
  });

  test('test combination keys', async () => {
    const hook1 = renderHook(() => useKeyPress(['shift.c'], callback));
    const hook2 = renderHook(() => useKeyPress(['shift'], callback));
    const hook3 = renderHook(() => useKeyPress(['c'], callback));

    fireEvent.keyDown(document, { key: 'c', shiftKey: true, keyCode: 67 });

    expect(callback.mock.calls.length).toBe(3);
    hook1.unmount();
    hook2.unmount();
    hook3.unmount();
  });

  test('test combination keys by exact match', async () => {
    const callbackShift = vi.fn();
    const callbackC = vi.fn();
    const callbackMulti = vi.fn();
    const hook1 = renderHook(() => useKeyPress(['shift.c'], callback, { exactMatch: true }));
    const hook2 = renderHook(() => useKeyPress(['shift'], callbackShift, { exactMatch: true }));
    const hook3 = renderHook(() => useKeyPress(['c'], callbackC, { exactMatch: true }));
    const hook4 = renderHook(() => useKeyPress(['ctrl.shift.c'], callbackMulti));

    fireEvent.keyDown(document, { key: 'c', shiftKey: true, keyCode: 67 });
    /**
     * 只有 shift.c 才会触发，shift 和 c 都不应该触发
     */
    expect(callback.mock.calls.length).toBe(1);
    expect(callbackShift.mock.calls.length).toBe(0);
    expect(callbackC.mock.calls.length).toBe(0);

    callback.mockClear();
    fireEvent.keyDown(document, {
      key: 'c',
      ctrlKey: true,
      shiftKey: true,
      keyCode: 67,
    });
    expect(callbackMulti.mock.calls.length).toBe(1);
    expect(callback.mock.calls.length).toBe(0);
    expect(callbackC.mock.calls.length).toBe(0);

    hook1.unmount();
    hook2.unmount();
    hook3.unmount();
    hook4.unmount();
  });

  test('test multiple keys', async () => {
    const { unmount } = renderHook(() => useKeyPress(['0', 65], callback));
    fireEvent.keyDown(document, { key: '0', keyCode: 48 });
    fireEvent.keyDown(document, { key: 'a', keyCode: 65 });
    expect(callback.mock.calls.length).toBe(2);
    unmount();
  });

  test('meta key should be work in keyup event', async () => {
    renderHook(() =>
      useKeyPress(['meta'], callback, {
        events: ['keyup'],
      }),
    );

    fireEvent.keyUp(document, { key: 'meta', keyCode: 91, metaKey: false });
    expect(callback).toHaveBeenCalled();
  });

  test('shift key should work in keyup event with exactMatch', async () => {
    renderHook(() =>
      useKeyPress(['shift'], callback, {
        events: ['keyup'],
        exactMatch: true,
      }),
    );

    fireEvent.keyUp(document, { key: 'Shift', keyCode: 16, shiftKey: false });
    expect(callback).toHaveBeenCalled();
  });

  test('ctrl key should work in keyup event with exactMatch', async () => {
    renderHook(() =>
      useKeyPress(['ctrl'], callback, {
        events: ['keyup'],
        exactMatch: true,
      }),
    );

    fireEvent.keyUp(document, { key: 'Control', keyCode: 17, ctrlKey: false });
    expect(callback).toHaveBeenCalled();
  });

  test('alt key should work in keyup event with exactMatch', async () => {
    renderHook(() =>
      useKeyPress(['alt'], callback, {
        events: ['keyup'],
        exactMatch: true,
      }),
    );

    fireEvent.keyUp(document, { key: 'Alt', keyCode: 18, altKey: false });
    expect(callback).toHaveBeenCalled();
  });

  test.each([
    ['shift.c', { key: 'c', keyCode: 67, shiftKey: true }],
    ['ctrl.c', { key: 'c', keyCode: 67, ctrlKey: true }],
    ['alt.c', { key: 'c', keyCode: 67, altKey: true }],
    ['meta.c', { key: 'c', keyCode: 67, metaKey: true }],
  ])('%s should work in keyup event', async (keyFilter, event) => {
    renderHook(() =>
      useKeyPress([keyFilter], callback, {
        events: ['keyup'],
        exactMatch: true,
      }),
    );

    fireEvent.keyUp(document, event);
    expect(callback).toHaveBeenCalled();
  });

  test.each([
    ['control.c', { key: 'c', keyCode: 67, ctrlKey: true }],
    ['Control.c', { key: 'c', keyCode: 67, ctrlKey: true }],
    ['Shift.Enter', { key: 'Enter', keyCode: 13, shiftKey: true }],
    ['Alt.ArrowUp', { key: 'ArrowUp', keyCode: 38, altKey: true }],
    ['Meta.Control.c', { key: 'c', keyCode: 67, metaKey: true, ctrlKey: true }],
  ])('%s should match a combination with standard key names', (keyFilter, event) => {
    const exactCallback = vi.fn();
    const hook1 = renderHook(() => useKeyPress(keyFilter, callback));
    const hook2 = renderHook(() => useKeyPress(keyFilter, exactCallback, { exactMatch: true }));

    fireEvent.keyDown(document, { key: event.key, keyCode: event.keyCode });
    expect(callback).not.toHaveBeenCalled();

    fireEvent.keyDown(document, event);
    expect(callback).toHaveBeenCalledTimes(1);
    expect(callback).toHaveBeenCalledWith(expect.anything(), keyFilter);
    expect(exactCallback).toHaveBeenCalledTimes(1);
    hook1.unmount();
    hook2.unmount();
  });

  test('a standard modifier name alone should not match other keys pressed with it', () => {
    const { unmount } = renderHook(() => useKeyPress(['Shift', 'control'], callback));

    fireEvent.keyDown(document, { key: 'A', keyCode: 65, shiftKey: true });
    fireEvent.keyDown(document, { key: 'c', keyCode: 67, ctrlKey: true });
    expect(callback).not.toHaveBeenCalled();
    fireEvent.keyDown(document, { key: 'Shift', keyCode: 16, shiftKey: true });
    expect(callback).toHaveBeenCalledTimes(1);
    unmount();
  });

  test('modifier key keyup should respect other held modifiers with exactMatch', async () => {
    renderHook(() =>
      useKeyPress(['shift'], callback, {
        events: ['keyup'],
        exactMatch: true,
      }),
    );

    fireEvent.keyUp(document, {
      key: 'Shift',
      keyCode: 16,
      shiftKey: false,
      ctrlKey: true,
    });
    expect(callback).not.toHaveBeenCalled();
  });

  test('test `keyFilter` function parameter', async () => {
    const callback1 = vi.fn();
    const callback2 = vi.fn();

    // all keys can trigger callback
    const hook1 = renderHook(() => useKeyPress(() => true, callback1));
    fireEvent.keyDown(document, { key: '0', keyCode: 48 });
    fireEvent.keyDown(document, { key: 'a', keyCode: 65 });
    expect(callback1.mock.calls.length).toBe(2);

    // only some keys can trigger callback
    const hook2 = renderHook(() => useKeyPress((e) => ['0', 'meta'].includes(e.key), callback2));
    fireEvent.keyDown(document, { key: '0', keyCode: 48 });
    fireEvent.keyDown(document, { key: '1', keyCode: 49 });
    fireEvent.keyDown(document, { key: 'ctrl', keyCode: 17, ctrlKey: true });
    fireEvent.keyDown(document, { key: 'meta', keyCode: 91, metaKey: true });
    expect(callback2.mock.calls.length).toBe(2);

    hook1.unmount();
    hook2.unmount();
  });

  test('test key in `eventHandler` parameter', async () => {
    let pressedKey;
    const KEYS = ['c', 'shift.c', 'shift.ctrl.c'];
    const callbackKey = (e: any, key: any) => {
      pressedKey = key;
    };

    // test `exactMatch: true` props
    const hook1 = renderHook(() => useKeyPress(KEYS, callbackKey, { exactMatch: true }));
    fireEvent.keyDown(document, { key: 'c', keyCode: 67 });
    expect(pressedKey).toBe('c');
    fireEvent.keyDown(document, { key: 'c', keyCode: 67, shiftKey: true });
    expect(pressedKey).toBe('shift.c');
    fireEvent.keyDown(document, {
      key: 'c',
      keyCode: 67,
      shiftKey: true,
      ctrlKey: true,
    });
    expect(pressedKey).toBe('shift.ctrl.c');

    // test `exactMatch: false`(default) props
    const hook2 = renderHook(() => useKeyPress(KEYS, callbackKey));
    fireEvent.keyDown(document, { key: 'c', keyCode: 67 });
    expect(pressedKey).toBe('c');
    fireEvent.keyDown(document, { key: 'c', keyCode: 67, shiftKey: true });
    expect(pressedKey).toBe('c');
    fireEvent.keyDown(document, {
      key: 'c',
      keyCode: 67,
      shiftKey: true,
      ctrlKey: true,
    });
    expect(pressedKey).toBe('c');

    hook2.unmount();
    hook1.unmount();
  });
});
