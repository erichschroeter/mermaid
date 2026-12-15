import {
  Kind,
  type AstNode,
  type ProbeResult,
  type TokenStream,
} from '@mermaid-js/core/parser-kit';
import { T } from './tokens.ts';

function indentation(text: string, offset: number): number {
  const start =
    Math.max(text.lastIndexOf('\n', offset - 1), text.lastIndexOf('\r', offset - 1)) + 1;
  return offset - start;
}

function inText(tokens: TokenStream, offset: number): boolean {
  for (let i = 0; i < tokens.length; i++) {
    if (
      tokens.start[i]! < offset &&
      offset <= tokens.end[i]! &&
      [Kind.Comment, Kind.Directive, T.String, T.AccTitle, T.AccDescr].includes(tokens.kind[i]!)
    ) {
      return true;
    }
  }
  return false;
}

function parentAt(
  text: string,
  ast: AstNode,
  lineStart: number,
  indent: number
): { indent: number; kind: string } | undefined {
  const stack: { indent: number; kind: string }[] = [];
  const visit = (nodes: readonly AstNode[]): void => {
    for (const node of nodes) {
      if (node.range.start >= lineStart) continue;
      if (node.type === 'group' || node.type === 'section') {
        const depth = indentation(text, node.range.start);
        while (stack.length && stack[stack.length - 1]!.indent >= depth) stack.pop();
        stack.push({ indent: depth, kind: node.type });
      }
      if (node.children) visit(node.children);
    }
  };
  visit(ast.children ?? []);
  while (stack.length && stack[stack.length - 1]!.indent >= indent) stack.pop();
  return stack[stack.length - 1];
}

/** Expected keywords at a line position; strings and comments never offer keywords. */
export function probeMemorymap(
  text: string,
  at: number,
  tokens: TokenStream,
  ast: AstNode,
  bodyStart: number
): ProbeResult {
  const offset = Math.max(0, Math.min(text.length, Math.trunc(at)));
  const empty = { start: offset, end: offset };
  if (offset < bodyStart) return { offset, expected: [], mode: 'frontMatter', prefix: empty };
  if (inText(tokens, offset)) return { offset, expected: [], mode: 'text', prefix: empty };
  const lineStart =
    Math.max(text.lastIndexOf('\n', offset - 1), text.lastIndexOf('\r', offset - 1)) + 1;
  const before = text.slice(lineStart, offset);
  let wordStart = before.length;
  while (wordStart > 0 && /[A-Za-z-]/.test(before[wordStart - 1]!)) wordStart--;
  const prefix = { start: lineStart + wordStart, end: offset };
  const leading = before.slice(0, wordStart);
  if (!leading.trim() && !text.slice(bodyStart, lineStart).includes('memorymap-beta')) {
    return { offset, expected: [T.Header], mode: 'INITIAL', prefix };
  }
  if (/^\s*memorymap-beta\s+$/.test(leading)) {
    return { offset, expected: [T.Vertical, T.Horizontal], mode: 'INITIAL', prefix };
  }
  if (leading.trim()) return { offset, expected: [], mode: 'INITIAL', prefix };
  const parent = parentAt(text, ast, lineStart, leading.length);
  const expected = parent
    ? [T.Section, T.Note, T.NoteStyle, T.Style, ...(parent.kind === 'section' ? [T.Label] : [])]
    : [T.Group, T.AccTitle, T.AccDescr];
  return { offset, expected, mode: 'INITIAL', prefix };
}
