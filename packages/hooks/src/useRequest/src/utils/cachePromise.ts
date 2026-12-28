type CachedKey = string | number;
const cachePromise = new Map<CachedKey, Promise<any>>();

const getCachePromise = (cacheKey: CachedKey) => {
  return cachePromise.get(cacheKey);
};

const setCachePromise = (cacheKey: CachedKey, promise: Promise<any>) => {
  // Should cache the same promise, cannot be promise.finally
  // Because the promise.finally will change the reference of the promise
  cachePromise.set(cacheKey, promise);

  const clearIfCurrent = () => {
    if (cachePromise.get(cacheKey) === promise) {
      cachePromise.delete(cacheKey);
    }
  };

  // Handle rejection directly so an onError retry cannot reuse the failed promise.
  promise.then(clearIfCurrent, clearIfCurrent);
};

export { getCachePromise, setCachePromise };
