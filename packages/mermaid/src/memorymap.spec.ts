import { describe, expect, it } from 'vitest';
import { assertInert } from '@mermaid-js/core/svg';
import { createMermaid } from './index.ts';

describe('memory map diagrams', () => {
  it('renders nested sections and literal notes through the public API', async () => {
    const result = await createMermaid().render(
      'memory-map',
      `memorymap-beta vertical
group "0x00000000"
  section "Boot"
    style "fill:#F4CCCC; text-align:center"
    note "A long note for developers"
    section "Copy 0"
    section "Copy 1"`
    );

    expect(result.diagramType).toBe('memorymap');
    expect(result.svg).toContain('Boot');
    expect(result.svg).toContain('Copy 0');
    expect(result.svg).toContain('A long note for ');
    expect(result.svg).toContain('developers');
    expect(result.svg).toContain('#F4CCCC');
    assertInert(result.svg);
  });

  it('uses configured dimensions and warns when an option is invalid', async () => {
    const body = 'memorymap-beta horizontal\ngroup "A"\n section "Boot"';
    const diagram = (crossSize: string) => `---
config:
  memorymap:
    crossSize: ${crossSize}
---
${body}`;
    const m = createMermaid();
    const plain = await m.render('plain', diagram('600'));
    const wide = await m.render('wide', diagram('900'));
    const invalid = await m.render('invalid', diagram('-1'));
    expect(/viewBox="([^"]+)"/.exec(plain.svg)?.[1]).not.toBe(
      /viewBox="([^"]+)"/.exec(wide.svg)?.[1]
    );
    expect(invalid.warnings.some((warning) => warning.code === 'MEMORYMAP_CONFIG')).toBe(true);
    expect(/viewBox="([^"]+)"/.exec(invalid.svg)?.[1]).toBe(
      /viewBox="([^"]+)"/.exec(plain.svg)?.[1]
    );
  });

  it('treats null configuration as unset, preserving site defaults', async () => {
    const m = createMermaid();
    m.initialize({ memorymap: { crossSize: 900 } });
    const body = 'memorymap-beta horizontal\ngroup "A"\n section "Boot"';
    const site = await m.render('site', body);
    const unset = await m.render(
      'unset',
      `---\nconfig:\n  memorymap:\n    crossSize: null\n---\n${body}`
    );
    expect(unset.warnings).toEqual([]);
    expect(/viewBox="([^"]+)"/.exec(unset.svg)?.[1]).toBe(/viewBox="([^"]+)"/.exec(site.svg)?.[1]);
  });

  it('applies section defaults and local alignment without cascading to children', async () => {
    const result = await createMermaid().render(
      'styles',
      `---
config:
  memorymap:
    sectionStyle: { fill: '#abcdef', textAlign: right }
---
memorymap-beta
group "A"
  section "Parent"
    style "fill:#123456; text-align:center"
    section "Child"`
    );
    expect(result.svg).toContain('fill="#123456"');
    expect(result.svg).toContain('fill="#abcdef"');
    expect(result.warnings).toEqual([]);
  });

  it('rejects invalid diagram syntax and limits excessive nesting', async () => {
    const m = createMermaid();
    await expect(
      m.render('invalid', 'memorymap-beta\ngroup "A"\n section "unterminated')
    ).rejects.toThrow();
    m.initialize({ limits: { maxDepth: 0 } });
    await expect(
      m.render('deep', 'memorymap-beta\ngroup "A"\n section "One"\n  section "Two"')
    ).rejects.toThrow();
  });
});
