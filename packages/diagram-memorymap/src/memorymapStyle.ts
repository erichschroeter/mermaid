import type { MemoryConfig, MemoryStyle, TextStyle } from './memorymapTypes.js';

export type Target = 'group' | 'section' | 'note';

const sourceNames: Record<string, keyof MemoryStyle> = {
  fill: 'fill',
  stroke: 'stroke',
  'stroke-width': 'strokeWidth',
  color: 'color',
  'font-family': 'fontFamily',
  'font-size': 'fontSize',
  'font-weight': 'fontWeight',
  'text-align': 'textAlign',
  'vertical-align': 'verticalAlign',
  'min-length': 'minLength',
};

const record = (value: unknown, path: string): Record<string, unknown> => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`${path} (${String(value)}) must be an object`);
  }
  return value as Record<string, unknown>;
};

const number = (value: unknown, path: string, allowZero = false): number => {
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    (allowZero ? value < 0 : value <= 0)
  ) {
    throw new Error(
      `${path} (${String(value)}) must be a finite ${allowZero ? 'nonnegative' : 'positive'} number`
    );
  }
  return value;
};

function fontWeight(value: unknown, path: string): MemoryStyle {
  if (
    value !== 'normal' &&
    value !== 'bold' &&
    !(typeof value === 'number' && value >= 100 && value <= 900 && value % 100 === 0)
  ) {
    throw new Error(
      `${path} (${String(value)}) must be normal, bold or a numeric multiple of 100 from 100 to 900`
    );
  }
  return { fontWeight: value };
}

