import type { DebouncedFunc, ThrottleSettings } from 'lodash';
import throttle from 'lodash/throttle';
import { useEffect, useRef } from 'react';
import useIsomorphicLayoutEffect from '../../../useIsomorphicLayoutEffect';
import type { Plugin } from '../types';
import { cancelPendingPromise } from '../utils/cancelledError';

const useThrottlePlugin: Plugin<any, any[]> = (
  fetchInstance,
  { throttleWait, throttleLeading, throttleTrailing, ready, cacheKey = '' },
) => {
  const throttledRef = useRef<DebouncedFunc<any>>(undefined);
  const pendingRejectRef = useRef<(reason?: unknown) => void>(undefined);
  const pendingKeyRef = useRef<string>(undefined);

  useEffect(() => {
    if (throttleWait) {
      const _originExecute = fetchInstance.execute.bind(fetchInstance);
      const options: ThrottleSettings = {};
      if (throttleLeading !== undefined) {
        options.leading = throttleLeading;
      }
      if (throttleTrailing !== undefined) {
        options.trailing = throttleTrailing;
      }

      throttledRef.current = throttle(
        (callback) => {
          callback();
        },
        throttleWait,
        options,
      );

      // throttle runAsync should be promise
      // https://github.com/lodash/lodash/issues/4400#issuecomment-834800398
      fetchInstance.execute = (...args) => {
        if (fetchInstance.options.ready === false) {
          return _originExecute(...args);
        }

        cancelPendingPromise(pendingRejectRef);

        return new Promise((resolve, reject) => {
          let callbackInvoked = false;
          pendingRejectRef.current = reject;
          pendingKeyRef.current = fetchInstance.options.cacheKey ?? '';
          throttledRef.current?.(() => {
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
        fetchInstance.execute = _originExecute;
        throttledRef.current?.cancel();
        cancelPendingPromise(pendingRejectRef);
      };
    }
  }, [throttleWait, throttleLeading, throttleTrailing, fetchInstance]);

  useIsomorphicLayoutEffect(() => {
    // An earlier layout effect may already have queued a call for the new key.
    if (ready === false || (pendingRejectRef.current && pendingKeyRef.current !== cacheKey)) {
      throttledRef.current?.cancel();
      // Only the initial auto-run can be loading before the first request starts.
      if (pendingRejectRef.current && fetchInstance.count === 0 && fetchInstance.state.loading) {
        fetchInstance.setState({ loading: false });
      }
      cancelPendingPromise(pendingRejectRef);
    }
  }, [ready, cacheKey, fetchInstance]);

  if (!throttleWait) {
    return {};
  }

  return {
    onCancel: () => {
      throttledRef.current?.cancel();
      cancelPendingPromise(pendingRejectRef);
    },
  };
};

export default useThrottlePlugin;
