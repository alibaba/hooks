/**
 * title: Basic usage
 * desc: Only the leader tab runs the background work.
 *
 * title.zh-CN: 基础用法
 * desc.zh-CN: 只有 leader 标签页执行后台任务。
 */

import { useLeaderTab } from 'ahooks';

export default () => {
  const isLeader = useLeaderTab('ahooks-demo-leader');

  return (
    <div>
      <p>
        {isLeader
          ? 'This tab is the leader and runs the background work.'
          : 'Another tab is the leader; this tab stays idle.'}
      </p>
      <p>Open this page in another tab to see the lock move when the leader unmounts.</p>
    </div>
  );
};
