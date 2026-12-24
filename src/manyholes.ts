/**
 * 구멍이 많은 면(다공판 · 체 · 방열판)을 삼각형으로 나눈다(577차).
 * earcut은 구멍마다 그때까지 이어 붙인 둘레를 처음부터 훑어 이을 데를 찾고(구멍 4,900개인 판 하나가 33초), 이어 붙인 긴 고리 하나에서 귀를 찾는 일도
 * 구멍이 만 개면 면마다 7~20초였다. 여기서는 점을 한 방향으로 한 번만 훑어 단조 조각으로 가르고(단조 분할) 조각마다 한 번 더 훑어 자른다.
 * 지금 훑는 선에 걸친 변을 차례로 들고 있다가, 고리가 갈라지거나 모이는 점을 그 칸에서 마지막으로 지난 점과 잇는다 — 그 둘 사이에는 다른 점이 없어
 * 이은 선이 어느 변과도 만나지 않는다. 있는 점끼리만 이어 새 점이 생기지 않으므로 이웃한 면과 틈이 나지 않는다.
 * 일의 양은 점의 수 × log(걸친 변의 수)와, 구멍마다 걸친 변의 목록에 끼우고 빼는 두 번이다
 */
import earcut from 'earcut';

/** 구멍이 이만큼 있는 면부터 가른다. 그보다 적으면 earcut에 그대로 맡겨도 몇십 ms이고, 삼각형까지 전과 같다 */
export const MANY_HOLES = 256;
/** 훑는 방향의 기울기(황금비): 격자로 놓인 구멍의 점들이 훑는 선 하나에 나란히 걸리지 않게 간단한 분수에서 가장 먼 값 */
const SLOPE = (Math.sqrt(5) - 1) / 2;

/** earcut과 같은 꼴의 답(점 번호 셋씩). 구멍이 많으면 갈라서 자르고, 가를 수 없으면(스스로 엇갈리거나 맞닿은 고리) earcut에 그대로 맡긴다 */
export function cutEars(xy: number[], holeIdx: readonly number[]): number[] {
  return (holeIdx.length < MANY_HOLES ? null : cutPieces(xy, holeIdx)) ?? earcut(xy, holeIdx.length ? holeIdx : null, 2);
}

/** 훑는 방향으로 돌린 자리 */
class Tilted {
  readonly X: Float64Array;
  readonly Y: Float64Array;
  constructor(xy: readonly number[]) {
    const n = xy.length / 2;
    this.X = new Float64Array(n);
    this.Y = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      // 첫 점에서 잰 자리: 원점에서 먼 면도 돌리며 자릿수를 잃지 않는다
      const x = xy[i * 2]! - xy[0]!;
      const y = xy[i * 2 + 1]! - xy[1]!;
      this.X[i] = x - y * SLOPE;
      this.Y[i] = x * SLOPE + y;
    }
  }
  /** 세모 a b p 넓이의 두 배: p가 a→b의 왼쪽이면 양수 */
  side(a: number, b: number, p: number): number {
    const { X, Y } = this;
    return (X[b]! - X[a]!) * (Y[p]! - Y[a]!) - (Y[b]! - Y[a]!) * (X[p]! - X[a]!);
  }
  /** a를 b보다 먼저 지난다 */
  before(a: number, b: number): boolean {
    const { X, Y } = this;
    return X[a]! < X[b]! || (X[a] === X[b] && Y[a]! < Y[b]!);
  }
}

/** 갈라서 자른 삼각형. 가를 수 없거나 넓이가 고리들의 넓이와 맞지 않으면 null */
export function cutPieces(xy: readonly number[], holeIdx: readonly number[]): number[] | null {
  const at = new Tilted(xy);
  const cut = splitMonotone(at, holeIdx);
  if (!cut) return null;
  const out: number[] = [];
  for (const ring of cut.rings) if (!cutMonotone(at, ring, out)) return null;
  let got = 0;
  for (let t = 0; t < out.length; t += 3) got += Math.abs(at.side(out[t]!, out[t + 1]!, out[t + 2]!));
  return Math.abs(got - cut.area) <= 1e-9 * cut.area ? out : null;
}

