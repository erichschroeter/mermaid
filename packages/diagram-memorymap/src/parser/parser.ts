import { checkDepth, checkLimit } from '@mermaid-js/core/limits';
import {
  Diagnostics,
  type AstNode,
  type ParseResult,
  type Range,
  type StatementSpan,
} from '@mermaid-js/core/parser-kit';
import { preprocess, type PreprocessResult } from '@mermaid-js/core/preprocess';
import { parseStyle } from '../memorymapStyle.ts';
import type { MemoryMap, MemoryNode } from '../memorymapTypes.ts';
import { lexMemorymap } from './lexer.ts';
import { probeMemorymap } from './probe.ts';

export interface MemorymapParseOptions {
  preprocessed?: PreprocessResult;
  maxNodes?: number;
  maxDepth?: number;
  keepTokens?: boolean;
  probe?: number;
}

interface Frame {
  node: MemoryNode;
  indent: number;
  childIndent?: number;
  ast: AstNode;
  span: StatementSpan;
}

export type MemorymapDocument = AstNode<'Document'>;
export type MemorymapResult = ParseResult<MemoryMap, MemorymapDocument>;

function withoutDirectives(source: string, pre: PreprocessResult): string {
  let out = '';
  let from = 0;
  for (const directive of pre.directives) {
    const { start, end } = directive.range;
    if (start < from) continue;
    out += source.slice(from, start);
    out += source.slice(start, end).replace(/[^\r\n]/g, ' ');
    from = end;
  }
  return out + source.slice(from);
}

/** Parses one diagram without keeping state between calls. */
export function parseMemoryMap(
  source: string,
  options: MemorymapParseOptions = {}
): MemorymapResult {
  return new MemorymapParser(source, options).parse();
}

class MemorymapParser {
  private readonly pre: PreprocessResult;
  private readonly body: string;
  private readonly diagnostics = new Diagnostics();
  private readonly model: MemoryMap;
  private readonly ast: MemorymapDocument;
  private readonly statements: StatementSpan[] = [];
  private readonly stack: Frame[] = [];
  private readonly seen = new Map<MemoryNode, Set<string>>();
  private readonly nodeRanges = new Map<MemoryNode, Range>();
  private readonly depths: { depth: number; range: Range }[] = [];
  private readonly metadata = new Set<string>();
  private baseline: number | undefined;
  private header = false;
  private count = 0;
  private lineNumber = 0;
  private blockEnd = -1;

  constructor(
    private readonly source: string,
    private readonly options: MemorymapParseOptions
  ) {
    this.pre = options.preprocessed ?? preprocess(source);
    this.body = withoutDirectives(source, this.pre);
    this.lineNumber = (source.slice(0, this.pre.bodyStart).match(/\r\n|\r|\n/g) ?? []).length;
    if (!options.preprocessed) this.diagnostics.list.push(...this.pre.diagnostics);
    this.model = {
      orientation: 'vertical',
      groups: [],
      accTitle: '',
      accDescription: '',
      title: this.pre.frontMatter?.title,
    };
    this.ast = {
      id: 'memorymap',
      type: 'Document',
      range: { start: 0, end: source.length },
      children: [],
    };
  }

  parse(): MemorymapResult {
    this.readLines();
    this.validate();
    const result: MemorymapResult = {
      model: this.model,
      ast: this.ast,
      diagnostics: this.diagnostics.list,
      symbols: [],
      statements: this.statements,
    };
    this.addTokens(result);
    return result;
  }

  private readLines(): void {
    let offset = this.pre.bodyStart;
    while (offset < this.source.length) {
      const start = offset;
      while (offset < this.source.length && !'\r\n'.includes(this.source[offset]!)) offset++;
      const end = offset;
      if (this.source[offset] === '\r' && this.source[offset + 1] === '\n') offset += 2;
      else if (offset < this.source.length) offset++;
      this.lineNumber++;
      if (start >= this.blockEnd) this.line(start, end);
    }
  }

