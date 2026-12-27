/** Floating UI positioning, shared with select (#34); fixed coordinates also
 * work in the top layer. Dependency injection keeps geometry tests DOM-free. */
import {
  autoUpdate,
  computePosition,
  flip,
  offset,
  shift,
  size,
} from '@floating-ui/dom';

export function virtualAnchor(x, y, contextElement) {
  return {
    contextElement,
    getBoundingClientRect: () => ({
      x,
      y,
      left: x,
      right: x,
      top: y,
      bottom: y,
      width: 0,
      height: 0,
    }),
  };
}

export function createPositioner(
  dependencies = { autoUpdate, computePosition }
) {
  return (anchor, floating, options = {}) => {
    let active = true;
    const update = async () => {
      const pos = await dependencies.computePosition(anchor, floating, {
        strategy: 'fixed',
        placement: options.placement ?? 'bottom-start',
        middleware: [
          offset(options.offset ?? 8),
          flip(),
          // Keep sized menus inside the viewport even when scrolling hides the anchor.
          shift({
            padding: 8,
            crossAxis: options.crossAxis ?? Boolean(options.size),
          }),
          ...(options.size
            ? [
                size({
                  padding: 8,
                  apply({ availableWidth, availableHeight, rects }) {
                    if (!active) {
                      return;
                    }
                    const bounds = options.size();
                    const minimum = Math.max(
                      rects.reference.width,
                      bounds.minWidth ?? 0
                    );
                    const width = Math.max(
                      0,
                      Math.min(availableWidth, minimum)
                    );
                    Object.assign(floating.style, {
                      boxSizing: 'border-box',
                      minWidth: `${width}px`,
                      width: `var(--ui-menu-width, ${width}px)`,
                      maxWidth: `${Math.max(0, availableWidth)}px`,
                      maxHeight: `${Math.max(0, Math.min(availableHeight, bounds.maxHeight ?? Infinity))}px`,
                      overflowY: 'auto',
                    });
                  },
                }),
              ]
            : []),
        ],
      });
      if (active) {
        Object.assign(floating.style, {
          position: 'fixed',
          left: `${pos.x}px`,
          top: `${pos.y}px`,
        });
        options.onUpdate?.(pos);
      }
    };
    const cleanup = dependencies.autoUpdate(anchor, floating, update);
    return () => {
      if (active) {
        active = false;
        cleanup();
      }
    };
  };
}

/** @returns {() => void} stops observers and ignores late positioning results. */
export const positionFloating = createPositioner();
