/**
 * 면 하나를 다른 것들이 덮은 데와 남은 데로 나누기(615차 — 순수, DOM 없음. 칠할 넓이 coat.ts가 쓴다). 면을 두 수 (u, v)로 편 평면에서, 그 면의 테두리와 덮은 것들의 테두리가 꺾이거나 만나는 u마다 세로로 잘라
 * 사다리꼴들로 나눈다. 넓이는 사다리꼴의 식에서 바로 나오고(칸으로 어림하지 않는다), 이웃한 사다리꼴을 이으면 남은 데가 몇 조각인지도 안다.
 *
 * - 안팎은 세로줄이 테두리를 몇 번 지났는지의 홀짝이라, 둘레로 도는 벽(원기둥 · 원뿔을 편 것)에서는 u가 한 바퀴 이어져도 그대로다
 * - 넓이와 길이의 배율이 v에 따라 다른 면(원뿔)은 넓이의 원시함수를 받는다: v의 이차식까지 심프슨 식이 꼭 맞는다
 * 일의 양: 테두리 점의 수 × 세로줄 하나에 걸리는 테두리의 수
 */
/** 테두리 토막. layer 0은 면 자신, 1부터는 덮은 것 */
export interface Hem {
  a: readonly [number, number];
  b: readonly [number, number];
  layer: number;
}
/** 사다리꼴: u0 ~ u1에서 아래 lo · 위 hi(두 끝의 v). state는 0 남은 데, k 덮은 것의 번호 */
export interface Cell {
  u: [number, number];
  lo: [number, number];
  hi: [number, number];
  state: number;
  area: number;
  /** 둘레에 드는 길이(이웃한 같은 것과 맞닿은 데는 뺀 것) */
  edge: number;
  /** 이어진 조각의 번호(셈하는 동안은 제 차례) */
  piece: number;
  /** 아래와 위의 테두리 토막 번호: 둘 다 같고 u가 이어지면 한 사다리꼴로 그릴 수 있다 */
  rails: [number, number];
}
export interface Carved {
  cells: Cell[];
  /** 덮은 것마다(0은 남은 데)의 넓이 */
  area: number[];
  /** 이어진 조각마다의 상태와 넓이 · 둘레 */
  pieces: { state: number; area: number; edge: number }[];
}
export interface Sheet {
  /** v의 함수: 넓이의 원시함수와, u 한 칸의 길이 · v 한 칸의 길이의 배율 */
  sum(v: number): number;
  wide(v: number): number;
  tall: number;
  /** u가 이만큼 돌면 제자리(없으면 0) */
  turn: number;
}
export const FLAT: Sheet = { sum: (v) => v, wide: () => 1, tall: 1, turn: 0 };

interface Line {
  id: number;
  u0: number;
  u1: number;
  v0: number;
  k: number;
  layer: number;
}
const at = (l: Line, u: number): number => l.v0 + (u - l.u0) * l.k;

