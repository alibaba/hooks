import type { DebouncedFunc, DebounceSettings } from 'lodash';
import debounce from 'lodash/debounce';
import { useEffect, useMemo, useRef } from 'react';
import useUpdateEffect from '../../../useUpdateEffect';
import type { Plugin } from '../types';
import { cancelPendingPromise } from '../utils/cancelledError';

const useDebouncePlugin: Plugin<any, any[]> = (
  fetchInstance,
  { debounceWait, debounceLeading, debounceTrailing, debounceMaxWait, ready },
) => {
  const debouncedRef = useRef<DebouncedFunc<any>>(undefined);
  const pendingRejectRef = useRef<(reason?: unknown) => void>(undefined);

  const options = useMemo(() => {
    const ret: DebounceSettings = {};
    if (debounceLeading !== undefined) {
      ret.leading = debounceLeading;
    }
    if (debounceTrailing !== undefined) {
      ret.trailing = debounceTrailing;
    }
    if (debounceMaxWait !== undefined) {
      ret.maxWait = debounceMaxWait;
    }
    return ret;
  }, [debounceLeading, debounceTrailing, debounceMaxWait]);

  useEffect(() => {
    if (debounceWait) {
      const _originExecute = fetchInstance.execute.bind(fetchInstance);

      debouncedRef.current = debounce(
        (callback: (...args: any[]) => void) => {
          callback();
        },
        debounceWait,
        options,
      );

      // debounce runAsync should be promise
      // https://github.com/lodash/lodash/issues/4400#issuecomment-834800398
      fetchInstance.execute = (...args) => {
        if (fetchInstance.options.ready === false) {
          return _originExecute(...args);
        }

        cancelPendingPromise(pendingRejectRef);

        return new Promise<void>((resolve, reject) => {
          let callbackInvoked = false;
          pendingRejectRef.current = reject;
          debouncedRef.current?.(() => {
            callbackInvoked = true;
            pendingRejectRef.current = undefined;
            _originExecute(...args)
              .then(resolve)
              .catch(reject);
          });

          if (!callbackInvoked) {
            if (options.trailing === false) {
              cancelPendingPromise(pendingRejectRef);
            } else {
              fetchInstance.queueVersion += 1;
            }
          }
        });
      };

      return () => {
        debouncedRef.current?.cancel();
        cancelPendingPromise(pendingRejectRef);
        fetchInstance.execute = _originExecute;
      };
    }
  }, [debounceWait, options, fetchInstance]);

  useUpdateEffect(() => {
    if (ready === false) {
      debouncedRef.current?.cancel();
      cancelPendingPromise(pendingRejectRef);
    }
  }, [ready]);

  if (!debounceWait) {
    return {};
  }

  return {
    onCancel: () => {
      debouncedRef.current?.cancel();
      cancelPendingPromise(pendingRejectRef);
    },
  };
};

export default useDebouncePlugin;
