import { useCallback, useEffect, useRef } from 'react';
import useLatest from '../useLatest';
import { isNumber } from '../utils';

type Handle = { kind: 'timer'; id: ReturnType<typeof setTimeout> } | { kind: 'frame'; id: number };

const setRafTimeout = (callback: () => void, delay: number): Handle => {
  if (typeof requestAnimationFrame !== 'function' || typeof cancelAnimationFrame !== 'function') {
    return {
      kind: 'timer',
      id: setTimeout(callback, delay),
    };
  }

  const handle: Handle = {
    kind: 'frame',
    id: 0,
  };

  const startTime = Date.now();

  const loop = () => {
    const current = Date.now();
    if (current - startTime >= delay) {
      callback();
    } else {
      handle.id = requestAnimationFrame(loop);
    }
  };
  handle.id = requestAnimationFrame(loop);
  return handle;
};

const clearRafTimeout = (handle: Handle) => {
  if (handle.kind === 'timer') {
    return clearTimeout(handle.id);
  }
  cancelAnimationFrame(handle.id);
};

function useRafTimeout(fn: () => void, delay: number | undefined) {
  const fnRef = useLatest(fn);
  const timerRef = useRef<Handle>(undefined);

  const clear = useCallback(() => {
    if (timerRef.current) {
      clearRafTimeout(timerRef.current);
    }
  }, []);

  useEffect(() => {
    if (!isNumber(delay) || delay < 0) {
      return;
    }
    timerRef.current = setRafTimeout(() => {
      fnRef.current();
    }, delay);
    return clear;
  }, [delay]);

  return clear;
}

export default useRafTimeout;