function colorProperty(key: string, value: unknown, path: string): MemoryStyle {
  if (
    typeof value !== 'string' ||
    (!/^#(?:[\da-f]{3}|[\da-f]{6})$/i.test(value) && !(key !== 'color' && value === 'none'))
  ) {
    throw new Error(
      `${path} (${String(value)}) must be a three- or six-digit hex color${key === 'color' ? '' : ' or none'}`
    );
  }
  return { [key]: value };
}

function fontFamily(value: unknown, path: string): MemoryStyle {
  if (
    typeof value !== 'string' ||
    !value.split(',').every((name) => /^[\p{L}\p{N}_ -]+$/u.test(name.trim()))
  ) {
    throw new Error(
      `${path} (${String(value)}) must contain nonempty, unquoted comma-separated font names`
    );
  }
  return { fontFamily: value };
}

const textProperty = (key: string, value: unknown, path: string): MemoryStyle => {
  switch (key) {
    case 'textAlign':
      if (value !== 'left' && value !== 'center' && value !== 'right') {
        throw new Error(`${path} (${String(value)}) must be left, center or right`);
      }
      return { textAlign: value };
    case 'verticalAlign':
      if (value !== 'top' && value !== 'middle' && value !== 'bottom') {
        throw new Error(`${path} (${String(value)}) must be top, middle or bottom`);
      }
      return { verticalAlign: value };
    case 'fill':
    case 'stroke':
    case 'color':
      return colorProperty(key, value, path);
    case 'fontFamily':
      return fontFamily(value, path);
    case 'fontWeight':
      return fontWeight(value, path);
    default:
      throw new Error(`Unknown memorymap style property ${path}`);
  }
};

const property = (key: string, value: unknown, target: Target, path: string): MemoryStyle => {
  if (
    (key === 'minLength' && target !== 'section') ||
    (target === 'note' && ['fill', 'stroke', 'strokeWidth'].includes(key))
  ) {
    throw new Error(`${path} (${String(value)}) is not allowed on ${target}`);
  }
  if (key === 'strokeWidth' || key === 'fontSize' || key === 'minLength') {
    return { [key]: number(value, path, key === 'strokeWidth') };
  }
  return textProperty(key, value, path);
};

function sourceProperty(declaration: string, target: Target, seen: Set<string>): MemoryStyle {
  const pair = declaration.split(':').map((part) => part.trim());
  if (pair.length !== 2 || !pair[0] || !pair[1]) {
    throw new Error('Memorymap style requires nonempty property:value declarations');
  }
  const [name, rawValue] = pair;
  const key = Object.hasOwn(sourceNames, name) ? sourceNames[name] : undefined;
  if (!key || seen.has(key)) {
    throw new Error(
      `${seen.has(name) || (key && seen.has(key)) ? 'Duplicate' : 'Unknown'} memorymap style property ${name}`
    );
  }
  seen.add(key);
  let value: string | number = rawValue;
  if (['fontSize', 'strokeWidth', 'minLength'].includes(key)) {
    if (!/^(?:\d+(?:\.\d+)?|\.\d+)(?:px)?$/.test(rawValue)) {
      throw new Error(`memorymap ${name} requires a decimal number, optionally followed by px`);
    }
    value = Number(rawValue.replace(/px$/, ''));
  } else if (key === 'fontWeight' && /^\d+$/.test(rawValue)) {
    value = Number(rawValue);
  }
  return property(key, value, target, `memorymap.${name}`);
}

export const parseStyle = (payload: string, target: Target): MemoryStyle => {
  const declarations = payload.trim().replace(/;$/, '').split(';');
  const result: MemoryStyle = {};
  const seen = new Set<string>();
  for (const declaration of declarations) {
    Object.assign(result, sourceProperty(declaration, target, seen));
  }
  return result;
};

export type ConfigWarning = (warning: { code: string; message: string; path: string }) => void;

export const resolveMemoryConfig = (input: unknown, warn?: ConfigWarning): MemoryConfig => {
  const global = record(input, 'Mermaid config');
  const checked = <T>(path: string, fallback: T, read: () => T): T => {
    try {
      return read();
    } catch (error) {
      if (!(error instanceof Error) || !warn) throw error;
      warn({ code: 'MEMORYMAP_CONFIG', path, message: `${error.message}; using the default` });
      return fallback;
    }
  };
  const object = (value: unknown, path: string): Record<string, unknown> =>
    value === undefined ? {} : checked(path, {}, () => record(value, path));
  const config = object(global.memorymap, 'memorymap');
  const theme = {
    primaryTextColor: '#333333',
    primaryColor: '#ECECFF',
    primaryBorderColor: '#9370DB',
    noteTextColor: '#333333',
    fontFamily: 'Arial',
    fontSize: '16px',
    ...object(global.themeVariables, 'themeVariables'),
  };
  const fontSize = number(
    typeof theme.fontSize === 'string' ? Number(theme.fontSize.replace(/px$/, '')) : theme.fontSize,
    'themeVariables.fontSize'
  );
  const text: Required<TextStyle> = {
    color: theme.primaryTextColor,
    fontFamily: (global.fontFamily ?? theme.fontFamily) as string,
    fontSize,
    fontWeight: 'normal',
    textAlign: 'left',
    verticalAlign: 'top',
  };
  const shares = object(config.laneShares, 'memorymap.laneShares');
  const configNumber = (value: unknown, fallback: number, path: string, zero = false): number =>
    value === undefined ? fallback : checked(path, fallback, () => number(value, path, zero));
  const configStyle = (value: unknown, target: Target): MemoryStyle => {
    const path = `memorymap.${target}Style`;
    const result: MemoryStyle = {};
    for (const [key, val] of Object.entries(object(value, path))) {
      if (val !== undefined) {
        Object.assign(
          result,
          checked(`${path}.${key}`, {}, () => property(key, val, target, `${path}.${key}`))
        );
      }
    }
    return result;
  };
  const useMaxWidth =
    config.useMaxWidth === undefined
      ? false
      : checked('memorymap.useMaxWidth', false, () => {
          if (typeof config.useMaxWidth !== 'boolean')
            throw new Error('memorymap.useMaxWidth must be a boolean');
          return config.useMaxWidth;
        });
  return {
    useMaxWidth,
    crossSize: configNumber(config.crossSize, 600, 'memorymap.crossSize'),
    wrapWidth: configNumber(config.wrapWidth, 240, 'memorymap.wrapWidth'),
    padding: configNumber(config.padding, 8, 'memorymap.padding', true),
    laneShares: {
      label: configNumber(shares.label, 33, 'memorymap.laneShares.label'),
      section: configNumber(shares.section, 33, 'memorymap.laneShares.section'),
      note: configNumber(shares.note, 34, 'memorymap.laneShares.note'),
    },
    groupStyle: {
      ...text,
      fill: 'none',
      stroke: 'none',
      strokeWidth: 1,
      minLength: 0,
      ...configStyle(config.groupStyle, 'group'),
    },
    sectionStyle: {
      ...text,
      fill: theme.primaryColor,
      stroke: theme.primaryBorderColor,
      strokeWidth: 1,
      minLength: 80,
      ...configStyle(config.sectionStyle, 'section'),
    },
    noteStyle: {
      ...text,
      color: theme.noteTextColor,
      ...configStyle(config.noteStyle, 'note'),
    },
  };
};
