/**
 * 면 하나를 다른 것들이 덮은 데와 남은 데로 나누기(615차 — 순수, DOM 없음. 칠할 넓이 coat.ts가 쓴다). 면을 두 수 (u, v)로 편 평면에서, 그 면의 테두리와 덮은 것들의 테두리가 꺾이거나 만나는 u마다 세로로 잘라
 * 사다리꼴들로 나눈다. 넓이는 사다리꼴의 식에서 바로 나오고(칸으로 어림하지 않는다), 이웃한 사다리꼴을 이으면 남은 데가 몇 조각인지도 안다.
 *
 * - 안팎은 세로줄이 테두리를 몇 번 지났는지의 홀짝이라, 둘레로 도는 벽(원기둥 · 원뿔을 편 것)에서는 u가 한 바퀴 이어져도 그대로다
 * - 넓이와 길이의 배율이 v에 따라 다른 면(원뿔)은 넓이의 원시함수를 받는다: v의 이차식까지 심프슨 식이 꼭 맞는다
 * - 세로줄에 걸리는 테두리가 많으면(구멍 난 큰 판) 꼭짓점이 없는 높이에서 가로띠로 나눈다(616차): 띠 하나에서는 그 띠에 든 테두리의 u에서만 자르고, 띠의 맨 위가 무엇의 안인지를 다음 띠가 이어받는다.
 *   한 띠로 두면 구멍마다의 세로줄이 온 판을 가로질러, 구멍이 네 배면 사다리꼴이 여덟 배였다
 * 일의 양: 테두리 점의 수 × 세로줄이 한 띠에서 만나는 테두리의 수(많아야 스물 남짓)
 */
/** 테두리 토막. layer 0은 면 자신, 1부터는 덮은 것 */
export interface Hem {
  a: readonly [number, number];
  b: readonly [number, number];
  layer: number;
}
/** 사다리꼴: u0 ~ u1에서 아래 lo · 위 hi(두 끝의 v). 위아래의 테두리가 그대로인 동안은 하나로 이어진다. state는 0 남은 데, k 덮은 것의 번호 */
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
  /** 아래와 위의 테두리 토막 번호. 음수는 띠의 경계다(테두리가 아니다) */
  rails: [number, number];
}
export interface Carved {
  cells: Cell[];
  /** 가로띠마다: cells의 어디부터 어디까지인지와 그 위의 경계(v). 띠 안에서는 u의 차례다 */
  rows: { from: number; to: number; top: number }[];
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
  /** 이 줄을 아래로 두고 지금 이어지는 사다리꼴 */
  cell?: Cell;
}
const at = (l: Line, u: number): number => l.v0 + (u - l.u0) * l.k;
/** 한 띠의 세로줄에 이만큼은 걸리게 둔다 */
const FEW = 3;
/** 둘레로 도는 벽에서 사다리꼴 하나의 가장 넓은 폭: 네 귀를 곧게 이어 그리므로 삼각형으로 나눈 호(20°)보다 넓히지 않는다 */
const WIDE = Math.PI / 9;
/** 띠의 경계들: 세로줄 하나에 걸리는 수가 FEW쯤 되게, 꼭짓점의 높이들 사이에서 가장 넓은 틈에 둔다 */
function shelves(lines: readonly Line[], span: number, fine: number): number[] {
  const live = lines.reduce((n, l) => n + l.u1 - l.u0, 0) / (span || 1);
  const many = Math.ceil(live / FEW);
  if (many < 3) return [];
  const marks = Float64Array.from(lines.flatMap((l) => [l.v0, at(l, l.u1)])).sort((p, q) => p - q);
  const out: number[] = [];
  for (let i = 1; i < many; i++) {
    const [from, to] = [i - 0.5, i + 0.5].map((k) => Math.floor((k * (marks.length - 1)) / many)) as [number, number];
    let best = from;
    for (let k = from; k < to; k++) if (marks[k + 1]! - marks[k]! > marks[best + 1]! - marks[best]!) best = k;
    const v = (marks[best]! + marks[best + 1]!) / 2;
    if (marks[best + 1]! - marks[best]! > 50 * fine && v > (out[out.length - 1] ?? -Infinity)) out.push(v);
  }
  return out;
}

