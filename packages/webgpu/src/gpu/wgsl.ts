import type { GpuDecodePath, NetworkGpuSpec } from "./spec";

const GELU_P = "0.544790"; // official intel/tsnc 36d994a square-root approximation

function latentConstants(spec: NetworkGpuSpec): string {
  const lines: string[] = [];
  for (let i = 0; i < 4; i += 1) {
    const latent = spec.latents[i];
    const width = latent?.width ?? 1;
    const height = latent?.height ?? 1;
    const mipCount = latent?.mipCount ?? 1;
    lines.push(`const LATENT${i}_WIDTH: u32 = ${width}u;`);
    lines.push(`const LATENT${i}_HEIGHT: u32 = ${height}u;`);
    lines.push(`const LATENT${i}_MIPS: u32 = ${mipCount}u;`);
  }
  return lines.join("\n");
}

function header(spec: NetworkGpuSpec): string {
  return `const ACTIVATION: u32 = ${spec.activation}u;
const LAYER0_IN: u32 = ${spec.layer0In}u;
const LAYER0_OUT: u32 = ${spec.layer0Out}u;
const LAYER1_IN: u32 = ${spec.layer1In}u;
const LAYER1_OUT: u32 = ${spec.layer1Out}u;
const LAYER2_IN: u32 = ${spec.layer2In}u;
const LAYER2_OUT: u32 = ${spec.layer2Out}u;
const OUTPUT_COUNT: u32 = ${spec.outputCount}u;
${latentConstants(spec)}
`;
}

function activationBody(activation: number): string {
  if (activation === 0) {
    return "return max(x, 0.0);";
  }
  if (activation === 1) {
    return "return x / (1.0 + exp(-x));";
  }
  return `return 0.5 * x * (1.0 + x / sqrt(${GELU_P} + x * x));`;
}

function tslInnerConsts(spec: NetworkGpuSpec): string {
  const lines: string[] = [
    `  const LAYER0_IN: u32 = ${spec.layer0In}u;`,
    `  const LAYER0_OUT: u32 = ${spec.layer0Out}u;`,
    `  const LAYER1_IN: u32 = ${spec.layer1In}u;`,
    `  const LAYER1_OUT: u32 = ${spec.layer1Out}u;`,
    `  const LAYER2_IN: u32 = ${spec.layer2In}u;`,
    `  const LAYER2_OUT: u32 = ${spec.layer2Out}u;`,
    `  const OUTPUT_COUNT: u32 = ${spec.outputCount}u;`,
  ];
  for (let i = 0; i < 4; i += 1) {
    const latent = spec.latents[i];
    lines.push(`  const LATENT${i}_WIDTH: u32 = ${latent?.width ?? 1}u;`);
    lines.push(`  const LATENT${i}_HEIGHT: u32 = ${latent?.height ?? 1}u;`);
    lines.push(`  const LATENT${i}_MIPS: u32 = ${latent?.mipCount ?? 1}u;`);
  }
  return lines.join("\n");
}

function bc1BilinearHelpers(): string {
  return `
fn neutexBc1Texel(tex: texture_2d<f32>, samp: sampler, x: i32, y: i32, mip: f32, width: i32, height: i32) -> vec3<f32> {
  let px = clamp(x, 0, width - 1);
  let py = clamp(y, 0, height - 1);
  let uvTexel = (vec2f(f32(px), f32(py)) + vec2f(0.5)) / vec2f(f32(width), f32(height));
  return textureSampleLevel(tex, samp, uvTexel, mip).xyz;
}

fn neutexSampleBc1(tex: texture_2d<f32>, samp: sampler, uvCoord: vec2<f32>, mipLevel: f32, dimX: u32, dimY: u32, mipCount: u32) -> vec3<f32> {
  let layer = u32(clamp(mipLevel, 0.0, f32(mipCount - 1u)));
  let width = max(1, i32(dimX >> layer));
  let height = max(1, i32(dimY >> layer));
  let coord = uvCoord * vec2f(f32(width), f32(height)) - vec2f(0.5);
  let i0 = vec2i(floor(coord));
  let t = fract(coord);
  let s00 = neutexBc1Texel(tex, samp, i0.x, i0.y, f32(layer), width, height);
  let s10 = neutexBc1Texel(tex, samp, i0.x + 1, i0.y, f32(layer), width, height);
  let s01 = neutexBc1Texel(tex, samp, i0.x, i0.y + 1, f32(layer), width, height);
  let s11 = neutexBc1Texel(tex, samp, i0.x + 1, i0.y + 1, f32(layer), width, height);
  return mix(mix(s00, s10, t.x), mix(s01, s11, t.x), t.y);
}
`;
}

