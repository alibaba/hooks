import { isFunction, isObject } from './index';

/**
 * A one-shot iterator can outlive a discarded StrictMode render. Keep its
 * snapshot private and return a fresh collection for each mount or reset.
 */
export default function createCollectionInitializer<T, C extends Iterable<T>>(
  input: Iterable<T> | undefined,
  create: (values?: Iterable<T>) => C,
  snapshots: WeakMap<Iterator<unknown>, Iterable<unknown>>,
): () => C {
  if (!isObject(input) || Array.isArray(input) || input instanceof Map || input instanceof Set) {
    return () => create(input);
  }

  const readSnapshot = () => {
    const iterator = input[Symbol.iterator]();
    let snapshot = snapshots.get(iterator) as Iterable<T> | undefined;
    if (!snapshot) {
      snapshot = create({ [Symbol.iterator]: () => iterator });
      snapshots.set(iterator, snapshot);
    }
    return snapshot;
  };

  // Capture a new iterator when supplied. Other iterables may yield fresh values on reset.
  const initial = 'next' in input && isFunction(input.next) ? readSnapshot() : undefined;
  return () => create(initial ?? readSnapshot());
}
