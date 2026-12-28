import { useState } from 'react';
import useMemoizedFn from '../useMemoizedFn';
import createCollectionInitializer from '../utils/createCollectionInitializer';

const snapshots = new WeakMap<Iterator<unknown>, Iterable<unknown>>();

function useSet<K>(initialValue?: Iterable<K>) {
  const getInitValue = createCollectionInitializer(
    initialValue,
    (values) => new Set(values),
    snapshots,
  );
  const [set, setSet] = useState<Set<K>>(getInitValue);

  const add = (key: K) => {
    setSet((prevSet) => {
      if (prevSet.has(key)) {
        return prevSet;
      }
      const newSet = new Set(prevSet);
      newSet.add(key);
      return newSet;
    });
  };

  const remove = (key: K) => {
    setSet((prevSet) => {
      if (!prevSet.has(key)) {
        return prevSet;
      }
      const newSet = new Set(prevSet);
      newSet.delete(key);
      return newSet;
    });
  };

  const reset = () => setSet(getInitValue());

  return [
    set,
    {
      add: useMemoizedFn(add),
      remove: useMemoizedFn(remove),
      reset: useMemoizedFn(reset),
    },
  ] as const;
}

export default useSet;
