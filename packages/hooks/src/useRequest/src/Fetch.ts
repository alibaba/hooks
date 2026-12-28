/* eslint-disable @typescript-eslint/no-parameter-properties */
import type { RefObject } from 'react';
import { isFunction } from '../../utils';
import type { FetchState, Options, PluginReturn, Service, Subscribe } from './types';
import { CancelledError, isCancelledError } from './utils/cancelledError';

export default class Fetch<TData, TParams extends any[]> {
  pluginImpls: PluginReturn<TData, TParams>[] = [];

  count: number = 0;

  // Queuing a trailing call must not invalidate a request that is still running.
  queueVersion = 0;

  state: FetchState<TData, TParams> = {
    loading: false,
    params: undefined,
    data: undefined,
    error: undefined,
  };

  constructor(
    public serviceRef: RefObject<Service<TData, TParams>>,
    public options: Options<TData, TParams>,
    public subscribe: Subscribe,
    public initState: Partial<FetchState<TData, TParams>> = {},
  ) {
    this.state = {
      ...this.state,
      loading: !options.manual,
      ...initState,
    };
  }

  setState(s: Partial<FetchState<TData, TParams>> = {}) {
    this.state = {
      ...this.state,
      ...s,
    };
    this.subscribe();
  }

  runPluginHandler(event: keyof PluginReturn<TData, TParams>, ...rest: any[]) {
    // @ts-ignore
    const r = this.pluginImpls.map((i) => i[event]?.(...rest)).filter(Boolean);
    return Object.assign({}, ...r);
  }

  runAsync(...params: TParams): Promise<TData> {
    return this.execute(params);
  }

  // Both entry points must go through the same debounce/throttle queue.
  async execute(params: TParams, onErrorHandled?: () => void): Promise<TData> {
    const {
      stopNow = false,
      returnNow = false,
      ...state
    } = this.runPluginHandler('onBefore', params);

    // A stopped call must not supersede an in-flight request.
    if (stopNow) {
      return Promise.resolve(state.data);
    }

    this.count += 1;
    const currentCount = this.count;

    this.setState({
      loading: true,
      params,
      ...state,
    });

    // return now
    if (returnNow) {
      return Promise.resolve(state.data);
    }

    this.options.onBefore?.(params);

    let res: TData;
    try {
      // replace service
      let { servicePromise } = this.runPluginHandler('onRequest', this.serviceRef.current, params);

      if (!servicePromise) {
        servicePromise = this.serviceRef.current(...params);
      }

      res = await servicePromise;
    } catch (error) {
      if (currentCount !== this.count) {
        throw isCancelledError(error) ? error : new CancelledError();
      }

      this.setState({
        error: error as Error | undefined,
        loading: false,
      });

      const { onError } = this.options;
      const queueVersion = this.queueVersion;
      try {
        try {
          onError?.(error as Error, params);
        } finally {
          // A retry must not replace a new call queued inside onError.
          if (currentCount === this.count && queueVersion === this.queueVersion) {
            this.runPluginHandler('onError', error, params);
          }
        }
      } finally {
        this.finish(currentCount, params, undefined, error as Error | undefined);
      }

      if (onError) {
        onErrorHandled?.();
      }
      throw error;
    }

    if (currentCount !== this.count) {
      throw new CancelledError();
    }

    this.setState({
      data: res,
      error: undefined,
      loading: false,
    });

    // A callback error must not send a successful request through the retry plugin.
    try {
      try {
        this.options.onSuccess?.(res, params);
      } finally {
        this.runPluginHandler('onSuccess', res, params);
      }
    } finally {
      this.finish(currentCount, params, res);
    }

    return res;
  }

  private finish(currentCount: number, params: TParams, data?: TData, error?: Error) {
    try {
      this.options.onFinally?.(params, data, error);
    } finally {
      if (currentCount === this.count) {
        this.runPluginHandler('onFinally', params, data, error);
      }
    }
  }

  run(...params: TParams) {
    // A newer request can change state.error before this rejection is observed.
    let handled = false;
    this.execute(params, () => {
      handled = true;
    }).catch((error) => {
      if (!handled && !isCancelledError(error)) {
        console.error(error);
      }
    });
  }

  cancel(isUnmount = false) {
    this.count += 1;
    this.setState({
      loading: false,
    });

    if(!isUnmount){
      this.options.onCancel?.();
    }
    this.runPluginHandler('onCancel');
  }

  refresh() {
    // @ts-ignore
    this.run(...(this.state.params || []));
  }

  refreshAsync() {
    // @ts-ignore
    return this.runAsync(...(this.state.params || []));
  }

  mutate(data?: TData | ((oldData?: TData) => TData | undefined)) {
    const targetData = isFunction(data) ? data(this.state.data) : data;
    this.runPluginHandler('onMutate', targetData);
    this.setState({
      data: targetData,
    });
  }
}
