import { fireEvent, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import type { BasicTarget } from '../../utils/domTarget';
import type { Options } from '../index';
import useDrag from '../index';

const setup = <T>(data: T, target: BasicTarget, options?: Options) =>
  renderHook((newData: T) => useDrag(newData ? newData : data, target, options));

const events: Record<string, (event: any) => void> = {};
const mockTarget = {
  addEventListener: vi.fn((event, callback) => {
    events[event] = callback;
  }),
  removeEventListener: vi.fn((event) => {
    Reflect.deleteProperty(events, event);
  }),
  setAttribute: vi.fn(),
};

describe('useDrag', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });
  test('should add/remove listener on mount/unmount', () => {
    const { unmount } = setup(1, mockTarget as any);
    expect(mockTarget.addEventListener).toHaveBeenCalled();
    expect(mockTarget.addEventListener.mock.calls[0][0]).toBe('dragstart');
    expect(mockTarget.addEventListener.mock.calls[1][0]).toBe('dragend');
    expect(mockTarget.setAttribute).toHaveBeenCalledWith('draggable', 'true');
    unmount();
    expect(mockTarget.removeEventListener).toHaveBeenCalled();
  });

  test('should trigger drag callback', () => {
    const onDragStart = vi.fn();
    const onDragEnd = vi.fn();
    const mockEvent = {
      dataTransfer: {
        setData: vi.fn(),
      },
    };
    const hook = setup(1, mockTarget as any, {
      onDragStart,
      onDragEnd,
    });
    events.dragstart(mockEvent);
    expect(onDragStart).toHaveBeenCalled();
    expect(mockEvent.dataTransfer.setData).toHaveBeenCalledWith('custom', '1');
    events.dragend(mockEvent);
    expect(onDragEnd).toHaveBeenCalled();

    hook.rerender(2);

    events.dragstart(mockEvent);
    expect(onDragStart).toHaveBeenCalled();
    expect(mockEvent.dataTransfer.setData).toHaveBeenLastCalledWith('custom', '2');
    events.dragend(mockEvent);
    expect(onDragEnd).toHaveBeenCalled();
  });

  test('should update and remove the drag image on the same target', () => {
    const target = document.createElement('div');
    const dataTransfer = { setData: vi.fn(), setDragImage: vi.fn() };
    const initialProps: Options = { dragImage: { image: '/preview.png' } };
    const { rerender, unmount } = renderHook((options: Options) => useDrag(1, target, options), {
      initialProps,
    });

    fireEvent.dragStart(target, { dataTransfer });
    const preview = dataTransfer.setDragImage.mock.calls[0][0];
    expect(preview.getAttribute('src')).toBe('/preview.png');
    expect(dataTransfer.setDragImage).toHaveBeenCalledWith(preview, 0, 0);

    rerender({ dragImage: { image: '/preview.png', offsetX: 8, offsetY: 12 } });
    fireEvent.dragStart(target, { dataTransfer });
    expect(dataTransfer.setDragImage).toHaveBeenLastCalledWith(preview, 8, 12);

    const element = document.createElement('span');
    rerender({ dragImage: { image: element } });
    fireEvent.dragStart(target, { dataTransfer });
    expect(dataTransfer.setDragImage).toHaveBeenLastCalledWith(element, 0, 0);

    rerender({});
    fireEvent.dragStart(target, { dataTransfer });
    expect(dataTransfer.setDragImage).toHaveBeenCalledTimes(3);
    expect(dataTransfer.setData).toHaveBeenCalledTimes(4);
    unmount();
  });

  test(`should not work when target don't support addEventListener method`, () => {
    Object.defineProperty(mockTarget, 'addEventListener', {
      get() {
        return false;
      },
    });
    setup(1, mockTarget as any);
    expect(mockTarget.setAttribute).not.toHaveBeenCalled();
  });
});