  private addTokens(result: MemorymapResult): void {
    if (this.options.keepTokens || this.options.probe !== undefined) {
      const tokens = lexMemorymap(this.source, this.pre);
      if (this.options.keepTokens) result.tokens = tokens;
      if (this.options.probe !== undefined)
        result.probe = probeMemorymap(
          this.source,
          this.options.probe,
          tokens,
          this.ast,
          this.pre.bodyStart
        );
    }
  }

  private error(range: Range, message: string): void {
    this.diagnostics.error('MEMORYMAP_SYNTAX', message, range);
  }

  private record(id: string, kind: string, range: Range): { ast: AstNode; span: StatementSpan } {
    const ast: AstNode = { id, type: kind, range: { ...range } };
    const span: StatementSpan = { kind, range: { ...range } };
    const parent = this.stack[this.stack.length - 1];
    if (parent) {
      (parent.ast.children ??= []).push(ast);
      (parent.span.children ??= []).push(span);
    } else {
      this.ast.children!.push(ast);
      this.statements.push(span);
    }
    for (const frame of this.stack) {
      frame.ast.range.end = range.end;
      frame.span.range.end = range.end;
    }
    return { ast, span };
  }

  private line(start: number, end: number): void {
    const line = this.body.slice(start, end);
    if (!line.trim() || /^\s*%%/.test(line)) return;
    const spaces = /^ */.exec(line)?.[0].length ?? 0;
    const range = { start: start + spaces, end };
    const body = line.slice(spaces);
    if (body.startsWith('\t')) return this.error(range, 'Use spaces for indentation.');
    if (!this.header) return this.readHeader(body, range);
    const text = /^(accTitle|accDescr): *(.*)$/.exec(body);
    const block = /^accDescr *\{/.exec(body);
    if (text || block) return this.readMetadata(text, block, spaces, range);
    this.readStatement(body, spaces, range);
  }

  private readHeader(body: string, range: Range): void {
    const match = /^memorymap-beta(?: +(vertical|horizontal))? *$/.exec(body);
    if (!match)
      return this.error(
        range,
        'Expected a memorymap-beta header with vertical or horizontal orientation.'
      );
    this.header = true;
    this.model.orientation = match[1] === 'horizontal' ? 'horizontal' : 'vertical';
    this.record('header', 'Header', range);
  }

  private readMetadata(
    text: RegExpExecArray | null,
    block: RegExpExecArray | null,
    spaces: number,
    range: Range
  ): void {
    const kind = text?.[1] === 'accTitle' ? 'accTitle' : 'accDescription';
    this.baseline ??= spaces;
    if (spaces !== this.baseline)
      return this.error(range, `The ${kind} statement must be at the root.`);
    if (this.metadata.has(kind)) return this.error(range, `Duplicate ${kind}.`);
    this.metadata.add(kind);
    if (block) {
      const from = range.start + block[0].length;
      const close = this.source.indexOf('}', from);
      if (close < 0)
        return this.error(range, 'The accessible description is missing its closing brace.');
      this.blockEnd = close + 1;
      let lineEnd = this.blockEnd;
      while (lineEnd < this.body.length && !'\r\n'.includes(this.body[lineEnd]!)) lineEnd++;
      if (this.body.slice(this.blockEnd, lineEnd).trim())
        return this.error(
          { start: this.blockEnd, end: lineEnd },
          'Unexpected text after the accessible description.'
        );
      this.model.accDescription = this.source.slice(from, close).trim();
      range.end = this.blockEnd;
    } else {
      this.model[kind] = text?.[2]?.trim() ?? '';
    }
    this.stack.length = 0;
    this.record(kind, kind, range);
  }

  private readStatement(body: string, spaces: number, range: Range): void {
    const match =
      /^(group|section|label|noteStyle|note|style)(?: +("(?:[^"\\\r\n]|\\[^\r\n])*"))? *$/.exec(
        body
      );
    if (!match)
      return this.error(
        range,
        'Expected a memory map statement and an optional quoted JSON string.'
      );
    const kind = match[1]!;
    let value: string | undefined;
    if (match[2] !== undefined) {
      try {
        value = JSON.parse(match[2]) as string;
      } catch (errorValue) {
        if (!(errorValue instanceof SyntaxError)) throw errorValue;
        return this.error(range, 'Invalid JSON string or escape.');
      }
    }
    if (!this.owner(kind, value, spaces, range)) return;
    if (kind === 'group' || kind === 'section') {
      this.addNode(kind, value, spaces, range);
    } else {
      this.addProperty(kind, value, range);
    }
  }

