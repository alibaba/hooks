/**
 * title: Dialog focus trap
 * desc: Open a dialog to keep keyboard focus inside it. Tab and Shift+Tab cycle through its controls, and Escape closes it.
 *
 * title.zh-CN: 弹窗焦点锁定
 * desc.zh-CN: 打开弹窗后将键盘焦点限制在弹窗内。Tab 和 Shift+Tab 会在弹窗控件之间循环，按 Escape 可以关闭。
 */
import { useFocusTrap } from 'ahooks';
import { useState } from 'react';

export default () => {
  const [open, setOpen] = useState(false);
  const dialogRef = useFocusTrap<HTMLDivElement>({
    active: open,
    onEscape: () => setOpen(false),
  });

  return (
    <div>
      <input placeholder="Outside input" style={{ marginRight: 8 }} />
      <button type="button" onClick={() => setOpen(true)}>
        Open dialog
      </button>
      {open ? (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'rgba(0, 0, 0, 0.35)',
          }}
        >
          <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-label="Example dialog"
            style={{
              minWidth: 260,
              padding: 16,
              borderRadius: 8,
              background: '#fff',
            }}
          >
            <h3 style={{ marginTop: 0 }}>Focus trap</h3>
            <input
              placeholder="Name"
              style={{ display: 'block', width: '100%', marginBottom: 8 }}
            />
            <button type="button" style={{ marginRight: 8 }}>
              Confirm
            </button>
            <button type="button" onClick={() => setOpen(false)}>
              Close
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
};
