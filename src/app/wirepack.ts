/**
 * 둥근 가닥들을 담는 원(628차 — 순수, DOM 없음. 워커 hose.worker.ts): 꼭 맞는 가장 작은 원은 몇 가닥만 되어도 셈하기 어렵다. 그래서 둘을 낸다.
 *
 * - 틀림없이 들어가는 지름(hi): 가닥을 겹치지 않게 실제로 놓아 보고 그것을 두른 원. 놓은 자리(at)도 돌려준다. 가닥이 적으면 더 좁혀 본다
 * - 이보다 작을 수는 없는 지름(lo): 아래 가운데 가장 큰 것. 어떻게 놓아도 이보다 좁은 데에는 들어가지 않는다
 *   · 굵은 것부터 둘을 더한 것, 굵은 셋을 서로 맞댄 것을 두른 원 · 넓이의 합과 같은 원
 *   · 굵은 것부터 k개를 모두 k째 굵기로 줄여 본 것: 같은 굵기 k개를 담는 원(여섯까지는 둘레에 두른 고리, 일곱은 지름의 세 배, 그 위는 올러의 부등식 — 볼록한 데에 서로 1 넘게 떨어진 점은 많아야 2/√3·넓이 + 둘레/2 + 1개)
 * - 넓이만 더한 값(√Σd²)은 가닥 사이의 빈 데를 세지 않아 실제보다 가늘다: 그것을 묶음의 굵기라고 하지 않는다
 * 일의 양: 가닥 수의 제곱 남짓(놓기), 마흔 가닥까지는 그것의 수천 배(좁히기)
 */

export interface Packed {
  hi: number;
  lo: number;
  /** 넣은 차례대로, 두른 원의 가운데에서 잰 자리 */
  at: [number, number][];
}

/** 같은 굵기 1인 k개를 담는 원의 지름: 이보다 작을 수 없다 */
function sameLeast(k: number): number {
  if (k < 2) return k;
  if (k < 7) return 1 + 1 / Math.sin(Math.PI / k);
  // 올러: 2/√3·πx² + πx + 1 ≥ k (x는 가운데들이 놓일 원의 반지름)
  const a = (2 * Math.PI) / Math.sqrt(3);
  return Math.max(3, 1 + (Math.sqrt(Math.PI ** 2 + 4 * a * (k - 1)) - Math.PI) / a);
}
/** 셋을 두르는 가장 작은 원의 반지름(굵은 차례) */
function three(a: number, b: number, c: number): number {
  // 셋째가 둘 곁의 빈 데에 들면 둘만으로 정해진다
  if (c * (a * a + a * b + b * b) <= a * b * (a + b)) return a + b;
  return (a * b * c) / (2 * Math.sqrt(a * b * c * (a + b + c)) - (a * b + b * c + c * a));
}
/** 이보다 작을 수는 없는 지름 */
export function leastRound(ds: readonly number[]): number {
  const d = [...ds].sort((a, b) => b - a);
  if (!d.length) return 0;
  let best = Math.max(d[0]! + (d[1] ?? 0), Math.sqrt(d.reduce((n, v) => n + v * v, 0)));
  if (d.length > 2) best = Math.max(best, 2 * three(d[0]! / 2, d[1]! / 2, d[2]! / 2));
  d.forEach((v, i) => (best = Math.max(best, v * sameLeast(i + 1))));
  return best;
}