  private owner(kind: string, value: string | undefined, spaces: number, range: Range): boolean {
    if (kind === 'group') {
      this.baseline ??= spaces;
      if (spaces !== this.baseline || !value?.trim()) {
        this.error(range, 'A group needs a non-empty quoted label at the root.');
        return false;
      }
      this.stack.length = 0;
      return true;
    }
    while (this.stack.length && spaces <= this.stack[this.stack.length - 1]!.indent)
      this.stack.pop();
    const parent = this.stack[this.stack.length - 1];
    if (!parent) {
      this.error(range, 'Sections and properties need a containing group or section.');
      return false;
    }
    parent.childIndent ??= spaces;
    if (parent.childIndent !== spaces) {
      this.error(range, 'Sibling statements must use the same indentation.');
      return false;
    }
    return true;
  }

  private addNode(
    kind: 'group' | 'section',
    value: string | undefined,
    spaces: number,
    range: Range
  ): void {
    const id = `memorymap-${this.count++}`;
    const node: MemoryNode = {
      id,
      kind,
      content: kind === 'section' ? (value ?? '') : '',
      ...(kind === 'group' ? { label: value } : {}),
      children: [],
      style: {},
      noteStyle: {},
      location: { line: this.lineNumber, column: spaces + 1 },
    };
    if (kind === 'group') this.model.groups.push(node);
    else this.stack[this.stack.length - 1]!.node.children.push(node);
    this.seen.set(node, new Set());
    this.nodeRanges.set(node, range);
    const recorded = this.record(id, kind, range);
    this.stack.push({ node, indent: spaces, ...recorded });
    this.depths.push({ depth: this.stack.length - 1, range });
    checkLimit(
      this.diagnostics,
      'maxNodes',
      this.count,
      this.options.maxNodes,
      'groups and sections',
      range
    );
  }

  private addProperty(kind: string, value: string | undefined, range: Range): void {
    const owner = this.stack[this.stack.length - 1]!.node;
    const properties = this.seen.get(owner)!;
    if (properties.has(kind)) return this.error(range, `Duplicate ${kind} on ${owner.kind}.`);
    if (value === undefined) return this.error(range, `${kind} requires a quoted JSON string.`);
    if (kind === 'label' && owner.kind === 'group')
      return this.error(range, 'A group entry label belongs on its declaration.');
    if (kind === 'label' || kind === 'note') owner[kind] = value;
    else if (!this.addStyle(owner, kind, value, range)) return;
    properties.add(kind);
    this.record(`statement-${this.statements.length}`, kind, range);
  }

  private addStyle(owner: MemoryNode, kind: string, value: string, range: Range): boolean {
    try {
      owner[kind === 'noteStyle' ? 'noteStyle' : 'style'] = parseStyle(
        value,
        kind === 'noteStyle' ? 'note' : owner.kind
      );
      return true;
    } catch (styleError) {
      if (!(styleError instanceof Error)) throw styleError;
      this.error(range, styleError.message);
      return false;
    }
  }

  private validate(): void {
    const start = { start: this.pre.bodyStart, end: this.pre.bodyStart };
    if (!this.header) this.error(start, 'A memorymap-beta header is required.');
    if (!this.model.groups.length)
      this.error(
        { start: this.source.length, end: this.source.length },
        'A memory map requires at least one group.'
      );
    for (const [node, properties] of this.seen) {
      if (node.kind === 'group' && !node.children.length)
        this.error(this.nodeRanges.get(node)!, 'A group requires at least one section.');
      if (properties.has('noteStyle') && node.note === undefined)
        this.error(this.nodeRanges.get(node)!, 'noteStyle requires a note on the same owner.');
    }
    checkDepth(this.diagnostics, this.depths, this.options.maxDepth);
  }
}
