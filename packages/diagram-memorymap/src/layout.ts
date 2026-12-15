import type { RenderContext } from '@mermaid-js/core';
import { fontWeightOf } from '@mermaid-js/shared/config/readers';
import { layoutMemoryMap, type MemoryLayout, type MeasureText } from './memorymapLayout.ts';
import { resolveMemoryConfig } from './memorymapStyle.ts';
import type { MemoryMap } from './memorymapTypes.ts';

export interface MemorymapLayout extends MemoryLayout {
  useMaxWidth: boolean;
}

export function layout(model: MemoryMap, ctx: RenderContext): MemorymapLayout {
  const theme = {
    primaryTextColor: ctx.theme.color('primaryTextColor'),
    primaryColor: ctx.theme.color('primaryColor'),
    primaryBorderColor: ctx.theme.color('primaryBorderColor'),
    noteTextColor: ctx.theme.color('noteTextColor'),
    fontFamily: ctx.theme.value('fontFamily'),
    fontSize: ctx.theme.value('fontSize'),
  };
  const config = resolveMemoryConfig(
    { memorymap: ctx.config.memorymap, themeVariables: theme },
    (warning) => ctx.warn(warning)
  );
  const measure: MeasureText = (text, style) => {
    const font = {
      family: style.fontFamily,
      size: style.fontSize,
      weight: fontWeightOf(style.fontWeight, 700, 400),
    };
    const { ascent, descent } = ctx.measurer.metrics(font);
    return { width: ctx.measurer.width(text, font, 0), ascent, descent, left: 0 };
  };
  return {
    ...layoutMemoryMap(model, config, measure, model.title),
    useMaxWidth: config.useMaxWidth,
  };
}
