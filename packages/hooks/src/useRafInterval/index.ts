import { useCallback, useEffect, useRef } from 'react';
import useLatest from '../useLatest';
import { isNumber } from '../utils';

type Handle = { kind: 'timer'; id: ReturnType<typeof setInterval> } | { kind: 'frame'; id: number };

const setRafInterval = (callback: () => void, delay: number): Handle => {
  if (typeof requestAnimationFrame !== 'function' || typeof cancelAnimationFrame !== 'function') {
    return {
      kind: 'timer',
      id: setInterval(callback, delay),
    };
  }
  let start = Date.now();
  const handle: Handle = {
    kind: 'frame',
    id: 0,
  };
  const loop = () => {
    const current = Date.now();
    handle.id = requestAnimationFrame(loop);
    if (current - start >= delay) {
      callback();
      start = Date.now();
    }
  };
  handle.id = requestAnimationFrame(loop);
  return handle;
};

const clearRafInterval = (handle: Handle) => {
  if (handle.kind === 'timer') {
    return clearInterval(handle.id);
  }
  cancelAnimationFrame(handle.id);
};

function useRafInterval(
  fn: () => void,
  delay: number | undefined,
  options?: {
    immediate?: boolean;
  },
) {
  const immediate = options?.immediate;

  const fnRef = useLatest(fn);
  const timerRef = useRef<Handle>(undefined);

  const clear = useCallback(() => {
    if (timerRef.current) {
      clearRafInterval(timerRef.current);
    }
  }, []);

  useEffect(() => {
    if (!isNumber(delay) || delay < 0) {
      return;
    }
    if (immediate) {
      fnRef.current();
    }
    timerRef.current = setRafInterval(() => {
      fnRef.current();
    }, delay);
    return clear;
  }, [delay]);

  return clear;
}

export default useRafInterval;
