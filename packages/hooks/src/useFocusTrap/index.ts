import { useEffect, useRef } from 'react';
import useIsomorphicLayoutEffect from '../useIsomorphicLayoutEffect';
import useLatest from '../useLatest';
import type { BasicTarget } from '../utils/domTarget';
import { getTargetElement } from '../utils/domTarget';

export interface Options {
  /**
   * Whether the focus trap is active.
   * @default true
   */
  active?: boolean;
  /**
   * Element to focus when the trap activates. Pass `false` to leave focus where it is.
   * Defaults to the first tabbable element inside the container, or the container itself.
   */
  initialFocus?: BasicTarget<HTMLElement> | false;
  /**
   * Whether to restore focus to the previously focused element when the trap deactivates.
   * @default true
   */
  restoreFocus?: boolean;
  /**
   * Called when Escape is pressed while this trap is the topmost active trap.
   */
  onEscape?: (event: KeyboardEvent) => void;
}

interface TrapEntry {
  id: symbol;
  container: HTMLElement;
}

const tabbableSelector = [
  'a[href]',
  'area[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  'iframe',
  'object',
  'embed',
  'audio[controls]',
  'video[controls]',
  'summary',
  '[contenteditable]:not([contenteditable="false"])',
  '[tabindex]',
].join(',');

const trapStacks = new WeakMap<Document, TrapEntry[]>();

const getTrapStack = (doc: Document) => {
  let stack = trapStacks.get(doc);
  if (!stack) {
    stack = [];
    trapStacks.set(doc, stack);
  }
  return stack;
};

const isTopmostTrap = (entry: TrapEntry, stack: TrapEntry[]) => {
  const index = stack.indexOf(entry);
  if (index === -1) {
    return false;
  }

  for (let i = 0; i < stack.length; i++) {
    if (i === index) {
      continue;
    }
    const other = stack[i];
    if (other.container === entry.container) {
      if (i > index) {
        return false;
      }
      continue;
    }
    if (entry.container.contains(other.container)) {
      // A nested trap is deeper and therefore takes precedence.
      return false;
    }
    if (other.container.contains(entry.container)) {
      // An ancestor trap is always below this one.
      continue;
    }
    if (i > index) {
      // An unrelated trap activated later is on top.
      return false;
    }
  }

  return true;
};

const getComputedStyleSafe = (element: HTMLElement) => {
  const view = element.ownerDocument?.defaultView;
  return view?.getComputedStyle ? view.getComputedStyle(element) : null;
};

const isHidden = (element: HTMLElement, container: HTMLElement) => {
  let node: HTMLElement | null = element;
  while (node) {
    if (node.hidden || node.getAttribute('aria-hidden') === 'true' || node.hasAttribute('inert')) {
      return true;
    }
    const style = getComputedStyleSafe(node);
    if (
      style &&
      (style.display === 'none' || style.visibility === 'hidden' || style.visibility === 'collapse')
    ) {
      return true;
    }
    if (node === container) {
      break;
    }
    node = node.parentElement;
  }
  return false;
};

const getTabbables = (container: HTMLElement): HTMLElement[] => {
  const elements = Array.from(container.querySelectorAll<HTMLElement>(tabbableSelector));
  return elements
    .filter((element) => {
      if ((element as HTMLButtonElement).disabled) {
        return false;
      }
      if (element.tabIndex < 0) {
        return false;
      }
      return !isHidden(element, container);
    })
    .map((element, index) => ({ element, index }))
    .sort((a, b) => {
      const aTabIndex = a.element.tabIndex;
      const bTabIndex = b.element.tabIndex;
      if (aTabIndex === bTabIndex) {
        return a.index - b.index;
      }
      if (aTabIndex === 0) {
        return 1;
      }
      if (bTabIndex === 0) {
        return -1;
      }
      return aTabIndex - bTabIndex;
    })
    .map(({ element }) => element);
};

const isComposing = (event: KeyboardEvent) => event.isComposing || event.keyCode === 229;

