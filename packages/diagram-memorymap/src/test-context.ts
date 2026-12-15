import { parseMemoryMap as parse } from './parser/parser.ts';
import type { MemoryMap } from './memorymapTypes.ts';

export function parseMemoryMapOrThrow(source: string): MemoryMap {
  const result = parse(source);
  if (result.diagnostics.some((diagnostic) => diagnostic.severity === 'error')) {
    throw new Error(result.diagnostics.map((diagnostic) => diagnostic.message).join('\n'));
  }
  return result.model;
}
