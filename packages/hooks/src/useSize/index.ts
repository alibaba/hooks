import ResizeObserver from 'resize-observer-polyfill';
import useRafState from '../useRafState';
import type { BasicTarget } from '../utils/domTarget';
import { getTargetElement } from '../utils/domTarget';
import useIsomorphicLayoutEffectWithTarget from '../utils/useIsomorphicLayoutEffectWithTarget';

type Size = { width: number; height: number };

export type UseSizeOptions = {
  /**
   * Debounce width/height updates by this many milliseconds. `0` (default)
   * keeps the existing rAF-batched behavior.
   */
  wait?: number;
};

function useSize(target: BasicTarget, options?: UseSizeOptions): Size | undefined {
  const wait = options?.wait ?? 0;
  const [state, setState] = useRafState<Size | undefined>(() => {
    const el = getTargetElement(target);
    return el ? { width: el.clientWidth, height: el.clientHeight } : undefined;
  });

  useIsomorphicLayoutEffectWithTarget(
    () => {
      const el = getTargetElement(target);

      if (!el) {
        return;
      }

      let timer: ReturnType<typeof setTimeout> | undefined;
      const commitSize = ({ clientWidth: width, clientHeight: height }: Element) => {
        setState((previous) =>
          previous?.width === width && previous.height === height ? previous : { width, height },
        );
      };
      const updateSize = (element: Element) => {
        if (wait <= 0) {
          commitSize(element);
          return;
        }
        if (timer !== undefined) clearTimeout(timer);
        timer = setTimeout(() => {
          timer = undefined;
          commitSize(element);
        }, wait);
      };

      const resizeObserver = new ResizeObserver((entries) => {
        entries.forEach((entry) => updateSize(entry.target));
      });
      resizeObserver.observe(el);

      // The client dimensions can change with padding even while the content box stays at zero.
      const borderBoxObserver =
        typeof window.ResizeObserver === 'function'
          ? new window.ResizeObserver((entries) => {
              entries.forEach((entry) => updateSize(entry.target));
            })
          : undefined;
      borderBoxObserver?.observe(el, { box: 'border-box' });

      // Ant Design Tabs with forceRender keeps inactive panes mounted under display:none.
      // ResizeObserver may not notify when an ancestor toggles display (size stays stale / 0
      // until a later window resize). Re-read size when the target becomes visible again.
      let intersectionObserver: IntersectionObserver | undefined;
      if (typeof IntersectionObserver !== 'undefined') {
        intersectionObserver = new IntersectionObserver((entries) => {
          for (const entry of entries) {
            if (entry.isIntersecting) {
              updateSize(el);
            }
          }
        });
        intersectionObserver.observe(el);
      }

      return () => {
        if (timer !== undefined) clearTimeout(timer);
        resizeObserver.disconnect();
        borderBoxObserver?.disconnect();
        intersectionObserver?.disconnect();
      };
    },
    [wait],
    target,
  );

  return state;
}

export default useSize;