/** 단조 조각 하나(재료가 왼쪽인 고리)를 잘라 out에 더한다: 점마다 한 번 쌓고 한 번 뺀다. 단조가 아니면 false */
function cutMonotone(at: Tilted, ring: readonly number[], out: number[]): boolean {
  const n = ring.length;
  let first = 0;
  for (let k = 1; k < n; k++) if (at.before(ring[k]!, ring[first]!)) first = k;
  /** 아직 삼각형에 다 쓰지 않은 점들(훑는 차례)과, 그 점들이 놓인 쪽. 고리의 앞으로 가면 아래쪽(low), 뒤로 가면 위쪽 */
  const stack = [ring[first]!];
  let low = true;
  let f = 1;
  let b = 1;
  for (let k = 1; k < n; k++) {
    const down = ring[(first + f) % n]!;
    const up = ring[(first + n - b) % n]!;
    const isLow: boolean = k < n - 1 ? at.before(down, up) : !low;
    const v = isLow ? down : up;
    if (isLow) f++;
    else b++;
    let top = stack.pop()!;
    if (at.before(v, top)) return false;
    if (isLow !== low && stack.length) {
      // 건너편 점: 쌓인 변마다 삼각형 하나
      const last = top;
      for (let p = stack.pop(); p !== undefined; p = stack.pop()) {
        out.push(low ? p : top, low ? top : p, v);
        top = p;
      }
      stack.push(last);
    } else {
      // 같은 쪽 점: 오목하지 않은 데까지만 거슬러 자른다
      for (let p = stack.pop(); p !== undefined; p = stack.pop()) {
        const s = at.side(p, top, v);
        if (isLow ? s <= 0 : s >= 0) {
          stack.push(p);
          break;
        }
        out.push(isLow ? p : top, isLow ? top : p, v);
        top = p;
      }
      stack.push(top);
    }
    stack.push(v);
    low = isLow;
  }
  return true;
}

