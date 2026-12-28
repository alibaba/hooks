import type { RenderHookResult } from '@testing-library/react';
import { Form } from 'antd';
import React, { createElement, useEffect } from 'react';
import { describe, expect, test, vi } from 'vitest';
import { sleep } from '../../utils/testingHelpers';
import { act, render, renderHook, waitFor } from '../../utils/tests';
import useAntdTable from '../index';

interface Query {
  current: number;
  pageSize: number;

  [key: string]: any;
}

describe('useAntdTable', () => {
  let queryArgs: any;
  const asyncFn = (query: Query, formData: any = {}) => {
    queryArgs = { ...query, ...formData };
    return Promise.resolve({
      total: 20,
      list: [],
    });
  };

  let searchType = 'simple';

  const form = {
    getInternalHooks: () => {},
    initialValue: {
      name: 'default name',
    },
    fieldsValue: {
      name: 'default name',
    },
    getFieldsValue() {
      if (searchType === 'simple') {
        return {
          name: this.fieldsValue.name,
        };
      }
      return this.fieldsValue;
    },
    setFieldsValue(values: object) {
      this.fieldsValue = {
        ...this.fieldsValue,
        ...values,
      };
    },
    resetFields() {
      this.fieldsValue = { ...this.initialValue };
    },
    validateFields(fields?: any[]) {
      const targetFields: Record<string | number, any> = {};
      (fields ?? Object.keys(this.getFieldsValue())).forEach((field: string | number) => {
        targetFields[field] = (this.fieldsValue as any)[field];
      });
      return Promise.resolve(targetFields);
    },
  };

  const changeSearchType = (type: any) => {
    searchType = type;
  };

  const setUp = (
    service: Parameters<typeof useAntdTable>[0],
    options: Parameters<typeof useAntdTable>[1],
  ) => renderHook((o) => useAntdTable(service, o || options));

  let hook: RenderHookResult<any, any>;

  test('should fetch after first render', async () => {
    queryArgs = undefined;
    form.resetFields();
    changeSearchType('simple');

    act(() => {
      hook = setUp(asyncFn, {});
    });

    expect(hook.result.current.tableProps.loading).toBe(false);
    expect(hook.result.current.tableProps.pagination.current).toBe(1);
    expect(hook.result.current.tableProps.pagination.pageSize).toBe(10);
    await waitFor(() => expect(hook.result.current.tableProps.pagination.total).toBe(20));
  });

  test('should defaultParams work', async () => {
    queryArgs = undefined;
    form.resetFields();
    changeSearchType('advance');
    act(() => {
      hook = setUp(asyncFn, {
        form,
        defaultParams: [
          {
            current: 2,
            pageSize: 10,
          },
          { name: 'hello', phone: '123' },
        ],
        defaultType: 'advance',
      });
    });
    const { search } = hook.result.current;
    expect(hook.result.current.tableProps.loading).toBe(false);
    await waitFor(() => expect(queryArgs.current).toBe(2));
    expect(queryArgs.pageSize).toBe(10);
    expect(queryArgs.name).toBe('hello');
    expect(queryArgs.phone).toBe('123');
    expect(search.type).toBe('advance');
  });

  test('should stop the query when validate fields failed', async () => {
    queryArgs = undefined;
    form.resetFields();
    changeSearchType('advance');
    act(() => {
      hook = setUp(asyncFn, {
        form: { ...form, validateFields: () => Promise.reject() },
        defaultParams: [
          {
            current: 2,
            pageSize: 10,
          },
          { name: 'hello', phone: '123' },
        ],
        defaultType: 'advance',
      });
    });

    await sleep(1);
    expect(queryArgs).toBeUndefined();
  });

  const startPendingSearch = async () => {
    let finishFirst!: (values: { name: string }) => void;
    const firstValidation = new Promise<{ name: string }>((resolve) => {
      finishFirst = resolve;
    });
    const validateFields = vi
      .fn<() => Promise<{ name: string }>>()
      .mockReturnValueOnce(firstValidation);
    const service = vi.fn(async (_query: Query, values: { name: string }) => ({
      total: 1,
      list: [values.name],
    }));
    const searchForm = { ...form, validateFields, resetFields: vi.fn() };
    const hook = renderHook(
      (ready) => useAntdTable(service, { manual: true, ready, form: searchForm }),
      { initialProps: true },
    );

    act(() => hook.result.current.search.submit());
    await waitFor(() => expect(validateFields).toHaveBeenCalledTimes(1));
    return { ...hook, finishFirst, service, searchForm };
  };

  test.each(['submit', 'reset'] as const)(
    'ignores an earlier search that finishes validating after a second %s',
    async (action) => {
      const { result, finishFirst, service, searchForm, unmount } = await startPendingSearch();
      searchForm.validateFields.mockResolvedValueOnce({ name: 'new' });
      act(() => result.current.search[action]());
      await waitFor(() => expect(result.current.tableProps.dataSource).toEqual(['new']));

      await act(async () => finishFirst({ name: 'old' }));
      expect(service).toHaveBeenCalledTimes(1);
      expect(result.current.tableProps.dataSource).toEqual(['new']);
      unmount();
    },
  );

  test('ignores an earlier search when the latest validation fails', async () => {
    const { result, finishFirst, service, searchForm, unmount } = await startPendingSearch();
    searchForm.validateFields.mockRejectedValueOnce(new Error('invalid'));
    act(() => result.current.search.submit());
    await waitFor(() => expect(searchForm.validateFields).toHaveBeenCalledTimes(2));

    await act(async () => finishFirst({ name: 'old' }));
    expect(service).not.toHaveBeenCalled();
    unmount();
  });

  test('ignores an earlier search after a reset while not ready', async () => {
    const { result, rerender, finishFirst, service, searchForm, unmount } =
      await startPendingSearch();
    rerender(false);
    act(() => result.current.search.reset());
    expect(searchForm.resetFields).toHaveBeenCalledTimes(1);
    rerender(true);

    await act(async () => finishFirst({ name: 'old' }));
    expect(searchForm.validateFields).toHaveBeenCalledTimes(1);
    expect(service).not.toHaveBeenCalled();
    unmount();
  });

  test('should submit transformed values from ProForm', async () => {
    queryArgs = undefined;
    form.resetFields();
    changeSearchType('simple');

    const proForm = {
      ...form,
      validateFieldsReturnFormatValue: vi.fn().mockResolvedValue({
        keyword: 'default name',
      }),
    };

    act(() => {
      hook = setUp(asyncFn, {
        form: proForm,
        manual: true,
      });
    });

    act(() => {
      hook.result.current.search.submit();
    });

    await waitFor(() => expect(queryArgs?.keyword).toBe('default name'));
    expect(queryArgs.name).toBeUndefined();
    expect(proForm.validateFieldsReturnFormatValue).toHaveBeenCalledWith();
  });

  test('should ready work', async () => {
    queryArgs = undefined;
    form.resetFields();
    changeSearchType('advance');

    act(() => {
      hook = setUp(asyncFn, {
        ready: false,
        form,
        defaultParams: [
          {
            current: 2,
            pageSize: 10,
          },
          { name: 'hello', phone: '123' },
        ],
        defaultType: 'advance',
      });
    });
    await sleep(1);
    expect(queryArgs).toBeUndefined();

    hook.rerender({
      ready: true,
      form,
      defaultParams: [
        {
          current: 2,
          pageSize: 10,
        },
        { name: 'hello', phone: '456' },
      ],
      defaultType: 'advance',
    });

    const { search } = hook.result.current;
    expect(hook.result.current.tableProps.loading).toBe(false);
    await waitFor(() => expect(queryArgs.current).toBe(2));
    expect(queryArgs.pageSize).toBe(10);
    expect(queryArgs.name).toBe('hello');
    expect(queryArgs.phone).toBe('456');
    expect(search.type).toBe('advance');
  });

  test('should antd v3 work', async () => {
    queryArgs = undefined;
    form.resetFields();
    changeSearchType('simple');

    const v3Form = {
      ...form,
      getInternalHooks: undefined,
      validateFields: function (fields: any[], callback: (arg0: undefined, arg1: {}) => void) {
        const targetFields: Record<string | number, any> = {};
        fields.forEach((field: string | number) => {
          targetFields[field] = (this.fieldsValue as any)[field];
        });
        callback(undefined, targetFields);
      },
      getFieldInstance(key: string) {
        // 根据不同的 type 返回不同的 fieldsValues
        if (searchType === 'simple') {
          return ['name'].includes(key) as any;
        }
        return ['name', 'email', 'phone'].includes(key) as any;
      },
    };

    act(() => {
      hook = setUp(asyncFn, { form: v3Form });
    });
    const { search } = hook.result.current;
    expect(hook.result.current.tableProps.loading).toBe(false);
    await waitFor(() => expect(queryArgs.current).toBe(1));
    expect(queryArgs.pageSize).toBe(10);
    expect(queryArgs.name).toBe('default name');
    expect(search.type).toBe('simple');

    // /* 切换 分页 */
    act(() => {
      hook.result.current.tableProps.onChange({
        current: 2,
        pageSize: 5,
      });
    });
    await waitFor(() => expect(queryArgs.current).toBe(2));
    expect(queryArgs.pageSize).toBe(5);
    expect(queryArgs.name).toBe('default name');

    /* 改变 name，提交表单 */
    v3Form.fieldsValue.name = 'change name';
    act(() => {
      search.submit();
    });
    await waitFor(() => expect(queryArgs.current).toBe(1));
    expect(queryArgs.current).toBe(1);
    // expect(queryArgs.pageSize).toBe(5);
    expect(queryArgs.name).toBe('change name');
  });

  test('should reset pageSize in defaultParams', async () => {
    queryArgs = undefined;
    form.resetFields();
    act(() => {
      hook = setUp(asyncFn, {
        form,
        defaultParams: [
          {
            current: 1,
            pageSize: 10,
          },
        ],
      });
    });

    const { search, tableProps } = hook.result.current;
    expect(tableProps.loading).toBe(false);
    await waitFor(() => expect(queryArgs.current).toBe(1));
    expect(queryArgs.pageSize).toBe(10);

    // change params
    act(() => {
      tableProps.onChange({
        current: 2,
        pageSize: 5,
      });
    });

    await waitFor(() => {
      expect(queryArgs.current).toBe(2);
      expect(queryArgs.pageSize).toBe(5);
    });

    // reset params
    act(() => {
      search.reset();
    });

    await waitFor(() => {
      expect(queryArgs.current).toBe(1);
      expect(queryArgs.pageSize).toBe(10);
    });
  });

  test('should reset pageSize in defaultPageSize', async () => {
    queryArgs = undefined;
    form.resetFields();
    act(() => {
      hook = setUp(asyncFn, {
        form,
        defaultParams: {
          current: 1,
          pageSize: 10,
        } as any,
        defaultPageSize: 20,
      });
    });

    const { search, tableProps } = hook.result.current;
    expect(tableProps.loading).toBe(false);
    await waitFor(() => expect(queryArgs.current).toBe(1));
    expect(queryArgs.pageSize).toBe(20);

    // change params
    act(() => {
      tableProps.onChange({
        current: 2,
        pageSize: 5,
      });
    });

    await waitFor(() => {
      expect(queryArgs.current).toBe(2);
      expect(queryArgs.pageSize).toBe(5);
    });

    // reset params
    act(() => {
      search.reset();
    });

    await waitFor(() => {
      expect(queryArgs.current).toBe(1);
      expect(queryArgs.pageSize).toBe(20);
    });
  });

  test('search submit use default params', async () => {
    queryArgs = undefined;
    form.resetFields();
    act(() => {
      hook = setUp(asyncFn, {
        form,
        defaultParams: [
          {
            current: 2,
            pageSize: 100,
          },
        ],
      });
    });

    const { search } = hook.result.current;

    act(() => {
      search.submit();
    });

    await waitFor(() => {
      expect(queryArgs.current).toBe(2);
      expect(queryArgs.pageSize).toBe(100);
    });
  });

  test('should defaultParams work with manual is true', async () => {
    queryArgs = undefined;
    form.resetFields();
    changeSearchType('advance');

    let currentName: string | undefined;

    const Setup: React.FC = () => {
      const [myForm] = Form.useForm();
      useAntdTable(asyncFn, {
        form: myForm,
        manual: true,
        defaultParams: [
          { current: 2, pageSize: 10 },
          { name: 'hello', phone: '123' },
        ],
        defaultType: 'advance',
      });

      useEffect(() => {
        currentName = myForm.getFieldValue('name');
      }, [myForm]);

      return createElement(Form, { form: myForm });
    };

    act(() => {
      render(createElement(Setup));
    });

    await waitFor(() => {
      expect(currentName).toBe('hello');
      expect(queryArgs).toBe(undefined);
    });
  });
});
