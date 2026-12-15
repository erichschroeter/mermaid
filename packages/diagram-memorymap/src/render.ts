import type { RenderContext } from '@mermaid-js/core';
import {
  checkColor,
  checkStyle,
  translate,
  type Paint,
  type SvgWriter,
} from '@mermaid-js/core/svg';
import { openSvgRoot } from '@mermaid-js/shared/svg/document';
import { collapseBorders } from './memorymapBorders.ts';
import { alignmentOffset, type PlacedNode, type Rect, type TextBlock } from './memorymapLayout.ts';
import type { MemoryMap } from './memorymapTypes.ts';
import type { MemorymapLayout } from './layout.ts';

function paint(value: string): Paint {
  if (value === 'none') return 'none';
  const color = checkColor(value);
  if (!color) throw new Error(`Invalid memory map color: ${value}`);
  return color;
}

function text(w: SvgWriter, block: TextBlock | undefined, name: string): void {
  if (!block) return;
  const { style } = block;
  const attrs = checkStyle([
    `font-family:${style.fontFamily}`,
    `font-weight:${style.fontWeight}`,
  ]).text;
  w.open('text', {
    ...attrs,
    class: name,
    fill: paint(style.color),
    'font-size': style.fontSize,
    'xml:space': 'preserve',
  });
  block.lines.forEach((line, index) => {
    const metrics = block.metrics[index]!;
    w.open('tspan', {
      x: block.x + metrics.left + alignmentOffset(style.textAlign, block.width - metrics.width),
      y: block.y + block.baseline + index * block.lineHeight,
    });
    w.text(line);
    w.close();
  });
  w.close();
}

function node(w: SvgWriter, item: PlacedNode, borders: Map<PlacedNode, Rect[]>): void {
  w.open('g', {
    class: `memorymap-${item.node.kind}`,
    'data-id': item.node.id,
    'data-ast': item.node.id,
    transform: translate(item.x, item.y),
  });
  w.open('g', { class: 'memorymap-body', transform: translate(item.box.x, item.box.y) });
  const parts = borders.get(item);
  const stroke = parts ? 0 : item.style.strokeWidth;
  w.leaf('rect', {
    class: 'memorymap-box',
    x: stroke / 2,
    y: stroke / 2,
    width: Math.max(0, item.box.width - stroke),
    height: Math.max(0, item.box.height - stroke),
    fill: paint(item.style.fill),
    stroke: parts ? 'none' : paint(item.style.stroke),
    'stroke-width': stroke,
  });
  for (const part of parts ?? []) {
    w.leaf('rect', {
      class: 'memorymap-border',
      ...part,
      fill: paint(item.style.stroke),
      stroke: 'none',
    });
  }
  text(w, item.content, 'memorymap-content');
  for (const child of item.children) node(w, child, borders);
  w.close();
  text(w, item.label, 'memorymap-label');
  text(w, item.note, 'memorymap-note');
  w.close();
}

export function render(
  model: MemoryMap,
  layout: MemorymapLayout,
  ctx: RenderContext,
  w: SvgWriter
): void {
  openSvgRoot(w, ctx, {
    name: 'memorymap',
    viewBox: { width: layout.width, height: layout.height },
    maxWidth: layout.useMaxWidth,
    title: model.accTitle,
    desc: model.accDescription,
  });
  text(w, layout.title, 'memorymap-title');
  const borders = collapseBorders(layout.nodes);
  for (const item of layout.nodes) node(w, item, borders);
  w.close();
}
