/**
 * title: Custom initial focus
 * desc: Focus a specific element when the trap activates, and optionally skip restoring focus on close.
 *
 * title.zh-CN: 自定义初始焦点
 * desc.zh-CN: 激活时聚焦指定元素，并可以选择关闭时是否恢复焦点。
 */
import { useFocusTrap } from 'ahooks';
import { useRef, useState } from 'react';

export default () => {
  const [open, setOpen] = useState(false);
  const [restoreFocus, setRestoreFocus] = useState(true);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useFocusTrap<HTMLDivElement>({
    active: open,
    initialFocus: cancelRef,
    restoreFocus,
    onEscape: () => setOpen(false),
  });

  return (
    <div>
      <label style={{ marginRight: 12 }}>
        <input
          type="checkbox"
          checked={restoreFocus}
          onChange={(event) => setRestoreFocus(event.target.checked)}
          style={{ marginRight: 4 }}
        />
        restoreFocus
      </label>
      <button type="button" onClick={() => setOpen(true)}>
        Open dialog
      </button>
      {open ? (
        <div
          ref={dialogRef}
          style={{
            marginTop: 12,
            padding: 16,
            border: '1px solid #d9d9d9',
            borderRadius: 8,
          }}
        >
          <p style={{ marginTop: 0 }}>
            The Cancel button receives focus first. Press Escape to close.
          </p>
          <input placeholder="Comment" style={{ marginRight: 8 }} />
          <button ref={cancelRef} type="button" onClick={() => setOpen(false)}>
            Cancel
          </button>
          <button type="button" style={{ marginLeft: 8 }}>
            Confirm
          </button>
        </div>
      ) : null}
    </div>
  );
};
