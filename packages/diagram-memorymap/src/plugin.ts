import type { DiagramParseContext, DiagramPlugin, RenderContext } from '@mermaid-js/core';
import { resolveLimits } from '@mermaid-js/core/limits';
import type { SvgWriter } from '@mermaid-js/core/svg';
import { layout, type MemorymapLayout } from './layout.ts';
import type { MemoryMap } from './memorymapTypes.ts';
import { parseMemoryMap } from './parser/parser.ts';
import { render } from './render.ts';
import { memorymapConfigDefaults } from './generated/config-defaults.ts';

export const memorymap = {
  id: 'memorymap',
  formats: ['svg'] as const,
  layoutKind: 'custom' as const,
  configDefaults: { ...memorymapConfigDefaults },
  detector: (text: string): boolean => /^\s*memorymap-beta(?![\w-])/.test(text),
  parse: (text: string, ctx: DiagramParseContext) => {
    const limits = ctx.limits ?? resolveLimits(ctx.config);
    return parseMemoryMap(text, {
      preprocessed: ctx.preprocessed,
      maxNodes: limits.maxNodes,
      maxDepth: limits.maxDepth,
    });
  },
  layout: (model: MemoryMap, ctx: RenderContext) => layout(model, ctx),
  render: (model: MemoryMap, drawing: MemorymapLayout, ctx: RenderContext, w: SvgWriter) =>
    render(model, drawing, ctx, w),
} satisfies DiagramPlugin<MemoryMap, MemorymapLayout>;
