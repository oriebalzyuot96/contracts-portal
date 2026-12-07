import { OcrTensor } from '../models/ocr-tensor.model';
import { floatTensor } from '../utils/ocr-tensor.util';
import { OcrSimdKernel } from './ocr-simd-kernel';
import type { OcrConvOptions } from '../models/ocr-conv-options.model';
import type { Geometry } from '../models/geometry.model';
import { CHUNK_FLOATS } from '../constants/ocr-ops-conv.constants';

function fillBias(out: Float32Array, bias: Float32Array | null, channels: number, plane: number, batch: number): void {
  if (!bias) {
    return;
  }
  for (let n = 0; n < batch; n++) {
    for (let c = 0; c < channels; c++) {
      const start = (n * channels + c) * plane;
      out.fill(bias[c], start, start + plane);
    }
  }
}

/** 1x1 stride-1 convolution: each output plane is a weighted sum of input planes, four at a time. */
function pointwise(
  x: Float32Array,
  w: Float32Array,
  out: Float32Array,
  batch: number,
  inChannels: number,
  outChannels: number,
  plane: number
): void {
  for (let n = 0; n < batch; n++) {
    const xBase = n * inChannels * plane;
    for (let oc = 0; oc < outChannels; oc++) {
      const o = (n * outChannels + oc) * plane;
      const wBase = oc * inChannels;
      let ic = 0;
      for (; ic + 4 <= inChannels; ic += 4) {
        const w0 = w[wBase + ic];
        const w1 = w[wBase + ic + 1];
        const w2 = w[wBase + ic + 2];
        const w3 = w[wBase + ic + 3];
        const a = xBase + ic * plane;
        const b = a + plane;
        const c = b + plane;
        const d = c + plane;
        for (let i = 0; i < plane; i++) {
          out[o + i] += w0 * x[a + i] + w1 * x[b + i] + w2 * x[c + i] + w3 * x[d + i];
        }
      }
      for (; ic < inChannels; ic++) {
        const w0 = w[wBase + ic];
        const a = xBase + ic * plane;
        for (let i = 0; i < plane; i++) {
          out[o + i] += w0 * x[a + i];
        }
      }
    }
  }
}

/** Adds weight * shifted input plane into one output plane for a single kernel tap. */
function accumulateTap(
  x: Float32Array,
  xPlane: number,
  out: Float32Array,
  oPlane: number,
  weight: number,
  ky: number,
  kx: number,
  g: Geometry
): void {
  if (weight === 0) {
    return;
  }
  const offsetY = ky * g.dilationH - g.padTop;
  const offsetX = kx * g.dilationW - g.padLeft;
  const firstOx = offsetX < 0 ? Math.ceil(-offsetX / g.strideW) : 0;
  const lastOx = Math.min(g.outW - 1, Math.floor((g.inW - 1 - offsetX) / g.strideW));
  if (lastOx < firstOx) {
    return;
  }
  const stride = g.strideW;
  for (let oy = 0; oy < g.outH; oy++) {
    const iy = oy * g.strideH + offsetY;
    if (iy < 0 || iy >= g.inH) {
      continue;
    }
    let xi = xPlane + iy * g.inW + firstOx * stride + offsetX;
    const oEnd = oPlane + oy * g.outW + lastOx;
    if (stride === 1) {
      for (let o = oPlane + oy * g.outW + firstOx; o <= oEnd; o++) {
        out[o] += weight * x[xi++];
      }
    } else {
      for (let o = oPlane + oy * g.outW + firstOx; o <= oEnd; o++) {
        out[o] += weight * x[xi];
        xi += stride;
      }
    }
  }
}

export function conv2d(x: OcrTensor, w: OcrTensor, bias: OcrTensor | null, options: OcrConvOptions): OcrTensor {
  const [batch, inChannels, inH, inW] = x.dims;
  const [outChannels, groupChannels, kH, kW] = w.dims;
  const [strideH, strideW] = options.strides;
  const [padTop, padLeft, padBottom, padRight] = options.pads;
  const [dilationH, dilationW] = options.dilations;
  const outH = Math.floor((inH + padTop + padBottom - dilationH * (kH - 1) - 1) / strideH) + 1;
  const outW = Math.floor((inW + padLeft + padRight - dilationW * (kW - 1) - 1) / strideW) + 1;
  const result = floatTensor([batch, outChannels, outH, outW]);
  const out = result.data as Float32Array;
  const xData = x.data as Float32Array;
  const wData = w.data as Float32Array;
  const outPlane = outH * outW;
  const inPlane = inH * inW;
  fillBias(out, bias ? (bias.data as Float32Array) : null, outChannels, outPlane, batch);

  const isPointwise =
    kH === 1 && kW === 1 && strideH === 1 && strideW === 1 && padTop === 0 && padLeft === 0 && options.group === 1;
  if (isPointwise) {
    pointwise(xData, wData, out, batch, inChannels, outChannels, inPlane);
    return result;
  }

  const g: Geometry = { inH, inW, outH, outW, kH, kW, strideH, strideW, padTop, padLeft, dilationH, dilationW };
  const outPerGroup = outChannels / options.group;
  const kernel = kH * kW;
  for (let n = 0; n < batch; n++) {
    for (let oc = 0; oc < outChannels; oc++) {
      const group = Math.floor(oc / outPerGroup);
      const oPlane = (n * outChannels + oc) * outPlane;
      for (let gc = 0; gc < groupChannels; gc++) {
        const ic = group * groupChannels + gc;
        const xPlane = (n * inChannels + ic) * inPlane;
        const wBase = (oc * groupChannels + gc) * kernel;
        for (let ky = 0; ky < kH; ky++) {
          for (let kx = 0; kx < kW; kx++) {
            accumulateTap(xData, xPlane, out, oPlane, wData[wBase + ky * kW + kx], ky, kx, g);
          }
        }
      }
    }
  }
  return result;
}

