import { useRef } from 'react';
import isPlainObject from 'lodash/isPlainObject';
import useCreation from '../useCreation';
import useUpdate from '../useUpdate';

// k:v 原对象: (更新回调: 代理过的对象)
// The update callback is part of the key. One raw object can be used by
// more than one component, and each component needs a proxy that calls
// its own update function.
const proxyMap = new WeakMap<object, WeakMap<() => void, any>>();
// k:v 代理过的对象:原对象
const rawMap = new WeakMap<object, any>();

function observer<T extends Record<string, any>>(initialVal: T, cb: () => void): T {
  // Unwrap a proxy created for another component instead of returning it.
  // That proxy would call the other component's update function, so this
  // component would never re-render. See issue 839 for the original guard
  // against proxying a proxy.
  const raw: T = rawMap.get(initialVal) ?? initialVal;

  let proxies = proxyMap.get(raw);
  if (!proxies) {
    proxies = new WeakMap();
    proxyMap.set(raw, proxies);
  }

  // 添加缓存 防止重新构建proxy
  const existingProxy = proxies.get(cb);
  if (existingProxy) {
    return existingProxy;
  }

  const proxy = new Proxy<T>(raw, {
    get(target, key, receiver) {
      const res = Reflect.get(target, key, receiver);

      // https://github.com/alibaba/hooks/issues/1317
      const descriptor = Reflect.getOwnPropertyDescriptor(target, key);
      if (!descriptor?.configurable && !descriptor?.writable) {
        return res;
      }

      // Only proxy plain object or array,
      // otherwise it will cause: https://github.com/alibaba/hooks/issues/2080
      return isPlainObject(res) || Array.isArray(res) ? observer(res, cb) : res;
    },
    set(target, key, val) {
      const ret = Reflect.set(target, key, val);
      cb();
      return ret;
    },
    deleteProperty(target, key) {
      const ret = Reflect.deleteProperty(target, key);
      cb();
      return ret;
    },
  });

  proxies.set(cb, proxy);
  rawMap.set(proxy, raw);

  return proxy;
}

function useReactive<S extends Record<string, any>>(initialState: S): S {
  const update = useUpdate();
  const stateRef = useRef<S>(initialState);

  const state = useCreation(() => {
    return observer(stateRef.current, update);
  }, []);

  return state;
}

export default useReactive;