function sharedHelpers(includeSoftBc1: boolean, activation = -1, includeBc1Bilinear = false): string {
  const activateFn =
    activation >= 0
      ? `fn neutexActivate(x: f32) -> f32 {
  ${activationBody(activation)}
}`
      : `fn neutexActivate(x: f32) -> f32 {
  if (ACTIVATION == 0u) {
    return max(x, 0.0);
  }
  if (ACTIVATION == 1u) {
    return x / (1.0 + exp(-x));
  }
  return 0.5 * x * (1.0 + x / sqrt(${GELU_P} + x * x));
}`;
  const activate = `
${activateFn}

fn neutexPackMat(values: array<f32, 12>) -> mat3x4<f32> {
  return mat3x4<f32>(
    vec4f(values[0], values[1], values[2], values[3]),
    vec4f(values[4], values[5], values[6], values[7]),
    vec4f(values[8], values[9], values[10], values[11]),
  );
}
`;
  if (!includeSoftBc1) {
    return includeBc1Bilinear ? `${activate}${bc1BilinearHelpers()}` : activate;
  }
  return `${activate}
fn neutexExpand5(v: u32) -> u32 { return (v << 3u) | (v >> 2u); }
fn neutexExpand6(v: u32) -> u32 { return (v << 2u) | (v >> 4u); }

fn neutexDecodeBc1Rg(packed: vec2<u32>, lx: u32, ly: u32) -> vec4<f32> {
  let color0 = packed.x & 0xffffu;
  let color1 = packed.x >> 16u;
  let indices = packed.y;
  let r0 = neutexExpand5((color0 >> 11u) & 31u);
  let g0 = neutexExpand6((color0 >> 5u) & 63u);
  let b0 = neutexExpand5(color0 & 31u);
  let r1 = neutexExpand5((color1 >> 11u) & 31u);
  let g1 = neutexExpand6((color1 >> 5u) & 63u);
  let b1 = neutexExpand5(color1 & 31u);
  var pr: u32;
  var pg: u32;
  var pb: u32;
  var pa: u32 = 255u;
  let code = (indices >> ((ly * 4u + lx) * 2u)) & 3u;
  if (code == 0u) {
    pr = r0; pg = g0; pb = b0;
  } else if (code == 1u) {
    pr = r1; pg = g1; pb = b1;
  } else if (color0 > color1) {
    if (code == 2u) {
      pr = (2u * r0 + r1) / 3u;
      pg = (2u * g0 + g1) / 3u;
      pb = (2u * b0 + b1) / 3u;
    } else {
      pr = (r0 + 2u * r1) / 3u;
      pg = (g0 + 2u * g1) / 3u;
      pb = (b0 + 2u * b1) / 3u;
    }
  } else if (code == 2u) {
    pr = (r0 + r1) >> 1u;
    pg = (g0 + g1) >> 1u;
    pb = (b0 + b1) >> 1u;
  } else {
    pr = 0u; pg = 0u; pb = 0u; pa = 0u;
  }
  return vec4f(f32(pr), f32(pg), f32(pb), f32(pa)) / 255.0;
}

fn neutexSoftTexel(tex: texture_2d_array<u32>, x: i32, y: i32, layer: i32, width: i32, height: i32) -> vec3<f32> {
  let px = clamp(x, 0, width - 1);
  let py = clamp(y, 0, height - 1);
  let packed = textureLoad(tex, vec2i(px >> 2, py >> 2), layer, 0).xy;
  return neutexDecodeBc1Rg(packed, u32(px & 3), u32(py & 3)).xyz;
}

fn neutexSampleSoft(tex: texture_2d_array<u32>, uvCoord: vec2<f32>, mipLevel: f32, dimX: u32, dimY: u32, mipCount: u32) -> vec3<f32> {
  let layer = i32(clamp(mipLevel, 0.0, f32(mipCount - 1u)));
  let width = max(1, i32(dimX) >> u32(layer));
  let height = max(1, i32(dimY) >> u32(layer));
  let coord = uvCoord * vec2f(f32(width), f32(height)) - vec2f(0.5);
  let i0 = vec2i(floor(coord));
  let t = fract(coord);
  let s00 = neutexSoftTexel(tex, i0.x, i0.y, layer, width, height);
  let s10 = neutexSoftTexel(tex, i0.x + 1, i0.y, layer, width, height);
  let s01 = neutexSoftTexel(tex, i0.x, i0.y + 1, layer, width, height);
  let s11 = neutexSoftTexel(tex, i0.x + 1, i0.y + 1, layer, width, height);
  return mix(mix(s00, s10, t.x), mix(s01, s11, t.x), t.y);
}
${includeBc1Bilinear ? bc1BilinearHelpers() : ""}`;
}

