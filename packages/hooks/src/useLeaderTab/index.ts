import { useEffect, useState } from 'react';
import useLatest from '../useLatest';
import isBrowser from '../utils/isBrowser';

export interface Options {
  /**
   * Whether this tab participates in the election. Setting it to `false`
   * releases the lock and reports `false`.
   * @default true
   */
  enabled?: boolean;
  /** Called when this tab acquires the lock and becomes the leader. */
  onBecomeLeader?: () => void;
  /** Called when this tab releases the lock and stops being the leader. */
  onLoseLeader?: () => void;
}

function getLockManager(): LockManager | null {
  if (!isBrowser || typeof navigator === 'undefined') {
    return null;
  }
  const locks = navigator.locks;
  return locks && typeof locks.request === 'function' ? locks : null;
}

/**
 * Elect one leader tab among all tabs of the same origin.
 *
 * The election uses the Web Locks API: the first tab that requests the named
 * exclusive lock becomes the leader, other tabs wait in the browser's queue,
 * and the lock is released automatically when the leader unmounts or the tab
 * closes. Use it to run polling, timers or a single WebSocket in only one tab.
 *
 * On the server and in browsers without the Web Locks API the hook returns
 * `false`.
 */
const useLeaderTab = (name: string, options: Options = {}) => {
  const { enabled = true, onBecomeLeader, onLoseLeader } = options;
  const [isLeader, setIsLeader] = useState(false);
  const onBecomeLeaderRef = useLatest(onBecomeLeader);
  const onLoseLeaderRef = useLatest(onLoseLeader);

  // biome-ignore lint/correctness/useExhaustiveDependencies: callbacks are read through refs so changing them must not re-request the lock.
  useEffect(() => {
    if (!enabled) {
      setIsLeader(false);
      return;
    }
    const locks = getLockManager();
    if (!locks) {
      setIsLeader(false);
      return;
    }

    let disposed = false;
    let holding = false;
    let release: (() => void) | null = null;
    const controller = new AbortController();

    let request: Promise<void>;
    try {
      request = locks.request(name, { mode: 'exclusive', signal: controller.signal }, () => {
        if (disposed) {
          return Promise.resolve();
        }
        return new Promise<void>((resolve) => {
          holding = true;
          release = resolve;
          setIsLeader(true);
          onBecomeLeaderRef.current?.();
        });
      });
    } catch {
      setIsLeader(false);
      return;
    }

    request.catch(() => {
      // Rejections while cleaning up (including AbortError) are expected; any
      // other rejection means this tab did not acquire the lock.
      if (!disposed) {
        setIsLeader(false);
      }
    });

    return () => {
      disposed = true;
      controller.abort();
      if (holding) {
        holding = false;
        const resolve = release;
        release = null;
        resolve?.();
        onLoseLeaderRef.current?.();
      }
      setIsLeader(false);
    };
  }, [name, enabled]);

  return isLeader;
};

export default useLeaderTab;
