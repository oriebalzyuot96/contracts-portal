/**
 * Myers' O(ND) shortest edit script in linear space: the middle snake of a run is found by searching
 * forward from its start and backward from its end at once, then each side is solved the same way.
 * Time grows with the length times the edit distance, memory with the edit distance only.
 */

/** A middle snake: the diagonal run from (x, y) to (u, v), on a path of edit distance d. */
interface Snake {
  x: number;
  y: number;
  u: number;
  v: number;
  d: number;
}

/**
 * Matched pairs of a shortest edit script between a[sa..ea) and b[sb..eb), flat as
 * [i0, j0, i1, j1, ...] and increasing on both sides; null when finding the edit distance would
 * take more than `limit` steps (items times distance).
 */
export function shortestMatches(
  a: ArrayLike<number>,
  sa: number,
  ea: number,
  b: ArrayLike<number>,
  sb: number,
  eb: number,
  limit: number
): number[] | null {
  const size = ea - sa + eb - sb;
  if (!size) return [];
  const first = middleSnake(a, sa, ea, b, sb, eb, Math.max(32, Math.floor(limit / size)));
  if (!first) return null;
  const out: number[] = [];
  solve(a, sa, ea, b, sb, eb, out, first);
  return valid(a, b, out, sa, ea, sb, eb) ? out : null;
}

function solve(
  a: ArrayLike<number>,
  sa: number,
  ea: number,
  b: ArrayLike<number>,
  sb: number,
  eb: number,
  out: number[],
  known: Snake | null = null
) {
  let trimmed = false;
  while (sa < ea && sb < eb && a[sa] === b[sb]) {
    out.push(sa++, sb++);
    trimmed = true;
  }
  const tail: number[] = [];
  while (ea > sa && eb > sb && a[ea - 1] === b[eb - 1]) {
    tail.push(--ea, --eb);
    trimmed = true;
  }
  if (sa < ea && sb < eb) {
    const snake = (!trimmed && known) || middleSnake(a, sa, ea, b, sb, eb, Infinity);
    if (!snake || snake.d <= 1) oneEdit(a, sa, ea, b, sb, eb, out);
    else {
      solve(a, sa, snake.x, b, sb, snake.y, out);
      for (let i = snake.x, j = snake.y; i < snake.u; ) out.push(i++, j++);
      solve(a, snake.u, ea, b, snake.v, eb, out);
    }
  }
  for (let k = tail.length - 2; k >= 0; k -= 2) out.push(tail[k], tail[k + 1]);
}

/** Two runs one insertion or deletion apart: every other item matches in order. */
function oneEdit(
  a: ArrayLike<number>,
  sa: number,
  ea: number,
  b: ArrayLike<number>,
  sb: number,
  eb: number,
  out: number[]
) {
  const skipA = ea - sa > eb - sb;
  let skipped = false;
  for (let i = sa, j = sb; i < ea && j < eb; ) {
    if (!skipped && a[i] !== b[j]) {
      skipped = true;
      if (skipA) i++;
      else j++;
      continue;
    }
    out.push(i++, j++);
  }
}

/**
 * The middle snake, or null after `maxHalf` steps each way. Diagonals whose furthest point leaves
 * the grid are not searched again, so no path outside it is taken for an overlap.
 */
function middleSnake(
  a: ArrayLike<number>,
  sa: number,
  ea: number,
  b: ArrayLike<number>,
  sb: number,
  eb: number,
  maxHalf: number
): Snake | null {
  const n = ea - sa;
  const m = eb - sb;
  const delta = n - m;
  const odd = (delta & 1) !== 0;
  const half = Math.min(Math.ceil((n + m) / 2), maxHalf);
  const off = half + 1;
  const fwd = new Int32Array(2 * off + 1).fill(-1);
  const bwd = new Int32Array(2 * off + 1).fill(-1);
  fwd[off + 1] = 0;
  bwd[off + 1] = 0;
  let fStart = 0;
  let fEnd = 0;
  let bStart = 0;
  let bEnd = 0;
  for (let d = 0; d <= half; d++) {
    for (let k = -d + fStart; k <= d - fEnd; k += 2) {
      let x =
        k === -d || (k !== d && fwd[off + k - 1] < fwd[off + k + 1])
          ? fwd[off + k + 1]
          : fwd[off + k - 1] + 1;
      let y = x - k;
      const x0 = x;
      const y0 = y;
      while (x < n && y < m && a[sa + x] === b[sb + y]) {
        x++;
        y++;
      }
      fwd[off + k] = x;
      if (x > n) fEnd += 2;
      else if (y > m) fStart += 2;
      else if (odd) {
        const c = delta - k;
        if (c >= -(d - 1) && c <= d - 1 && bwd[off + c] >= 0 && x + bwd[off + c] >= n)
          return { x: sa + x0, y: sb + y0, u: sa + x, v: sb + y, d: 2 * d - 1 };
      }
    }
    for (let c = -d + bStart; c <= d - bEnd; c += 2) {
      let x =
        c === -d || (c !== d && bwd[off + c - 1] < bwd[off + c + 1])
          ? bwd[off + c + 1]
          : bwd[off + c - 1] + 1;
      let y = x - c;
      const x0 = x;
      const y0 = y;
      while (x < n && y < m && a[ea - 1 - x] === b[eb - 1 - y]) {
        x++;
        y++;
      }
      bwd[off + c] = x;
      if (x > n) bEnd += 2;
      else if (y > m) bStart += 2;
      else if (!odd) {
        const k = delta - c;
        if (k >= -d && k <= d && fwd[off + k] >= 0 && x + fwd[off + k] >= n)
          return { x: ea - x, y: eb - y, u: ea - x0, v: eb - y0, d: 2 * d };
      }
    }
  }
  return null;
}

function valid(
  a: ArrayLike<number>,
  b: ArrayLike<number>,
  pairs: number[],
  sa: number,
  ea: number,
  sb: number,
  eb: number
): boolean {
  let pi = sa - 1;
  let pj = sb - 1;
  for (let k = 0; k < pairs.length; k += 2) {
    const i = pairs[k];
    const j = pairs[k + 1];
    if (i <= pi || j <= pj || i >= ea || j >= eb || a[i] !== b[j]) return false;
    pi = i;
    pj = j;
  }
  return true;
}
