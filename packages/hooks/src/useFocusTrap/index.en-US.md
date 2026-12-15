---
nav:
  path: /hooks
---

# useFocusTrap

Keep keyboard focus inside a container, such as a dialog or drawer. Returns a ref to attach to the container; while active, Tab and Shift+Tab wrap around the tabbable elements inside it, focus that tries to leave is pulled back, and Escape is reported through `onEscape`.

## Examples

### Dialog focus trap

<code src="./demo/demo1.tsx" />

### Custom initial focus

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

| Property | Description                                                              | Type      | Default |
| -------- | ------------------------------------------------------------------------ | --------- | ------- |
| options  | More config                                                              | `Options` | -       |

### Options

| Property      | Description                                                                                                                | Type                                     | Default |
| ------------- | -------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- | ------- |
| active        | Whether the trap is active                                                                                                 | `boolean`                                | `true`  |
| initialFocus  | Element to focus when the trap activates. Pass `false` to leave focus where it is. Defaults to the first tabbable element | `BasicTarget<HTMLElement> \| false`      | -       |
| restoreFocus  | Whether to restore focus to the previously focused element when the trap deactivates                                      | `boolean`                                | `true`  |
| onEscape      | Called when Escape is pressed while this trap is the topmost active trap                                                   | `(event: KeyboardEvent) => void`         | -       |

### Result

| Property     | Description                                         | Type                 |
| ------------ | --------------------------------------------------- | -------------------- |
| containerRef | Ref to attach to the container that focus is kept in | `RefObject<T \| null>` |

## Notes

- Only the topmost trap handles Tab, Shift+Tab, Escape and focus redirection. When traps are nested, the deepest trap takes precedence.
- Tabbable elements are discovered from the container on each key press. Disabled, hidden, `aria-hidden="true"`, `inert` and negative `tabindex` elements are skipped, and positive `tabindex` values are respected.
- The trap moves keyboard focus only; it does not make the rest of the page inert for pointer or assistive technology. Pair it with `aria-modal` or `inert` when needed.
- `onEscape` is not called while an IME composition is in progress, and pressing Escape does not automatically close anything — update your open state in the callback.
- The container must be mounted while `active` is `true`. The hook is SSR safe and returns the ref without touching the DOM on the server.
