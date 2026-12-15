---
nav:
  path: /hooks
---

# useFocusTrap

将键盘焦点限制在指定容器内，例如弹窗或抽屉。返回一个需要绑定到容器的 ref；激活期间，Tab 和 Shift+Tab 会在容器内的可聚焦元素之间循环，尝试移出容器的焦点会被拉回，按下 Escape 时通过 `onEscape` 通知。

## 代码演示

### 弹窗焦点锁定

<code src="./demo/demo1.tsx" />

### 自定义初始焦点

<code src="./demo/demo2.tsx" />

## API

```typescript
const containerRef = useFocusTrap<T>({
  active: true,
  initialFocus,
  restoreFocus: true,
  onEscape: (event) => {},
});
```

### Params

| 参数    | 说明         | 类型      | 默认值 |
| ------- | ------------ | --------- | ------ |
| options | 额外的配置项 | `Options` | -      |

### Options

| 参数         | 说明                                                                                     | 类型                                     | 默认值 |
| ------------ | ---------------------------------------------------------------------------------------- | ---------------------------------------- | ------ |
| active       | 是否启用焦点锁定                                                                         | `boolean`                                | `true` |
| initialFocus | 激活时聚焦的元素；传 `false` 则不改变当前焦点。默认聚焦容器内第一个可聚焦元素            | `BasicTarget<HTMLElement> \| false`      | -      |
| restoreFocus | 取消激活时是否将焦点恢复到激活前聚焦的元素                                               | `boolean`                                | `true` |
| onEscape     | 当前 trap 位于最上层时按下 Escape 触发                                                   | `(event: KeyboardEvent) => void`         | -      |

### Result

| 参数         | 说明                           | 类型                 |
| ------------ | ------------------------------ | -------------------- |
| containerRef | 绑定到焦点锁定容器的 ref       | `RefObject<T \| null>` |

## 注意事项

- 只有最上层的 trap 会处理 Tab、Shift+Tab、Escape 与焦点拉回；嵌套使用时，更深层的 trap 优先。
- 每次按键时会重新查找容器内的可聚焦元素，跳过禁用、隐藏、`aria-hidden="true"`、`inert` 以及 `tabindex` 为负的元素，并遵守正数 `tabindex` 的顺序。
- 该 Hook 只限制键盘焦点，不会让页面其余部分对指针或辅助技术失效；必要时请配合 `aria-modal` 或 `inert` 使用。
- 输入法组合输入期间不会触发 `onEscape`；按下 Escape 不会自动关闭任何内容，请在回调中更新打开状态。
- `active` 为 `true` 时容器需要已挂载。该 Hook 支持 SSR，在服务端返回 ref 且不会访问 DOM。
