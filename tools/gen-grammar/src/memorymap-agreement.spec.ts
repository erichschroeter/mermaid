import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { preprocess } from '@mermaid-js/core/preprocess';
import {
  lexMemorymap,
  memorymapCategories,
  MemorymapTokenKind as T,
  parseMemoryMap,
} from '@mermaid-js/diagram-memorymap/language';
import { agreement, corpus, highlighters } from './agreement-testing.ts';
import { parseGrammar } from './ebnf.ts';
import { buildParser } from './earley.ts';
import { buildLexer } from './mode-lexer.ts';

const FIXTURES: [string, string][] = [
  [
    'all statements',
    `memorymap-beta horizontal
accTitle: Memory
accDescr: Layout
group "A"
  style "fill:#123"
  note "group note"
  noteStyle "color:#123"
  section "Region"
    label "0x0000"
    section
`,
  ],
  ['vertical and comments', 'memorymap-beta vertical\n%% comment\ngroup "A"\n section'],
  ['directive', 'memorymap-beta\n%%{init: {}}%%\ngroup "A"\n section'],
  ['description block', 'memorymap-beta\naccDescr {One line}\ngroup "A"\n section'],
  [
    'multiline description',
    'memorymap-beta\naccDescr {\n One line\n Another line\n}\ngroup "A"\n section',
  ],
];

describe('four-way highlighting agreement (memorymap)', () => {
  it('keeps parser tokens and generated highlighters consistent', async () => {
    const sources = corpus((text) =>
      /^\s*memorymap-beta(?![\w-])/.test(text.slice(preprocess(text).bodyStart))
    );
    expect(sources.length).toBeGreaterThan(3);
    const result = agreement(
      {
        kinds: T,
        categories: memorymapCategories,
        tokens: (text) => {
          const stream = lexMemorymap(text);
          return Array.from({ length: stream.length }, (_, i) => ({
            kind: stream.kind[i]!,
            range: { start: stream.start[i]!, end: stream.end[i]! },
          }));
        },
      },
      await highlighters('memorymap'),
      [...FIXTURES, ...sources]
    );
    expect(result.disagreements).toEqual({});
    expect(result.missing, 'kinds with no sample').toEqual([]);
  }, 120_000);

  it('accepts the same well-formed statements as the reference grammar', () => {
    const grammar = parseGrammar(
      readFileSync(
        new URL('../../../packages/diagram-memorymap/grammar/memorymap.ebnf', import.meta.url),
        'utf8'
      )
    );
    const lexer = buildLexer(grammar);
    const parser = buildParser(grammar);
    const samples = [
      ...FIXTURES.map(([, source]) => source),
      ...corpus((text) =>
        /^\s*memorymap-beta(?![\w-])/.test(text.slice(preprocess(text).bodyStart))
      ).map(([, source]) => source),
      'memorymap-beta\ngroup "A"\n section "broken',
      'memorymap-beta\ngroup "A"\n section "valid"\n note unquoted',
      'memorymap-beta sideways\ngroup "A"\n section',
    ];
    for (const source of samples) {
      const pre = preprocess(source);
      const body = source.slice(pre.bodyStart);
      const lexed = lexer.lex(body.endsWith('\n') ? body : `${body}\n`);
      const tokens = lexed.tokens
        .filter((token) => token.name !== 'COMMENT' && token.name !== 'DIRECTIVE')
        .map((token) => token.name);
      const reference = lexed.error === undefined && parser.parse(tokens) !== undefined;
      const actual = !parseMemoryMap(source).diagnostics.some(
        (diagnostic) => diagnostic.severity === 'error'
      );
      expect(reference, JSON.stringify(source)).toBe(actual);
    }
  });
});
