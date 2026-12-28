import Cookies from 'js-cookie';
import { useRef, useState } from 'react';
import useMemoizedFn from '../useMemoizedFn';
import { isFunction, isString } from '../utils';

export type State = string | undefined;

export interface CookieAttributes {
  /**
   * Define when the cookie will be removed. Value can be a Number
   * which will be interpreted as days from time of creation or a
   * Date instance. If omitted, the cookie becomes a session cookie.
   */
  expires?: number | Date | undefined;

  /**
   * Define the path where the cookie is available. Defaults to '/'
   */
  path?: string | undefined;

  /**
   * Define the domain where the cookie is available. Defaults to
   * the domain of the page where the cookie was created.
   */
  domain?: string | undefined;

  /**
   * A Boolean indicating if the cookie transmission requires a
   * secure protocol (https). Defaults to false.
   */
  secure?: boolean | undefined;

  /**
   * Asserts that a cookie must not be sent with cross-origin requests,
   * providing some protection against cross-site request forgery
   * attacks (CSRF)
   */
  sameSite?: 'strict' | 'Strict' | 'lax' | 'Lax' | 'none' | 'None' | undefined;

  /**
   * An attribute which will be serialized, conformably to RFC 6265
   * section 5.2.
   */
  [property: string]: any;
}

export interface Options extends CookieAttributes {
  defaultValue?: State | (() => State);
}

const useCookieState = (cookieKey: string, options: Options = {}) => {
  const readCookie = (): State => {
    const cookieValue = Cookies.get(cookieKey);

    if (isString(cookieValue)) {
      return cookieValue;
    }

    if (isFunction(options.defaultValue)) {
      return options.defaultValue();
    }

    return options.defaultValue;
  };

  const [state, setState] = useState(readCookie);
  const stateRef = useRef<State>(state);
  stateRef.current = state;
  const [previousKey, setPreviousKey] = useState(cookieKey);
  if (previousKey !== cookieKey) {
    setPreviousKey(cookieKey);
    const nextState = readCookie();
    stateRef.current = nextState;
    setState(nextState);
  }

  const updateState = useMemoizedFn(
    (newValue: State | ((prevState: State) => State), newOptions: CookieAttributes = {}) => {
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const { defaultValue, ...restOptions } = { ...options, ...newOptions };
      const value = isFunction(newValue) ? newValue(stateRef.current) : newValue;

      stateRef.current = value;
      setState(value);

      if (value === undefined) {
        Cookies.remove(cookieKey, restOptions);
      } else {
        Cookies.set(cookieKey, value, restOptions);
      }
    },
  );

  return [state, updateState] as const;
};

export default useCookieState;
