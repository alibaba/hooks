import { render } from '@testing-library/react';
import { createElement, Suspense, useLayoutEffect } from 'react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import * as browser from '../../utils/isBrowser';
import { act, cleanup, renderHook } from '../../utils/tests';
import useResponsive, { configResponsive } from '../';

describe('useResponsive', () => {
  function changeWidth(width: number) {
    act(() => {
      vi.stubGlobal('innerWidth', width);
      window.dispatchEvent(new Event('resize'));
    });
  }
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    configResponsive({ xs: 0, sm: 576, md: 768, lg: 992, xl: 1200 });
  });

  test('does not subscribe when a suspended render never commits', () => {
    const add = vi.spyOn(window, 'addEventListener');
    const pending = new Promise<void>(() => {});
    function Pending(): never {
      useResponsive();
      throw pending;
    }
    const view = render(createElement(Suspense, { fallback: null }, createElement(Pending)));
    view.unmount();
    expect(add).not.toHaveBeenCalledWith('resize', expect.any(Function));
  });

  test('picks up width changes between render and subscription', () => {
    changeWidth(1024);
    const { result } = renderHook(() => {
      const info = useResponsive();
      useLayoutEffect(() => {
        vi.stubGlobal('innerWidth', 300);
      }, []);
      return info;
    });
    expect(result.current.lg).toBe(false);
  });

  test('should response to window width changes', () => {
    changeWidth(1024);
    const hook = renderHook(useResponsive);
    expect(hook.result.current).toMatchSnapshot();
    changeWidth(300);
    expect(hook.result.current).toMatchSnapshot();
    changeWidth(700);
    expect(hook.result.current).toMatchSnapshot();
    changeWidth(800);
    expect(hook.result.current).toMatchSnapshot();
    changeWidth(1000);
    expect(hook.result.current).toMatchSnapshot();
    changeWidth(1200);
    expect(hook.result.current).toMatchSnapshot();
  });

  test('applies a new breakpoint configuration to mounted consumers', () => {
    changeWidth(1024);
    const mounted = renderHook(useResponsive);
    const second = renderHook(useResponsive);
    expect(second.result.current).toBe(mounted.result.current);
    act(() => configResponsive({ xs: 0 }));
    expect(mounted.result.current).toEqual({ xs: true });
    expect(second.result.current).toEqual({ xs: true });
    changeWidth(300);
    expect(mounted.result.current).toEqual({ xs: true });

    const remove = vi.spyOn(window, 'removeEventListener');
    mounted.unmount();
    expect(remove).not.toHaveBeenCalledWith('resize', expect.any(Function));
    act(() => configResponsive({ wide: 600 }));
    expect(second.result.current).toEqual({ wide: false });
    act(() => configResponsive({ wide: 300 }));
    expect(second.result.current).toEqual({ wide: true });
    changeWidth(299);
    expect(second.result.current).toEqual({ wide: false });
    second.unmount();
    expect(remove).toHaveBeenCalledWith('resize', expect.any(Function));
  });

  test('picks up configuration changes between render and subscription', () => {
    const { result } = renderHook(() => {
      const info = useResponsive();
      useLayoutEffect(() => {
        configResponsive({ small: 0 });
      }, []);
      return info;
    });
    expect(result.current).toEqual({ small: true });
    const snapshot = result.current;
    changeWidth(300);
    expect(result.current).toBe(snapshot);
  });

  test('does not attach a resize listener when effects run outside a browser', () => {
    vi.spyOn(browser, 'default', 'get').mockReturnValue(false);
    const add = vi.spyOn(window, 'addEventListener');
    const { unmount } = renderHook(useResponsive);
    unmount();
    expect(add).not.toHaveBeenCalledWith('resize', expect.any(Function));
  });
});
