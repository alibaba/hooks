import { fireEvent, renderHook } from '@testing-library/react';
import { describe, expect, test, vi } from 'vitest';
import useKeyPress from '../index';

vi.mock('../../utils/isAppleDevice', () => ({ default: true }));

describe('useKeyPress on Apple devices', () => {
  test.each([
    ['left Command', 91],
    ['right Command', 93],
    ['Command in Firefox', 224],
  ])('meta should match %s with exactMatch', (_, keyCode) => {
    const callback = vi.fn();
    const { unmount } = renderHook(() =>
      useKeyPress('meta', callback, { events: ['keydown', 'keyup'], exactMatch: true }),
    );

    fireEvent.keyDown(document, { key: 'Meta', keyCode, metaKey: true });
    expect(callback).toHaveBeenCalledTimes(1);
    fireEvent.keyUp(document, { key: 'Meta', keyCode, metaKey: false });
    expect(callback).toHaveBeenCalledTimes(2);
    fireEvent.keyDown(document, { key: 'Meta', keyCode, metaKey: true, shiftKey: true });
    expect(callback).toHaveBeenCalledTimes(2);
    unmount();
  });

  test('the menu key should still match with exactMatch', () => {
    const callback = vi.fn();
    const { unmount } = renderHook(() =>
      useKeyPress('contextmenu', callback, { exactMatch: true }),
    );

    fireEvent.keyDown(document, { key: 'ContextMenu', keyCode: 93 });
    expect(callback).toHaveBeenCalledTimes(1);
    unmount();
  });
});