/** 단조 조각들(점 번호의 고리)과 면의 넓이(두 배, 돌린 자리에서). 고리가 엇갈리거나 맞닿아 차례를 정할 수 없으면 null */
function splitMonotone(at: Tilted, holeIdx: readonly number[]): { rings: number[][]; area: number } | null {
  const { X, Y } = at;
  const n = X.length;
  const side = (a: number, b: number, p: number) => at.side(a, b, p);

  // 고리의 앞뒤 점: 바깥은 반시계, 구멍은 시계 방향으로 돌게 해 재료가 늘 왼쪽에 놓인다. 잇달아 겹친 점은 하나만 쓴다
  const next = new Int32Array(n);
  const prev = new Int32Array(n);
  const order: number[] = [];
  let total = 0;
  for (let r = 0; r <= holeIdx.length; r++) {
    const head = order.length;
    const same = (a: number, b: number) => X[a] === X[b] && Y[a] === Y[b];
    for (let i = r ? holeIdx[r - 1]! : 0; i < (holeIdx[r] ?? n); i++) if (order.length === head || !same(i, order[order.length - 1]!)) order.push(i);
    if (order.length > head + 1 && same(order[head]!, order[order.length - 1]!)) order.pop();
    const [o, last] = [order[head]!, order[order.length - 1]!];
    let area = 0;
    for (let k = head, j = last; k < order.length; j = order[k++]!) area += side(o, j, order[k]!);
    if (!area) return null;
    total += r ? -Math.abs(area) : Math.abs(area);
    const [ahead, behind] = area > 0 === !r ? [next, prev] : [prev, next];
    for (let k = head, j = last; k < order.length; j = order[k++]!) {
      ahead[j] = order[k]!;
      behind[order[k]!] = j;
    }
  }

  // 매듭: 점 번호(id)와 앞뒤. 점 둘을 이으면 두 끝의 매듭이 하나씩 늘어 고리가 붙거나 갈라진다. twin: 같은 점의 다른 매듭.
  // 잇는 선은 고리가 갈라지거나 모이는 점마다 많아야 하나라 점의 수를 넘지 않는다
  const id = new Int32Array(n * 3);
  const to = new Int32Array(n * 3);
  const back = new Int32Array(n * 3);
  const twin = new Int32Array(n * 3).fill(-1);
  for (let i = 0; i < n; i++) id[i] = i;
  to.set(next);
  back.set(prev);
  let nodes = n;
  /** 점 v의 매듭 가운데 w 쪽이 재료 안인 것 */
  const facing = (v: number, w: number): number => {
    let k = v;
    if (twin[v]! >= 0)
      for (; k >= 0; k = twin[k]!) {
        const p = id[back[k]!]!;
        const q = id[to[k]!]!;
        const l = side(p, v, w) > 0;
        const m = side(v, q, w) > 0;
        if (side(p, v, q) > 0 ? l && m : l || m) break;
      }
    return k;
  };
  const copy = (k: number): number => {
    const v = id[k]!;
    id[nodes] = v;
    twin[nodes] = twin[v]!;
    return (twin[v] = nodes++);
  };
  const chain = (a: number, b: number) => {
    to[a] = b;
    back[b] = a;
  };
  let lost = false;
  const link = (v: number, w: number) => {
    const a = facing(w, v);
    const b = facing(v, w);
    if (a < 0 || b < 0) {
      lost = true;
      return;
    }
    const after = to[a]!;
    const ahead = back[b]!;
    const a2 = copy(a);
    const b2 = copy(b);
    chain(a, b);
    chain(b2, a2);
    chain(a2, after);
    chain(ahead, b2);
  };

  // 걸친 변의 목록(아래에서 위로): 변은 먼저 만나는 끝 lo와 나중 끝 hi. up이면 재료가 그 변의 위에 있고, last는 그 칸에서 마지막으로 지난 점.
  // open: 고리가 모인 점 — 그 칸의 다음 점과 이어야 한다
  interface Edge {
    lo: number;
    hi: number;
    up: boolean;
    last: number;
  }
  const live: Edge[] = [];
  const open = new Uint8Array(n);
  const close = (e: Edge, v: number) => {
    if (open[e.last]) link(v, e.last);
  };
  order.sort((a, b) => X[a]! - X[b]! || Y[a]! - Y[b]!);
  for (const v of order) {
    const p = prev[v]!;
    const q = next[v]!;
    // 이 점보다 아래에 있는 변의 수(이 점에서 끝나는 변은 셈이 정확히 0이라 넣지 않는다)
    let a = 0;
    let b = live.length;
    while (a < b) {
      const m = (a + b) >> 1;
      if (side(live[m]!.lo, live[m]!.hi, v) > 0) a = m + 1;
      else b = m;
    }
    const pIn = at.before(p, v);
    const under = live[a - 1];
    const e = live[a];
    if (pIn !== at.before(q, v)) {
      // 이어 가는 점: 변 하나가 끝나고 다음 변이 시작한다
      const floor = pIn ? e : under;
      if (e?.hi !== v || e.up !== pIn || !floor?.up) return null;
      close(floor, v);
      e.lo = v;
      e.hi = pIn ? q : p;
      floor.last = v;
    } else if (pIn) {
      // 두 변이 함께 끝난다
      const f = live[a + 1];
      if (e?.hi !== v || f?.hi !== v || e.up === f.up) return null;
      close(e.up ? e : f, v);
      if (!e.up) {
        if (!under?.up) return null;
        close(under, v);
        under.last = v;
        open[v] = 1;
      }
      live.splice(a, 2);
    } else {
      // 두 변이 함께 시작한다: v→q는 위가 재료, p→v는 아래가 재료
      const turn = side(v, q, p);
      const top: Edge = { lo: v, hi: q, up: true, last: v };
      const low: Edge = { lo: v, hi: p, up: false, last: v };
      if (!turn || turn > 0 === !!under?.up) return null;
      if (turn < 0) {
        link(v, under!.last);
        under!.last = v;
      }
      live.splice(a, 0, turn > 0 ? top : low, turn > 0 ? low : top);
    }
    if (lost) return null;
  }
  const rings: number[][] = [];
  // 쓰지 않은 겹친 점은 이미 본 것으로
  const seen = new Uint8Array(nodes).fill(1, 0, n);
  for (const i of order) seen[i] = 0;
  for (let k = 0; k < nodes; k++) {
    const ring: number[] = [];
    for (let j = k; !seen[j]; j = to[j]!) {
      seen[j] = 1;
      ring.push(id[j]!);
    }
    if (ring.length) rings.push(ring);
  }
  return { rings, area: total };
}