/** 덮은 것 k는 layer가 k인 테두리의 안이고, both에 k가 있으면 layers보다 큰 그 번호의 테두리의 안이기도 해야 한다 */
export function carve(hems: readonly Hem[], layers: number, sheet: Sheet, fine: number, both: ReadonlyMap<number, number> = new Map()): Carved {
  const all: Line[] = [];
  let [most0, most1] = [Infinity, -Infinity];
  /** 곧추선 것까지의 꺾인 자리 */
  const corners: [u: number, v: number][] = [];
  for (const { a, b, layer } of hems) {
    const [p, q] = a[0] <= b[0] ? [a, b] : [b, a];
    corners.push([p[0], p[1]], [q[0], q[1]]);
    [most0, most1] = [Math.min(most0, p[0]), Math.max(most1, q[0])];
    if (q[0] - p[0] > fine * 1e-3) all.push({ id: all.length, u0: p[0], u1: q[0], v0: p[1], k: (q[1] - p[1]) / (q[0] - p[0]), layer });
  }
  const cells: Cell[] = [];
  const out: Carved = { cells, rows: [], area: new Array<number>(layers + 1).fill(0), pieces: [] };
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
  const inside = new Uint8Array(layers + both.size + 1);
  const shelf = shelves(all, most1 - most0, fine);
  // 띠마다의 테두리와 꺾인 자리. 경계를 지나는 테두리는 거기서 두 띠로 나눈다
  const many = shelf.length + 1;
  const parts = Array.from({ length: many }, () => ({ lines: [] as Line[], stops: [] as number[] }));
  /** v가 든 띠 */
  const rowOf = (v: number): number => {
    let [lo, hi] = [0, shelf.length];
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (shelf[mid]! < v) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };
  for (const [u, v] of corners) parts[rowOf(v)]!.stops.push(u);
  for (const l of all) {
    const [r0, r1] = [rowOf(l.v0), rowOf(at(l, l.u1))];
    if (r0 === r1) {
      parts[r0]!.lines.push(l);
      continue;
    }
    const s = r0 < r1 ? 1 : -1;
    // 잘린 토막은 식은 그대로 두고 어디서 어디까지인지만 다르다
    let from = l.u0;
    for (let r = r0; ; r += s) {
      const to = r === r1 ? l.u1 : Math.min(l.u1, Math.max(from, l.u0 + (shelf[s > 0 ? r : r - 1]! - l.v0) / l.k));
      if (to - from > fine * 1e-3) parts[r]!.lines.push({ ...l, u0: from, u1: to, v0: at(l, from) });
      parts[r]!.stops.push(from, to);
      if (r === r1) break;
      from = to;
    }
  }
  /** 바로 아래 띠의 맨 위: u의 구간마다 무엇의 안인지(own은 면 자신)와 거기 닿은 사다리꼴 하나 */
  interface Sill { u0: number; u1: number; own: boolean; over: readonly number[]; cell: Cell | null }
  let sills: Sill[] = [];
  for (let r = 0; r < many; r++) {
    const { lines, stops } = parts[r]!;
    const [floor, roof] = [r ? shelf[r - 1]! : -Infinity, r < shelf.length ? shelf[r]! : Infinity];
    const begin = cells.length;
    const base = sills;
    sills = [];
    let sill = 0;
    /** 띠의 바닥에서 이어지는 사다리꼴 */
    let ground: Cell | undefined;
    for (const b of base) stops.push(b.u0, b.u1);
    if (many > 1 && sheet.turn) for (let u = most0; u < most1; u += WIDE) stops.push(u);
    stops.sort((p, q) => p - q);
    lines.sort((p, q) => p.u0 - q.u0);
    let first: Cell[] = [];
    let last: Cell[] = [];
    let lastU = NaN;
    let live: Line[] = [];
    let next = 0;
    const strip = (u0: number, u1: number, order: Line[]): void => {
      const mid = (u0 + u1) / 2;
      order.sort((p, q) => at(p, mid) - at(q, mid));
      /** 지금 안에 든 덮은 것들(대개 하나나 둘) */
      const over: number[] = [];
      const row: Cell[] = [];
      /** 줄이 없으면(null) 띠의 경계다 */
      let open: { line: Line | null; state: number } | null = null;
      while (sill < base.length && base[sill]!.u1 <= mid) sill++;
      const under = sill < base.length && base[sill]!.u0 <= mid ? base[sill]! : null;
      const shut = (line: Line | null): void => {
        if (!open) return;
        const low = open.line;
        const [lo, hi] = [(u: number): number => (low ? at(low, u) : floor), (u: number): number => (line ? at(line, u) : roof)];
        const { state } = open;
        open = null;
        const [l0, l1, h0, h1] = [lo(u0), lo(u1), hi(u0), hi(u1)];
        if (Math.max(h0 - l0, h1 - l1) <= fine) return;
        const top = line ? line.id : -r - 1;
        let c = low ? low.cell : ground;
        if (c && c.u[1] === u0 && c.rails[1] === top && c.state === state && (!sheet.turn || u1 - c.u[0] < 1.001 * WIDE)) [c.u[1], c.lo[1], c.hi[1]] = [u1, l1, h1];
        else {
          c = { u: [u0, u1], lo: [l0, l1], hi: [h0, h1], state, area: 0, edge: 0, piece: cells.length, rails: [low ? low.id : -r, top] };
          up.push(cells.push(c) - 1);
          if (low) low.cell = c;
          else ground = c;
        }
        const thick = (u: number): number => sheet.sum(hi(u)) - sheet.sum(lo(u));
        const area = ((thick(u0) + 4 * thick(mid) + thick(u1)) * (u1 - u0)) / 6;
        c.area += area;
        out.area[state]! += area;
        if (low) c.edge += Math.hypot((u1 - u0) * sheet.wide((l0 + l1) / 2), (l1 - l0) * sheet.tall);
        if (line) c.edge += Math.hypot((u1 - u0) * sheet.wide((h0 + h1) / 2), (h1 - h0) * sheet.tall);
        row.push(c);
      };
      const stateNow = (): number => {
        let state = inside[0] ? 0 : -1;
        if (state === 0) for (const k of over) if (k <= layers && (!state || k < state) && (!both.has(k) || inside[both.get(k)!])) state = k;
        return state;
      };
      if (under) {
        inside[0] = +under.own;
        for (const k of under.over) (inside[k] = 1), over.push(k);
        const state = stateNow();
        if (state >= 0) open = { line: null, state };
      }
      for (const l of order) {
        inside[l.layer]! ^= 1;
        if (l.layer) {
          if (inside[l.layer]) over.push(l.layer);
          else over.splice(over.indexOf(l.layer), 1);
        }
        const state = stateNow();
        const had = open as { line: Line | null; state: number } | null;
        if (had && had.state === state) continue;
        shut(l);
        if (state >= 0) open = { line: l, state };
      }
      const before = row.length;
      if (r < shelf.length) shut(null);
      if (r < shelf.length && (inside[0] || over.length)) {
        const cell = row.length > before ? row[row.length - 1]! : null;
        const had = sills[sills.length - 1];
        // 이웃한 줄도 같은 것의 안이고 거기서 이어지면 한 구간이다: 아래의 세로줄을 위로 옮기지 않는다
        if (had && had.u1 === u0 && had.own === !!inside[0] && had.over.length === over.length && had.over.every((k) => inside[k]) && !had.cell === !cell && (!cell || had.cell === cell || roof - Math.max(had.cell!.lo[1], cell.lo[0]) > 20 * fine)) [had.u1, had.cell] = [u1, cell];
        else sills.push({ u0, u1, own: !!inside[0], over: over.slice(), cell });
      }
      inside[0] = 0;
      for (const k of over) inside[k] = 0;
      // 아래 띠의 사다리꼴과 잇는다: 같은 데의 위아래다
      if (r && under?.cell && row[0]?.rails[0] === -r && (Math.min(u1, under.u1) - Math.max(u0, under.u0)) * sheet.wide(floor) > 20 * fine) up[find(row[0].piece)] = find(under.cell.piece);
      // 이어진 사다리꼴은 제 자신과 맞닿는다: 끝난 것과 새로 난 것만 본다
      if (lastU === u0) meet(last.filter((c) => c.u[1] === u0), row.filter((c) => c.u[0] === u0));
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
      if (!live.length && !base.length) continue;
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
    out.rows.push({ from: begin, to: cells.length, top: roof });
  }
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
