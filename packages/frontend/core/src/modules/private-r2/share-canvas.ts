import { z } from 'zod';

const point = z.number().finite().min(-100_000).max(100_000);
const dimension = z.number().finite().nonnegative().max(100_000);
const bounds = z.tuple([point, point, dimension, dimension]);
const paint = z
  .string()
  .max(80)
  .regex(
    /^(?:transparent|#[0-9a-f]{3,8}|--affine-[a-z0-9-]+|var\(--affine-[a-z0-9-]+\))$/i
  );
const color = z.union([
  paint,
  z.object({ normal: paint }),
  z.object({ light: paint, dark: paint }),
]);
const common = z.object({
  xywh: z
    .string()
    .max(100)
    .refine(value => {
      try {
        return bounds.safeParse(JSON.parse(value)).success;
      } catch {
        return false;
      }
    }),
  index: z
    .string()
    .regex(/^[a-z0-9]{1,64}$/i)
    .optional(),
  seed: z.number().min(0).max(0x7fffffff).optional(),
  rotate: z.number().min(-360).max(360).optional(),
  color: color.optional(),
});
const styled = common.extend({
  text: z.string().max(4000),
  fontSize: z.number().min(4).max(180).optional(),
  fontWeight: z
    .string()
    .regex(/^(?:[1-9]00|bold|normal)$/)
    .optional(),
  fontStyle: z.enum(['normal', 'italic']).optional(),
  fontFamily: z
    .string()
    .regex(
      /^blocksuite:surface:(?:BebasNeue|Inter|Kalam|Lora|OrelegaOne|Poppins|Satoshi)$/
    )
    .optional(),
});
const publicElement = z.discriminatedUnion('type', [
  styled.extend({
    type: z.literal('shape'),
    shapeType: z.enum(['rect', 'ellipse', 'diamond', 'triangle']),
    filled: z.boolean(),
    fillColor: color.optional(),
    strokeColor: color.optional(),
    strokeWidth: z.number().min(0).max(100).optional(),
    strokeStyle: z.enum(['solid', 'dash', 'none']).optional(),
    shapeStyle: z.enum(['General', 'Scribbled']).optional(),
    radius: z.number().min(0).max(1).optional(),
    roughness: z.number().min(0).max(6).optional(),
  }),
  styled.extend({
    type: z.literal('text'),
    textAlign: z.enum(['left', 'center', 'right']).optional(),
    hasMaxWidth: z.boolean().optional(),
  }),
  common.extend({
    type: z.literal('brush'),
    points: z
      .array(
        z.union([
          z.tuple([point, point]),
          z.tuple([point, point, z.number().min(0).max(1)]),
        ])
      )
      .min(2)
      .max(16_000),
    lineWidth: z.number().min(0.1).max(100).optional(),
  }),
]);

export type PublicCanvasElement = z.infer<typeof publicElement>;

// Strip fields outside the projection even if an older API or invalid payload
// returns them. The native model cannot be fed arbitrary props or references.
export function readPublicCanvas(
  input: unknown
): PublicCanvasElement[] | undefined {
  if (!Array.isArray(input) || !input.length || input.length > 1000) return;
  const visible = [];
  let points = 0,
    chars = 0;
  for (const item of input) {
    const result = publicElement.safeParse(item);
    if (!result.success) continue;
    const element = result.data;
    if (element.type === 'brush') points += element.points.length;
    else chars += element.text.length;
    if (points > 16_000 || chars > 40_000) break;
    visible.push(element);
  }
  return visible.length ? visible : undefined;
}