/** 덮은 것 k는 layer가 k인 테두리의 안이고, both에 k가 있으면 layers보다 큰 그 번호의 테두리의 안이기도 해야 한다 */
export function carve(hems: readonly Hem[], layers: number, sheet: Sheet, fine: number, both: ReadonlyMap<number, number> = new Map()): Carved {
  const lines: Line[] = [];
  const stops: number[] = [];
  for (const { a, b, layer } of hems) {
    const [p, q] = a[0] <= b[0] ? [a, b] : [b, a];
    stops.push(p[0], q[0]);
    if (q[0] - p[0] > fine * 1e-3) lines.push({ id: lines.length, u0: p[0], u1: q[0], v0: p[1], k: (q[1] - p[1]) / (q[0] - p[0]), layer });
  }
  stops.sort((p, q) => p - q);
  lines.sort((p, q) => p.u0 - q.u0);
  const cells: Cell[] = [];
  const out: Carved = { cells, area: new Array<number>(layers + 1).fill(0), pieces: [] };
  const up: number[] = [];
  const find = (i: number): number => {
    while (up[i] !== i) i = up[i] = up[up[i]!]!;
    return i;
  };
  /** u에서 맞닿은 두 줄의 사다리꼴들: 같은 것끼리 잇고, 한쪽에만 있는 세로 길이를 둘레에 더한다 */
  const meet = (left: readonly Cell[], right: readonly Cell[]): void => {
    const len = (c: Cell, k: 0 | 1): number => c.hi[k] - c.lo[k];
    for (const c of left) c.edge += len(c, 1) * sheet.tall;
    for (const c of right) c.edge += len(c, 0) * sheet.tall;
    let j = 0;
    for (const c of left) {
      while (j < right.length && right[j]!.hi[0] <= c.lo[1]) j++;
      for (let i = j; i < right.length && right[i]!.lo[0] < c.hi[1]; i++) {
        const q = right[i]!;
        if (q.state !== c.state) continue;
        const both = Math.min(c.hi[1], q.hi[0]) - Math.max(c.lo[1], q.lo[0]);
        if (both <= 0) continue;
        c.edge -= both * sheet.tall;
        q.edge -= both * sheet.tall;
        // 좌표의 끝자리로 벌어진 틈으로는 잇지 않는다
        if (both > 20 * fine) up[find(c.piece)] = find(q.piece);
      }
    }
  };
  let first: Cell[] = [];
  let last: Cell[] = [];
  let lastU = NaN;
  let live: Line[] = [];
  let next = 0;
  const strip = (u0: number, u1: number, order: Line[]): void => {
    const mid = (u0 + u1) / 2;
    order.sort((p, q) => at(p, mid) - at(q, mid));
    const inside = new Uint8Array(layers + both.size + 1);
    /** 지금 안에 든 덮은 것들(대개 하나나 둘) */
    const over: number[] = [];
    const row: Cell[] = [];
    let open: { line: Line; state: number } | null = null;
    const shut = (line: Line): void => {
      if (!open) return;
      const c: Cell = { u: [u0, u1], lo: [at(open.line, u0), at(open.line, u1)], hi: [at(line, u0), at(line, u1)], state: open.state, area: 0, edge: 0, piece: 0, rails: [open.line.id, line.id] };
      if (Math.max(c.hi[0] - c.lo[0], c.hi[1] - c.lo[1]) > fine) {
        const thick = (u: number): number => sheet.sum(at(line, u)) - sheet.sum(at(open!.line, u));
        c.area = ((thick(u0) + 4 * thick(mid) + thick(u1)) * (u1 - u0)) / 6;
        out.area[c.state]! += c.area;
        for (const v of [c.lo, c.hi]) c.edge += Math.hypot((u1 - u0) * sheet.wide((v[0] + v[1]) / 2), (v[1] - v[0]) * sheet.tall);
        row.push(c);
      }
      open = null;
    };
    for (const l of order) {
      inside[l.layer]! ^= 1;
      if (l.layer) {
        if (inside[l.layer]) over.push(l.layer);
        else over.splice(over.indexOf(l.layer), 1);
      }
      let state = inside[0] ? 0 : -1;
      if (state === 0) for (const k of over) if (k <= layers && (!state || k < state) && (!both.has(k) || inside[both.get(k)!])) state = k;
      const had = open as { line: Line; state: number } | null;
      if (had && had.state === state) continue;
      shut(l);
      if (state >= 0) open = { line: l, state };
    }
    for (const c of row) {
      c.piece = cells.push(c) - 1;
      up.push(c.piece);
    }
    if (lastU === u0) meet(last, row);
    else {
      meet(last, []);
      meet([], row);
      if (Number.isNaN(lastU)) first = row;
    }
    [last, lastU] = [row, u1];
  };
  for (let i = 1; i < stops.length; i++) {
    const [u0, u1] = [stops[i - 1]!, stops[i]!];
    if (u1 - u0 <= fine * 1e-3) {
      stops[i] = u0;
      continue;
    }
    while (next < lines.length && lines[next]!.u0 <= u0 + fine * 1e-3) live.push(lines[next++]!);
    live = live.filter((l) => l.u1 > u0 + fine * 1e-3);
    if (!live.length) continue;
    // 줄 안에서 만나는 테두리가 있으면 거기서 한 번 더 자른다
    const cuts: number[] = [];
    live.sort((p, q) => at(p, u0) - at(q, u0) || p.k - q.k);
    const ends = live.map((l) => at(l, u1));
    let most = -Infinity;
    for (let j = 0; j < live.length; j++) {
      if (ends[j]! < most - fine)
        for (let k = 0; k < j; k++)
          if (ends[k]! > ends[j]! + fine) {
            const u = u0 + (at(live[j]!, u0) - at(live[k]!, u0)) / (live[k]!.k - live[j]!.k);
            if (u > u0 + fine * 1e-3 && u < u1 - fine * 1e-3) cuts.push(u);
          }
      most = Math.max(most, ends[j]!);
    }
    cuts.sort((p, q) => p - q);
    let from = u0;
    for (const u of [...cuts, u1]) {
      if (u - from <= fine * 1e-3 && u !== u1) continue;
      strip(from, u, live.slice());
      from = u;
    }
  }
  const round = sheet.turn > 0 && first.length > 0 && Math.abs(lastU - first[0]!.u[0] - sheet.turn) < 1e-6 * sheet.turn;
  meet(last, round ? first : []);
  // 첫 줄의 왼쪽은 처음에 이미 더했다
  if (round) for (const c of first) c.edge -= (c.hi[0] - c.lo[0]) * sheet.tall;
  const no = new Map<number, number>();
  cells.forEach((c, i) => {
    const r = find(i);
    let k = no.get(r);
    if (k === undefined) no.set(r, (k = out.pieces.push({ state: c.state, area: 0, edge: 0 }) - 1));
    out.pieces[k]!.area += c.area;
    out.pieces[k]!.edge += c.edge;
    c.piece = k;
  });
  return out;
}
