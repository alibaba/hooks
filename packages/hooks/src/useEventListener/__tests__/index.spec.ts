import { renderHook } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import useEventListener from '../index';

describe('useEventListener', () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    document.body.removeChild(container);
  });

  test('test on click listener', async () => {
    let state: number = 0;
    const onClick = () => {
      state++;
    };
    const { rerender, unmount } = renderHook(() =>
      useEventListener('click', onClick, { target: () => container }),
    );

    document.body.click();
    expect(state).toBe(0);
    rerender();
    container.click();
    expect(state).toBe(1);
    unmount();
    document.body.click();
    expect(state).toBe(1);
  });

  test('test on event list listener', async () => {
    let state: number = 0;
    const onClick = () => {
      state++;
    };
    const onKeydown = () => {
      state++;
    };
    const { rerender, unmount } = renderHook(
      () => (
        useEventListener('click', onClick, { target: () => container }),
        useEventListener('keydown', onKeydown, { target: () => container })
      ),
    );

    document.body.click();
    document.body.dispatchEvent(new KeyboardEvent('keydown'));
    expect(state).toBe(0);
    rerender();
    container.click();
    container.dispatchEvent(new KeyboardEvent('keydown'));
    expect(state).toBe(2);
    unmount();
    document.body.click();
    document.body.dispatchEvent(new KeyboardEvent('keydown'));
    expect(state).toBe(2);
  });

  test('test "enable" parameter', () => {
    let state = 0;
    let enable = true;
    const onClick = () => state++;
    const { rerender, unmount } = renderHook(() =>
      useEventListener('click', onClick, { target: () => container, enable }),
    );

    document.body.click();
    expect(state).toBe(0);
    container.click();
    expect(state).toBe(1);

    enable = false;
    rerender();
    container.click();
    expect(state).toBe(1);
    unmount();
  });

  // Type regression guard: this call should type-check when event generic is explicit
  // and `target` is a ref. Runtime assertion only verifies listener still works.
  test('should support ref target with explicit event generic', () => {
    let state = 0;
    const onScroll = () => {
      state++;
    };

    const { unmount } = renderHook(() => {
      const target = useRef<HTMLDivElement>(container);
      useEventListener<'scroll'>('scroll', onScroll, { target });
    });

    container.dispatchEvent(new Event('scroll'));
    expect(state).toBe(1);

    unmount();
    container.dispatchEvent(new Event('scroll'));
    expect(state).toBe(1);
  });

  test('should not re-attach once listeners after rerender with an inline event array', () => {
    let count = 0;
    const onEvent = () => {
      count++;
    };
    const { rerender, unmount } = renderHook(
      ({ tick }) => {
        void tick;
        useEventListener(['click', 'focus'], onEvent, { target: () => container, once: true });
        return tick;
      },
      { initialProps: { tick: 0 } },
    );

    container.click();
    container.dispatchEvent(new Event('focus'));
    expect(count).toBe(2);

    rerender({ tick: 1 });
    container.click();
    container.dispatchEvent(new Event('focus'));
    expect(count).toBe(2);

    unmount();
  });

  test('should re-bind listeners when inline event array contents change', () => {
    let clicks = 0;
    let focuses = 0;
    const { rerender } = renderHook(
      ({ events }: { events: string[] }) =>
        useEventListener(
          events,
          (ev) => {
            if (ev.type === 'click') clicks++;
            if (ev.type === 'focus') focuses++;
          },
          { target: () => container },
        ),
      { initialProps: { events: ['click'] } },
    );

    container.click();
    container.dispatchEvent(new Event('focus'));
    expect(clicks).toBe(1);
    expect(focuses).toBe(0);

    rerender({ events: ['focus'] });
    container.click();
    container.dispatchEvent(new Event('focus'));
    expect(clicks).toBe(1);
    expect(focuses).toBe(1);
  });
});
