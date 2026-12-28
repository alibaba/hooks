// @vitest-environment node
import { renderToString } from 'react-dom/server';
import { describe, expect, test } from 'vitest';
import useLeaderTab from '../index';

function Probe() {
  const isLeader = useLeaderTab('ssr-probe');
  return <span>{String(isLeader)}</span>;
}

describe('useLeaderTab on the server', () => {
  test('reports false without touching navigator or timers', () => {
    expect(renderToString(<Probe />)).toBe('<span>false</span>');
  });
});
