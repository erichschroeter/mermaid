import { FIRST_DIAGRAM_KIND } from '@mermaid-js/core/parser-kit';

const F = FIRST_DIAGRAM_KIND;
export const T = {
  Header: F,
  Vertical: F + 1,
  Horizontal: F + 2,
  Group: F + 3,
  Section: F + 4,
  Label: F + 5,
  Note: F + 6,
  NoteStyle: F + 7,
  Style: F + 8,
  String: F + 9,
  AccTitle: F + 10,
  AccDescr: F + 11,
} as const;
