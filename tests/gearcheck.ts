/**
 * 630차: 기어의 이(src/app/gearread.ts · gearmesh.ts)를 답을 손으로 아는 합성 기어로 견주는 도우미(실제 CAD 파일 아님). 잇수 · 모듈 · 압력각 · 전위에서 인벌류트의 식으로 이 하나를 그려 돌려 놓는다
 */
import type { P3, StepText } from './stepText';

export type Q = [number, number];
/** 둘레의 토막: 시작점과, 다음 점까지의 원호나 지나는 점들(3차 B-스플라인). 없으면 곧다 */
export interface Bit { p: Q; arc?: [number, number, boolean]; through?: Q[] }
export interface GearSpec {
  n: number;
  m: number;
  /** 압력각(도) · 전위 계수 · 이끝과 이뿌리의 계수 · 이뿌리의 둥글림(모듈의 몫) */
  a: number;
  x?: number;
  add?: number;
  ded?: number;
  fil?: number;
  /** 이끝 모따기(반지름 쪽, mm) · 이를 얇게 한 만큼(피치원에서, mm) */
  cham?: number;
  thin?: number;
  /** 옆면: 점들을 지나는 곡선 · 꺾은선 · 곧은 선 하나, 점의 수 */
  side?: 'curve' | 'poly' | 'line';
  k?: number;
  /** 있는 이의 수(없으면 모두) */
  have?: number;
}
export const inv = (t: number): number => Math.tan(t) - t;
/** 지은 표에서 바로 낸 답 */
export function gearTable({ n, m, a, x = 0, add = 1, ded = 1.25, thin = 0 }: GearSpec): { rb: number; ra: number; rf: number; eta: number; r: number } {
  const t = (a * Math.PI) / 180;
  const r = (m * n) / 2;
  const s = m * (Math.PI / 2 + 2 * x * Math.tan(t)) - thin;
  return { r, rb: r * Math.cos(t), ra: r + m * (add + x), rf: r - m * (ded - x), eta: s / (2 * r) + inv(t) };
}
const at = (r: number, t: number): Q => [r * Math.cos(t), r * Math.sin(t)];
/** 이 하나의 반쪽: 이뿌리의 가운데에서 이끝까지, (반지름, 이의 가운데에서 잰 각)으로. fil은 이뿌리의 둥글림(가운데와 반지름) */
export function halfTooth(g: GearSpec): { rs: number; re: number; half: (r: number) => number; fil: { c: [r: number, h: number]; rho: number; low: [number, number]; high: [number, number] } | null } {
  const { rb, ra, rf, eta } = gearTable(g);
  const half = (r: number): number => (r > rb ? eta - inv(Math.acos(rb / r)) : eta);
  const re = ra - (g.cham ?? 0);
  let rho = (g.fil ?? 0) * g.m;
  for (; rho > 1e-3 * g.m; rho *= 0.8) {
    // 둥글림의 가운데: 옆면에서 rho, 이뿌리원에서 rho 떨어진 점. 기초원 아래의 옆면은 반지름을 따라간 곧은 선이다
    const spot = (r: number): { c: number; h: number } => {
      // 옆면의 바깥 법선: 인벌류트는 기초원에 닿는 선을 따라간다
      const p = at(r, half(r));
      const w = r > rb ? half(r) + Math.acos(rb / r) : half(r);
      const q = [p[0] - rho * Math.sin(w), p[1] + rho * Math.cos(w)];
      return { c: Math.hypot(q[0]!, q[1]!), h: Math.atan2(q[1]!, q[0]!) };
    };
    let [lo, hi] = [rf, re];
    if (spot(hi).c < rf + rho) continue;
    for (let i = 0; i < 80; i++) {
      const v = (lo + hi) / 2;
      if (spot(v).c < rf + rho) lo = v;
      else hi = v;
    }
    const { c, h } = spot(hi);
    if (h >= Math.PI / g.n) continue;
    return { rs: hi, re, half, fil: { c: [c, h], rho, low: [rf, h], high: [hi, half(hi)] } };
  }
  return { rs: rf, re, half, fil: null };
}
/** 온 둘레(반시계). turn은 첫 이의 가운데가 놓이는 각 */
export function gearLoop(g: GearSpec, turn = 0): Bit[] {
  const { rb, ra, rf } = gearTable(g);
  const { rs, re, half, fil } = halfTooth(g);
  const have = g.have ?? g.n;
  const k = g.k ?? 9;
  const base = Math.max(rs, rb);
  // 옆면의 점들: 기초원 쪽이 더 굽으므로 굴린 각을 고르게 나눈다
  const roll = (r: number): number => Math.sqrt(Math.max(0, (r / rb) ** 2 - 1));
  const radii = Array.from({ length: k }, (_, i) => (i === k - 1 ? re : i ? rb * Math.sqrt(1 + (roll(base) + ((roll(re) - roll(base)) * i) / (k - 1)) ** 2) : base));
  const out: Bit[] = [];
  for (let i = 0; i < have; i++) {
    const c = turn + (2 * Math.PI * i) / g.n;
    const [lo, hi] = [(r: number): Q => at(r, c - half(r)), (r: number): Q => at(r, c + half(r))];
    const up = radii.map(lo);
    const down = [...radii].reverse().map(hi);
    const flank = (l: Q[]): Bit[] => (g.side === 'line' ? [{ p: l[0]! }] : g.side === 'poly' ? l.slice(0, -1).map((p) => ({ p })) : [{ p: l[0]!, through: l }]);
    // 이뿌리원에서 올라온다
    if (fil) out.push({ p: at(rf, c - fil.c[1]), arc: [...at(fil.c[0], c - fil.c[1]), false] });
    else out.push({ p: at(rf, c - half(rf)) });
    if (fil && rs < rb - 1e-9) out.push({ p: lo(rs) });
    if (!fil && rf >= rb) out.pop();
    out.push(...flank(up));
    // 45°로 딴 이끝: 들어간 만큼 이끝의 폭도 준다
    if (g.cham) out.push({ p: up[k - 1]! }, { p: at(ra, c - half(re) + g.cham / ra), arc: [0, 0, true] }, { p: at(ra, c + half(re) - g.cham / ra) });
    else out.push({ p: up[k - 1]!, arc: [0, 0, true] });
    out.push(...flank(down));
    if (fil && rs < rb - 1e-9) out.push({ p: hi(base) });
    else if (!fil && rf < rb) out.push({ p: hi(base) });
    // 내려가 다음 이까지 이뿌리원을 따라간다
    if (fil) out.push({ p: hi(rs), arc: [...at(fil.c[0], c + fil.c[1]), false] }, { p: at(rf, c + fil.c[1]), arc: [0, 0, true] });
    else out.push({ p: rf < rb ? at(rf, c + half(rf)) : down[k - 1]!, arc: [0, 0, true] });
  }
  // 길이가 없는 토막은 뺀다
  return out.filter(({ p }, i) => { const q = out[(i + 1) % out.length]!.p; return Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-9 * ra; });
}
/** 점들을 지나는 B-스플라인의 조절점과 매듭 */
function spline(l: readonly Q[]): { deg: number; poles: Q[]; knots: [number, number][] } {
  const [n, deg] = [l.length, Math.min(3, l.length - 1)];
  const u = [0];
  for (let i = 1; i < n; i++) u.push(u[i - 1]! + Math.hypot(l[i]![0] - l[i - 1]![0], l[i]![1] - l[i - 1]![1]));
  const all = u[n - 1]!;
  const t = u.map((v) => v / all);
  const mid = Array.from({ length: n - deg - 1 }, (_, j) => t.slice(j + 1, j + 1 + deg).reduce((s, v) => s + v, 0) / deg);
  const U = [...Array.from({ length: deg + 1 }, () => 0), ...mid, ...Array.from({ length: deg + 1 }, () => 1)];
  const basis = (i: number, p: number, v: number): number => (p === 0 ? ((v >= U[i]! && v < U[i + 1]!) || (v === 1 && U[i]! < 1 && U[i + 1]! === 1) ? 1 : 0) : (U[i + p]! > U[i]! ? ((v - U[i]!) / (U[i + p]! - U[i]!)) * basis(i, p - 1, v) : 0) + (U[i + p + 1]! > U[i + 1]! ? ((U[i + p + 1]! - v) / (U[i + p + 1]! - U[i + 1]!)) * basis(i + 1, p - 1, v) : 0));
  const M = t.map((v, r) => [...Array.from({ length: n }, (_, i) => basis(i, deg, v)), ...l[r]!]);
  for (let c = 0; c < n; c++) {
    const q = M.slice(c).reduce((b, row, i) => (Math.abs(row[c]!) > Math.abs(M[b]![c]!) ? c + i : b), c);
    [M[c], M[q]] = [M[q]!, M[c]!];
    for (let r = 0; r < n; r++) if (r !== c) { const f = M[r]![c]! / M[c]![c]!; for (let k = c; k < n + 2; k++) M[r]![k]! -= f * M[c]![k]!; }
  }
  return { deg, poles: M.map((row, i) => [row[n]! / row[i]!, row[n + 1]! / row[i]!]), knots: [[0, deg + 1], ...mid.map((v): [number, number] => [v, 1]), [1, deg + 1]] };
}
/** 그린 옆면의 점들(아래에서 위로): 곡선이면 그 곡선 위, 꺾은선이면 선 위 */
export function drawnFlank(g: GearSpec, many = 200): Q[] {
  const L = gearLoop({ ...g, have: 1 });
  const { rf } = gearTable(g);
  const start = L.findIndex((b) => b.through);
  if (start >= 0) {
    const { deg, poles, knots } = spline(L[start]!.through!);
    const U = knots.flatMap(([v, n]) => Array.from({ length: n }, () => v));
    return Array.from({ length: many + 1 }, (_, i): Q => {
      const v = Math.min(i / many, 1 - 1e-12);
      let k = deg;
      while (k < poles.length - 1 && U[k + 1]! <= v) k++;
      const d = Array.from({ length: deg + 1 }, (_, j): Q => [...poles[k - deg + j]!]);
      for (let r = 1; r <= deg; r++) for (let j = deg; j >= r; j--) { const a = (v - U[j + k - deg]!) / (U[j + 1 + k - r]! - U[j + k - deg]!); d[j] = [d[j - 1]![0] * (1 - a) + d[j]![0] * a, d[j - 1]![1] * (1 - a) + d[j]![1] * a]; }
      return d[deg]!;
    });
  }
  // 꺾은선: 첫 이의 아래쪽 옆면의 곧은 토막들
  const top = L.findIndex((b) => b.arc && b.arc[0] === 0 && b.arc[1] === 0 && Math.hypot(...b.p) > rf * 1.0001);
  const l = L.slice(0, top + 1).filter((b, i, all) => !b.arc || i === all.length - 1).map((b) => b.p);
  return l.slice(1).flatMap((q, i) => Array.from({ length: 20 }, (_, k): Q => [l[i]![0] + ((q[0] - l[i]![0]) * k) / 20, l[i]![1] + ((q[1] - l[i]![1]) * k) / 20]));
}
/** 층마다 둘레(반시계)와 높이 */
export interface Layer { loop: Bit[]; h: number }
/** 층들을 아래에서 위로 쌓은 닫힌 입체. 위아래 층의 둘레는 한쪽이 다른 쪽의 속에 든다. holes는 온 높이를 지나는 둘레들(시계). patch면 굽은 옆면을 B_SPLINE_SURFACE로 */
export function stacked(w: StepText, layers: readonly Layer[], holes: readonly Bit[][] = [], patch = false): number {
  const faces: number[] = [];
  const num = (v: number): string => { const s = v.toPrecision(15); return /[.e]/.test(s) ? s.replace('e', 'E') : `${s}.`; };
  const at3 = ([x, y]: Q, z: number): P3 => [x, y, z];
  type Edges = [number, boolean][];
  /** 옆면들을 짓고 아래와 위의 모서리를 돌려준다 */
  const wall = (L: readonly Bit[], z0: number, z1: number): [Edges, Edges] => {
    const curves = L.map((b) => (b.through ? spline(b.through) : null));
    const bs = (c: NonNullable<(typeof curves)[number]>, z: number): number => w.add('B_SPLINE_CURVE_WITH_KNOTS', `'',${c.deg},(${c.poles.map((p) => `#${w.pt(at3(p, z))}`).join(',')}),.UNSPECIFIED.,.F.,.F.,(${c.knots.map((q) => q[1]).join(',')}),(${c.knots.map((q) => num(q[0])).join(',')}),.UNSPECIFIED.`);
    const [B, T] = [z0, z1].map((z) => L.map(({ p }) => w.vertex(at3(p, z)))) as [number[], number[]];
    const edge = (i: number, z: number, V: number[]): [number, boolean] => {
      const { p, arc } = L[i]!;
      const j = (i + 1) % L.length;
      const c = curves[i];
      if (c) return [w.edge(V[i]!, V[j]!, bs(c, z)), true];
      if (!arc) return [w.edge(V[i]!, V[j]!, w.line(at3(p, z), at3(L[j]!.p, z))), true];
      return [w.edge(V[arc[2] ? i : j]!, V[arc[2] ? j : i]!, w.circle([arc[0], arc[1], z], Math.hypot(p[0] - arc[0], p[1] - arc[1]))), arc[2]];
    };
    const eb = L.map((_, i) => edge(i, z0, B));
    const et = L.map((_, i) => edge(i, z1, T));
    const up = L.map(({ p }, i) => w.edge(B[i]!, T[i]!, w.line(at3(p, z0), at3(p, z1))));
    L.forEach(({ p, arc }, i) => {
      const j = (i + 1) % L.length;
      const q = L[j]!.p;
      const c = curves[i];
      const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
      const surf = c ? (patch
        ? w.add('B_SPLINE_SURFACE_WITH_KNOTS', `'',${c.deg},1,(${c.poles.map((o) => `(${[z0, z1].map((z) => `#${w.pt(at3(o, z))}`).join(',')})`).join(',')}),.UNSPECIFIED.,.F.,.F.,.F.,(${c.knots.map((o) => o[1]).join(',')}),(2,2),(${c.knots.map((o) => num(o[0])).join(',')}),(0.,1.),.UNSPECIFIED.`)
        : w.add('SURFACE_OF_LINEAR_EXTRUSION', `'',#${bs(c, z0)},#${w.add('VECTOR', `'',#${w.dir([0, 0, 1])},1.`)}`))
        : arc ? w.add('CYLINDRICAL_SURFACE', `'',#${w.ax2([arc[0], arc[1], 0])},${Math.hypot(p[0] - arc[0], p[1] - arc[1])}`) : w.plane(at3(p, z0), [(q[1] - p[1]) / l, -(q[0] - p[0]) / l, 0], [0, 0, 1]);
      faces.push(w.face([w.bound(w.loop([w.oe(...eb[i]!), w.oe(up[j]!, true), w.oe(et[i]![0], !et[i]![1]), w.oe(up[i]!, false)]))], surf, arc ? arc[2] : true));
    });
    return [eb, et];
  };
  const on = (l: Edges, outer: boolean): number => w.bound(w.loop(l.map(([e, s]) => w.oe(e, s))), outer);
  const back = (l: Edges, outer: boolean): number => w.bound(w.loop([...l].reverse().map(([e, s]) => w.oe(e, !s))), outer);
  const far = (L: readonly Bit[]): number => Math.max(...L.map(({ p }) => Math.hypot(p[0], p[1])));
  let z = 0;
  const sides = layers.map(({ loop, h }) => { const got = wall(loop, z, z + h); z += h; return { got, z, far: far(loop) }; });
  const bores = holes.map((l) => wall(l, 0, z));
  faces.push(w.face([back(sides[0]!.got[0], true), ...bores.map(([b]) => back(b, false))], w.plane([0, 0, 0], [0, 0, -1])));
  for (let i = 1; i < sides.length; i++) {
    const [a, b] = [sides[i - 1]!, sides[i]!];
    faces.push(a.far > b.far ? w.face([on(a.got[1], true), back(b.got[0], false)], w.plane([0, 0, a.z])) : w.face([back(b.got[0], true), on(a.got[1], false)], w.plane([0, 0, a.z], [0, 0, -1])));
  }
  faces.push(w.face([on(sides[sides.length - 1]!.got[1], true), ...bores.map(([, t]) => on(t, false))], w.plane([0, 0, z])));
  return w.solid(faces, '');
}
/** 도는 쪽을 뒤집은 둘레 */
export const reversed = (L: readonly Bit[]): Bit[] => L.map((_, k) => {
  const i = (L.length - k) % L.length;
  const was = L[(i - 1 + L.length) % L.length]!;
  return { p: L[i]!.p, ...(was.arc ? { arc: [was.arc[0], was.arc[1], !was.arc[2]] as [number, number, boolean] } : {}), ...(was.through ? { through: [...was.through].reverse() } : {}) };
});
/** 원(반 바퀴 둘). 구멍이면 시계로 */
export const ringOf = (r: number, hole = false, [x, y]: Q = [0, 0]): Bit[] => (hole ? [{ p: [x + r, y], arc: [x, y, false] }, { p: [x - r, y], arc: [x, y, false] }] : [{ p: [x + r, y], arc: [x, y, true] }, { p: [x - r, y], arc: [x, y, true] }]);
/** 축 구멍이 난 평기어 */
export const gearSolid = (g: GearSpec, wide: number, { turn = 0, bore = 0.25 * (g.n * g.m) / 2, patch = false } = {}) => (w: StepText): number => stacked(w, [{ loop: gearLoop(g, turn), h: wide }], bore > 0 ? [ringOf(bore, true)] : [], patch);
