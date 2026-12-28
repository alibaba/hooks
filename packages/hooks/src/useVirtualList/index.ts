import { useMemo, useState, useRef } from 'react';
import type { CSSProperties } from 'react';
import useEventListener from '../useEventListener';
import useLatest from '../useLatest';
import useMemoizedFn from '../useMemoizedFn';
import useSize from '../useSize';
import { getTargetElement } from '../utils/domTarget';
import type { BasicTarget } from '../utils/domTarget';
import { isNumber } from '../utils';
import useEffectWithTarget from '../utils/useEffectWithTarget';

type ItemHeight<T> = (index: number, data: T) => number;

export interface Options<T> {
  containerTarget: BasicTarget;
  wrapperTarget: BasicTarget;
  /** Memoize height callbacks to avoid measuring the full list when their inputs are unchanged. */
  itemHeight: number | ItemHeight<T>;
  overscan?: number;
}

interface VirtualItem<T> {
  index: number;
  data: T;
}

interface VirtualRange<T> {
  items: VirtualItem<T>[];
  style: CSSProperties;
}

function hasSameItems<T>(previous: VirtualItem<T>[], next: VirtualItem<T>[]) {
  if (previous.length !== next.length) {
    return false;
  }
  for (let index = 0; index < next.length; index += 1) {
    const before = previous[index];
    const after = next[index];
    if (
      before !== after &&
      (!before || !after || before.index !== after.index || !Object.is(before.data, after.data))
    ) {
      return false;
    }
  }
  return true;
}

const useVirtualList = <T = any>(list: T[], options: Options<T>) => {
  const { containerTarget, wrapperTarget, itemHeight, overscan = 5 } = options;

  const itemHeightRef = useLatest(itemHeight);

  const size = useSize(containerTarget);

  const pendingScroll = useRef<{ container: Element; top: number } | null>(null);

  const [range, setRange] = useState<VirtualRange<T>>({ items: [], style: {} });
  const pendingRange = useRef(range);

  const getVisibleCount = (containerHeight: number, fromIndex: number) => {
    if (isNumber(itemHeightRef.current)) {
      return Math.ceil(containerHeight / itemHeightRef.current);
    }

    let sum = 0;
    let endIndex = fromIndex;
    for (let i = fromIndex; i < list.length; i++) {
      const height = itemHeightRef.current(i, list[i]);
      sum += height;
      endIndex = i;
      if (sum >= containerHeight) {
        break;
      }
    }
    return endIndex - fromIndex;
  };

  const getOffset = (scrollTop: number) => {
    if (isNumber(itemHeightRef.current)) {
      return Math.floor(scrollTop / itemHeightRef.current);
    }
    let sum = 0;
    let offset = 0;
    for (let i = 0; i < list.length; i++) {
      const height = itemHeightRef.current(i, list[i]);
      sum += height;
      if (sum >= scrollTop) {
        offset = i;
        break;
      }
    }
    return offset + 1;
  };

  // 获取上部高度
  const getDistanceTop = (index: number) => {
    if (isNumber(itemHeightRef.current)) {
      const height = index * itemHeightRef.current;
      return height;
    }
    const height = list
      .slice(0, index)
      .reduce<number>((sum, _, i) => sum + (itemHeightRef.current as ItemHeight<T>)(i, list[i]), 0);
    return height;
  };

  const totalHeight = useMemo(() => {
    if (isNumber(itemHeight)) {
      return list.length * itemHeight;
    }
    return list.reduce<number>((sum, _, index) => sum + itemHeight(index, list[index]), 0);
  }, [list, itemHeight]);

  const calculateRange = () => {
    const container = getTargetElement(containerTarget);

    if (container) {
      const { clientHeight } = container;
      const scrollTop = Math.min(container.scrollTop, Math.max(0, totalHeight - clientHeight));
      if (scrollTop !== container.scrollTop) {
        container.scrollTop = scrollTop;
      }

      const offset = getOffset(scrollTop);
      const visibleCount = getVisibleCount(clientHeight, offset);

      const start = Math.max(0, offset - overscan);
      const end = Math.min(list.length, offset + visibleCount + overscan);

      const offsetTop = getDistanceTop(start);

      const height = `${Math.max(0, totalHeight - offsetTop)}px`;
      const marginTop = `${offsetTop}px`;
      const nextList = list
        .slice(start, end)
        .map((data, index) => ({ data, index: index + start }));
      const previous = pendingRange.current;
      const style =
        previous.style.height === height && previous.style.marginTop === marginTop
          ? previous.style
          : { height, marginTop };
      const items = hasSameItems(previous.items, nextList) ? previous.items : nextList;

      if (style !== previous.style || items !== previous.items) {
        // Compare queued ranges before scheduling a render, including batched scroll events.
        const next = { items, style };
        pendingRange.current = next;
        setRange(next);
      }
    }
  };

  useEffectWithTarget(
    () => {
      const wrapper = getTargetElement(wrapperTarget) as HTMLElement;
      if (wrapper) {
        Object.assign(wrapper.style, range.style);
      }
    },
    [range.style],
    wrapperTarget,
  );

  useEffectWithTarget(
    () => {
      // A new container or layout can invalidate a jump before its scroll event arrives.
      pendingScroll.current = null;
      if (!size?.width || !size?.height) {
        return;
      }
      calculateRange();
    },
    [size?.width, size?.height, list, itemHeight],
    containerTarget,
  );

  useEventListener(
    'scroll',
    (e) => {
      const pending = pendingScroll.current;
      pendingScroll.current = null;
      if (
        pending &&
        e.currentTarget === pending.container &&
        pending.container.scrollTop === pending.top
      ) {
        return;
      }
      e.preventDefault();
      calculateRange();
    },
    {
      target: containerTarget,
    },
  );

  const scrollTo = (index: number) => {
    const container = getTargetElement(containerTarget);
    if (container) {
      container.scrollTop = getDistanceTop(index);
      calculateRange();
      pendingScroll.current = { container, top: container.scrollTop };
    }
  };

  return [range.items, useMemoizedFn(scrollTo)] as const;
};

export default useVirtualList;
