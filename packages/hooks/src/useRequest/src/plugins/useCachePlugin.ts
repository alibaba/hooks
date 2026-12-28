import { useRef } from 'react';
import useCreation from '../../../useCreation';
import useIsomorphicLayoutEffect from '../../../useIsomorphicLayoutEffect';
import type { Plugin } from '../types';
import { setCache, getCache } from '../utils/cache';
import type { CachedData } from '../utils/cache';
import { setCachePromise, getCachePromise } from '../utils/cachePromise';
import { trigger, subscribe } from '../utils/cacheSubscribe';

/** Identifies a pending cache write and any newer value published while it waits. */
interface CacheRequest {
  writeKey: string | undefined;
  params: unknown[];
  id: number;
  latestSnapshot?: { data: unknown };
}

// Order requests across instances even when they start in the same millisecond.
let requestId = 0;

const isFresh = (time: number, staleTime: number): boolean =>
  staleTime === -1 || (staleTime > 0 && Date.now() - time <= staleTime);

const useCachePlugin: Plugin<any, any[]> = (
  fetchInstance,
  {
    cacheKey,
    cacheTime = 5 * 60 * 1000,
    staleTime = 0,
    setCache: customSetCache,
    getCache: customGetCache,
  },
) => {
  const isPublishingRef = useRef(false);

  const currentPromiseRef = useRef<Promise<any>>(undefined);
  const requestRef = useRef<CacheRequest>(undefined);

  const _setCache = (key: string, cachedData: CachedData, id?: number) => {
    if (customSetCache) {
      customSetCache(cachedData);
    } else {
      setCache(key, cacheTime, cachedData);
    }

    // Skip our own synchronous notification without replacing the subscription.
    isPublishingRef.current = true;
    try {
      trigger(key, cachedData.data, id);
    } finally {
      isPublishingRef.current = false;
    }
  };

  const _getCache = (key: string, params: any[] = []) => {
    const hasOwn = Object.prototype.hasOwnProperty;
    const cacheData = customGetCache ? customGetCache(params) : getCache(key);
    if (cacheData && hasOwn.call(cacheData, 'data')) {
      return cacheData;
    }
  };

  useCreation(() => {
    if (!cacheKey) {
      return;
    }

    // get data from cache when init
    const cacheData = _getCache(cacheKey);
    if (cacheData) {
      fetchInstance.state.data = cacheData.data;
      fetchInstance.state.params = cacheData.params;
      if (isFresh(cacheData.time, staleTime)) {
        fetchInstance.state.loading = false;
      }
    }
  }, []);

  useIsomorphicLayoutEffect(() => {
    if (!cacheKey) {
      requestRef.current = undefined;
      return;
    }
    // A sibling may have updated the cache between render and commit.
    const cacheData = _getCache(cacheKey);
    const pending = requestRef.current;
    if (pending && pending.writeKey !== cacheKey) {
      // A committed key change retires the write, even if we later switch back.
      pending.writeKey = undefined;
      pending.latestSnapshot = cacheData && { data: cacheData.data };
    }
    if (cacheData && !Object.is(cacheData.data, fetchInstance.state.data)) {
      fetchInstance.setState({ data: cacheData.data });
    }

    return subscribe(cacheKey, (data, id = 0) => {
      // Another instance can still be awaiting a shared, older promise.
      // A mutation alone must not supersede a request.
      const request = requestRef.current;
      if (request && (!request.writeKey || id > request.id || request.latestSnapshot)) {
        request.latestSnapshot = { data };
      }
      if (!isPublishingRef.current) {
        fetchInstance.setState({ data });
      }
    });
  }, [cacheKey, fetchInstance]);

  if (!cacheKey) {
    return {};
  }

  return {
    onBefore: (params) => {
      const cacheData = _getCache(cacheKey, params);

      if (!cacheData) {
        return {};
      }

      // If the data is fresh, stop request
      if (isFresh(cacheData.time, staleTime)) {
        return {
          loading: false,
          data: cacheData?.data,
          error: undefined,
          returnNow: true,
        };
      } else {
        // If the data is stale, return data, and request continue
        return {
          data: cacheData?.data,
          error: undefined,
        };
      }
    },
    onRequest: (service, args) => {
      requestRef.current = { writeKey: cacheKey, params: args, id: ++requestId };
      let servicePromise = getCachePromise(cacheKey);

      // If has servicePromise, and is not trigger by self, then use it
      if (servicePromise && servicePromise !== currentPromiseRef.current) {
        return { servicePromise };
      }

      servicePromise = service(...args);
      currentPromiseRef.current = servicePromise;
      setCachePromise(cacheKey, servicePromise);
      return { servicePromise };
    },
    onSuccess: (data, params) => {
      // Fetch passes the same params array to both handlers, but the cache key can change.
      const request = requestRef.current;
      if (!request || request.params !== params) {
        return;
      }
      requestRef.current = undefined;
      if (request.latestSnapshot) {
        // Fetch already applied this response locally. Restore the newer cache snapshot.
        fetchInstance.setState(request.latestSnapshot);
        return;
      }
      if (request.writeKey === cacheKey) {
        _setCache(cacheKey, { data, params, time: Date.now() }, request.id);
      }
    },
    onMutate: (data) => {
      _setCache(cacheKey, {
        data,
        params: fetchInstance.state.params,
        time: Date.now(),
      });
    },
  };
};

export default useCachePlugin;