function mlpInline(declareVars = true): string {
  const decls = declareVars
    ? `
  var hidden0: array<f32, 64>;
  var hidden1: array<f32, 64>;
  var outputValues: array<f32, 12>;`
    : "";
  return `${decls}
  for (var r = 0u; r < LAYER0_OUT; r++) {
    var acc = textureLoad(bias0Tex, vec2i(i32(r), 0), 0).x;
    for (var c = 0u; c < LAYER0_IN; c++) {
      let weight = textureLoad(weight0Tex, vec2i(i32(r), i32(c)), 0).x;
      acc = acc + weight * inputValues[c];
    }
    hidden0[r] = neutexActivate(acc);
  }
  for (var r = 0u; r < LAYER1_OUT; r++) {
    var acc = textureLoad(bias1Tex, vec2i(i32(r), 0), 0).x;
    for (var c = 0u; c < LAYER1_IN; c++) {
      let weight = textureLoad(weight1Tex, vec2i(i32(r), i32(c)), 0).x;
      acc = acc + weight * hidden0[c];
    }
    hidden1[r] = neutexActivate(acc);
  }
  for (var r = 0u; r < LAYER2_OUT; r++) {
    var acc = textureLoad(bias2Tex, vec2i(i32(r), 0), 0).x;
    for (var c = 0u; c < LAYER2_IN; c++) {
      let weight = textureLoad(weight2Tex, vec2i(i32(r), i32(c)), 0).x;
      acc = acc + weight * hidden1[c];
    }
    outputValues[r] = clamp(acc, 0.0, 1.0);
  }
`;
}

function tslSampleBody(spec: NetworkGpuSpec): string {
  if (spec.path === "bc1") {
    return `  let s0 = textureSampleLevel(latent0, latentSampler, uvCoord, mipLevel).xyz;
  let s1 = textureSampleLevel(latent1, latentSampler, uvCoord, mipLevel).xyz;
  let s2 = textureSampleLevel(latent2, latentSampler, uvCoord, mipLevel).xyz;
  let s3 = textureSampleLevel(latent3, latentSampler, uvCoord, mipLevel).xyz;`;
  }
  return `  let s0 = neutexSampleSoft(latent0, uvCoord, mipLevel, LATENT0_WIDTH, LATENT0_HEIGHT, LATENT0_MIPS);
  let s1 = neutexSampleSoft(latent1, uvCoord, mipLevel, LATENT1_WIDTH, LATENT1_HEIGHT, LATENT1_MIPS);
  let s2 = neutexSampleSoft(latent2, uvCoord, mipLevel, LATENT2_WIDTH, LATENT2_HEIGHT, LATENT2_MIPS);
  let s3 = neutexSampleSoft(latent3, uvCoord, mipLevel, LATENT3_WIDTH, LATENT3_HEIGHT, LATENT3_MIPS);`;
}

