import { useEffect, useRef } from 'react';
import type { Plugin } from '../types';

const useRetryPlugin: Plugin<any, any[]> = (
  fetchInstance,
  { retryInterval, retryCount, ready },
) => {
  const timerRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  const countRef = useRef<number>(0);

  const triggerByRetry = useRef(false);

  useEffect(() => {
    // A retry cancelled in the queue never reaches onBefore to clear this flag.
    if (ready === false) {
      triggerByRetry.current = false;
    }

    if (!retryCount && timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = undefined;
      countRef.current = 0;
    }
  }, [ready, retryCount]);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  if (!retryCount) {
    return {};
  }

  return {
    onBefore: () => {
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
