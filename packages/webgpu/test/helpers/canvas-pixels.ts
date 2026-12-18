import { decodePngRgba } from "./png-rgba";

export interface Rgb {
  readonly r: number;
  readonly g: number;
  readonly b: number;
}

export interface CanvasPixelStats {
  readonly width: number;
  readonly height: number;
  readonly background: Rgb;
  readonly backgrounds: readonly Rgb[];
  readonly channelDelta: number;
  readonly pixelCount: number;
  readonly nonBackgroundCount: number;
  readonly nonBackgroundRatio: number;
}

/** Playground `scene.background = 0x070b16`. */
export const SCENE_BACKGROUND: Rgb = { r: 7, g: 11, b: 22 };

/** Playground CSS `canvas { background: #000 }`. */
export const CSS_CANVAS_BACKGROUND: Rgb = { r: 0, g: 0, b: 0 };

export const DEFAULT_CANVAS_BACKGROUNDS: readonly Rgb[] = [SCENE_BACKGROUND, CSS_CANVAS_BACKGROUND];

/** Max per-channel |Δ| still treated as background (antialiased clear color). */
export const BACKGROUND_CHANNEL_DELTA = 16;

/** Contract: BC1 and rg32 canvases must have > 10% non-background pixels. */
export const MIN_NON_BACKGROUND_RATIO = 0.1;

export class BlankCanvasError extends Error {
  readonly stats: CanvasPixelStats;

  constructor(label: string, stats: CanvasPixelStats) {
    super(
      `${label}: non-background ratio ${stats.nonBackgroundRatio.toFixed(6)} is not > ${MIN_NON_BACKGROUND_RATIO} ` +
        `(${stats.width}x${stats.height}, background rgb(${stats.background.r},${stats.background.g},${stats.background.b}), ` +
        `delta=${stats.channelDelta})`,
    );
    this.name = "BlankCanvasError";
    this.stats = stats;
  }
}

function channelDelta(a: Rgb, b: Rgb): number {
  return Math.max(Math.abs(a.r - b.r), Math.abs(a.g - b.g), Math.abs(a.b - b.b));
}

function isBackgroundPixel(pixel: Rgb, backgrounds: readonly Rgb[], threshold: number): boolean {
  for (const background of backgrounds) {
    if (channelDelta(background, pixel) <= threshold) {
      return true;
    }
  }
  return false;
}

export interface MeasureCanvasPixelsOptions {
  readonly backgrounds?: readonly Rgb[];
  readonly channelDelta?: number;
}

export function measureCanvasPixels(png: Uint8Array, options: MeasureCanvasPixelsOptions = {}): CanvasPixelStats {
  const decoded = decodePngRgba(png);
  const backgrounds = options.backgrounds ?? DEFAULT_CANVAS_BACKGROUNDS;
  const threshold = options.channelDelta ?? BACKGROUND_CHANNEL_DELTA;
  const primary = backgrounds[0] ?? SCENE_BACKGROUND;
  let nonBackgroundCount = 0;
  const { rgba, width, height } = decoded;
  const pixelCount = width * height;
  for (let i = 0; i < rgba.byteLength; i += 4) {
    const pixel = { r: rgba[i] ?? 0, g: rgba[i + 1] ?? 0, b: rgba[i + 2] ?? 0 };
    if (!isBackgroundPixel(pixel, backgrounds, threshold)) {
      nonBackgroundCount += 1;
    }
  }
  return {
    width,
    height,
    background: primary,
    backgrounds,
    channelDelta: threshold,
    pixelCount,
    nonBackgroundCount,
    nonBackgroundRatio: pixelCount === 0 ? 0 : nonBackgroundCount / pixelCount,
  };
}

export function assertCanvasNotBlank(
  png: Uint8Array,
  label: string,
  options: MeasureCanvasPixelsOptions = {},
): CanvasPixelStats {
  const stats = measureCanvasPixels(png, options);
  if (stats.nonBackgroundRatio <= MIN_NON_BACKGROUND_RATIO) {
    throw new BlankCanvasError(label, stats);
  }
  return stats;
}
