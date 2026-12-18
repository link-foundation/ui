import { doubletPairs } from '../doublet-options.js';
import { createDoubletProvider } from '../doublet.js';
import { fromOptions, toOptions } from './options.js';
import { rendererOptions } from './renderer-options.js';

export { rendererOptions } from './renderer-options.js';

/** Built-in doublet provider for the editor's full persisted state vocabulary. */
export function createNetworkEditorProvider({
  placeLinks,
  ...configuration
} = {}) {
  const provider = createDoubletProvider(configuration);
  const placement = (items, o) =>
    o.geometryProfile === 'legacy'
      ? placeLinks?.(
          items.length,
          {
            ...o,
            placement: o.layout === 'grid' ? 'square' : o.layout,
            order: o.order?.join(' ') ?? '',
          },
          doubletPairs(items)
        )
      : undefined;
  return {
    geometry(context) {
      const options = fromOptions(context.input.options);
      return provider.geometry({
        ...context,
        input: {
          ...context.input,
          placement: placement(context.input.items, options),
          options: rendererOptions(options, context.input.items.length),
        },
      });
    },
    async solve(context) {
      const { input } = context;
      const options = fromOptions(input.options);
      const renderer = rendererOptions(options, input.items.length);
      const result = await provider.solve({
        ...context,
        input: {
          ...input,
          placement: placement(input.items, options),
          options: renderer,
        },
      });
      const {
        frame,
        frame: { solution },
      } = result;
      return {
        options:
          result.options === renderer
            ? input.options
            : toOptions({
                ...options,
                turns: solution.turns,
                linkGaps: solution.linkGaps,
                frame: solution.frame,
              }),
        frame,
      };
    },
    svg: provider.svg,
  };
}
