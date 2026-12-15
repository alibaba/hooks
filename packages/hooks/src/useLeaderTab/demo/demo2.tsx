/**
 * title: Enable, disable and callbacks
 * desc: Release the lock on demand and observe leadership changes.
 *
 * title.zh-CN: 启停与回调
 * desc.zh-CN: 按需释放锁，并观察 leader 身份的变化。
 */

import { useLeaderTab } from 'ahooks';
import { useState } from 'react';

export default () => {
  const [enabled, setEnabled] = useState(true);
  const [events, setEvents] = useState<Array<{ id: number; text: string }>>([]);
  const isLeader = useLeaderTab('ahooks-demo-leader-toggle', {
    enabled,
    onBecomeLeader: () =>
      setEvents((list) => [...list, { id: list.length, text: 'became leader' }]),
    onLoseLeader: () =>
      setEvents((list) => [...list, { id: list.length, text: 'lost leadership' }]),
  });

  return (
    <div>
      <p>Status: {isLeader ? 'leader' : enabled ? 'waiting for the lock' : 'disabled'}</p>
      <button type="button" onClick={() => setEnabled((value) => !value)}>
        {enabled ? 'Release the lock' : 'Request the lock'}
      </button>
      <ul>
        {events.map((event) => (
          <li key={event.id}>{event.text}</li>
        ))}
      </ul>
    </div>
  );
};
