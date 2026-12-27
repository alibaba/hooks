import { act, renderHook } from '@testing-library/react';
import { useState } from 'react';
import { flushSync } from 'react-dom';
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import { sleep } from '../../utils/testingHelpers';
import useInfiniteScroll from '..';
import type { Data, InfiniteScrollOptions, Service } from '../types';

let resizeCallback: (() => void) | undefined;
const observedTargets: Element[] = [];
let disconnectCount = 0;

vi.mock('resize-observer-polyfill', () => {
  return {
    default: class MockResizeObserver {
      constructor(cb: () => void) {
        resizeCallback = cb;
      }
      observe(el: Element) {
        observedTargets.push(el);
      }
      disconnect() {
        disconnectCount++;
      }
    },
  };
});

let count = 0;
export async function mockRequest() {
  await sleep(1000);
  if (count >= 1) {
    return { list: [4, 5, 6] };
  }
  count++;
  return {
    list: [1, 2, 3],
    nextId: count,
  };
}

const targetEl = document.createElement('div');

// set target property
function setTargetInfo(key: 'scrollTop', value: any) {
  Object.defineProperty(targetEl, key, {
    value,
    configurable: true,
  });
}

const setup = <T extends Data>(service: Service<T>, options?: InfiniteScrollOptions<T>) =>
  renderHook(() => useInfiniteScroll(service, options));