function tslSignature(spec: NetworkGpuSpec): string {
  if (spec.path === "bc1") {
    return `fn neutexInferOnce(
  uvCoord: vec2<f32>,
  mipLevel: f32,
  latent0: texture_2d<f32>,
  latent1: texture_2d<f32>,
  latent2: texture_2d<f32>,
  latent3: texture_2d<f32>,
  latentSampler: sampler,
  weight0Tex: texture_2d<f32>,
  bias0Tex: texture_2d<f32>,
  weight1Tex: texture_2d<f32>,
  bias1Tex: texture_2d<f32>,
  weight2Tex: texture_2d<f32>,
  bias2Tex: texture_2d<f32>,
) -> mat3x4<f32>`;
  }
  return `fn neutexInferOnce(
  uvCoord: vec2<f32>,
  mipLevel: f32,
  latent0: texture_2d_array<u32>,
  latent1: texture_2d_array<u32>,
  latent2: texture_2d_array<u32>,
  latent3: texture_2d_array<u32>,
  weight0Tex: texture_2d<f32>,
  bias0Tex: texture_2d<f32>,
  weight1Tex: texture_2d<f32>,
  bias1Tex: texture_2d<f32>,
  weight2Tex: texture_2d<f32>,
  bias2Tex: texture_2d<f32>,
) -> mat3x4<f32>`;
}

/**
 * Three.js `wgslFn` parses only from the first `fn`. Module-scope consts before that
 * signature make the parser fail, so TSL sources start with `neutexInferOnce`.
 */
export function generateTslWgsl(spec: NetworkGpuSpec): string {
  return `${tslSignature(spec)} {
${tslInnerConsts(spec)}
${tslSampleBody(spec)}
  var inputValues: array<f32, 12>;
  inputValues[0] = s0.x; inputValues[1] = s0.y; inputValues[2] = s0.z;
  inputValues[3] = s1.x; inputValues[4] = s1.y; inputValues[5] = s1.z;
  inputValues[6] = s2.x; inputValues[7] = s2.y; inputValues[8] = s2.z;
  inputValues[9] = s3.x; inputValues[10] = s3.y; inputValues[11] = s3.z;
${mlpInline()}
  return neutexPackMat(outputValues);
}
${sharedHelpers(spec.path === "rg32uint", spec.activation)}
`;
}

/** Single-pass |BC1 − rg32uint| albedo heatmap. One MLP weight set, both latent paths. */
export function generateHeatmapWgsl(spec: NetworkGpuSpec): string {
  return `fn neutexHeatmap(
  uvCoord: vec2<f32>,
  mipLevel: f32,
  latent0: texture_2d<f32>,
  latent1: texture_2d<f32>,
  latent2: texture_2d<f32>,
  latent3: texture_2d<f32>,
  latentSampler: sampler,
  soft0: texture_2d_array<u32>,
  soft1: texture_2d_array<u32>,
  soft2: texture_2d_array<u32>,
  soft3: texture_2d_array<u32>,
  weight0Tex: texture_2d<f32>,
  bias0Tex: texture_2d<f32>,
  weight1Tex: texture_2d<f32>,
  bias1Tex: texture_2d<f32>,
  weight2Tex: texture_2d<f32>,
  bias2Tex: texture_2d<f32>,
) -> vec3<f32> {
${tslInnerConsts(spec)}
  let hs0 = textureSampleLevel(latent0, latentSampler, uvCoord, mipLevel).xyz;
  let hs1 = textureSampleLevel(latent1, latentSampler, uvCoord, mipLevel).xyz;
  let hs2 = textureSampleLevel(latent2, latentSampler, uvCoord, mipLevel).xyz;
  let hs3 = textureSampleLevel(latent3, latentSampler, uvCoord, mipLevel).xyz;
  var inputValues: array<f32, 12>;
  inputValues[0] = hs0.x; inputValues[1] = hs0.y; inputValues[2] = hs0.z;
  inputValues[3] = hs1.x; inputValues[4] = hs1.y; inputValues[5] = hs1.z;
  inputValues[6] = hs2.x; inputValues[7] = hs2.y; inputValues[8] = hs2.z;
  inputValues[9] = hs3.x; inputValues[10] = hs3.y; inputValues[11] = hs3.z;
${mlpInline()}
  let hw = vec3f(outputValues[0], outputValues[1], outputValues[2]);
  let ss0 = neutexSampleSoft(soft0, uvCoord, mipLevel, LATENT0_WIDTH, LATENT0_HEIGHT, LATENT0_MIPS);
  let ss1 = neutexSampleSoft(soft1, uvCoord, mipLevel, LATENT1_WIDTH, LATENT1_HEIGHT, LATENT1_MIPS);
  let ss2 = neutexSampleSoft(soft2, uvCoord, mipLevel, LATENT2_WIDTH, LATENT2_HEIGHT, LATENT2_MIPS);
  let ss3 = neutexSampleSoft(soft3, uvCoord, mipLevel, LATENT3_WIDTH, LATENT3_HEIGHT, LATENT3_MIPS);
  inputValues[0] = ss0.x; inputValues[1] = ss0.y; inputValues[2] = ss0.z;
  inputValues[3] = ss1.x; inputValues[4] = ss1.y; inputValues[5] = ss1.z;
  inputValues[6] = ss2.x; inputValues[7] = ss2.y; inputValues[8] = ss2.z;
  inputValues[9] = ss3.x; inputValues[10] = ss3.y; inputValues[11] = ss3.z;
${mlpInline(false)}
  let sw = vec3f(outputValues[0], outputValues[1], outputValues[2]);
  return abs(hw - sw) * 16.0;
}
${sharedHelpers(true, spec.activation)}
`;
}

