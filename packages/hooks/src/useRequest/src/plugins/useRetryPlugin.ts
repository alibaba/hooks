import { useEffect, useRef } from 'react';
import useIsomorphicLayoutEffect from '../../../useIsomorphicLayoutEffect';
import type { Plugin } from '../types';

const useRetryPlugin: Plugin<any, any[]> = (
  fetchInstance,
  { retryInterval, retryCount, ready, cacheKey = '' },
) => {
  const timerRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  const countRef = useRef<number>(0);

  const triggerByRetry = useRef(false);
  const canRetryRef = useRef(false);

  useIsomorphicLayoutEffect(() => {
    // A retry cancelled in the queue never reaches onBefore to clear this flag.
    triggerByRetry.current = false;
  }, [ready, cacheKey]);

  useEffect(() => {
    if (!retryCount && timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = undefined;
      countRef.current = 0;
    }
  }, [retryCount]);

  useIsomorphicLayoutEffect(() => {
    return () => {
      // A retry calls refresh with the previous params but writes to the current key.
      canRetryRef.current = false;
      countRef.current = 0;
      if (timerRef.current !== undefined) {
        clearTimeout(timerRef.current);
        timerRef.current = undefined;
      }
    };
  }, [cacheKey]);

  if (!retryCount) {
    return {};
  }

  return {
    onBefore: () => {
      canRetryRef.current = true;
      if (!triggerByRetry.current) {
        countRef.current = 0;
      }
      triggerByRetry.current = false;

      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = undefined;
      }
    },
    onSuccess: () => {
      countRef.current = 0;
    },
    onError: () => {
      if (!canRetryRef.current) return;
      countRef.current += 1;
      if (retryCount === -1 || countRef.current <= retryCount) {
        // Exponential backoff
        const timeout = retryInterval ?? Math.min(1000 * 2 ** countRef.current, 30000);
        timerRef.current = setTimeout(() => {
          triggerByRetry.current = true;
          fetchInstance.refresh();
        }, timeout);
      } else {
        countRef.current = 0;
      }
    },
    onCancel: () => {
      countRef.current = 0;
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = undefined;
      }
    },
  };
};

export default useRetryPlugin;