function useFocusTrap<T extends HTMLElement = HTMLElement>(options: Options = {}) {
  const { active = true } = options;
  const containerRef = useRef<T>(null);
  const restoreRecordRef = useRef<{ target: HTMLElement | null } | null>(null);
  const initialFocusRef = useLatest(options.initialFocus);
  const restoreFocusRef = useLatest(options.restoreFocus);
  const onEscapeRef = useLatest(options.onEscape);

  useIsomorphicLayoutEffect(() => {
    const container = containerRef.current;
    restoreRecordRef.current = null;
    if (!active || !container) {
      return;
    }

    const doc = container.ownerDocument;
    const stack = getTrapStack(doc);
    const activeElement = doc.activeElement as HTMLElement | null;
    const previouslyFocused =
      activeElement && typeof activeElement.focus === 'function' ? activeElement : null;
    const restoreRecord = { target: previouslyFocused };
    restoreRecordRef.current = restoreRecord;

    let changedTabIndex = false;
    let originalTabIndex: string | null = null;

    const focusContainer = () => {
      if (!changedTabIndex && container.tabIndex < 0) {
        originalTabIndex = container.getAttribute('tabindex');
        container.setAttribute('tabindex', '-1');
        changedTabIndex = true;
      }
      container.focus();
    };

    const focusFirst = () => {
      const tabbables = getTabbables(container);
      if (tabbables.length > 0) {
        tabbables[0].focus();
      } else {
        focusContainer();
      }
    };

    const entry: TrapEntry = { id: Symbol('focus-trap'), container };
    stack.push(entry);

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || isComposing(event) || !isTopmostTrap(entry, stack)) {
        return;
      }

      if (event.key === 'Tab') {
        const tabbables = getTabbables(container);
        if (tabbables.length === 0) {
          event.preventDefault();
          focusContainer();
          return;
        }

        const first = tabbables[0];
        const last = tabbables[tabbables.length - 1];
        const current = doc.activeElement;
        const inside = current ? container.contains(current) : false;

        if (event.shiftKey) {
          if (!inside || current === first) {
            event.preventDefault();
            last.focus();
          }
        } else if (!inside || current === last) {
          event.preventDefault();
          first.focus();
        }
        return;
      }

      if (event.key === 'Escape') {
        onEscapeRef.current?.(event);
      }
    };

    const handleFocusIn = (event: FocusEvent) => {
      if (!isTopmostTrap(entry, stack)) {
        return;
      }
      const target = event.target as Node | null;
      if (target && container.contains(target)) {
        return;
      }
      focusFirst();
    };

    doc.addEventListener('keydown', handleKeyDown);
    doc.addEventListener('focusin', handleFocusIn, true);

    const initialFocus = initialFocusRef.current;
    if (initialFocus !== false && isTopmostTrap(entry, stack)) {
      const target = initialFocus ? getTargetElement(initialFocus) : undefined;
      if (target && container.contains(target) && typeof target.focus === 'function') {
        target.focus();
      } else {
        focusFirst();
      }
    }

    return () => {
      doc.removeEventListener('keydown', handleKeyDown);
      doc.removeEventListener('focusin', handleFocusIn, true);
      const index = stack.indexOf(entry);
      if (index !== -1) {
        stack.splice(index, 1);
      }
      if (changedTabIndex && originalTabIndex === null) {
        container.removeAttribute('tabindex');
      } else if (changedTabIndex && originalTabIndex !== null) {
        container.setAttribute('tabindex', originalTabIndex);
      }
      restoreRecordRef.current = null;
    };
  }, [active]);

  // Restore focus in a passive effect: layout effect cleanups run during commit
  // before React restores focus to the element focused when the update began,
  // which would undo a restoration done in the layout cleanup.
  // biome-ignore lint/correctness/useExhaustiveDependencies: options are read through refs so changing them must not restart the trap.
  useEffect(() => {
    if (!active) {
      return;
    }
    const record = restoreRecordRef.current;
    if (!record) {
      return;
    }
    return () => {
      const target = record.target;
      const doc = target?.ownerDocument;
      if (
        restoreFocusRef.current !== false &&
        target &&
        target !== doc?.body &&
        target.isConnected
      ) {
        target.focus();
      }
    };
  }, [active]);

  return containerRef;
}

export default useFocusTrap;
