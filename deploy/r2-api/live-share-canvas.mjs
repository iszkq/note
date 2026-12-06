import { Map as YMap, Text } from 'yjs';

import { list, read } from './live-share-database.mjs';

const number = (value, min, max) =>
  typeof value === 'number' &&
  Number.isFinite(value) &&
  value >= min &&
  value <= max
    ? value
    : undefined;
const match = (value, pattern) =>
  typeof value === 'string' && value.length <= 80 && pattern.test(value)
    ? value
    : undefined;
const paint = value =>
  match(
    value,
    /^(?:transparent|#[0-9a-f]{3,8}|--affine-[a-z0-9-]+|var\(--affine-[a-z0-9-]+\))$/i
  );

function color(value) {
  const solid = paint(value);
  if (solid) return solid;
  const normal = paint(read(value, 'normal'));
  if (normal) return { normal };
  const dark = paint(read(value, 'dark'));
  const light = paint(read(value, 'light'));
  if (dark && light) return { dark, light };
}

function bounds(value) {
  if (typeof value !== 'string' || value.length > 100) return;
  try {
    const box = JSON.parse(value);
    if (
      Array.isArray(box) &&
      box.length === 4 &&
      box.every(
        (item, i) => number(item, i < 2 ? -100_000 : 0, 100_000) !== undefined
      )
    )
      return JSON.stringify(box);
  } catch {
    // A damaged graphic does not make an otherwise valid shared page unavailable.
  }
}

// Explicitly construct new data. Never send a source model, Yjs state,
// references, HTML, hidden notes, grouped children or attachment metadata.
export function projectShareCanvas(elements) {
  const publicElements = [];
  let omitted = false,
    remainingPoints = 16_000,
    remainingText = 40_000;
  if (!(elements instanceof YMap)) return { elements: publicElements, omitted };
  for (const element of elements.values()) {
    if (publicElements.length >= 1000) {
      omitted = true;
      break;
    }
    const get = key => read(element, key);
    const type = get('type');
    const xywh = bounds(get('xywh'));
    if (!xywh || !['shape', 'text', 'brush'].includes(type)) {
      omitted = true;
      continue;
    }
    const common = {
      xywh,
      index: match(get('index'), /^[a-z0-9]{1,64}$/i),
      seed: number(get('seed'), 0, 0x7fffffff),
      rotate: number(get('rotate'), -360, 360),
    };
    if (type === 'brush') {
      const points = list(get('points')).map(item => list(item));
      if (
        points.length < 2 ||
        points.length > remainingPoints ||
        points.some(
          point =>
            (point.length !== 2 && point.length !== 3) ||
            point.some(
              (item, i) =>
                number(item, i === 2 ? 0 : -100_000, i === 2 ? 1 : 100_000) ===
                undefined
            )
        )
      ) {
        omitted = true;
        continue;
      }
      remainingPoints -= points.length;
      publicElements.push({
        type,
        ...common,
        points,
        color: color(get('color')),
        lineWidth: number(get('lineWidth'), 0.1, 100),
      });
      continue;
    }
    const rawText = get('text');
    const text =
      typeof rawText === 'string' || rawText instanceof Text
        ? rawText.toString()
        : '';
    if (text.length > 4000 || text.length > remainingText) {
      omitted = true;
      continue;
    }
    remainingText -= text.length;
    const typography = {
      text,
      color: color(get('color')),
      fontSize: number(get('fontSize'), 4, 180),
      fontWeight: match(get('fontWeight'), /^(?:[1-9]00|bold|normal)$/),
      fontStyle: match(get('fontStyle'), /^(?:italic|normal)$/),
      fontFamily: match(
        get('fontFamily'),
        /^blocksuite:surface:(?:BebasNeue|Inter|Kalam|Lora|OrelegaOne|Poppins|Satoshi)$/
      ),
    };
    if (type === 'text') {
      publicElements.push({
        type,
        ...common,
        ...typography,
        textAlign: match(get('textAlign'), /^(?:left|center|right)$/),
        hasMaxWidth: get('hasMaxWidth') === true,
      });
    } else {
      const shapeType = match(
        get('shapeType'),
        /^(?:rect|ellipse|diamond|triangle)$/
      );
      if (!shapeType) {
        omitted = true;
        continue;
      }
      publicElements.push({
        type,
        ...common,
        ...typography,
        shapeType,
        filled: get('filled') === true,
        fillColor: color(get('fillColor')),
        strokeColor: color(get('strokeColor')),
        strokeWidth: number(get('strokeWidth'), 0, 100),
        strokeStyle: match(get('strokeStyle'), /^(?:solid|dash|none)$/),
        shapeStyle: match(get('shapeStyle'), /^(?:General|Scribbled)$/),
        radius: number(get('radius'), 0, 1),
        roughness: number(get('roughness'), 0, 6),
      });
    }
  }
  return { elements: publicElements, omitted };
}
