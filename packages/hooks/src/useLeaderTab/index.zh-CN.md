---
nav:
  path: /hooks
---

# useLeaderTab

在同源的多个标签页中选出一个 leader（主标签页）。适合只让一个标签页运行轮询、定时器或 WebSocket，leader 关闭后其他标签页会自动接管。

## 代码演示

### 基础用法

<code src="./demo/demo1.tsx" />

### 启停与回调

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

### 参数

| 属性 | 说明 | 类型 | 默认值 |
| --- | --- | --- | --- |
| name | 共享排他锁的名称；使用同一名称的标签页共同竞争一个 leader 身份 | `string` | - |
| enabled | 当前标签页是否参与竞选；设为 `false` 会释放锁 | `boolean` | `true` |
| onBecomeLeader | 当前标签页获得锁时触发的回调 | `() => void` | - |
| onLoseLeader | 当前标签页释放锁时触发的回调 | `() => void` | - |

### 返回值

| 属性 | 说明 | 类型 |
| --- | --- | --- |
| isLeader | 当前标签页是否持有锁 | `boolean` |

### 说明

- **基于 Web Locks API。** 锁在传给 `navigator.locks.request` 的回调 Promise 未结束时一直持有；标签页关闭或刷新时浏览器会自动释放，等待中的标签页随即成为 leader，不需要额外的定时心跳。
- **由浏览器排队。** 同源下使用相同 `name` 的标签页共享同一把排他锁，不同 `name` 互不影响。
- **SSR 安全。** 服务端渲染以及不支持 Web Locks API 的浏览器中返回 `false`，且不会发起锁请求。
- **自动清理。** 组件卸载、`enabled` 变为 `false` 或 `name` 变化时，会中止等待中的请求并释放已持有的锁。