export function convTranspose2d(
  x: OcrTensor,
  w: OcrTensor,
  bias: OcrTensor | null,
  options: OcrConvOptions
): OcrTensor {
  const [batch, inChannels, inH, inW] = x.dims;
  const [, outPerGroup, kH, kW] = w.dims;
  const [strideH, strideW] = options.strides;
  const [padTop, padLeft, padBottom, padRight] = options.pads;
  const outChannels = outPerGroup * options.group;
  const outH = (inH - 1) * strideH + kH - padTop - padBottom;
  const outW = (inW - 1) * strideW + kW - padLeft - padRight;
  const result = floatTensor([batch, outChannels, outH, outW]);
  const out = result.data as Float32Array;
  const xData = x.data as Float32Array;
  const wData = w.data as Float32Array;
  const outPlane = outH * outW;
  const inPlane = inH * inW;
  const inPerGroup = inChannels / options.group;
  fillBias(out, bias ? (bias.data as Float32Array) : null, outChannels, outPlane, batch);
  for (let n = 0; n < batch; n++) {
    for (let ic = 0; ic < inChannels; ic++) {
      const group = Math.floor(ic / inPerGroup);
      const xPlane = (n * inChannels + ic) * inPlane;
      for (let oc = 0; oc < outPerGroup; oc++) {
        const oPlane = (n * outChannels + group * outPerGroup + oc) * outPlane;
        const wBase = (ic * outPerGroup + oc) * kH * kW;
        for (let ky = 0; ky < kH; ky++) {
          for (let kx = 0; kx < kW; kx++) {
            const weight = wData[wBase + ky * kW + kx];
            for (let iy = 0; iy < inH; iy++) {
              const oy = iy * strideH + ky - padTop;
              if (oy < 0 || oy >= outH) {
                continue;
              }
              const xRow = xPlane + iy * inW;
              const oRow = oPlane + oy * outW + kx - padLeft;
              for (let ix = 0; ix < inW; ix++) {
                const ox = ix * strideW + kx - padLeft;
                if (ox >= 0 && ox < outW) {
                  out[oRow + ix * strideW] += weight * xData[xRow + ix];
                }
              }
            }
          }
        }
      }
    }
  }
  return result;
}

export function averagePool2d(
  x: OcrTensor,
  kernel: number[],
  strides: number[],
  pads: number[],
  countIncludePad: boolean
): OcrTensor {
  const [batch, channels, inH, inW] = x.dims;
  const [kH, kW] = kernel;
  const [strideH, strideW] = strides;
  const [padTop, padLeft, padBottom, padRight] = pads;
  const outH = Math.floor((inH + padTop + padBottom - kH) / strideH) + 1;
  const outW = Math.floor((inW + padLeft + padRight - kW) / strideW) + 1;
  const result = floatTensor([batch, channels, outH, outW]);
  const out = result.data as Float32Array;
  const xData = x.data as Float32Array;
  for (let plane = 0; plane < batch * channels; plane++) {
    const xBase = plane * inH * inW;
    const oBase = plane * outH * outW;
    for (let oy = 0; oy < outH; oy++) {
      const y0 = Math.max(0, oy * strideH - padTop);
      const y1 = Math.min(inH, oy * strideH - padTop + kH);
      for (let ox = 0; ox < outW; ox++) {
        const x0 = Math.max(0, ox * strideW - padLeft);
        const x1 = Math.min(inW, ox * strideW - padLeft + kW);
        let sum = 0;
        for (let iy = y0; iy < y1; iy++) {
          for (let ix = x0; ix < x1; ix++) {
            sum += xData[xBase + iy * inW + ix];
          }
        }
        const count = countIncludePad ? kH * kW : (y1 - y0) * (x1 - x0);
        out[oBase + oy * outW + ox] = count > 0 ? sum / count : 0;
      }
    }
  }
  return result;
}

