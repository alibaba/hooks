export default function limit(fn: any, timespan: number) {
  let pending = false;
  return (...args: any[]) => {
    if (pending) return;
    pending = true;
    try {
      fn(...args);
    } finally {
      // Schedule the reset even when fn throws, otherwise pending stays
      // true and every later call is silently dropped.
      setTimeout(() => {
        pending = false;
      }, timespan);
    }
  };
}
