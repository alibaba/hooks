import { expect, test, vi } from 'vitest';
import { act, renderHook, waitFor } from '../../utils/tests';
import useAntdTable from '..';

test.each(['mount', 'ready', 'manual'])(
  'uses defaultCurrent on the first request (%s)',
  async (mode) => {
    const service = vi.fn(async () => ({ total: 100, list: [] }));
    const { result, rerender } = renderHook(
      (ready) =>
        useAntdTable(service, {
          defaultCurrent: 3,
          defaultPageSize: 20,
          manual: mode === 'manual',
          ready,
        }),
      { initialProps: mode !== 'ready' },
    );

    expect(result.current.tableProps.pagination.current).toBe(3);
    if (mode === 'ready') {
      rerender(true);
    }
    if (mode === 'manual') {
      act(() => result.current.search.submit());
    }

    await waitFor(() => expect(result.current.tableProps.pagination.total).toBe(100));
    expect(service).toHaveBeenCalledWith({ current: 3, pageSize: 20 });
    expect(result.current.tableProps.pagination.current).toBe(3);

    act(() => result.current.search.submit());
    await waitFor(() => expect(service).toHaveBeenLastCalledWith({ current: 1, pageSize: 20 }));
  },
);

test('prefers explicit pagination in defaultParams over defaultCurrent', async () => {
  const service = vi.fn(async () => ({ total: 100, list: [] }));
  const pagination = { current: 4, pageSize: 10 };
  renderHook(() => useAntdTable(service, { defaultCurrent: 3, defaultParams: [pagination] }));

  await waitFor(() => expect(service).toHaveBeenCalledWith(pagination));
});
