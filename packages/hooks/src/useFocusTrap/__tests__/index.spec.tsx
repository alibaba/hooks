// biome-ignore-all lint/a11y/noPositiveTabindex: this suite verifies positive tabindex ordering.
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type React from 'react';
import { useRef } from 'react';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import useFocusTrap, { type Options } from '../index';

const Trap: React.FC<{
  options?: Options;
  children?: React.ReactNode;
}> = ({ options, children }) => {
  const ref = useFocusTrap<HTMLDivElement>(options);
  return (
    <div ref={ref} data-testid="trap">
      {children}
    </div>
  );
};

const Demo: React.FC<{
  active: boolean;
  restoreFocus?: boolean;
  onEscape?: (event: KeyboardEvent) => void;
}> = ({ active, restoreFocus, onEscape }) => (
  <>
    <button type="button">trigger</button>
    <Trap options={{ active, restoreFocus, onEscape }}>
      <button type="button">first</button>
      <button type="button">last</button>
    </Trap>
  </>
);

describe('useFocusTrap', () => {
  beforeEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  test('focuses the first tabbable element and wraps Tab / Shift+Tab', () => {
    render(
      <>
        <button type="button">outside</button>
        <Trap>
          <button type="button">first</button>
          <button type="button">middle</button>
          <button type="button">last</button>
        </Trap>
      </>,
    );

    const first = screen.getByText('first');
    const middle = screen.getByText('middle');
    const last = screen.getByText('last');

    expect(document.activeElement).toBe(first);

    last.focus();
    fireEvent.keyDown(last, { key: 'Tab' });
    expect(document.activeElement).toBe(first);

    first.focus();
    fireEvent.keyDown(first, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(last);

    middle.focus();
    fireEvent.keyDown(middle, { key: 'Tab' });
    expect(document.activeElement).toBe(middle);

    middle.focus();
    fireEvent.keyDown(middle, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(middle);
  });

  test('respects preventDefault from an inner keydown handler', () => {
    render(
      <Trap>
        <button type="button">first</button>
        <button type="button" onKeyDown={(event) => event.preventDefault()}>
          last
        </button>
      </Trap>,
    );

    const last = screen.getByText('last');
    last.focus();
    fireEvent.keyDown(last, { key: 'Tab' });
    expect(document.activeElement).toBe(last);
  });

  test('pulls focus back when it moves outside the container', () => {
    render(
      <>
        <button type="button">outside</button>
        <Trap>
          <button type="button">first</button>
          <button type="button">last</button>
        </Trap>
      </>,
    );

    const outside = screen.getByText('outside');
    const first = screen.getByText('first');

    expect(document.activeElement).toBe(first);
    outside.focus();
    expect(document.activeElement).toBe(first);
  });

  test('supports a custom initialFocus target', () => {
    const CustomInitialFocus = () => {
      const secondRef = useRef<HTMLInputElement>(null);
      const ref = useFocusTrap<HTMLDivElement>({ initialFocus: secondRef });
      return (
        <div ref={ref}>
          <input aria-label="first-input" />
          <input ref={secondRef} aria-label="second-input" />
        </div>
      );
    };

    render(<CustomInitialFocus />);
    expect(document.activeElement).toBe(screen.getByLabelText('second-input'));
  });

  test('falls back when the initialFocus target is outside the container', () => {
    const OutsideInitialFocus = () => {
      const outsideRef = useRef<HTMLButtonElement>(null);
      const ref = useFocusTrap<HTMLDivElement>({ initialFocus: outsideRef });
      return (
        <>
          <button type="button" ref={outsideRef}>
            outside
          </button>
          <div ref={ref}>
            <button type="button">first</button>
          </div>
        </>
      );
    };

    render(<OutsideInitialFocus />);
    expect(document.activeElement).toBe(screen.getByText('first'));
  });

  test('leaves focus untouched when initialFocus is false', () => {
    const { rerender } = render(
      <>
        <button type="button">outside</button>
        <Trap options={{ active: false, initialFocus: false }}>
          <button type="button">first</button>
          <button type="button">last</button>
        </Trap>
      </>,
    );

    const outside = screen.getByText('outside');
    const first = screen.getByText('first');
    const last = screen.getByText('last');
    outside.focus();

    rerender(
      <>
        <button type="button">outside</button>
        <Trap options={{ active: true, initialFocus: false }}>
          <button type="button">first</button>
          <button type="button">last</button>
        </Trap>
      </>,
    );
    expect(document.activeElement).toBe(outside);

    fireEvent.keyDown(outside, { key: 'Tab' });
    expect(document.activeElement).toBe(first);

    fireEvent.keyDown(first, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(last);
  });

  test('does nothing when active is false', () => {
    const onEscape = vi.fn();
    render(
      <>
        <button type="button">outside</button>
        <Trap options={{ active: false, onEscape }}>
          <button type="button">first</button>
        </Trap>
      </>,
    );

    const outside = screen.getByText('outside');
    outside.focus();
    fireEvent.keyDown(outside, { key: 'Escape' });
    expect(document.activeElement).toBe(outside);
    expect(onEscape).not.toHaveBeenCalled();
  });

  test('restores focus when deactivated', () => {
    const { rerender } = render(<Demo active={false} />);
    const trigger = screen.getByText('trigger');
    const first = screen.getByText('first');
    trigger.focus();

    rerender(<Demo active />);
    expect(document.activeElement).toBe(first);

    rerender(<Demo active={false} />);
    expect(document.activeElement).toBe(trigger);
  });

  test('restores focus when unmounted while active', () => {
    const Wrapper = ({ mounted }: { mounted: boolean }) => (
      <>
        <button type="button">trigger</button>
        {mounted ? (
          <Trap>
            <button type="button">first</button>
          </Trap>
        ) : null}
      </>
    );

    const { rerender } = render(<Wrapper mounted={false} />);
    const trigger = screen.getByText('trigger');
    trigger.focus();

    rerender(<Wrapper mounted />);
    expect(document.activeElement).toBe(screen.getByText('first'));

    rerender(<Wrapper mounted={false} />);
    expect(document.activeElement).toBe(trigger);
  });

  test('can skip restoring focus', () => {
    const { rerender } = render(<Demo active={false} restoreFocus={false} />);
    const trigger = screen.getByText('trigger');
    const first = screen.getByText('first');
    trigger.focus();

    rerender(<Demo active restoreFocus={false} />);
    expect(document.activeElement).toBe(first);

    rerender(<Demo active={false} restoreFocus={false} />);
    expect(document.activeElement).toBe(first);
  });

  test('calls onEscape and ignores IME composition', () => {
    const onEscape = vi.fn();
    render(<Demo active onEscape={onEscape} />);
    const first = screen.getByText('first');

    fireEvent.keyDown(first, { key: 'Escape' });
    expect(onEscape).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(first, { key: 'Escape', isComposing: true });
    expect(onEscape).toHaveBeenCalledTimes(1);
  });

  test('reads the latest onEscape without restarting the trap', () => {
    const firstEscape = vi.fn();
    const secondEscape = vi.fn();
    const { rerender } = render(<Demo active onEscape={firstEscape} />);
    const first = screen.getByText('first');

    rerender(<Demo active onEscape={secondEscape} />);
    expect(document.activeElement).toBe(first);

    fireEvent.keyDown(first, { key: 'Escape' });
    expect(firstEscape).not.toHaveBeenCalled();
    expect(secondEscape).toHaveBeenCalledTimes(1);
  });

  test('gives nested traps precedence over their parent', () => {
    const parentEscape = vi.fn();
    const childEscape = vi.fn();

    const Nested = ({ childActive }: { childActive: boolean }) => {
      const parentRef = useFocusTrap<HTMLDivElement>({ onEscape: parentEscape });
      const childRef = useFocusTrap<HTMLDivElement>({
        active: childActive,
        onEscape: childEscape,
      });
      return (
        <div ref={parentRef}>
          <button type="button">parent-first</button>
          <div ref={childRef}>
            <button type="button">child-first</button>
            <button type="button">child-last</button>
          </div>
        </div>
      );
    };

    const { rerender } = render(<Nested childActive={false} />);
    const parentFirst = screen.getByText('parent-first');
    const childFirst = screen.getByText('child-first');
    const childLast = screen.getByText('child-last');

    expect(document.activeElement).toBe(parentFirst);

    rerender(<Nested childActive />);
    expect(document.activeElement).toBe(childFirst);

    childLast.focus();
    fireEvent.keyDown(childLast, { key: 'Tab' });
    expect(document.activeElement).toBe(childFirst);

    fireEvent.keyDown(childFirst, { key: 'Escape' });
    expect(childEscape).toHaveBeenCalledTimes(1);
    expect(parentEscape).not.toHaveBeenCalled();

    rerender(<Nested childActive={false} />);
    expect(document.activeElement).toBe(parentFirst);
    fireEvent.keyDown(parentFirst, { key: 'Escape' });
    expect(parentEscape).toHaveBeenCalledTimes(1);
  });

  test('keeps the deepest trap on top when nested traps mount together', () => {
    const Nested = () => {
      const parentRef = useFocusTrap<HTMLDivElement>();
      const childRef = useFocusTrap<HTMLDivElement>();
      return (
        <div ref={parentRef}>
          <button type="button">parent-first</button>
          <div ref={childRef}>
            <button type="button">child-first</button>
            <button type="button">child-last</button>
          </div>
        </div>
      );
    };

    render(<Nested />);
    const childFirst = screen.getByText('child-first');
    const childLast = screen.getByText('child-last');

    expect(document.activeElement).toBe(childFirst);
    childLast.focus();
    fireEvent.keyDown(childLast, { key: 'Tab' });
    expect(document.activeElement).toBe(childFirst);
  });

  test('skips disabled, hidden, aria-hidden and negative tabindex elements', () => {
    render(
      <Trap>
        <button type="button" style={{ display: 'none' }}>
          display-none
        </button>
        <button type="button" disabled>
          disabled
        </button>
        <button type="button" tabIndex={-1}>
          negative
        </button>
        <div aria-hidden="true">
          <button type="button">aria-hidden</button>
        </div>
        <div hidden>
          <button type="button">hidden</button>
        </div>
        <input aria-label="visible" />
      </Trap>,
    );

    expect(document.activeElement).toBe(screen.getByLabelText('visible'));
  });

  test('orders tabbable elements by positive tabindex', () => {
    render(
      <Trap>
        <button type="button">zero</button>
        <button type="button" tabIndex={2}>
          two
        </button>
        <button type="button" tabIndex={1}>
          one
        </button>
      </Trap>,
    );

    const one = screen.getByText('one');
    expect(document.activeElement).toBe(one);

    const last = screen.getByText('zero');
    last.focus();
    fireEvent.keyDown(last, { key: 'Tab' });
    expect(document.activeElement).toBe(one);
  });

  test('focuses the container itself when there is nothing tabbable', () => {
    const { unmount } = render(
      <Trap>
        <span>nothing focusable</span>
      </Trap>,
    );
    const container = screen.getByTestId('trap');

    expect(document.activeElement).toBe(container);
    expect(container.getAttribute('tabindex')).toBe('-1');

    fireEvent.keyDown(container, { key: 'Tab' });
    expect(document.activeElement).toBe(container);

    unmount();
    expect(container.hasAttribute('tabindex')).toBe(false);
  });
});
