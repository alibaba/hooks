import type { RenderResult } from '@testing-library/react';
import { act, cleanup, render } from '@testing-library/react';
import { StrictMode, Suspense, useEffect, useState } from 'react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { useCreation } from '../../index';

interface CreatedValue {
  key: string;
  serial: number;
}

function createGate() {
  let released = false;
  let resolvePromise: () => void = () => {};
  const promise = new Promise<void>((resolve) => {
    resolvePromise = resolve;
  });
  return {
    promise,
    isReleased: () => released,
    release: () => {
      released = true;
      resolvePromise();
    },
  };
}

function createProbe(factory: (key: string) => CreatedValue) {
  const stats = { initializations: 0, mounts: 0, unmounts: 0 };

  function Probe({ version }: { version: string }) {
    const [instance] = useState(() => ++stats.initializations);
    useEffect(() => {
      stats.mounts += 1;
      return () => {
        stats.unmounts += 1;
      };
    }, []);
    const value = useCreation(() => factory(version), [version]);
    return (
      <output
        data-testid="created"
        data-key={value.key}
        data-serial={value.serial}
        data-instance={instance}
      >
        {value.key}
      </output>
    );
  }

  return {
    element: (version: string) => (
      <Suspense fallback={<span data-testid="pending">Pending</span>}>
        <Probe version={version} />
      </Suspense>
    ),
    snapshot: (view: RenderResult) => {
      const element = view.getByTestId('created');
      return {
        key: element.getAttribute('data-key'),
        serial: Number(element.getAttribute('data-serial')),
        instance: Number(element.getAttribute('data-instance')),
        initializations: stats.initializations,
        mounts: stats.mounts,
        unmounts: stats.unmounts,
      };
    },
  };
}

afterEach(cleanup);

