type Listener = (data: unknown, requestId?: number) => void;
const listeners: Record<string, Listener[]> = {};

const trigger = (key: string, data: unknown, requestId?: number) => {
  if (listeners[key]) {
    listeners[key].forEach((item) => {
      item(data, requestId);
    });
  }
};

const subscribe = (key: string, listener: Listener) => {
  if (!listeners[key]) {
    listeners[key] = [];
  }
  listeners[key].push(listener);

  return function unsubscribe() {
    const index = listeners[key].indexOf(listener);
    listeners[key].splice(index, 1);
  };
};

export { trigger, subscribe };
