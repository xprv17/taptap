import { colors } from '../theme/colors';

export const SHAPES = ['❤️', '⭐', '✨', '🌙', '🌸'] as const;
export type Shape = (typeof SHAPES)[number];

/** Human-readable name for each shape (used for verbal identification). */
export const SHAPE_NAMES: Record<Shape, string> = {
  '❤️': 'heart',
  '⭐': 'star',
  '✨': 'sparkle',
  '🌙': 'moon',
  '🌸': 'flower',
};

/** Background / accent color for each shape, sourced from the theme. */
export const SHAPE_COLORS: Record<Shape, string> = {
  '❤️': colors.shapeHeart,
  '⭐': colors.shapeStar,
  '✨': colors.shapeSparkle,
  '🌙': colors.shapeMoon,
  '🌸': colors.shapeFlower,
};

/** Returns a uniformly random shape. */
export function pickShape(): Shape {
  return SHAPES[Math.floor(Math.random() * SHAPES.length)];
}