function bc1SampleBody(): string {
  return `
  let s0 = neutexSampleBc1(latent0, latentSampler, uvCoord, mipLevel, LATENT0_WIDTH, LATENT0_HEIGHT, LATENT0_MIPS);
  let s1 = neutexSampleBc1(latent1, latentSampler, uvCoord, mipLevel, LATENT1_WIDTH, LATENT1_HEIGHT, LATENT1_MIPS);
  let s2 = neutexSampleBc1(latent2, latentSampler, uvCoord, mipLevel, LATENT2_WIDTH, LATENT2_HEIGHT, LATENT2_MIPS);
  let s3 = neutexSampleBc1(latent3, latentSampler, uvCoord, mipLevel, LATENT3_WIDTH, LATENT3_HEIGHT, LATENT3_MIPS);
`;
}

export function generateComputeWgsl(spec: NetworkGpuSpec): string {
  const sampleBody =
    spec.path === "bc1"
      ? bc1SampleBody()
      : `
  let s0 = neutexSampleSoft(latent0, uvCoord, mipLevel, LATENT0_WIDTH, LATENT0_HEIGHT, LATENT0_MIPS);
  let s1 = neutexSampleSoft(latent1, uvCoord, mipLevel, LATENT1_WIDTH, LATENT1_HEIGHT, LATENT1_MIPS);
  let s2 = neutexSampleSoft(latent2, uvCoord, mipLevel, LATENT2_WIDTH, LATENT2_HEIGHT, LATENT2_MIPS);
  let s3 = neutexSampleSoft(latent3, uvCoord, mipLevel, LATENT3_WIDTH, LATENT3_HEIGHT, LATENT3_MIPS);
`;

  const latentBindings =
    spec.path === "bc1"
      ? `
@group(0) @binding(0) var latent0: texture_2d<f32>;
@group(0) @binding(1) var latent1: texture_2d<f32>;
@group(0) @binding(2) var latent2: texture_2d<f32>;
@group(0) @binding(3) var latent3: texture_2d<f32>;
@group(0) @binding(4) var latentSampler: sampler;
`
      : `
@group(0) @binding(0) var latent0: texture_2d_array<u32>;
@group(0) @binding(1) var latent1: texture_2d_array<u32>;
@group(0) @binding(2) var latent2: texture_2d_array<u32>;
@group(0) @binding(3) var latent3: texture_2d_array<u32>;
`;

  const fragmentGrid =
    spec.path === "bc1"
      ? `
struct NeutexFsOut {
  @location(0) c0: vec4f,
  @location(1) c1: vec4f,
  @location(2) c2: vec4f,
};

@vertex
fn neutexDecodeGridVs(@builtin(vertex_index) vi: u32) -> @builtin(position) vec4f {
  var pos = array<vec2f, 3>(vec2f(-1.0, -1.0), vec2f(3.0, -1.0), vec2f(-1.0, 3.0));
  return vec4f(pos[vi], 0.0, 1.0);
}

@fragment
fn neutexDecodeGridFs(@builtin(position) pos: vec4f) -> NeutexFsOut {
  let gid = vec2u(u32(pos.x), u32(pos.y));
  var fsOut: NeutexFsOut;
  fsOut.c0 = vec4f(0.0);
  fsOut.c1 = vec4f(0.0);
  fsOut.c2 = vec4f(0.0);
  if (gid.x >= job.gridX || gid.y >= job.gridY) {
    return fsOut;
  }
  let uvCoord = (vec2f(f32(gid.x), f32(gid.y)) + vec2f(0.5)) / vec2f(f32(job.gridX), f32(job.gridY));
  let mipLevel = job.mipLevel;
${bc1SampleBody()}
  var inputValues: array<f32, 12>;
  inputValues[0] = s0.x; inputValues[1] = s0.y; inputValues[2] = s0.z;
  inputValues[3] = s1.x; inputValues[4] = s1.y; inputValues[5] = s1.z;
  inputValues[6] = s2.x; inputValues[7] = s2.y; inputValues[8] = s2.z;
  inputValues[9] = s3.x; inputValues[10] = s3.y; inputValues[11] = s3.z;
${mlpInline()}
  fsOut.c0 = vec4f(outputValues[0], outputValues[1], outputValues[2], outputValues[3]);
  fsOut.c1 = vec4f(outputValues[4], outputValues[5], outputValues[6], outputValues[7]);
  fsOut.c2 = vec4f(outputValues[8], outputValues[9], outputValues[10], outputValues[11]);
  return fsOut;
}
`
      : "";

  return `${header(spec)}
${sharedHelpers(spec.path === "rg32uint", -1, spec.path === "bc1")}

${latentBindings}
@group(0) @binding(5) var weight0Tex: texture_2d<f32>;
@group(0) @binding(6) var bias0Tex: texture_2d<f32>;
@group(0) @binding(7) var weight1Tex: texture_2d<f32>;
@group(0) @binding(8) var bias1Tex: texture_2d<f32>;
@group(0) @binding(9) var weight2Tex: texture_2d<f32>;
@group(0) @binding(10) var bias2Tex: texture_2d<f32>;
@group(0) @binding(11) var<storage, read_write> outBuf: array<f32>;

struct Job {
  gridX: u32,
  gridY: u32,
  mipLevel: f32,
  pad0: f32,
};
@group(0) @binding(12) var<uniform> job: Job;

@compute @workgroup_size(8, 8)
fn neutexDecodeGrid(@builtin(global_invocation_id) gid: vec3u) {
  if (gid.x >= job.gridX || gid.y >= job.gridY) {
    return;
  }
  let uvCoord = (vec2f(f32(gid.x), f32(gid.y)) + vec2f(0.5)) / vec2f(f32(job.gridX), f32(job.gridY));
  let mipLevel = job.mipLevel;
${sampleBody}
  var inputValues: array<f32, 12>;
  inputValues[0] = s0.x; inputValues[1] = s0.y; inputValues[2] = s0.z;
  inputValues[3] = s1.x; inputValues[4] = s1.y; inputValues[5] = s1.z;
  inputValues[6] = s2.x; inputValues[7] = s2.y; inputValues[8] = s2.z;
  inputValues[9] = s3.x; inputValues[10] = s3.y; inputValues[11] = s3.z;
${mlpInline()}
  let base = (gid.y * job.gridX + gid.x) * OUTPUT_COUNT;
  for (var c = 0u; c < OUTPUT_COUNT; c++) {
    outBuf[base + c] = outputValues[c];
  }
}
${fragmentGrid}`;
}

export function generateDecodeWgsl(spec: NetworkGpuSpec, kind: "tsl" | "compute" = "tsl"): string {
  return kind === "compute" ? generateComputeWgsl(spec) : generateTslWgsl(spec);
}

export function decodeFunctionName(): "neutexInferOnce" {
  return "neutexInferOnce";
}

export function expectedPath(path: GpuDecodePath): GpuDecodePath {
  return path;
}
