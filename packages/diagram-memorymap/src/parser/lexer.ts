import { Kind, TokenWriter, type TokenStream } from '@mermaid-js/core/parser-kit';
import { preprocess, type PreprocessResult } from '@mermaid-js/core/preprocess';
import { T } from './tokens.ts';

const KEYWORDS: Readonly<Record<string, number>> = {
  'memorymap-beta': T.Header,
  vertical: T.Vertical,
  horizontal: T.Horizontal,
  group: T.Group,
  section: T.Section,
  label: T.Label,
  note: T.Note,
  noteStyle: T.NoteStyle,
  style: T.Style,
};

function lineEnd(text: string, start: number): number {
  let end = start;
  while (end < text.length && text[end] !== '\r' && text[end] !== '\n') end++;
  return end;
}

function quotedEnd(text: string, start: number): number {
  let at = start + 1;
  while (at < text.length && text[at] !== '\r' && text[at] !== '\n') {
    if (text[at] === '\\') at += 2;
    else if (text[at++] === '"') return at;
  }
  return -1;
}

function spaceEnd(text: string, start: number): number {
  let end = start;
  while (text[end] === ' ' || text[end] === '\t') end++;
  return end;
}

function wordEnd(text: string, start: number): number {
  let end = start;
  while (end < text.length && !/[\s"]/.test(text[end]!)) end++;
  return end;
}

function otherToken(
  text: string,
  start: number,
  out: TokenWriter,
  metadata: RegExp,
  descriptionBlock: RegExp
): number {
  metadata.lastIndex = start;
  descriptionBlock.lastIndex = start;
  const meta = metadata.exec(text);
  if (meta) {
    const end = lineEnd(text, start);
    out.push(meta[1] === 'accTitle' ? T.AccTitle : T.AccDescr, start, end);
    return end;
  }
  const block = descriptionBlock.exec(text);
  if (block) {
    const close = text.indexOf('}', start + block[0].length);
    const end = close < 0 ? text.length : close + 1;
    out.push(close < 0 ? Kind.Error : T.AccDescr, start, end);
    return end;
  }
  const end = wordEnd(text, start);
  out.push(KEYWORDS[text.slice(start, end)] ?? Kind.Error, start, end);
  return end;
}

function token(
  text: string,
  start: number,
  out: TokenWriter,
  metadata: RegExp,
  descriptionBlock: RegExp
): number {
  if (text.startsWith('%%', start)) {
    const end = lineEnd(text, start);
    out.push(Kind.Comment, start, end);
    return end;
  }
  if (text[start] === '\r' || text[start] === '\n') {
    const end = start + (text[start] === '\r' && text[start + 1] === '\n' ? 2 : 1);
    out.push(Kind.Newline, start, end);
    return end;
  }
  if (text[start] === ' ' || text[start] === '\t') {
    const end = spaceEnd(text, start);
    out.push(Kind.Space, start, end);
    return end;
  }
  if (text[start] === '"') {
    const close = quotedEnd(text, start);
    const end = close < 0 ? lineEnd(text, start) : close;
    out.push(close < 0 ? Kind.Error : T.String, start, end);
    return end;
  }
  return otherToken(text, start, out, metadata, descriptionBlock);
}

/** Tokenises the original source for editor highlighting, retaining UTF-16 offsets. */
export function lexMemorymap(text: string, pre: PreprocessResult = preprocess(text)): TokenStream {
  const out = new TokenWriter();
  const metadata = /(accTitle|accDescr):/y;
  const descriptionBlock = /accDescr *\{/y;
  let at = pre.bodyStart;
  let directive = 0;
  while (at < text.length) {
    const start = at;
    const current = pre.directives[directive];
    if (current && at >= current.range.end) {
      directive++;
      continue;
    }
    if (current && at === current.range.start) {
      at = current.range.end;
      out.push(Kind.Directive, start, at);
    } else {
      at = token(text, start, out, metadata, descriptionBlock);
    }
  }
  return out.finish(text);
}
