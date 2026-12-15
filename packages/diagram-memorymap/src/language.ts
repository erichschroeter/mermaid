import type { LanguageFacet } from '@mermaid-js/core/parser-kit';
import {
  keywordCompletions,
  completionPlace,
  keywordHover,
  type TypedKeywordItem,
} from '@mermaid-js/shared/parser/facet';
import { memorymapCategories } from './generated/categories.ts';
import { memorymapDocs } from './generated/docs.ts';
import { parseMemoryMap } from './parser/parser.ts';
import { T } from './parser/tokens.ts';

export { memorymapCategories } from './generated/categories.ts';
export { memorymapDocs } from './generated/docs.ts';
export { parseMemoryMap } from './parser/parser.ts';
export { lexMemorymap } from './parser/lexer.ts';
export { T as MemorymapTokenKind } from './parser/tokens.ts';

const ITEMS: readonly TypedKeywordItem[] = [
  { kind: T.Header, label: 'memorymap-beta', item: 'keyword' },
  { kind: T.Vertical, label: 'vertical', item: 'keyword' },
  { kind: T.Horizontal, label: 'horizontal', item: 'keyword' },
  { kind: T.Group, label: 'group', item: 'keyword', insert: 'group ' },
  { kind: T.Section, label: 'section', item: 'keyword', insert: 'section ' },
  { kind: T.Label, label: 'label', item: 'keyword', insert: 'label ' },
  { kind: T.Note, label: 'note', item: 'keyword', insert: 'note ' },
  { kind: T.NoteStyle, label: 'noteStyle', item: 'keyword', insert: 'noteStyle ' },
  { kind: T.Style, label: 'style', item: 'keyword', insert: 'style ' },
  { kind: T.AccTitle, label: 'accTitle', item: 'keyword', insert: 'accTitle: ' },
  { kind: T.AccDescr, label: 'accDescr', item: 'keyword', insert: 'accDescr: ' },
];

export const language: LanguageFacet = {
  id: 'memorymap',
  parse: (text, options) => parseMemoryMap(text, options),
  categories: memorymapCategories,
  namespaces: [],
  isValidId: () => 'Memory map labels are literal text, not identifiers.',
  completions: (probe, doc) => {
    const place = completionPlace(probe, doc, /[\s:]/);
    return place
      ? keywordCompletions(ITEMS, place.expected, place.prefix, place.range, memorymapDocs)
      : [];
  },
  hover: (at, doc) => {
    const token = at.token;
    let word: string | undefined;
    if (token?.kind === T.AccTitle) word = 'accTitle';
    else if (token?.kind === T.AccDescr) word = 'accDescr';
    return token
      ? keywordHover(doc.text, at.offset, token.range, word, memorymapDocs[token.kind])
      : undefined;
  },
};