describe('useInfiniteScroll', () => {
  let mockRaf: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    count = 0;
  });

  beforeAll(() => {
    vi.useFakeTimers();
    // Mock requestAnimationFrame to execute callbacks immediately
    mockRaf = vi
      .spyOn(window, 'requestAnimationFrame')
      .mockImplementation((cb: FrameRequestCallback) => {
        cb(0);
        return 0;
      }) as ReturnType<typeof vi.spyOn>;
  });

  afterAll(() => {
    mockRaf.mockRestore();
    vi.useRealTimers();
  });

  test('should auto load', async () => {
    const { result } = setup(mockRequest);
    expect(result.current.loading).toBe(true);
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    expect(result.current.loading).toBe(false);
  });

  test('loadMore should be work', async () => {
    const { result } = setup(mockRequest, { manual: true });
    const { loadMore, loading } = result.current;
    expect(loading).toBe(false);
    act(() => {
      loadMore();
    });
    expect(result.current.loadingMore).toBe(true);
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    expect(result.current.loadingMore).toBe(false);
  });

  test('noMore should be true when isNoMore is true', async () => {
    const { result } = setup(mockRequest, {
      isNoMore: (d) => d?.nextId === undefined,
    });
    const { loadMore } = result.current;
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });

    expect(result.current.noMore).toBe(false);
    act(() => loadMore());
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    expect(result.current.noMore).toBe(true);
  });

  test('should auto load when scroll to bottom', async () => {
    const events: Record<string, any> = {};
    const mockAddEventListener = vi
      .spyOn(targetEl, 'addEventListener')
      .mockImplementation((eventName: string, callback: any) => {
        events[eventName] = callback;
      });
    const { result } = setup(mockRequest, {
      target: targetEl,
      isNoMore: (d) => d?.nextId === undefined,
    });
    // not work when loading
    expect(result.current.loading).toBe(true);
    events['scroll']();
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    expect(result.current.loading).toBe(false);
    const scrollHeightSpy = vi.spyOn(targetEl, 'scrollHeight', 'get').mockImplementation(() => 150);
    const clientHeightSpy = vi.spyOn(targetEl, 'clientHeight', 'get').mockImplementation(() => 300);
    setTargetInfo('scrollTop', 100);
    act(() => {
      events['scroll']();
    });
    expect(result.current.loadingMore).toBe(true);
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    expect(result.current.loadingMore).toBe(false);

    // not work when no more
    expect(result.current.noMore).toBe(true);
    act(() => {
      events['scroll']();
    });
    expect(result.current.loadingMore).toBe(false);
    // get list by order
    expect(result.current.data?.list).toMatchObject([1, 2, 3, 4, 5, 6]);

    mockAddEventListener.mockRestore();
    scrollHeightSpy.mockRestore();
    clientHeightSpy.mockRestore();
  });

  test('should auto load when scroll to top', async () => {
    const events: Record<string, any> = {};
    const mockAddEventListener = vi
      .spyOn(targetEl, 'addEventListener')
      .mockImplementation((eventName: string, callback: any) => {
        events[eventName] = callback;
      });
    // Mock scrollTo using Object.defineProperty
    Object.defineProperty(targetEl, 'scrollTo', {
      value: (x: number, y: number) => {
        setTargetInfo('scrollTop', y);
      },
      writable: true,
    });

    const { result } = setup(mockRequest, {
      target: targetEl,
      direction: 'top',
      isNoMore: (d) => d?.nextId === undefined,
    });
    // not work when loading
    expect(result.current.loading).toBe(true);
    events['scroll']();
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    expect(result.current.loading).toBe(false);

    // mock first scroll
    const scrollHeightSpy = vi.spyOn(targetEl, 'scrollHeight', 'get').mockImplementation(() => 150);
    const clientHeightSpy = vi.spyOn(targetEl, 'clientHeight', 'get').mockImplementation(() => 500);
    setTargetInfo('scrollTop', 300);

    act(() => {
      events['scroll']();
    });
    // mock scroll upward
    setTargetInfo('scrollTop', 50);

    act(() => {
      events['scroll']();
    });

    expect(result.current.loadingMore).toBe(true);
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });

    expect(result.current.loadingMore).toBe(false);
    //reverse order
    expect(result.current.data?.list).toMatchObject([4, 5, 6, 1, 2, 3]);

    // not work when no more
    expect(result.current.noMore).toBe(true);
    act(() => {
      events['scroll']();
    });
    expect(result.current.loadingMore).toBe(false);

    mockAddEventListener.mockRestore();
    scrollHeightSpy.mockRestore();
    clientHeightSpy.mockRestore();
  });

  test('reload should be work', async () => {
    const fn = vi.fn(() => Promise.resolve({ list: [] }));
    const { result } = setup(fn);
    const { reload } = result.current;
    expect(fn).toHaveBeenCalledTimes(1);
    act(() => reload());
    expect(fn).toHaveBeenCalledTimes(2);
    await act(async () => {
      Promise.resolve();
    });
  });

  test('reload should be triggered when reloadDeps change', async () => {
    const fn = vi.fn(() => Promise.resolve({ list: [] }));
    const { result } = renderHook(() => {
      const [value, setValue] = useState('');
      const res = useInfiniteScroll(fn, {
        reloadDeps: [value],
      });
      return {
        ...res,
        setValue,
      };
    });
    expect(fn).toHaveBeenCalledTimes(1);
    act(() => {
      result.current.setValue('ahooks');
    });
    expect(fn).toHaveBeenCalledTimes(2);
    await act(async () => {
      Promise.resolve();
    });
  });

  test('reload data should be latest', async () => {
    let listCount = 5;
    const mockRequestFn = async () => {
      await sleep(1000);
      return {
        list: Array.from({
          length: listCount,
        }).map((_, index) => index + 1),
        nextId: listCount,
        hasMore: listCount > 2,
      };
    };

    const { result } = setup(mockRequestFn);

    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    expect(result.current.data).toMatchObject({
      list: [1, 2, 3, 4, 5],
      nextId: 5,
    });

    listCount = 3;
    await act(async () => {
      result.current.reload();
      vi.advanceTimersByTime(1000);
    });

    expect(result.current.data).toMatchObject({ list: [1, 2, 3], nextId: 3 });
  });

  test('mutate should be work', async () => {
    const { result } = setup(mockRequest);
    const { mutate } = result.current;
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    expect(result.current.data).toMatchObject({ list: [1, 2, 3], nextId: 1 });
    const newData = {
      list: [1, 2],
      nextId: 1,
    };
    act(() => mutate(newData));
    expect(result.current.data).toMatchObject(newData);
  });

  test('cancel should be work', () => {
    const onSuccess = vi.fn();
    const { result } = setup(mockRequest, { onSuccess });
    const { cancel } = result.current;
    expect(result.current.loading).toBe(true);
    act(() => cancel());
    expect(result.current.loading).toBe(false);
    expect(onSuccess).not.toHaveBeenCalled();
  });

  test.each(['loadMore', 'loadMoreAsync'] as const)(
    'cancel should clear loadingMore after %s and allow loading again',
    async (method) => {
      const onSuccess = vi.fn();
      const onError = vi.fn();
      const onFinally = vi.fn();
      const { result } = setup(mockRequest, { manual: true, onSuccess, onError, onFinally });
      let cancelled: Promise<unknown> | undefined;

      act(() => {
        const request = result.current[method]();
        if (request) {
          cancelled = request.catch((error: unknown) => error);
        }
      });
      expect(result.current.loadingMore).toBe(true);

      act(() => result.current.cancel());
      expect(result.current.loading).toBe(false);
      expect(result.current.loadingMore).toBe(false);

      await act(async () => {
        vi.advanceTimersByTime(1000);
      });
      if (cancelled) {
        expect(await cancelled).toMatchObject({ name: 'CancelledError' });
      }
      expect(result.current.data).toBeUndefined();
      expect(result.current.loadingMore).toBe(false);
      expect(onSuccess).not.toHaveBeenCalled();
      expect(onError).not.toHaveBeenCalled();
      expect(onFinally).not.toHaveBeenCalled();

      act(() => result.current.loadMore());
      expect(result.current.loadingMore).toBe(true);
      await act(async () => {
        vi.advanceTimersByTime(1000);
      });
      expect(result.current.data?.list).toEqual([4, 5, 6]);
      expect(result.current.loadingMore).toBe(false);
      expect(onSuccess).toHaveBeenCalledTimes(1);
      expect(onFinally).toHaveBeenCalledTimes(1);
    },
  );

  test.each([
    { outcome: 'resolve', settleBeforeNew: true },
    { outcome: 'reject', settleBeforeNew: true },
    { outcome: 'resolve', settleBeforeNew: false },
    { outcome: 'reject', settleBeforeNew: false },
  ])(
    'cancelled $outcome should not affect a new request (settleBeforeNew: $settleBeforeNew)',
    async ({ outcome, settleBeforeNew }) => {
      const requests: {
        resolve: (data: { list: number[] }) => void;
        reject: (error: Error) => void;
      }[] = [];
      const service = vi.fn(
        () =>
          new Promise<{ list: number[] }>((resolve, reject) => {
            requests.push({ resolve, reject });
          }),
      );
      const onSuccess = vi.fn();
      const onError = vi.fn();
      const onFinally = vi.fn();
      const { result } = setup(service, { manual: true, onSuccess, onError, onFinally });
      act(() => result.current.mutate({ list: [1] }));
      act(() => result.current.loadMore());
      act(() => result.current.cancel());
      expect(result.current.loadingMore).toBe(false);
      act(() => result.current.loadMore());
      expect(service).toHaveBeenCalledTimes(2);

      const settleCancelled = async () => {
        await act(async () => {
          if (outcome === 'resolve') {
            requests[0].resolve({ list: [99] });
          } else {
            requests[0].reject(new Error('cancelled request failed'));
          }
        });
      };
      if (settleBeforeNew) {
        await settleCancelled();
        expect(result.current.loadingMore).toBe(true);
        expect(result.current.data?.list).toEqual([1]);
        expect(onSuccess).not.toHaveBeenCalled();
        expect(onFinally).not.toHaveBeenCalled();
      }
      await act(async () => requests[1].resolve({ list: [2] }));
      if (!settleBeforeNew) {
        await settleCancelled();
      }
      expect(result.current.data?.list).toEqual([1, 2]);
      expect(result.current.loadingMore).toBe(false);
      expect(result.current.error).toBeUndefined();
      expect(onSuccess).toHaveBeenCalledTimes(1);
      expect(onError).not.toHaveBeenCalled();
      expect(onFinally).toHaveBeenCalledTimes(1);
    },
  );

  test('cancel should allow scrolling to load more again', async () => {
    const target = document.createElement('div');
    Object.defineProperties(target, {
      clientHeight: { value: 100 },
      scrollHeight: { value: 300 },
      scrollTop: { value: 0, writable: true },
    });
    const requests: ((data: { list: number[] }) => void)[] = [];
    const service = vi.fn(
      () =>
        new Promise<{ list: number[] }>((resolve) => {
          requests.push(resolve);
        }),
    );
    const { result, unmount } = setup(service, {
      manual: true,
      target,
      isNoMore: (data) => (data?.list.length ?? 0) >= 2,
    });

    try {
      act(() => result.current.mutate({ list: [1] }));
      act(() => result.current.loadMore());
      expect(result.current.loadingMore).toBe(true);
      act(() => result.current.cancel());
      act(() => {
        target.scrollTop = 150;
        target.dispatchEvent(new Event('scroll'));
      });
      expect(service).toHaveBeenCalledTimes(2);
      expect(result.current.loadingMore).toBe(true);

      await act(async () => requests[0]({ list: [99] }));
      expect(result.current.data?.list).toEqual([1]);
      expect(result.current.loadingMore).toBe(true);

      await act(async () => requests[1]({ list: [2] }));
      expect(result.current.data?.list).toEqual([1, 2]);
      expect(result.current.loadingMore).toBe(false);
      expect(service).toHaveBeenCalledTimes(2);
    } finally {
      unmount();
    }
  });

  test('onBefore/onSuccess/onFinally should be called', async () => {
    const onBefore = vi.fn();
    const onSuccess = vi.fn();
    const onFinally = vi.fn();
    setup(mockRequest, {
      onBefore,
      onSuccess,
      onFinally,
    });
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    expect(onBefore).toHaveBeenCalled();
    expect(onSuccess).toHaveBeenCalled();
    expect(onFinally).toHaveBeenCalled();
  });

  test('onError should be called when throw error', async () => {
    const onError = vi.fn();
    const mockRequestError = () => {
      return Promise.reject('error');
    };
    setup(mockRequestError, {
      onError,
    });
    await act(async () => {
      Promise.resolve();
    });
    expect(onError).toHaveBeenCalled();
  });

  test('loadMoreAsync should be work', async () => {
    const { result } = setup(mockRequest, { manual: true });
    const { loadMoreAsync } = result.current;
    act(() => {
      loadMoreAsync().then((res) => {
        expect(res).toMatchObject({ list: [1, 2, 3], nextId: 1 });
        expect(result.current.loading).toBe(false);
      });
    });
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
  });

  test('reloadAsync should be work', async () => {
    const fn = vi.fn(() => Promise.resolve({ list: [] }));
    const { result } = setup(fn);
    const { reloadAsync } = result.current;
    expect(fn).toHaveBeenCalledTimes(1);

    act(() => {
      reloadAsync().then(() => {
        expect(fn).toHaveBeenCalledTimes(2);
      });
    });
    await act(async () => {
      Promise.resolve();
    });
  });

  test('loading should be true when reload after loadMore', async () => {
    const { result } = setup(mockRequest);
    expect(result.current.loading).toBeTruthy();
    const { reload, loadMore } = result.current;
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });

    expect(result.current.loading).toBeFalsy();

    act(() => {
      loadMore();
      reload();
    });
    expect(result.current.loading).toBeTruthy();

    await act(async () => {
      vi.advanceTimersByTime(1000);
    });

    expect(result.current.loading).toBeFalsy();
  });

  test('loading should be true when reloadAsync after loadMore', async () => {
    const { result } = setup(mockRequest);
    expect(result.current.loading).toBeTruthy();
    const { reloadAsync, loadMore } = result.current;
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });

    expect(result.current.loading).toBeFalsy();

    act(() => {
      loadMore();
      reloadAsync();
    });
    expect(result.current.loading).toBeTruthy();

    await act(async () => {
      vi.advanceTimersByTime(1000);
    });

    expect(result.current.loading).toBeFalsy();
  });

  test('list can be null or undefined', async () => {
    // @ts-expect-error
    const { result } = setup(async () => {
      await sleep(1000);
      count++;
      return {
        list: Math.random() < 0.5 ? null : undefined,
        nextId: count,
      };
    });

    expect(result.current.loading).toBeTruthy();

    const { loadMore } = result.current;
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });

    expect(result.current.loading).toBeFalsy();

    act(() => {
      loadMore();
    });
  });

  test('error result', async () => {
    const { result } = setup(async () => {
      throw new Error('error message');
    });
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });

    expect(result.current.error?.message).toBe('error message');
  });

  test('reloadAsync should reset data and restart from page=1', async () => {
    const PAGE_SIZE = 2;

    // Vitest 的 mock
    const getLoadMoreListMock = vi.fn((page: number, pageSize: number) => {
      const start = (page - 1) * pageSize + 1;
      const list = Array.from({ length: pageSize }, (_, i) => start + i);
      return Promise.resolve({ list });
    });

    const { result } = renderHook(() =>
      useInfiniteScroll((d) => {
        const page = d ? Math.ceil(d.list.length / PAGE_SIZE) + 1 : 1;
        return getLoadMoreListMock(page, PAGE_SIZE);
      }),
    );

    await act(async () => {
      await result.current.loadMoreAsync();
    });
    expect(getLoadMoreListMock).toHaveBeenLastCalledWith(1, PAGE_SIZE);
    expect(result.current.data?.list.length).toBe(2);

    await act(async () => {
      await result.current.loadMoreAsync();
    });
    expect(getLoadMoreListMock).toHaveBeenLastCalledWith(2, PAGE_SIZE);
    expect(result.current.data?.list.length).toBe(4);

    await act(async () => {
      await result.current.reloadAsync();
    });
    expect(getLoadMoreListMock).toHaveBeenLastCalledWith(1, PAGE_SIZE);
    expect(result.current.data?.list.length).toBe(2);
    expect(result.current.data?.list).toEqual([1, 2]);
  });

  test('service should be called only once when scrolling to bottom multiple times quickly', async () => {
    const mockService = vi.fn(async () => {
      await sleep(1000);
      return { list: [1, 2, 3], nextId: 1 };
    });

    const events: Record<string, any> = {};
    const mockAddEventListener = vi
      .spyOn(targetEl, 'addEventListener')
      .mockImplementation((eventName: string, callback: any) => {
        events[eventName] = callback;
      });

    const scrollHeightSpy = vi.spyOn(targetEl, 'scrollHeight', 'get').mockImplementation(() => 150);
    const clientHeightSpy = vi.spyOn(targetEl, 'clientHeight', 'get').mockImplementation(() => 100);

    const { result } = setup(mockService, {
      target: targetEl,
      isNoMore: (d) => d?.nextId === undefined,
    });

    // Wait for initial load to complete
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    expect(result.current.loading).toBe(false);
    expect(mockService).toHaveBeenCalledTimes(1);

    // Set scroll position to bottom (scrollHeight - scrollTop <= clientHeight + threshold)
    // 150 - 50 = 100 <= 100 + 100 = 200, so it should trigger loadMore
    setTargetInfo('scrollTop', 50);

    // Trigger scroll event multiple times quickly (before first request completes)
    act(() => {
      events['scroll']();
    });

    // Service should be called once more (total 2 times: initial + loadMore)
    expect(mockService).toHaveBeenCalledTimes(2);

    // Trigger more scroll events while loading
    act(() => {
      events['scroll']();
    });
    act(() => {
      events['scroll']();
    });
    act(() => {
      events['scroll']();
    });

    // Service should still only be called twice (no additional calls during loading)
    expect(mockService).toHaveBeenCalledTimes(2);

    mockAddEventListener.mockRestore();
    scrollHeightSpy.mockRestore();
    clientHeightSpy.mockRestore();
  });

  test('should auto loadMore after initial load when container is not full, and second request receives the latest finalData', async () => {
    setTargetInfo('scrollTop', 0);
    const scrollHeightSpy = vi.spyOn(targetEl, 'scrollHeight', 'get').mockImplementation(() => 50);
    const clientHeightSpy = vi.spyOn(targetEl, 'clientHeight', 'get').mockImplementation(() => 300);

    let capturedLastData: any;
    const service = vi.fn(async (lastData?: any) => {
      capturedLastData = lastData;
      await sleep(1000);
      if (!lastData) {
        return { list: [1, 2, 3], nextId: 1 };
      }
      return { list: [4, 5, 6] };
    });

    const { result } = setup(service, {
      target: targetEl,
      isNoMore: (d) => d?.nextId === undefined,
    });

    // Wait for initial load to complete
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });

    // Container is not full, so scrollMethod should have auto-triggered loadMore
    expect(result.current.loadingMore).toBe(true);
    // The second call must receive the up-to-date finalData (not the stale closure value)
    expect(capturedLastData).toMatchObject({ list: [1, 2, 3], nextId: 1 });

    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    expect(result.current.data?.list).toEqual([1, 2, 3, 4, 5, 6]);
    expect(result.current.noMore).toBe(true);

    scrollHeightSpy.mockRestore();
    clientHeightSpy.mockRestore();
  });

  test('mutate should not trigger extra loadMore', async () => {
    setTargetInfo('scrollTop', 0);
    const scrollHeightSpy = vi.spyOn(targetEl, 'scrollHeight', 'get').mockImplementation(() => 50);
    const clientHeightSpy = vi.spyOn(targetEl, 'clientHeight', 'get').mockImplementation(() => 300);

    const service = vi.fn(mockRequest);
    const { result } = setup(service, {
      target: targetEl,
      isNoMore: (d) => d?.nextId === undefined,
    });

    // Wait for initial load to complete; this auto-triggers a second load
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    // Wait for the auto-triggered second load to complete
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    expect(result.current.noMore).toBe(true);

    const callCountAfterLoad = service.mock.calls.length;

    // Mutate with data that makes noMore false, so loadMore *would* fire if scrollMethod ran
    act(() => {
      result.current.mutate({ list: [10, 20], nextId: 1 });
    });

    // Wait for any effects to run
    await act(async () => {
      vi.advanceTimersByTime(100);
    });

    // mutate should NOT trigger additional requests via scrollMethod
    expect(service).toBeCalledTimes(callCountAfterLoad);

    scrollHeightSpy.mockRestore();
    clientHeightSpy.mockRestore();
  });

  test('should not auto loadMore after receiving an empty page', async () => {
    setTargetInfo('scrollTop', 0);
    const scrollHeightSpy = vi.spyOn(targetEl, 'scrollHeight', 'get').mockImplementation(() => 50);
    const clientHeightSpy = vi.spyOn(targetEl, 'clientHeight', 'get').mockImplementation(() => 300);
    let resolveSecondRequest: (() => void) | undefined;
    const service = vi.fn((lastData?: Data) => {
      if (lastData) {
        return new Promise<Data>((resolve) => {
          resolveSecondRequest = () => resolve({ list: [1] });
        });
      }
      return Promise.resolve({ list: [] });
    });

    const { result, unmount } = setup(service, { manual: true, target: targetEl });

    act(() => {
      result.current.loadMore();
    });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(service).toHaveBeenCalledTimes(1);

    act(() => {
      result.current.cancel();
      resolveSecondRequest?.();
    });
    unmount();
    scrollHeightSpy.mockRestore();
    clientHeightSpy.mockRestore();
  });

  test.each([false, true])(
    'should keep filling the container with separate completion updates: %s',
    async (separateUpdates) => {
      setTargetInfo('scrollTop', 0);
      const scrollHeightSpy = vi.spyOn(targetEl, 'scrollHeight', 'get').mockReturnValue(50);
      const clientHeightSpy = vi.spyOn(targetEl, 'clientHeight', 'get').mockReturnValue(300);
      const service = vi.fn(async (lastData?: { list: number[] }) => {
        await sleep(1000);
        return { list: [(lastData?.list.length ?? 0) + 1] };
      });
      const { result, unmount } = renderHook(() => {
        const [, setCompleted] = useState(0);
        return useInfiniteScroll(service, {
          manual: true,
          target: targetEl,
          isNoMore: (data) => data?.list.length === 3,
          onSuccess: () => {
            if (separateUpdates) {
              // Flush data before onFinally clears loadingMore, as in legacy React roots.
              flushSync(() => setCompleted((completed) => completed + 1));
            }
          },
        });
      });

      try {
        act(() => result.current.loadMore());
        for (let page = 1; page <= 3; page++) {
          await act(async () => {
            vi.advanceTimersByTime(1000);
          });
          expect(result.current.data?.list).toEqual(
            Array.from({ length: page }, (_, index) => index + 1),
          );
          expect(result.current.loadingMore).toBe(page < 3);
        }
        expect(service).toHaveBeenCalledTimes(3);
        expect(result.current.noMore).toBe(true);
      } finally {
        unmount();
        scrollHeightSpy.mockRestore();
        clientHeightSpy.mockRestore();
      }
    },
  );

  test('should stop on an empty subsequent page and allow manual loading afterwards', async () => {
    setTargetInfo('scrollTop', 0);
    const scrollHeightSpy = vi.spyOn(targetEl, 'scrollHeight', 'get').mockReturnValue(50);
    const clientHeightSpy = vi.spyOn(targetEl, 'clientHeight', 'get').mockReturnValue(300);
    const pages = [[1], [], [2]];
    const service = vi.fn(async () => {
      await sleep(1000);
      return { list: pages.shift() ?? [] };
    });
    const { result, unmount } = setup(service, {
      target: targetEl,
      isNoMore: (data) => data?.list.length === 2,
    });

    try {
      await act(async () => {
        vi.advanceTimersByTime(1000);
      });
      expect(result.current.loadingMore).toBe(true);
      await act(async () => {
        vi.advanceTimersByTime(1000);
      });
      expect(service).toHaveBeenCalledTimes(2);
      expect(result.current.data?.list).toEqual([1]);
      expect(result.current.loadingMore).toBe(false);
      expect(result.current.noMore).toBe(false);

      act(() => result.current.loadMore());
      await act(async () => {
        vi.advanceTimersByTime(1000);
      });
      expect(service).toHaveBeenCalledTimes(3);
      expect(result.current.data?.list).toEqual([1, 2]);
    } finally {
      unmount();
      scrollHeightSpy.mockRestore();
      clientHeightSpy.mockRestore();
    }
  });

  describe('target resize', () => {
    const pagedService = () =>
      vi.fn(async (lastData?: { list: number[] }) => {
        await sleep(1000);
        return { list: [(lastData?.list.length ?? 0) + 1] };
      });

    beforeEach(() => {
      resizeCallback = undefined;
      observedTargets.length = 0;
      disconnectCount = 0;
      setTargetInfo('scrollTop', 0);
    });

    test('should ignore the initial resize notification after a fast empty first page', async () => {
      const height = vi.spyOn(targetEl, 'scrollHeight', 'get').mockReturnValue(50);
      const client = vi.spyOn(targetEl, 'clientHeight', 'get').mockReturnValue(300);
      const service = vi.fn(async () => ({ list: [] }));
      const { unmount } = setup(service, { target: targetEl });
      try {
        await act(async () => {
          await Promise.resolve();
        });
        expect(service).toHaveBeenCalledTimes(1);
        // ResizeObserver's first notification may arrive after a fast service resolves.
        await act(async () => {
          resizeCallback?.();
        });
        expect(service).toHaveBeenCalledTimes(1);
      } finally {
        unmount();
        height.mockRestore();
        client.mockRestore();
      }
    });

    test('waits for a hidden list to become visible before filling the container', async () => {
      const target = document.createElement('div');
      const viewport = vi
        .spyOn(document.documentElement, 'clientHeight', 'get')
        .mockReturnValue(800);
      let height = 0;
      Object.defineProperties(target, {
        clientHeight: { get: () => height },
        scrollHeight: { get: () => height },
      });
      const service = pagedService();
      const { result, unmount } = setup(service, { target });

      try {
        await act(async () => {
          vi.advanceTimersByTime(1000);
        });
        expect(result.current.data?.list).toEqual([1]);
        expect(service).toHaveBeenCalledTimes(1);

        height = 300;
        act(() => resizeCallback?.());
        expect(service).toHaveBeenCalledTimes(2);
        expect(service).toHaveBeenLastCalledWith({ list: [1] });

        height = 0;
        act(() => resizeCallback?.());
        await act(async () => {
          vi.advanceTimersByTime(1000);
        });
        expect(result.current.data?.list).toEqual([1, 2]);
        expect(service).toHaveBeenCalledTimes(2);
      } finally {
        unmount();
        viewport.mockRestore();
      }
    });

    test('should load more when the target becomes larger and the content no longer fills it', async () => {
      // content fills the container: 400 - 0 > 100 + 100
      const scrollHeightSpy = vi.spyOn(targetEl, 'scrollHeight', 'get').mockReturnValue(400);
      const clientHeightSpy = vi.spyOn(targetEl, 'clientHeight', 'get').mockReturnValue(100);
      const service = pagedService();
      const { unmount } = setup(service, { target: targetEl });

      try {
        await act(async () => {
          vi.advanceTimersByTime(1000);
        });
        expect(service).toHaveBeenCalledTimes(1);

        // the container grows: 400 - 0 <= 600 + 100, so more data is needed
        clientHeightSpy.mockReturnValue(600);
        act(() => {
          resizeCallback?.();
        });
        expect(service).toHaveBeenCalledTimes(2);
        expect(service).toHaveBeenLastCalledWith({ list: [1] });
      } finally {
        unmount();
        scrollHeightSpy.mockRestore();
        clientHeightSpy.mockRestore();
      }
    });

    test('should not load more on resize while a request is in flight', async () => {
      const scrollHeightSpy = vi.spyOn(targetEl, 'scrollHeight', 'get').mockReturnValue(50);
      const clientHeightSpy = vi.spyOn(targetEl, 'clientHeight', 'get').mockReturnValue(300);
      const service = pagedService();
      const { result, unmount } = setup(service, { target: targetEl, manual: true });

      try {
        act(() => {
          result.current.loadMore();
        });
        await act(async () => {
          vi.advanceTimersByTime(1000);
        });
        // the first page already chained one extra request, which is still in flight
        expect(result.current.loadingMore).toBe(true);
        const callsWhileLoading = service.mock.calls.length;

        act(() => {
          clientHeightSpy.mockReturnValue(600);
          resizeCallback?.();
        });
        expect(service).toHaveBeenCalledTimes(callsWhileLoading);
      } finally {
        unmount();
        scrollHeightSpy.mockRestore();
        clientHeightSpy.mockRestore();
      }
    });

    test('should not load more on resize when there is no more data', async () => {
      const scrollHeightSpy = vi.spyOn(targetEl, 'scrollHeight', 'get').mockReturnValue(50);
      const clientHeightSpy = vi.spyOn(targetEl, 'clientHeight', 'get').mockReturnValue(300);
      const service = pagedService();
      const { result, unmount } = setup(service, {
        target: targetEl,
        isNoMore: (data) => (data?.list.length ?? 0) >= 1,
      });

      try {
        await act(async () => {
          vi.advanceTimersByTime(1000);
        });
        expect(result.current.noMore).toBe(true);
        expect(service).toHaveBeenCalledTimes(1);

        act(() => {
          clientHeightSpy.mockReturnValue(600);
          resizeCallback?.();
        });
        expect(service).toHaveBeenCalledTimes(1);
      } finally {
        unmount();
        scrollHeightSpy.mockRestore();
        clientHeightSpy.mockRestore();
      }
    });

    test('should not load more on resize before the first page is loaded', () => {
      const scrollHeightSpy = vi.spyOn(targetEl, 'scrollHeight', 'get').mockReturnValue(50);
      const clientHeightSpy = vi.spyOn(targetEl, 'clientHeight', 'get').mockReturnValue(300);
      const service = pagedService();
      const { unmount } = setup(service, { target: targetEl, manual: true });

      try {
        act(() => {
          clientHeightSpy.mockReturnValue(600);
          resizeCallback?.();
        });
        expect(service).not.toHaveBeenCalled();
      } finally {
        unmount();
        scrollHeightSpy.mockRestore();
        clientHeightSpy.mockRestore();
      }
    });

    test('should check viewport resize for document and remove the listener on unmount', async () => {
      const scrollHeightSpy = vi
        .spyOn(document.documentElement, 'scrollHeight', 'get')
        .mockReturnValue(400);
      const clientHeightSpy = vi
        .spyOn(document.documentElement, 'clientHeight', 'get')
        .mockReturnValue(100);
      const removeListenerSpy = vi.spyOn(window, 'removeEventListener');
      const service = pagedService();
      const { unmount } = setup(service, { target: document });
      try {
        expect(observedTargets).toEqual([]);
        await act(async () => {
          vi.advanceTimersByTime(1000);
        });
        expect(service).toHaveBeenCalledTimes(1);
        clientHeightSpy.mockReturnValue(600);
        act(() => {
          window.dispatchEvent(new Event('resize'));
        });
        expect(service).toHaveBeenCalledTimes(2);
        expect(service).toHaveBeenLastCalledWith({ list: [1] });
      } finally {
        unmount();
        expect(removeListenerSpy).toHaveBeenCalledWith('resize', expect.any(Function));
        scrollHeightSpy.mockRestore();
        clientHeightSpy.mockRestore();
        removeListenerSpy.mockRestore();
      }
    });

    test('should disconnect the observer on unmount', () => {
      const { unmount } = setup(mockRequest, { target: targetEl });
      expect(observedTargets).toEqual([targetEl]);
      expect(disconnectCount).toBe(0);
      unmount();
      expect(disconnectCount).toBe(1);
    });
  });

  describe('in-flight requests', () => {
    // `loading` and `loadingMore` are state, so two calls in the same tick both read the value from
    // before the re-render. Whether a request is in flight therefore has to be tracked in a ref.
    function deferred<T>() {
      let resolve!: (value: T) => void;
      const promise = new Promise<T>((res) => {
        resolve = res;
      });
      return { promise, resolve };
    }

    test('two loadMore calls in the same tick must not drop a page', async () => {
      const pages = [deferred<Data>(), deferred<Data>(), deferred<Data>()];
      let calls = 0;
      const service: Service<Data> = async () => pages[calls++].promise;
      const { result } = renderHook(() => useInfiniteScroll(service, { manual: true }));

      act(() => {
        result.current.loadMore();
      });
      await act(async () => {
        pages[0].resolve({ list: [1, 2, 3], nextId: 1 });
      });
      expect(result.current.data?.list).toEqual([1, 2, 3]);

      // A click handler and a scroll callback can land in the same tick. Only one request may be
      // started: the service advances its own cursor per call while useRequest keeps only the newest
      // response, so the superseded page would never appear in the list at all.
      act(() => {
        result.current.loadMore();
        result.current.loadMore();
      });
      await act(async () => {
        pages[1].resolve({ list: [4, 5, 6], nextId: 2 });
      });

      expect(calls).toBe(2);
      expect(result.current.data?.list).toEqual([1, 2, 3, 4, 5, 6]);
    });

    test('loadMore during a reloadDeps reload must not merge the pre-reload list', async () => {
      const pages = [deferred<Data>(), deferred<Data>(), deferred<Data>()];
      let calls = 0;
      const service: Service<Data> = async () => pages[calls++].promise;
      const { result, rerender } = renderHook(
        ({ d }: { d: number }) => useInfiniteScroll(service, { manual: true, reloadDeps: [d] }),
        { initialProps: { d: 0 } },
      );

      act(() => {
        result.current.loadMore();
      });
      await act(async () => {
        pages[0].resolve({ list: [1, 2, 3], nextId: 1 });
      });

      // The caller changed what it is loading, so a reload starts and its first page has not arrived.
      rerender({ d: 1 });
      await act(async () => {});

      act(() => {
        result.current.loadMore();
      });
      await act(async () => {
        pages[1].resolve({ list: [7, 8, 9], nextId: 9 });
      });

      // The reload is what the caller asked for. The page that was in the list before it must not be
      // merged into the result, and the reload must not be superseded by the loadMore.
      expect(calls).toBe(2);
      expect(result.current.data?.list).toEqual([7, 8, 9]);
    });

    test('cancel must release loadingMore so a later loadMore still works', async () => {
      const pages = [deferred<Data>(), deferred<Data>()];
      let calls = 0;
      const service: Service<Data> = async () => pages[calls++].promise;
      const { result } = renderHook(() => useInfiniteScroll(service, { manual: true }));

      act(() => {
        result.current.loadMore();
      });
      expect(result.current.loadingMore).toBe(true);

      // A cancelled request never reaches `onFinally`, so the flag has to be released by cancel
      // itself — otherwise `scrollMethod` refuses to load again and scrolling stays dead.
      act(() => {
        result.current.cancel();
      });
      await act(async () => {
        pages[0].resolve({ list: [1, 2, 3], nextId: 1 });
      });
      expect(result.current.loadingMore).toBe(false);

      act(() => {
        result.current.loadMore();
      });
      await act(async () => {
        pages[1].resolve({ list: [4, 5, 6], nextId: 2 });
      });
      expect(result.current.data?.list).toEqual([4, 5, 6]);
      expect(result.current.loadingMore).toBe(false);
    });
  });
  test.each(['success', 'error'] as const)(
    'a reload started inside on%s must keep its in-flight protection',
    async (outcome) => {
      const requests: {
        resolve: (value: { list: number[] }) => void;
        reject: (error: Error) => void;
      }[] = [];
      const service = vi.fn(
        () =>
          new Promise<{ list: number[] }>((resolve, reject) => {
            requests.push({ resolve, reject });
          }),
      );
      let reload = () => {};
      let shouldReload = true;
      const startReload = () => {
        if (shouldReload) {
          shouldReload = false;
          reload();
        }
      };
      const { result, unmount } = renderHook(() =>
        useInfiniteScroll(service as Service<Data>, {
          manual: true,
          onSuccess: outcome === 'success' ? startReload : undefined,
          onError: outcome === 'error' ? startReload : undefined,
        }),
      );
      reload = result.current.reload;

      act(() => {
        result.current.loadMore();
      });
      await act(async () => {
        if (outcome === 'success') {
          requests[0].resolve({ list: [1] });
        } else {
          requests[0].reject(new Error('first failed'));
        }
      });
      expect(service).toHaveBeenCalledTimes(2);
      expect(result.current.loading).toBe(true);

      // The reload is still pending: this must not start a third request, and the reload's page
      // must not be dropped.
      act(() => {
        result.current.loadMore();
      });
      const count = service.mock.calls.length;
      await act(async () => {
        requests[1].resolve({ list: [10] });
        if (requests[2]) {
          requests[2].resolve({ list: [20] });
        }
      });
      const list = result.current.data?.list;
      unmount();
      expect({ count, list }).toEqual({ count: 2, list: [10] });
    },
  );
});
