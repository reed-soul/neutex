import { describe, expect, it } from "vitest";
import {
  decodePngRgba,
  encodePngRgba,
  encodeSolidPng,
  pngCompressedByteVariance,
} from "./helpers/png-rgba";
import {
  BlankCanvasError,
  CSS_CANVAS_BACKGROUND,
  MIN_NON_BACKGROUND_RATIO,
  SCENE_BACKGROUND,
  assertCanvasNotBlank,
  measureCanvasPixels,
} from "./helpers/canvas-pixels";

function fillRgba(
  width: number,
  height: number,
  rgba: readonly [number, number, number, number],
): Uint8Array {
  const pixels = new Uint8Array(width * height * 4);
  for (let i = 0; i < pixels.byteLength; i += 4) {
    pixels[i] = rgba[0];
    pixels[i + 1] = rgba[1];
    pixels[i + 2] = rgba[2];
    pixels[i + 3] = rgba[3];
  }
  return pixels;
}

function paintRect(
  pixels: Uint8Array,
  width: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  rgba: readonly [number, number, number, number],
): void {
  for (let y = y0; y < y1; y += 1) {
    for (let x = x0; x < x1; x += 1) {
      const o = (y * width + x) * 4;
      pixels[o] = rgba[0];
      pixels[o + 1] = rgba[1];
      pixels[o + 2] = rgba[2];
      pixels[o + 3] = rgba[3];
    }
  }
}

describe("PNG RGBA codec", () => {
  it("roundtrips RGB and RGBA through zlib IDAT", () => {
    const width = 5;
    const height = 3;
    const rgba = fillRgba(width, height, [12, 34, 56, 255]);
    rgba[4] = 200;
    rgba[5] = 10;
    rgba[6] = 9;
    for (const colorType of [2, 6] as const) {
      for (const filter of [0, 1, 2, 3, 4] as const) {
        const png = encodePngRgba(width, height, rgba, { colorType, filter });
        const decoded = decodePngRgba(png);
        expect(decoded.width).toBe(width);
        expect(decoded.height).toBe(height);
        expect(decoded.rgba).toEqual(rgba);
      }
    }
  });

  it("shows compressed-byte variance cannot detect a blank canvas", () => {
    const blank = encodeSolidPng(64, 48, [7, 11, 22, 255]);
    expect(pngCompressedByteVariance(blank)).toBeGreaterThan(20);
  });
});

describe("canvas non-background pixel check", () => {
  it("rejects a solid scene-background PNG (empty-canvas counterexample)", () => {
    const png = encodeSolidPng(64, 48, [SCENE_BACKGROUND.r, SCENE_BACKGROUND.g, SCENE_BACKGROUND.b, 255]);
    const stats = measureCanvasPixels(png);
    expect(stats.width).toBe(64);
    expect(stats.height).toBe(48);
    expect(stats.background).toEqual(SCENE_BACKGROUND);
    expect(stats.nonBackgroundRatio).toBeLessThan(MIN_NON_BACKGROUND_RATIO);
    expect(stats.nonBackgroundCount).toBe(0);
    expect(() => assertCanvasNotBlank(png, "solid-scene-background")).toThrow(BlankCanvasError);
  });

  it("rejects a solid CSS-black PNG (uninitialized canvas)", () => {
    const png = encodeSolidPng(32, 32, [CSS_CANVAS_BACKGROUND.r, CSS_CANVAS_BACKGROUND.g, CSS_CANVAS_BACKGROUND.b, 255]);
    const stats = measureCanvasPixels(png);
    expect(stats.nonBackgroundRatio).toBeLessThan(MIN_NON_BACKGROUND_RATIO);
    expect(() => assertCanvasNotBlank(png, "solid-black")).toThrow(BlankCanvasError);
  });

  it("accepts a canvas with a content rectangle above 10%", () => {
    const width = 100;
    const height = 100;
    const pixels = fillRgba(width, height, [SCENE_BACKGROUND.r, SCENE_BACKGROUND.g, SCENE_BACKGROUND.b, 255]);
    paintRect(pixels, width, 20, 20, 80, 80, [220, 40, 80, 255]);
    const png = encodePngRgba(width, height, pixels);
    const stats = assertCanvasNotBlank(png, "content-rect");
    expect(stats.nonBackgroundRatio).toBeGreaterThan(MIN_NON_BACKGROUND_RATIO);
    expect(stats.nonBackgroundCount).toBe(60 * 60);
  });
});