describe('useCreation render retries', () => {
  test('keeps the created object across unchanged dependency renders', () => {
    let serial = 0;
    const factory = vi.fn((key: string) => ({ key, serial: ++serial }));
    const probe = createProbe(factory);
    const view = render(probe.element('initial'));
    const initial = probe.snapshot(view);

    view.rerender(probe.element('initial'));
    view.rerender(probe.element('initial'));

    expect(probe.snapshot(view)).toEqual(initial);
    expect(initial).toEqual({
      key: 'initial',
      serial: 1,
      instance: 1,
      initializations: 1,
      mounts: 1,
      unmounts: 0,
    });
    expect(factory).toHaveBeenCalledTimes(1);
  });

  test('creates and then reuses the object after a successful dependency change', () => {
    let serial = 0;
    const factory = vi.fn((key: string) => ({ key, serial: ++serial }));
    const probe = createProbe(factory);
    const view = render(probe.element('initial'));

    view.rerender(probe.element('next'));
    const next = probe.snapshot(view);
    view.rerender(probe.element('next'));

    expect(next).toEqual({
      key: 'next',
      serial: 2,
      instance: 1,
      initializations: 1,
      mounts: 1,
      unmounts: 0,
    });
    expect(probe.snapshot(view)).toEqual(next);
    expect(factory).toHaveBeenCalledTimes(2);
  });

  test('retries a suspended factory for changed dependencies in the mounted component', async () => {
    const gate = createGate();
    let serial = 0;
    const factory = vi.fn((key: string) => {
      if (key === 'next' && !gate.isReleased()) {
        throw gate.promise;
      }
      return { key, serial: ++serial };
    });
    const probe = createProbe(factory);
    const view = render(probe.element('initial'));
    const initial = probe.snapshot(view);

    view.rerender(probe.element('next'));
    const suspendedCalls = factory.mock.calls.filter(([key]) => key === 'next').length;
    expect(suspendedCalls).toBeGreaterThan(0);
    await act(async () => {
      gate.release();
      await gate.promise;
    });

    expect({
      current: probe.snapshot(view),
      retryFactoryCalls:
        factory.mock.calls.filter(([key]) => key === 'next').length - suspendedCalls,
    }).toEqual({
      current: { ...initial, key: 'next', serial: 2 },
      retryFactoryCalls: 1,
    });
  });

  test('retries successive suspended dependency changes without remounting or recreating successes', async () => {
    const gates = { next: createGate(), last: createGate() };
    let serial = 0;
    const factory = vi.fn((key: string) => {
      const gate = key === 'next' ? gates.next : key === 'last' ? gates.last : undefined;
      if (gate && !gate.isReleased()) {
        throw gate.promise;
      }
      return { key, serial: ++serial };
    });
    const probe = createProbe(factory);
    const view = render(probe.element('initial'));
    const initial = probe.snapshot(view);
    const observations = [];

    for (const key of ['next', 'last'] as const) {
      view.rerender(probe.element(key));
      const suspendedCalls = factory.mock.calls.filter(([value]) => value === key).length;
      expect(suspendedCalls).toBeGreaterThan(0);
      await act(async () => {
        gates[key].release();
        await gates[key].promise;
      });
      const successfulCalls = factory.mock.calls.filter(([value]) => value === key).length;
      view.rerender(probe.element(key));
      observations.push({
        current: probe.snapshot(view),
        retryFactoryCalls: successfulCalls - suspendedCalls,
        unchangedDependencyFactoryCalls:
          factory.mock.calls.filter(([value]) => value === key).length - successfulCalls,
      });
    }

    expect(observations).toEqual([
      {
        current: { ...initial, key: 'next', serial: 2 },
        retryFactoryCalls: 1,
        unchangedDependencyFactoryCalls: 0,
      },
      {
        current: { ...initial, key: 'last', serial: 3 },
        retryFactoryCalls: 1,
        unchangedDependencyFactoryCalls: 0,
      },
    ]);
  });

  test('keeps the last successful object when a suspended dependency change is abandoned', async () => {
    const gate = createGate();
    let serial = 0;
    const factory = vi.fn((key: string) => {
      if (key === 'next' && !gate.isReleased()) {
        throw gate.promise;
      }
      return { key, serial: ++serial };
    });
    const probe = createProbe(factory);
    const view = render(probe.element('initial'));
    const initial = probe.snapshot(view);

    view.rerender(probe.element('next'));
    expect(factory.mock.calls.some(([key]) => key === 'next')).toBe(true);
    view.rerender(probe.element('initial'));
    await act(async () => {
      gate.release();
      await gate.promise;
    });

    expect({
      current: probe.snapshot(view),
      originalDependencyFactoryCalls: factory.mock.calls.filter(([key]) => key === 'initial')
        .length,
    }).toEqual({ current: initial, originalDependencyFactoryCalls: 1 });
  });

  test('retries suspended changed dependencies with the same mounted instance in StrictMode', async () => {
    const gate = createGate();
    let serial = 0;
    const factory = vi.fn((key: string) => {
      if (key === 'next' && !gate.isReleased()) {
        throw gate.promise;
      }
      return { key, serial: ++serial };
    });
    const probe = createProbe(factory);
    const element = (key: string) => <StrictMode>{probe.element(key)}</StrictMode>;
    const view = render(element('initial'));
    const initial = probe.snapshot(view);

    view.rerender(element('next'));
    const suspendedCalls = factory.mock.calls.filter(([key]) => key === 'next').length;
    expect(suspendedCalls).toBeGreaterThan(0);
    await act(async () => {
      gate.release();
      await gate.promise;
    });

    const current = probe.snapshot(view);
    expect({
      key: current.key,
      serial: current.serial,
      instance: current.instance,
      initializations: current.initializations,
      activeEffects: current.mounts - current.unmounts,
      retryFactoryCalls:
        factory.mock.calls.filter(([key]) => key === 'next').length - suspendedCalls,
    }).toEqual({
      key: 'next',
      serial: 2,
      instance: initial.instance,
      initializations: initial.initializations,
      activeEffects: initial.mounts - initial.unmounts,
      retryFactoryCalls: 1,
    });
  });
});