export function globalAveragePool(x: OcrTensor): OcrTensor {
  const [batch, channels] = x.dims;
  const plane = x.data.length / (batch * channels);
  const result = floatTensor([batch, channels, 1, 1]);
  for (let i = 0; i < batch * channels; i++) {
    let sum = 0;
    const start = i * plane;
    for (let j = 0; j < plane; j++) {
      sum += x.data[start + j];
    }
    result.data[i] = sum / plane;
  }
  return result;
}

export function resizeNearest(x: OcrTensor, outH: number, outW: number): OcrTensor {
  const [batch, channels, inH, inW] = x.dims;
  const result = floatTensor([batch, channels, outH, outW]);
  const out = result.data as Float32Array;
  const xData = x.data as Float32Array;
  const scaleY = inH / outH;
  const scaleX = inW / outW;
  const columns = new Int32Array(outW);
  for (let ox = 0; ox < outW; ox++) {
    columns[ox] = Math.min(inW - 1, Math.floor(ox * scaleX));
  }
  for (let plane = 0; plane < batch * channels; plane++) {
    const xBase = plane * inH * inW;
    const oBase = plane * outH * outW;
    for (let oy = 0; oy < outH; oy++) {
      const row = xBase + Math.min(inH - 1, Math.floor(oy * scaleY)) * inW;
      const oRow = oBase + oy * outW;
      for (let ox = 0; ox < outW; ox++) {
        out[oRow + ox] = xData[row + columns[ox]];
      }
    }
  }
  return result;
}

/**
 * Convolution through the SIMD routine: input patches are laid out as rows (one row per output
 * position), in bounded chunks so the patch matrix never exceeds about one megabyte.
 */
export function conv2dSimd(
  x: OcrTensor,
  w: OcrTensor,
  bias: OcrTensor | null,
  options: OcrConvOptions,
  kernel: OcrSimdKernel
): OcrTensor {
  const [batch, inChannels, inH, inW] = x.dims;
  const [outChannels, , kH, kW] = w.dims;
  const [strideH, strideW] = options.strides;
  const [padTop, padLeft, padBottom, padRight] = options.pads;
  const [dilationH, dilationW] = options.dilations;
  const outH = Math.floor((inH + padTop + padBottom - dilationH * (kH - 1) - 1) / strideH) + 1;
  const outW = Math.floor((inW + padLeft + padRight - dilationW * (kW - 1) - 1) / strideW) + 1;
  const result = floatTensor([batch, outChannels, outH, outW]);
  const out = result.data as Float32Array;
  const xData = x.data as Float32Array;
  const patch = inChannels * kH * kW;
  const weights = kernel.packRows(w.data, w.data, outChannels, patch);
  const width = weights.width;
  const outPlane = outH * outW;
  const inPlane = inH * inW;
  const chunkRows = Math.max(1, Math.floor(CHUNK_FLOATS / width));
  const aPointer = kernel.scratch(chunkRows * (width + weights.rows));
  const cPointer = aPointer + chunkRows * width * 4;
  const aBase = aPointer >> 2;
  const cBase = cPointer >> 2;
  const biasData = bias ? bias.data : null;

  for (let n = 0; n < batch; n++) {
    for (let first = 0; first < outPlane; first += chunkRows) {
      const rows = Math.min(chunkRows, outPlane - first);
      const floats = kernel.floats;
      floats.fill(0, aBase, aBase + rows * width);
      floats.fill(0, cBase, cBase + rows * weights.rows);
      let column = 0;
      for (let ic = 0; ic < inChannels; ic++) {
        const xPlane = (n * inChannels + ic) * inPlane;
        for (let ky = 0; ky < kH; ky++) {
          const offsetY = ky * dilationH - padTop;
          for (let kx = 0; kx < kW; kx++, column++) {
            const offsetX = kx * dilationW - padLeft;
            let position = first;
            let oy = Math.floor(first / outW);
            let ox = first - oy * outW;
            for (let row = 0; row < rows; row++, position++) {
              const iy = oy * strideH + offsetY;
              const ix = ox * strideW + offsetX;
              if (iy >= 0 && iy < inH && ix >= 0 && ix < inW) {
                floats[aBase + row * width + column] = xData[xPlane + iy * inW + ix];
              }
              if (++ox === outW) {
                ox = 0;
                oy++;
              }
            }
          }
        }
      }
      kernel.dotRows(aPointer, weights.pointer, cPointer, rows, weights.rows, width);
      const sums = kernel.floats;
      for (let oc = 0; oc < outChannels; oc++) {
        const target = (n * outChannels + oc) * outPlane + first;
        const offset = biasData ? biasData[oc] : 0;
        for (let row = 0; row < rows; row++) {
          out[target + row] = sums[cBase + row * weights.rows + oc] + offset;
        }
      }
    }
  }
  return result;
}
