import { describe, expect, it } from 'vitest';
import { parseMemoryMap } from './parser.ts';

describe('memory map parser', () => {
  it('retains nested sections, escaped text and owner-local styles', () => {
    const result = parseMemoryMap(`memorymap-beta horizontal
group "0x0"
  section "Boot\\ncopy"
    style "fill:#F4CCCC; text-align:center"
    note "A note"
    section "Child"`);
    expect(result.diagnostics).toEqual([]);
    expect(result.model.orientation).toBe('horizontal');
    expect(result.model.groups[0]!.children[0]).toMatchObject({
      content: 'Boot\ncopy',
      style: { fill: '#F4CCCC', textAlign: 'center' },
      note: 'A note',
      children: [{ content: 'Child' }],
    });
  });

  it('reports indentation and style errors without throwing', () => {
    const result = parseMemoryMap(`memorymap-beta
group "A"
  section "One"
    style "fill:red"
   section "Two"`);
    expect(result.diagnostics.filter((d) => d.severity === 'error').length).toBeGreaterThan(0);
    expect(result.diagnostics.every((d) => d.range.start >= 0)).toBe(true);
  });

  it('enforces node and nesting limits', () => {
    const source = `memorymap-beta
group "A"
 section "One"
  section "Two"`;
    const result = parseMemoryMap(source, { maxNodes: 1, maxDepth: 1 });
    expect(result.diagnostics.map((d) => d.code)).toContain('NODE_LIMIT');
    expect(result.diagnostics.map((d) => d.code)).toContain('DEPTH_LIMIT');
  });

  it('skips multiline directives and keeps offsets in the original source', () => {
    const source = `---
title: Boot map
---
%%{init: {
  "theme": "dark"
}}%%
memorymap-beta
group "A"
 section "Boot"`;
    const result = parseMemoryMap(source);
    expect(result.diagnostics).toEqual([]);
    expect(result.model.title).toBe('Boot map');
    const group = result.ast.children?.find((node) => node.type === 'group');
    expect(source.slice(group!.range.start, group!.range.end)).toBe('group "A"\n section "Boot"');
  });

  it('reports node locations in the original source after frontmatter', () => {
    const source = ['---', 'title: Demo', '---', 'memorymap-beta', 'group "A"', ' section'].join(
      '\r\n'
    );
    const result = parseMemoryMap(source);
    expect(result.model.groups[0]!.location).toEqual({ line: 5, column: 1 });
    expect(result.model.groups[0]!.children[0]!.location).toEqual({ line: 6, column: 2 });
  });

  it('keeps literal text and independent note ownership', () => {
    const result = parseMemoryMap(String.raw`memorymap-beta horizontal
  accTitle: Storage
  accDescr {
    Literal entry labels.
  }
  group "Bank A"
    note "A group note"
    section "Parent\nheader"
      style "fill:#F4CCCC; min-length:120px;"
      section
      note "Parent note after a child"
      section "Child \"two\""
        note "C:\\boot, <b>literal</b>, #123;"
        noteStyle "font-size:12; color:#123"`);
    expect(result.diagnostics).toEqual([]);
    expect(result.model.accDescription).toBe('Literal entry labels.');
    const parent = result.model.groups[0]!.children[0]!;
    expect(parent.note).toBe('Parent note after a child');
    expect(parent.children[1]).toMatchObject({
      content: 'Child "two"',
      note: 'C:\\boot, <b>literal</b>, #123;',
      noteStyle: { fontSize: 12, color: '#123' },
    });
  });

  it.each([
    'memorymap-beta\ngroup "A"\n section "text" %% inline',
    'memorymap-beta\ngroup "A"\n section\n  noteStyle "color:#123"',
    'memorymap-beta\naccTitle: A\naccTitle: B\ngroup "A"\n section',
    'memorymap-beta\naccDescr {description} unexpected\ngroup "A"\n section',
    'memorymap-beta\naccDescr {description} %% inline\ngroup "A"\n section',
    'memorymap-beta\ngroup "A"\n section "bad\\q"',
  ])('rejects invalid legacy input %j', (source) => {
    expect(parseMemoryMap(source).diagnostics.some((d) => d.severity === 'error')).toBe(true);
  });
});
