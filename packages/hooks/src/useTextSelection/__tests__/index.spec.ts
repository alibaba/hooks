import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import useTextSelection from '../index';

// test about Resize Observer see https://github.com/que-etc/resize-observer-polyfill/tree/master/tests
describe('useTextSelection', () => {
  function downMouse(x: number, y: number, options?: MouseEventInit) {
    act(() => {
      document.dispatchEvent(
        new MouseEvent('mousedown', {
          clientX: x,
          clientY: y,
          screenX: x,
          screenY: y,
          ...options,
        }),
      );
    });
  }

  function upMouse(x: number, y: number) {
    act(() => {
      document.dispatchEvent(
        new MouseEvent('mouseup', {
          clientX: x,
          clientY: y,
          screenX: x,
          screenY: y,
        }),
      );
    });
  }

  function initGetSelection({ top = 0, left = 0, height = 0, width = 0, text = 'hello world!' }) {
    // TODO
    // @ts-ignore
    window.getSelection = () => {
      return {
        toString: () => {
          return text;
        },
        rangeCount: text.length,
        removeAllRanges: () => {},
        getRangeAt: (index: number) => {
          return {
            getBoundingClientRect: () => {
              return {
                top,
                left,
                bottom: top + height,
                right: left + width,
                height,
                width,
              };
            },
          };
        },
      };
    };
  }

  test('on textSelection', async () => {
    initGetSelection({ left: 10, top: 10, height: 100, width: 100, text: 'on textSelection' });

    // TODO
    // @ts-ignore
    const hook = renderHook(() => useTextSelection(() => document));

    expect(hook.result.current.text).toBe('');
    expect(hook.result.current.left).toBeNaN();
    expect(hook.result.current.right).toBeNaN();
    expect(hook.result.current.top).toBeNaN();
    expect(hook.result.current.bottom).toBeNaN();
    expect(hook.result.current.height).toBeNaN();
    expect(hook.result.current.width).toBeNaN();

    downMouse(0, 0);
    upMouse(100, 100);

    expect(hook.result.current.left).toBe(10);
    expect(hook.result.current.text).toBe('on textSelection');
    hook.unmount();
  });

  test('keep/cancel the selected text range', async () => {
    initGetSelection({ text: 'aaa' });

    const hook = renderHook(() => useTextSelection(() => document));

    expect(hook.result.current.text).toBe('');
    downMouse(0, 0);
    upMouse(100, 100);
    expect(hook.result.current.text).toBe('aaa');

    // trigger the secondary button of mouse (usually the right button)
    downMouse(0, 0, { button: 2 });
    expect(hook.result.current.text).toBe('aaa');

    // // trigger the main button of mouse (usually the left button)
    downMouse(0, 0, { button: 0 });
    expect(hook.result.current.text).toBe('');

    hook.unmount();
  });

  describe('when the mouse is released outside the target', () => {
    let container: HTMLDivElement;
    let target: HTMLParagraphElement;
    let outside: HTMLParagraphElement;

    beforeEach(() => {
      container = document.createElement('div');
      container.innerHTML = '<p>inside</p><p>outside</p>';
      document.body.appendChild(container);
      [target, outside] = Array.from(container.querySelectorAll('p'));
    });

    afterEach(() => {
      container.remove();
      vi.restoreAllMocks();
    });

    function drag(from: Element, to: Element, startNode: Node, endNode: Node) {
      const range = document.createRange();
      range.setStart(startNode, 0);
      range.setEnd(endNode, endNode.textContent!.length);
      range.getBoundingClientRect = () => new DOMRect(10, 20, 30, 40);
      vi.spyOn(window, 'getSelection').mockReturnValue({
        rangeCount: 1,
        getRangeAt: () => range,
        removeAllRanges: () => {},
        toString: () => range.toString(),
      } as unknown as Selection);
      act(() => {
        from.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
        to.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
      });
    }

    test('should report the text selected in the target', () => {
      const { result } = renderHook(() => useTextSelection(target));

      drag(target, outside, target.firstChild!, target.firstChild!);

      expect(result.current).toEqual({
        text: 'inside',
        left: 10,
        top: 20,
        right: 40,
        bottom: 60,
        width: 30,
        height: 40,
      });
    });

    test('should ignore a selection that extends beyond the target', () => {
      const { result } = renderHook(() => useTextSelection(target));

      drag(target, outside, target.firstChild!, outside.firstChild!);

      expect(result.current.text).toBe('');
    });

    test('should ignore a selection that starts outside the target', () => {
      const { result } = renderHook(() => useTextSelection(target));

      drag(outside, outside, target.firstChild!, target.firstChild!);

      expect(result.current.text).toBe('');
    });

    test('should stop listening after unmount', () => {
      const removeEventListener = vi.spyOn(document, 'removeEventListener');
      const { unmount } = renderHook(() => useTextSelection(target));

      unmount();

      expect(removeEventListener).toHaveBeenCalledWith('mouseup', expect.any(Function));
    });
  });
});