type Spots = { x: Float64Array; y: Float64Array };
/** 놓인 것들을 두른 가장 작은 원의 가운데와 반지름(1억분의 1 안에서) */
function around({ x, y }: Spots, r: Float64Array): { x: number; y: number; r: number } {
  const n = r.length;
  const size = (a: number, b: number): number => {
    let m = 0;
    for (let i = 0; i < n; i++) m = Math.max(m, Math.hypot(x[i]! - a, y[i]! - b) + r[i]!);
    return m;
  };
  let [a, b] = [0, 0];
  for (let i = 0; i < n; i++) [a, b] = [a + x[i]! / n, b + y[i]! / n];
  let now = size(a, b);
  /** 가장 먼 몇으로 정해지는 원: 둘만으로 정해지는 것은 꼭 맞게 */
  const pairs = (): void => {
    const far = [...r.keys()].sort((i, j) => Math.hypot(x[j]! - a, y[j]! - b) + r[j]! - Math.hypot(x[i]! - a, y[i]! - b) - r[i]!).slice(0, 8);
    for (const i of far) for (const j of far) {
      if (j <= i) continue;
      const [dx, dy] = [x[j]! - x[i]!, y[j]! - y[i]!];
      const d = Math.hypot(dx, dy);
      const k = d > 0 ? (d + r[j]! - r[i]!) / (2 * d) : 0;
      const [p, q] = [x[i]! + dx * k, y[i]! + dy * k];
      const v = size(p, q);
      if (v < now) [a, b, now] = [p, q, v];
    }
  };
  pairs();
  let turn = 0;
  for (let step = now / 2; step > 1e-9 * now; ) {
    let moved = false;
    for (let k = 0; k < 7; k++) {
      const t = turn + (2 * Math.PI * k) / 7;
      const [p, q] = [a + step * Math.cos(t), b + step * Math.sin(t)];
      const v = size(p, q);
      if (v < now) {
        [a, b, now, moved] = [p, q, v, true];
        break;
      }
    }
    turn += 0.7;
    if (!moved) step *= 0.7;
  }
  pairs();
  return { x: a, y: b, r: now };
}
/** 굵은 것부터 하나씩, 이미 놓인 둘에 닿는 데 가운데 가운데에 가장 가까운 데에. order는 놓는 차례 */
function lay(r: Float64Array, order: readonly number[]): Spots {
  const n = r.length;
  const [x, y] = [new Float64Array(n), new Float64Array(n)];
  let [gx, gy, w] = [0, 0, 0];
  const put = (i: number, a: number, b: number): void => {
    [x[i], y[i]] = [a, b];
    const m = r[i]! ** 2;
    [gx, gy, w] = [(gx * w + a * m) / (w + m), (gy * w + b * m) / (w + m), w + m];
  };
  order.forEach((i, k) => {
    if (k === 0) return put(i, 0, 0);
    const c = r[i]!;
    if (k === 1) return put(i, r[order[0]!]! + c, 0);
    let best = Infinity;
    let [bx, by] = [0, 0];
    for (let p = 0; p < k; p++)
      for (let q = p + 1; q < k; q++) {
        const [i1, i2] = [order[p]!, order[q]!];
        const [dx, dy] = [x[i2]! - x[i1]!, y[i2]! - y[i1]!];
        const d2 = dx * dx + dy * dy;
        const [u, v] = [r[i1]! + c, r[i2]! + c];
        if (d2 > (u + v) ** 2) continue;
        const d = Math.sqrt(d2);
        const s = (d2 + u * u - v * v) / (2 * d);
        const h = Math.sqrt(Math.max(0, u * u - s * s));
        for (const side of [h, -h]) {
          const [a, b] = [x[i1]! + (dx * s - dy * side) / d, y[i1]! + (dy * s + dx * side) / d];
          const far = Math.hypot(a - gx, b - gy);
          if (far >= best) continue;
          let free = true;
          for (let m = 0; m < k && free; m++) {
            const o = order[m]!;
            const need = r[o]! + c;
            free = (x[o]! - a) ** 2 + (y[o]! - b) ** 2 >= need * need * (1 - 1e-12);
          }
          if (free) [best, bx, by] = [far, a, b];
        }
      }
    put(i, bx, by);
  });
  return { x, y };
}
/** 겹친 만큼(두 반지름의 합의 몫)을 없애게 벌린다: 놓은 것이 참으로 겹치지 않는다 */
function part({ x, y }: Spots, r: Float64Array): Spots {
  let by = 1;
  for (let i = 0; i < r.length; i++) for (let j = 0; j < i; j++) by = Math.max(by, (r[i]! + r[j]!) / Math.hypot(x[i]! - x[j]!, y[i]! - y[j]!));
  return { x: x.map((v) => v * by), y: y.map((v) => v * by) };
}
/** 반지름 R인 원 안으로 밀어 넣는다: 겹친 것과 벽 밖으로 나간 것을 조금씩 되민다. 들어가면 참 */
function squeeze(p: Spots, r: Float64Array, R: number, turns: number): boolean {
  const { x, y } = p;
  const n = r.length;
  for (let t = 0; t < turns; t++) {
    let most = 0;
    for (let i = 0; i < n; i++) {
      const d = Math.hypot(x[i]!, y[i]!);
      const out = d + r[i]! - R;
      if (out > 0) {
        most = Math.max(most, out);
        const k = d > 0 ? (d - out) / d : 0;
        [x[i], y[i]] = [x[i]! * k, y[i]! * k];
      }
      for (let j = 0; j < i; j++) {
        const [dx, dy] = [x[i]! - x[j]!, y[i]! - y[j]!];
        const need = r[i]! + r[j]!;
        const d2 = dx * dx + dy * dy;
        if (d2 >= need * need) continue;
        const d1 = Math.sqrt(d2);
        const over = need - d1;
        most = Math.max(most, over);
        const [a, b] = d1 > 1e-12 ? [dx / d1, dy / d1] : [1, 0];
        // 가벼운 것이 더 비킨다
        const w = r[j]! / need;
        x[i] = x[i]! + a * over * w;
        y[i] = y[i]! + b * over * w;
        x[j] = x[j]! - a * over * (1 - w);
        y[j] = y[j]! - b * over * (1 - w);
      }
    }
    if (most < 1e-7 * R) return true;
  }
  return false;
}
/** 가닥들을 담는 원. 지름은 모두 0보다 크다 */
export function packRound(ds: readonly number[]): Packed {
  const n = ds.length;
  if (!n) return { hi: 0, lo: 0, at: [] };
  const r = Float64Array.from(ds, (v) => v / 2);
  const lo = leastRound(ds);
  const big = [...r.keys()].sort((a, b) => r[b]! - r[a]! || a - b);
  let best: { p: Spots; c: { x: number; y: number; r: number } } | null = null;
  const keep = (p: Spots): void => {
    const q = part(p, r);
    const c = around(q, r);
    if (!best || c.r < best.c.r) best = { p: q, c };
  };
  keep(lay(r, big));
  if (n > 2 && n <= 40) {
    let seed = 628;
    const roll = (): number => (seed = (seed * 48271) % 2147483647) / 2147483647;
    const shuffled = (): number[] => { const l = [...big]; for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(roll() * (i + 1)); [l[i], l[j]] = [l[j]!, l[i]!]; } return l; };
    for (let k = 0; k < (n <= 12 ? 8 : 3) && best!.c.r > (lo / 2) * (1 + 1e-6); k++) {
      if (k) keep(lay(r, shuffled()));
      // 지금 것보다 조금씩 좁은 원에 밀어 넣어 본다
      for (let by = 0.03; by > 1e-4; ) {
        const { p, c } = best!;
        const R = Math.max(lo / 2, c.r * (1 - by));
        const next: Spots = { x: p.x.map((v) => (v - c.x) * (1 - by)), y: p.y.map((v) => (v - c.y) * (1 - by)) };
        if (k) for (let i = 0; i < n; i++) [next.x[i], next.y[i]] = [next.x[i]! + (roll() - 0.5) * 0.3 * r[i]!, next.y[i]! + (roll() - 0.5) * 0.3 * r[i]!];
        const was = c.r;
        if (squeeze(next, r, R, 400)) keep(next);
        if (!(best!.c.r < was * (1 - 1e-5))) by /= 3;
      }
    }
  }
  const { p, c } = best!;
  return { hi: Math.max(lo, 2 * c.r * (1 + 1e-9)), lo, at: Array.from(ds, (_, i) => [p.x[i]! - c.x, p.y[i]! - c.y]) };
}
