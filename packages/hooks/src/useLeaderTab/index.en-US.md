---
nav:
  path: /hooks
---

# useLeaderTab

Elect one leader tab among all tabs of the same origin. Use it to run polling, timers or a single WebSocket in only one tab — the other tabs wait and take over automatically when the leader closes.

## Examples

### Basic usage

<code src="./demo/demo1.tsx" />

### Enable, disable and callbacks

<code src="./demo/demo2.tsx" />

## API

```typescript
type Options = {
  enabled?: boolean;
  onBecomeLeader?: () => void;
  onLoseLeader?: () => void;
};

const useLeaderTab: (name: string, options?: Options) => boolean;
```

### Params

| Property | Description | Type | Default |
| -------- | ----------- | ---- | ------- |
| name | Name of the shared exclusive lock; tabs using the same name compete for one leadership | `string` | - |
| enabled | Whether this tab participates in the election; setting it to `false` releases the lock | `boolean` | `true` |
| onBecomeLeader | Called when this tab acquires the lock | `() => void` | - |
| onLoseLeader | Called when this tab releases the lock | `() => void` | - |

### Result

| Property | Description | Type |
| -------- | ----------- | ---- |
| isLeader | Whether this tab currently holds the lock | `boolean` |

### Notes

- **Built on the Web Locks API.** The lock is held while the callback returned to `navigator.locks.request` stays pending. The browser releases it automatically when the tab closes or reloads, so the next waiting tab becomes the leader without a heartbeat timer.
- **Queued by the browser.** Tabs using the same `name` on the same origin share one exclusive lock. Different names are independent.
- **Server-safe.** Returns `false` during SSR and in browsers without the Web Locks API; no lock is requested then.
- **Cleanup is automatic.** Unmounting the hook, disabling it or changing `name` aborts a pending request and releases a held lock.
