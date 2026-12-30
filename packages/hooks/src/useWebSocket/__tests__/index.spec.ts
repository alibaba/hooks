import { act, renderHook } from '@testing-library/react';
import { afterEach, assert, describe, expect, test, vi } from 'vitest';
import WS from 'vitest-websocket-mock';
import { sleep } from '../../utils/testingHelpers';
import useWebSocket, { ReadyState } from '../index';

const promise: Promise<void> = new Promise((resolve) => resolve());

const wsUrl = 'ws://localhost:9999';

describe('useWebSocket', () => {
  afterEach(() => {
    WS.clean();
  });

  test('should work', async () => {
    const wsServer = new WS(wsUrl);
    const hooks = renderHook(() => useWebSocket(wsUrl));

    // connect
    expect(hooks.result.current.readyState).toBe(ReadyState.Connecting);
    expect(hooks.result.current.latestMessage).toBeUndefined();
    await act(async () => {
      await wsServer.connected;
      return promise;
    });
    expect(hooks.result.current.readyState).toBe(ReadyState.Open);

    // send message
    const nowTime = `${Date.now()}`;
    hooks.result.current.sendMessage?.(nowTime);
    await expect(wsServer).toReceiveMessage(nowTime);

    // receive message
    act(() => {
      wsServer.send(nowTime);
    });
    expect(hooks.result.current.latestMessage?.data).toBe(nowTime);

    // disconnect
    act(() => wsServer.close());
    await act(async () => {
      await wsServer.closed;
      return promise;
    });
    expect(hooks.result.current.readyState).toBe(ReadyState.Closed);
  });

  test('disconnect should work', async () => {
    const wsServer = new WS(wsUrl);
    const hooks = renderHook(() => useWebSocket(wsUrl));

    // connect
    expect(hooks.result.current.readyState).toBe(ReadyState.Connecting);
    await act(() => wsServer.connected);
    expect(hooks.result.current.readyState).toBe(ReadyState.Open);

    // disconnect
    act(() => hooks.result.current.disconnect());
    await act(() => wsServer.closed);
    expect(hooks.result.current.readyState).toBe(ReadyState.Closed);
  });

  test('useWebSocket should be manually triggered', async () => {
    const wsServer = new WS(wsUrl);

    new WebSocket(wsUrl);

    const hooks = renderHook(() => useWebSocket(wsUrl, { manual: true }));

    expect(hooks.result.current.readyState).toBe(ReadyState.Closed);
    await act(async () => {
      await wsServer.connected;
    });

    // We set "manual: true", so the connection status should be still closed.
    expect(hooks.result.current.readyState).toBe(ReadyState.Closed);

    await act(async () => {
      hooks.result.current.connect!();
      await sleep(100); // To make sure connection is established
    });
    expect(hooks.result.current.readyState).toBe(ReadyState.Open);

    act(() => wsServer.close());
  });

  test('should not call connect when initial socketUrl is empty', async () => {
    const wsServer = new WS(wsUrl);
    const onOpen = vi.fn();
    const onClose = vi.fn();

    let url = '';
    const hooks = renderHook(() => useWebSocket(url, { onOpen, onClose }));

    await act(async () => {
      await sleep(1000);
    });

    expect(hooks.result.current.readyState).toBe(ReadyState.Closed);

    url = wsUrl;
    hooks.rerender();

    await act(async () => {
      await wsServer.connected;
    });

    expect(hooks.result.current.readyState).toBe(ReadyState.Open);
    expect(onOpen).toHaveBeenCalledTimes(1);

    act(() => wsServer.close());
  });

  describe.each([false, true])('URL changes (StrictMode: %s)', (reactStrictMode) => {
    const stubSocket = (initialState: ReadyState) => {
      vi.useFakeTimers();
      const openSocket = vi.fn(
        class {
          readyState = initialState;
          close = vi.fn();
        },
      );
      vi.stubGlobal('WebSocket', openSocket);
      return openSocket;
    };

    afterEach(() => {
      vi.unstubAllGlobals();
      vi.useRealTimers();
    });

    test.each(['open', 'error'] as const)(
      'keeps a replacement connecting after an %s callback',
      (event) => {
        stubSocket(ReadyState.Connecting);
        const reconnect = () => result.current.connect();
        const { result, unmount } = renderHook(
          () => useWebSocket(wsUrl, { onOpen: reconnect, onError: reconnect }),
          { reactStrictMode },
        );
        const first = result.current.webSocketIns;
        assert.isDefined(first);
        Object.assign(first, {
          readyState: event === 'open' ? ReadyState.Open : ReadyState.Closed,
        });
        act(() => {
          if (event === 'open') {
            first.onopen?.(new Event('open'));
          } else {
            first.onerror?.(new Event('error'));
          }
        });
        const next = result.current.webSocketIns;
        assert.isDefined(next);
        expect(next).not.toBe(first);
        expect(next.readyState).toBe(ReadyState.Connecting);
        expect(result.current.readyState).toBe(ReadyState.Connecting);
        unmount();
      },
    );

    test('closes the active connection when its automatic URL is cleared', async () => {
      const server = new WS(wsUrl);
      const { result, rerender, unmount } = renderHook((url) => useWebSocket(url), {
        initialProps: wsUrl,
        reactStrictMode,
      });
      await act(() => server.connected);
      const first = result.current.webSocketIns;
      assert.isDefined(first);
      expect(first.readyState).toBe(ReadyState.Open);
      const closed = new Promise<void>((resolve) =>
        first.addEventListener('close', () => resolve()),
      );
      rerender('');
      expect(first.readyState).not.toBe(ReadyState.Open);
      await act(() => closed);
      expect(result.current.readyState).toBe(ReadyState.Closed);
      expect(result.current.webSocketIns).toBeUndefined();
      expect(() => result.current.sendMessage('late')).toThrow('WebSocket disconnected');

      const nextUrl = 'ws://localhost:9998';
      const nextServer = new WS(nextUrl);
      rerender(nextUrl);
      await act(() => nextServer.connected);
      expect(result.current.webSocketIns?.url).toBe(`${nextUrl}/`);
      unmount();
    });

    test('clearing the URL leaves a manual connection under explicit control', async () => {
      const server = new WS(wsUrl);
      const { result, rerender, unmount } = renderHook(
        (url) => useWebSocket(url, { manual: true }),
        {
          initialProps: wsUrl,
          reactStrictMode,
        },
      );
      act(() => result.current.connect());
      await act(() => server.connected);
      const socket = result.current.webSocketIns;
      rerender('');
      expect(result.current.webSocketIns).toBe(socket);
      expect(socket?.readyState).toBe(ReadyState.Open);
      act(() => result.current.disconnect());
      expect(result.current.webSocketIns).toBeUndefined();
      expect(result.current.readyState).toBe(ReadyState.Closed);
      await act(() => server.closed);
      expect(result.current.readyState).toBe(ReadyState.Closed);
      unmount();
    });

    test('clearing the URL drops a closed socket and cancels its pending retry', () => {
      const openSocket = stubSocket(ReadyState.Closed);
      const { result, rerender, unmount } = renderHook(
        (url) => useWebSocket(url, { reconnectInterval: 50 }),
        { initialProps: wsUrl, reactStrictMode },
      );
      const socket = result.current.webSocketIns;
      assert.isDefined(socket);
      const attempts = openSocket.mock.calls.length;
      act(() => {
        socket.onerror?.(new Event('error'));
        socket.onclose?.(new CloseEvent('close'));
      });
      expect(vi.getTimerCount()).toBe(1);
      rerender('');
      act(() => vi.advanceTimersByTime(100));
      expect(openSocket).toHaveBeenCalledTimes(attempts);
      expect(result.current.webSocketIns).toBeUndefined();
      unmount();
    });

    test('a connecting socket cannot affect its replacement after clearing the URL', () => {
      stubSocket(ReadyState.Connecting);
      const onError = vi.fn();
      const onMessage = vi.fn();
      const onOpen = vi.fn();
      const onClose = vi.fn();
      const { result, rerender, unmount } = renderHook(
        (url) => useWebSocket(url, { onOpen, onMessage, onError, onClose, reconnectInterval: 50 }),
        { initialProps: wsUrl, reactStrictMode },
      );
      const first = result.current.webSocketIns;
      assert.isDefined(first);
      rerender('');
      expect(result.current.readyState).toBe(ReadyState.Closed);
      expect(result.current.webSocketIns).toBeUndefined();
      expect(first.close).toHaveBeenCalledOnce();
      rerender(wsUrl);
      const pending = result.current.webSocketIns;
      assert.isDefined(pending);
      rerender('ws://localhost:9998');
      const next = result.current.webSocketIns;
      assert.isDefined(next);
      expect(next).not.toBe(first);
      expect(next).not.toBe(pending);
      expect(result.current.readyState).toBe(ReadyState.Connecting);
      act(() => {
        first.onopen?.(new Event('open'));
        first.onmessage?.(new MessageEvent('message', { data: 'late' }));
        first.onerror?.(new Event('error'));
        first.onclose?.(new CloseEvent('close'));
        vi.advanceTimersByTime(100);
      });
      expect(onOpen).not.toHaveBeenCalled();
      expect(onMessage).not.toHaveBeenCalled();
      expect(onError).not.toHaveBeenCalled();
      expect(onClose).toHaveBeenCalledWith(expect.any(CloseEvent), first);
      expect(result.current.latestMessage).toBeUndefined();
      expect(result.current.readyState).toBe(ReadyState.Connecting);
      expect(result.current.webSocketIns).toBe(next);
      act(() => next.onopen?.(new Event('open')));
      expect(onOpen).toHaveBeenCalledWith(expect.any(Event), next);
      expect(result.current.readyState).toBe(ReadyState.Open);
      unmount();
    });

    test('retries a failed handshake only up to the limit after clearing and resetting the URL', () => {
      const openSocket = stubSocket(ReadyState.Connecting);
      const { result, rerender, unmount } = renderHook(
        (url) => useWebSocket(url, { reconnectInterval: 50, reconnectLimit: 1 }),
        { initialProps: wsUrl, reactStrictMode },
      );
      rerender('');
      rerender(wsUrl);
      const attempts = openSocket.mock.calls.length;
      const socket = result.current.webSocketIns;
      assert.isDefined(socket);
      act(() => {
        socket.onerror?.(new Event('error'));
        socket.onclose?.(new CloseEvent('close'));
      });
      expect(result.current.readyState).toBe(ReadyState.Closed);
      act(() => vi.advanceTimersByTime(50));
      expect(openSocket).toHaveBeenCalledTimes(attempts + 1);
      const retry = result.current.webSocketIns;
      assert.isDefined(retry);
      expect(retry).not.toBe(socket);
      act(() => {
        retry.onclose?.(new CloseEvent('close'));
        vi.advanceTimersByTime(100);
      });
      expect(openSocket).toHaveBeenCalledTimes(attempts + 1);
      unmount();
    });
  });

  test('change socketUrl should connect correctly', async () => {
    const wsUrl1 = 'ws://localhost:8888';
    const wsServer1 = new WS(wsUrl);
    const wsServer2 = new WS(wsUrl1);

    const onOpen = vi.fn();
    const onClose = vi.fn();

    let url = wsUrl;
    const hooks = renderHook(() => useWebSocket(url, { onOpen, onClose, reconnectInterval: 300 }));

    expect(hooks.result.current.readyState).toBe(ReadyState.Connecting);
    await act(async () => {
      await wsServer1.connected;
    });
    expect(hooks.result.current.readyState).toBe(ReadyState.Open);

    url = wsUrl1;
    hooks.rerender();
    await act(async () => {
      await wsServer2.connected;
    });
    expect(hooks.result.current.readyState).toBe(ReadyState.Open);

    await act(async () => {
      await sleep(3000);
    });
    expect(onOpen).toHaveBeenCalledTimes(2);
    expect(onClose).toHaveBeenCalledTimes(1);

    act(() => wsServer1.close());
    act(() => wsServer2.close());
  });
});
