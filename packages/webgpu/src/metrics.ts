export interface ChannelError {
  readonly channel: number;
  readonly maxAbsErr: number;
  readonly mae: number;
  readonly psnr: number;
}

export interface CompareReport {
  readonly samples: number;
  readonly outputCount: number;
  readonly maxAbsErr: number;
  readonly mae: number;
  readonly psnr: number;
  readonly channels: readonly ChannelError[];
}

function psnrFromMse(mse: number): number {
  if (mse <= 0) {
    return Infinity;
  }
  return 10 * Math.log10(1 / mse);
}

export function compareChannels(
  actual: ArrayLike<number>,
  reference: ArrayLike<number>,
  outputCount: number,
): CompareReport {
  const pixels = Math.floor(Math.min(actual.length, reference.length) / outputCount);
  const channelMax = new Float64Array(outputCount);
  const channelSum = new Float64Array(outputCount);
  const channelSq = new Float64Array(outputCount);
  let maxAbs = 0;
  let sum = 0;
  let sq = 0;
  const samples = pixels * outputCount;

  for (let p = 0; p < pixels; p += 1) {
    for (let c = 0; c < outputCount; c += 1) {
      const a = actual[p * outputCount + c] ?? 0;
      const b = reference[p * outputCount + c] ?? 0;
      const err = Math.abs(a - b);
      const d = a - b;
      channelMax[c] = Math.max(channelMax[c] ?? 0, err);
      channelSum[c] = (channelSum[c] ?? 0) + err;
      channelSq[c] = (channelSq[c] ?? 0) + d * d;
      maxAbs = Math.max(maxAbs, err);
      sum += err;
      sq += d * d;
    }
  }

  const channels: ChannelError[] = [];
  for (let c = 0; c < outputCount; c += 1) {
    channels.push({
      channel: c,
      maxAbsErr: channelMax[c] ?? 0,
      mae: pixels === 0 ? 0 : (channelSum[c] ?? 0) / pixels,
      psnr: psnrFromMse(pixels === 0 ? 0 : (channelSq[c] ?? 0) / pixels),
    });
  }

  return {
    samples,
    outputCount,
    maxAbsErr: maxAbs,
    mae: samples === 0 ? 0 : sum / samples,
    psnr: psnrFromMse(samples === 0 ? 0 : sq / samples),
    channels,
  };
}

export const MAX_ABS_ERR_LIMIT = 2 / 255;
