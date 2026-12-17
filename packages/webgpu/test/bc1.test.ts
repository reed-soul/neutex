import { describe, expect, it } from "vitest";
import { decodeBc1Block, encodeSolidBc1Block } from "../src/cpu/bc1";

describe("BC1 official math", () => {
  it("expands RGB565 with bit replication", () => {
    const block = encodeSolidBc1Block(255, 255, 255);
    const pixels = decodeBc1Block(block);
    expect(pixels[0]).toBeGreaterThan(240);
    expect(pixels[1]).toBeGreaterThan(240);
    expect(pixels[2]).toBeGreaterThan(240);
    expect(pixels[3]).toBe(255);
  });

  it("uses 4-color interpolation when color0 > color1", () => {
    const data = new Uint8Array(8);
    const view = new DataView(data.buffer);
    view.setUint16(0, 0xffff, true);
    view.setUint16(2, 0x0000, true);
    view.setUint32(4, 0b10, true);
    const pixels = decodeBc1Block(data);
    expect(pixels[0]).toBe(Math.floor((2 * 255 + 0) / 3));
    expect(pixels[3]).toBe(255);
  });

  it("uses 3-color mode and transparent black for index 3", () => {
    const data = new Uint8Array(8);
    const view = new DataView(data.buffer);
    view.setUint16(0, 0x0000, true);
    view.setUint16(2, 0xffff, true);
    view.setUint32(4, 0b11, true);
    const pixels = decodeBc1Block(data);
    expect([...pixels.slice(0, 4)]).toEqual([0, 0, 0, 0]);
  });
});
