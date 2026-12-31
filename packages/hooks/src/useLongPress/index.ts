import { useCallback, useRef } from 'react';
import useIsomorphicLayoutEffect from '../useIsomorphicLayoutEffect';
import useLatest from '../useLatest';
import type { BasicTarget } from '../utils/domTarget';
import { getTargetElement } from '../utils/domTarget';
import useEffectWithTarget from '../utils/useEffectWithTarget';

type EventType = MouseEvent | TouchEvent;
export interface Options {
  delay?: number;
  moveThreshold?: { x?: number; y?: number };
  onClick?: (event: EventType) => void;
  onLongPressEnd?: (event: EventType) => void;
}

function useLongPress(
  onLongPress: (event: EventType) => void,
  target: BasicTarget,
  { delay = 300, moveThreshold, onClick, onLongPressEnd }: Options = {},
) {
  const onLongPressRef = useLatest(onLongPress);
  const onClickRef = useLatest(onClick);
  const onLongPressEndRef = useLatest(onLongPressEnd);

  const timerRef = useRef<ReturnType<typeof setTimeout>>(undefined);

  const isTriggeredRef = useRef(false);
  const pervPositionRef = useRef({ x: 0, y: 0 });
  const activePointerIdRef = useRef<number>(undefined);
  const mousePressed = useRef(false);
  const touchPressed = useRef(false);
  const thresholdX = moveThreshold?.x;
  const thresholdY = moveThreshold?.y;
  const hasMoveThreshold = (thresholdX ?? 0) > 0 || (thresholdY ?? 0) > 0;
  const optionsRef = useRef({ delay, thresholdX, thresholdY, hasMoveThreshold });

  const clearTimer = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = undefined;
    }
  }, []);

  useIsomorphicLayoutEffect(() => {
    optionsRef.current = { delay, thresholdX, thresholdY, hasMoveThreshold };
    return () => {
      // Cancel pending presses before layout callbacks can release them.
      if (!isTriggeredRef.current) {
        clearTimer();
        activePointerIdRef.current = undefined;
        mousePressed.current = false;
        touchPressed.current = false;
      }
    };
  }, [clearTimer, delay, thresholdX, thresholdY, hasMoveThreshold]);

  useEffectWithTarget(
    () => {
      const targetElement = getTargetElement(target);
      if (!targetElement?.addEventListener) {
        return;
      }
      const supportPointerEvent =
        typeof window !== 'undefined' && typeof window.PointerEvent === 'function';

      const overThreshold = (event: EventType) => {
        const { thresholdX, thresholdY } = optionsRef.current;
        const { clientX, clientY } = getClientPosition(event);
        const offsetX = Math.abs(clientX - pervPositionRef.current.x);
        const offsetY = Math.abs(clientY - pervPositionRef.current.y);

        return !!((thresholdX && offsetX > thresholdX) || (thresholdY && offsetY > thresholdY));
      };

      function getClientPosition(event: EventType) {
        if ('TouchEvent' in window && event instanceof TouchEvent) {
          return {
            clientX: event.touches[0].clientX,
            clientY: event.touches[0].clientY,
          };
        }
        if (event instanceof MouseEvent) {
          return {
            clientX: event.clientX,
            clientY: event.clientY,
          };
        }

        return { clientX: 0, clientY: 0 };
      }

      const createTimer = (event: EventType) => {
        clearTimer();
        timerRef.current = setTimeout(() => {
          timerRef.current = undefined;
          isTriggeredRef.current = true;
          onLongPressRef.current(event);
        }, optionsRef.current.delay);
      };

      const finishPress = (event: EventType, triggerClick = true) => {
        clearTimer();

        if (isTriggeredRef.current) {
          isTriggeredRef.current = false;
          onLongPressEndRef.current?.(event);
        } else if (triggerClick && onClickRef.current) {
          onClickRef.current(event);
        }
      };

      const onPointerDown = (event: PointerEvent) => {
        // Only the primary button starts a press, like a native click.
        if (event.button > 0) {
          return;
        }
        if (activePointerIdRef.current !== undefined || event.isPrimary === false) {
          return;
        }
        activePointerIdRef.current = event.pointerId;

        if (optionsRef.current.hasMoveThreshold) {
          pervPositionRef.current.x = event.clientX;
          pervPositionRef.current.y = event.clientY;
        }
        createTimer(event);
      };

      const onPointerUp = (event: PointerEvent) => {
        if (activePointerIdRef.current !== event.pointerId) {
          return;
        }
        activePointerIdRef.current = undefined;
        finishPress(event);
      };

      const onPointerCancel = (event: PointerEvent) => {
        if (activePointerIdRef.current !== event.pointerId) {
          return;
        }
        activePointerIdRef.current = undefined;
        finishPress(event, false);
      };

      const onPointerMove = (event: PointerEvent) => {
        if (activePointerIdRef.current === event.pointerId) {
          onMove(event);
        }
      };

      const onTouchStart = (event: TouchEvent) => {
        if (touchPressed.current) {
          return;
        }
        touchPressed.current = true;

        if (optionsRef.current.hasMoveThreshold) {
          const { clientX, clientY } = getClientPosition(event);
          pervPositionRef.current.x = clientX;
          pervPositionRef.current.y = clientY;
        }
        createTimer(event);
      };

      const onMouseDown = (event: MouseEvent) => {
        if ((event as any)?.sourceCapabilities?.firesTouchEvents) {
          return;
        }
        if (event?.button > 0) {
          return;
        }

        mousePressed.current = true;

        if (optionsRef.current.hasMoveThreshold) {
          pervPositionRef.current.x = event.clientX;
          pervPositionRef.current.y = event.clientY;
        }
        createTimer(event);
      };

      const onMove = (event: EventType) => {
        if (timerRef.current && optionsRef.current.hasMoveThreshold && overThreshold(event)) {
          clearTimer();
        }
      };

      const onTouchEnd = (event: TouchEvent) => {
        if (!touchPressed.current) {
          return;
        }
        touchPressed.current = false;

        finishPress(event);
      };

      const onMouseUp = (event: MouseEvent) => {
        if ((event as any)?.sourceCapabilities?.firesTouchEvents) {
          return;
        }
        if (!mousePressed.current) {
          return;
        }
        mousePressed.current = false;

        finishPress(event);
      };

      const onMouseLeave = (event: MouseEvent) => {
        if (!mousePressed.current) {
          return;
        }
        mousePressed.current = false;

        finishPress(event, false);
      };

      if (supportPointerEvent) {
        targetElement.addEventListener('pointerdown', onPointerDown as EventListener);
        targetElement.addEventListener('pointerup', onPointerUp as EventListener);
        targetElement.addEventListener('pointerleave', onPointerCancel as EventListener);
        targetElement.addEventListener('pointercancel', onPointerCancel as EventListener);

        targetElement.addEventListener('pointermove', onPointerMove as EventListener);

        return () => {
          clearTimer();
          isTriggeredRef.current = false;
          activePointerIdRef.current = undefined;

          targetElement.removeEventListener('pointerdown', onPointerDown as EventListener);
          targetElement.removeEventListener('pointerup', onPointerUp as EventListener);
          targetElement.removeEventListener('pointerleave', onPointerCancel as EventListener);
          targetElement.removeEventListener('pointercancel', onPointerCancel as EventListener);

          targetElement.removeEventListener('pointermove', onPointerMove as EventListener);
        };
      }

      const onTouchCancel = (event: TouchEvent) => {
        if (!touchPressed.current) {
          return;
        }
        touchPressed.current = false;
        finishPress(event, false);
      };

      targetElement.addEventListener('mousedown', onMouseDown as EventListener);
      targetElement.addEventListener('mouseup', onMouseUp as EventListener);
      targetElement.addEventListener('mouseleave', onMouseLeave as EventListener);
      targetElement.addEventListener('touchstart', onTouchStart as EventListener);
      targetElement.addEventListener('touchend', onTouchEnd as EventListener);
      targetElement.addEventListener('touchcancel', onTouchCancel as EventListener);

      targetElement.addEventListener('mousemove', onMove as EventListener);
      targetElement.addEventListener('touchmove', onMove as EventListener, { passive: true });

      return () => {
        clearTimer();
        isTriggeredRef.current = false;
        mousePressed.current = false;
        touchPressed.current = false;

        targetElement.removeEventListener('mousedown', onMouseDown as EventListener);
        targetElement.removeEventListener('mouseup', onMouseUp as EventListener);
        targetElement.removeEventListener('mouseleave', onMouseLeave as EventListener);
        targetElement.removeEventListener('touchstart', onTouchStart as EventListener);
        targetElement.removeEventListener('touchend', onTouchEnd as EventListener);
        targetElement.removeEventListener('touchcancel', onTouchCancel as EventListener);

        targetElement.removeEventListener('mousemove', onMove as EventListener);
        targetElement.removeEventListener('touchmove', onMove as EventListener);
      };
    },
    [],
    target,
  );
}

export default useLongPress;
