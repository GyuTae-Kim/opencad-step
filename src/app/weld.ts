/**
 * 용접할 수 있는 이음 찾기(603차 — 순수, DOM 없음. 검사 워커 check.worker.ts가 화면 밖에서 돌린다): 맞닿았거나 정한 틈 안에 있는 두 바디에서 닿은 자리의 가장자리를 따라가, 두 벽이 이루는 꼴과 길이를 잰다.
 * 용접인지는 말하지 않는다: 손이 닿는 가장자리가 어디에 얼마나 있는지까지다. 무엇을 때울지와 다리 길이는 사람이 정한다(weldtable.ts)
 *
 * - 가장자리: 닿은 자리의 테두리는 한쪽 면의 모서리 가운데 상대의 면 위에 놓인 데다. 그래서 두 바디의 모서리를 저마다 상대의 면에 대어 본다. 구간의 끝은 상대의 모서리와 만나는 자리를 식으로 구한다
 *   모서리 바로 안쪽이 상대에 닿을 때만 테두리고, 모서리 너머도 닿으면(한 평면을 나눈 금) 테두리가 아니다. 두 바디가 함께 끝나는 데는 한 번만 센다
 * - 벽: 가장자리에서 올라가는 두 벽의 각을 공기 쪽으로 잰다. 둥글린 모 · 모따기 · 개선처럼 두께보다 좁은 면은 지나 그 다음의 벽을 본다
 * - 끝과 옆: 닿은 면이 그 부품의 잘린 끝인지(벽을 뚫은 두께가 닿은 쪽의 깊이보다 얇음) 넓은 옆인지로 이음의 꼴을 가른다. 끝과 옆이면 모서리(필릿)나 귀, 끝과 끝이면 맞대기나 귀, 옆과 옆이면 겹치기, 끝을 둥근 옆에 붙인 고리면 새들
 * - 쪽: 판의 두 끝(두께만큼의 짧은 가장자리)을 빼고 남은 줄이 저마다 한 쪽이다. 각관처럼 끊기지 않는 둘레는 한 쪽이다. 속이 빈 데의 안쪽 둘레는, 깊이가 너비보다 크면 손이 닿지 않는 것으로 보고 뺀다
 * - 벌어진 데: 폭이 같은 각관의 T처럼 잘린 끝의 바깥 둘레 밑에서 상대의 둥글린 모가 벽 두께의 2.5배 안으로 물러난 데도 그 둘레에 넣는다(얼마인지 따로 적는다)
 * - 끝이 뾰족한 V 홈을 받침 없이 맞댄 것(605차): 닿은 면이 없이 두 모서리가 한 금에서 만난다. 두 판이 한 평면으로 이어질 때만 맞대기로 보고, 금의 앞뒤가 저마다 한 쪽이다. 귀끼리 만난 상자는 스치는 짝이다
 * - 모서리 하나로만 닿은 것(기울여 세운 판)은 그 모서리의 두 쪽이다. 둥근 면이 선이나 점으로 스치는 짝과, 서로 파고든 짝은 가장자리가 없어 세지 못하고 그 수를 돌려준다
 * - 세 부품이 모인 금(604차): 부품 둘씩 보면 같은 금이 두세 이음에 든다. 둘레가 모두 살이면 살대가 서는 자리의 구석처럼 닿을 데가 없어 이음에서 빼고(얼마인지 적는다), 공기가 남으면 한 줄의 용접이라 어느 이음과 겹치는지 적어
 *   합에서 한 번만 센다(weldtable.ts)
 * - 볼트로 죈 짝(fasten.ts)과 축과 구멍으로 끼운 짝(닿은 원기둥을 한 바퀴 두른 것)은 까닭을 단다. 처음에는 끄고, 사람이 켤 수 있다
 *
 * 일의 양: 상자가 닿는 짝마다, 그 자리에 걸친 두 쪽의 모서리의 수의 곱(만나는 자리)과 구간마다 상대의 삼각형 나무에서 곁의 것 몇 개
 */
import { type Bvh, buildBvh, raycastTriangles } from 'opencad-viewer3d/bvh';
import { closestSegSeg } from 'opencad-viewer3d/closest';
import { arcPiece, bsplineEval, bsplineSamples, type CurveEval, edgeCurve, ellipseEval } from '../edgecurve';
import { shapeKind } from '../facekind';
import { offQuadric, type Quadric } from '../quadric';
import type { FastenResult } from './fasten';
import { along, cross, dot, type FitSeat, len, placing, sub, unit, type V3 } from './fits';
import type { HoleShape } from './holes';

/** 모서리(필릿 — T와 구석) · 맞대기 · 겹치기 · 귀 · 새들 */
export type WeldKind = 'fillet' | 'butt' | 'lap' | 'corner' | 'saddle';
/** 처음에 끄는 까닭: 볼트로 죈 짝, 축과 구멍으로 끼운 짝 */
export type WeldWhy = 'bolt' | 'fit';
export interface WeldSide {
  /** 길이(세계 좌표의 단위) */
  long: number;
  /** 그릴 선분들(at에서 잰 xyz 쌍) */
  segs: Float32Array;
  /** 토치를 대어 볼 줄들(611차 — torch.ts) */
  path?: WeldPath[];
}
/** 이음의 이어진 줄 하나: 점마다 여섯 수 — 자리(at에서 잰 것)와, 그 자리에서 두 벽 사이를 반으로 가르는 쪽(단위). 굽은 줄은 2.5°마다 */
export type WeldPath = Float32Array;
/** 다른 이음의 쪽과 같은 금(604차): 쪽마다 제 줄을 따라 잰 구간. 쪽 −1은 두 끝 */
export interface WeldShare {
  side: number;
  /** 겹친 이음(nth)과 그 쪽 */
  joint: number;
  theirs: number;
  from: number;
  to: number;
}
export interface WeldJoint {
  /** 찾은 차례 */
  nth: number;
  /** 두 자리(보낸 차례). 끝과 옆이면 a가 끝을 붙인 것이다 */
  a: number;
  b: number;
  kind: WeldKind;
  /** 두 벽이 이루는 각(라디안): 가장 좁은 데와 넓은 데. 겹치기는 [0, 0] */
  angle: [number, number];
  /** 두 부품의 그 자리의 두께 */
  ta: number;
  tb: number;
  /** 긴 쪽부터 */
  sides: WeldSide[];
  /** 두 끝까지 한 바퀴 돌린 길이와, 쪽들에 들지 않은 끝의 선분들 */
  round: number;
  ends: Float32Array;
  endPath?: WeldPath[];
  /** 속이 빈 데라 뺀 안쪽 둘레 */
  inner: number;
  /** 다른 부품이 덮어 뺀 데(쪽과 두 끝 — 604차) */
  hid: number;
  shared?: WeldShare[];
  /** 쪽들의 길이 가운데 벌어진 데 */
  flare: number;
  /** 모서리 하나로만 닿았다 */
  line?: true;
  /** 가장 벌어진 틈 */
  gap: number;
  /** 이름표를 달 자리(가장 긴 쪽의 가운데)와, 그 자리에서 두 벽 사이로 보는 쪽 */
  at: V3;
  out: V3;
  /** 닿은 면들(제 형상의 면 번호) */
  faces: [number[], number[]];
  why?: WeldWhy;
}
export interface WeldResult {
  joints: WeldJoint[];
  /** 서로 파고들어 가장자리를 찾지 못한 짝과, 선이나 점으로만 스치는 짝의 수 */
  bare: [number, number][];
  graze: number;
  /** 볼트 · 너트 · 와셔라 보지 않은 자리와, 비틀어 놓아 읽지 못한 자리 */
  fasteners: number;
  unread: number;
}
export type WeldShape = HoleShape & { curveStart?: Uint32Array; curves?: Float64Array };
export interface WeldRequest {
  id: number;
  type: 'welds';
  shapes: WeldShape[];
  seats: FitSeat[];
  /** 닿은 것으로 볼 틈과 1 mm(장면 단위) */
  gap: number;
  mm: number;
}
export type WeldResponse = { id: number; type: 'progress'; done: number; total: number } | { id: number; type: 'welds'; result: WeldResult } | { id: number; type: 'error'; message: string };

const DEG = Math.PI / 180;
const TURN = 2 * Math.PI;
/** 가장자리 안팎을 볼 걸음(mm)과, 파일과 float32 좌표의 흔들림(mm) */
const STEP = 0.02;
const NOISE = 2e-3;
/** 두 면이 마주 본다고 볼 각의 코사인: 식이 있으면 0.25°(둥글린 모가 접해 나가는 데를 닿은 것으로 보지 않게), 삼각형으로 보면 10° */
const FACING = -Math.cos(0.25 * DEG);
const ROUGH = -Math.cos(10 * DEG);
/** 벌어진 데로 볼 깊이(벽 두께의 배) */
const FLARE = 2.5;

// ───────────────────────── 형상 하나 ─────────────────────────

export interface Edge {
  /** u는 0 ~ 1 */
  at(u: number): V3;
  /** 도함수(단위가 아니다) */
  tan(u: number): V3;
  long(a: number, b: number): number;
  foot(p: V3): number;
  /** 곧은 선 */
  line: boolean;
  /** 꺾은선과 그 u, 꺾은선이 참 곡선에서 벗어난 만큼 */
  pts: V3[];
  us: number[];
  sag: number;
  lo: V3;
  hi: V3;
  /** 두 면과, 법선 × 접선에 곱하면 그 면의 안쪽을 보는 부호 */
  faces: { f: number; s: number }[];
}
export interface Solid {
  s: WeldShape;
  bvh: Bvh;
  faceOf: Int32Array;
  /** 면마다의 식(없으면 null)과 밖을 보게 하는 부호 */
  quads: (Quadric | null)[];
  sign: Float64Array;
  sag: number;
  edges: Edge[];
  /** 면마다의 모서리들 */
  rims: number[][];
  lo: V3;
  hi: V3;
}

const clampU = (u: number): number => Math.min(1, Math.max(0, u));
const mid = (a: V3, b: V3): V3 => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];

function edgeOf(s: WeldShape, e: number): Omit<Edge, 'faces'> | null {
  const [from, to] = [s.segStart[e]!, s.segStart[e + 1]!];
  if (to <= from) return null;
  const E = s.edges;
  const pts: V3[] = [];
  for (let k = from; k < to; k++) {
    if (k === from) pts.push([E[k * 6]!, E[k * 6 + 1]!, E[k * 6 + 2]!]);
    pts.push([E[k * 6 + 3]!, E[k * 6 + 4]!, E[k * 6 + 5]!]);
  }
  const box = (l: readonly V3[], by: number): [V3, V3] => [[0, 1, 2].map((k) => l.reduce((m, p) => Math.min(m, p[k]!), Infinity) - by) as V3, [0, 1, 2].map((k) => l.reduce((m, p) => Math.max(m, p[k]!), -Infinity) + by) as V3];
  if (s.edgeNames[s.edgeKinds[e]!] === 'line') {
    const P = s.edgeParams;
    const [a, b]: [V3, V3] = [[P[e * 8]!, P[e * 8 + 1]!, P[e * 8 + 2]!], [P[e * 8 + 5]!, P[e * 8 + 6]!, P[e * 8 + 7]!]];
    // 파일의 두 끝이 꺾은선의 것과 같을 때만(다른 뜻의 표면 꺾은선으로)
    const near = (p: V3, q: V3): boolean => len(sub(p, q)) <= 1e-4 * (1 + len(p));
    const ends: [V3, V3] = near(a, pts[0]!) && near(b, pts[pts.length - 1]!) ? [a, b] : near(b, pts[0]!) && near(a, pts[pts.length - 1]!) ? [b, a] : [pts[0]!, pts[pts.length - 1]!];
    const d = sub(ends[1], ends[0]);
    const l = len(d);
    if (!(l > 0)) return null;
    const [lo, hi] = box(ends, 0);
    return { at: (u) => along(ends[0], d, u), tan: () => d, long: (p, q) => l * (q - p), foot: (p) => clampU(dot(sub(p, ends[0]), d) / (l * l)), line: true, pts: ends, us: [0, 1], sag: 0, lo, hi };
  }
  const c = edgeCurve({ kinds: s.edgeKinds, params: s.edgeParams, ...(s.curveStart && s.curves ? { curveStart: s.curveStart, curves: s.curves } : {}) }, e, s.edgeNames);
  const closed = len(sub(pts[0]!, pts[pts.length - 1]!)) <= 1e-6 * (1 + len(pts[0]!));
  let ev: CurveEval | null = null;
  let [ta, tb] = [0, TURN];
  if (c?.kind === 'bspline') [ev, ta, tb] = [bsplineEval(c), c.ta, c.tb];
  else if (c) {
    const own = c.ta !== undefined && c.tb !== undefined;
    // 끝을 모르는 원은 한 바퀴일 때만 식으로
    if (own || closed) {
      const x = c.x && own ? c.x : sub(pts[0]!, c.center);
      ev = ellipseEval(c.kind === 'circle' ? { center: c.center, normal: c.normal, x, a: c.r, b: c.r } : { ...c, x: c.x })?.ev ?? null;
      if (own) [ta, tb] = [c.ta!, c.tb!];
    }
  }
  if (!ev) {
    // 식이 없으면 꺾은선을 길이로
    const at = [0];
    for (let k = 1; k < pts.length; k++) at.push(at[k - 1]! + len(sub(pts[k]!, pts[k - 1]!)));
    const all = at[at.length - 1]!;
    if (!(all > 0)) return null;
    const us = at.map((v) => v / all);
    const seg = (u: number): number => {
      let k = 0;
      while (k < us.length - 2 && us[k + 1]! <= u) k++;
      return k;
    };
    const [lo, hi] = box(pts, 0);
    return {
      at: (u) => { const k = seg(u); return along(pts[k]!, sub(pts[k + 1]!, pts[k]!), (u - us[k]!) / (us[k + 1]! - us[k]! || 1)); },
      tan: (u) => { const k = seg(u); return sub(pts[k + 1]!, pts[k]!); },
      long: (p, q) => all * (q - p),
      foot: (p) => {
        let [best, d] = [0, Infinity];
        for (let k = 0; k + 1 < pts.length; k++) {
          const w = sub(pts[k + 1]!, pts[k]!);
          const l = dot(w, w);
          const t = l > 0 ? clampU(dot(sub(p, pts[k]!), w) / l) : 0;
          const h = len(sub(p, along(pts[k]!, w, t)));
          if (h < d) [best, d] = [us[k]! + (us[k + 1]! - us[k]!) * t, h];
        }
        return best;
      },
      line: pts.length === 2, pts, us, sag: 0, lo, hi,
    };
  }
  const curve = ev;
  const at = (u: number): V3 => curve(ta + (tb - ta) * u)[0];
  const tan = (u: number): V3 => { const d = curve(ta + (tb - ta) * u)[1]; return [d[0] * (tb - ta), d[1] * (tb - ta), d[2] * (tb - ta)]; };
  // 꺾은선의 u: 원과 타원은 각으로 고르고, 스플라인은 매듭에 맞춘 표본에서
  const seeds = c?.kind === 'bspline' ? (bsplineSamples(c) ?? []).map((t) => (t - ta) / (tb - ta)).filter((u) => u >= 0 && u <= 1) : Array.from({ length: Math.max(9, pts.length) }, (_, k, n = Math.max(9, pts.length) - 1) => k / n);
  const us = [...new Set([0, ...seeds, 1])].sort((p, q) => p - q);
  const line = us.map(at);
  let sag = 0;
  for (let k = 1; k < pts.length; k++) {
    const m = mid(pts[k - 1]!, pts[k]!);
    let d = Infinity;
    for (let q = 0; q < line.length; q++) d = Math.min(d, len(sub(line[q]!, m)));
    if (d < Infinity) sag = Math.max(sag, len(sub(at(foot(m)), m)));
  }
  const cuts = us.length > 1 ? us : [0, 1];
  const [lo, hi] = box([...line, ...pts], sag);
  return { at, tan, long: (p, q) => {
    let n = 0;
    const all = [p, ...cuts.filter((u) => u > p && u < q), q];
    for (let k = 1; k < all.length; k++) n += Math.abs(arcPiece(curve, ta + (tb - ta) * all[k - 1]!, ta + (tb - ta) * all[k]!));
    return n;
  }, foot, line: false, pts: line, us, sag, lo, hi };
  function foot(p: V3): number {
    let [best, d] = [0, Infinity];
    for (let k = 0; k < us.length; k++) {
      const h = len(sub(line[k]!, p));
      if (h < d) [best, d] = [k, h];
    }
    let u = us[best]!;
    const [from2, to2] = [us[Math.max(0, best - 1)]!, us[Math.min(us.length - 1, best + 1)]!];
    for (let i = 0; i < 12; i++) {
      const [q, d1, d2] = curve(ta + (tb - ta) * u);
      const w = sub(q, p);
      const [g, h] = [dot(w, d1), dot(d1, d1) + dot(w, d2)];
      if (!(h > 0)) break;
      const next = Math.min(to2, Math.max(from2, u - g / h / (tb - ta)));
      if (Math.abs(next - u) < 1e-14) break;
      u = next;
    }
    return u;
  }
}

/** 형상의 면마다의 식과, 모서리마다의 두 면(깎기 표 mill.ts도 쓴다) */
export function solidOf(s: WeldShape): Solid {
  const { positions: P, indices: I, triStart, params: fp } = s;
  const nf = s.kinds.length;
  const nt = triStart[nf]!;
  const v3 = (i: number): V3 => { const v = (I ? I[i]! : i) * 3; return [P[v]!, P[v + 1]!, P[v + 2]!]; };
  const lo: V3 = [Infinity, Infinity, Infinity];
  const hi: V3 = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < P.length; i++) {
    const [v, k] = [P[i]!, i % 3];
    if (v < lo[k]!) lo[k] = v;
    if (v > hi[k]!) hi[k] = v;
  }
  const size = len(sub(hi, lo)) || 1;
  const faceOf = new Int32Array(nt);
  const quads: (Quadric | null)[] = [];
  const sign = new Float64Array(nf).fill(1);
  let sag = 0;
  for (let f = 0; f < nf; f++) {
    const kind = shapeKind(s, f, s.faceNames);
    const o = f * 8;
    const q: Quadric | null = ['plane', 'cylinder', 'cone', 'sphere', 'torus'].includes(kind) ? { kind: kind as Quadric['kind'], r1: fp[o]!, r2: fp[o + 1]!, a: unit([fp[o + 2]!, fp[o + 3]!, fp[o + 4]!]), o: [fp[o + 5]!, fp[o + 6]!, fp[o + 7]!] } : null;
    quads.push(q);
    let turn = 0;
    for (let t = triStart[f]!; t < triStart[f + 1]!; t++) {
      faceOf[t] = f;
      if (!q) continue;
      const [a, b, c] = [v3(t * 3), v3(t * 3 + 1), v3(t * 3 + 2)];
      const c0: V3 = [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3];
      const x = offQuadric(q, c0);
      turn += dot(cross(sub(b, a), sub(c, a)), x.n);
      if (q.kind !== 'plane') sag = Math.max(sag, Math.abs(x.d));
    }
    sign[f] = turn < 0 ? -1 : 1;
    if (!q) sag = Math.max(sag, 1.5e-3 * size);
  }
  // ── 모서리와 두 면: 꺾은선의 토막을 변으로 가진 삼각형 ──
  const name = (p: ArrayLike<number>, i: number): string => `${p[i]!},${p[i + 1]!},${p[i + 2]!}`;
  const owner = new Map<string, { e: number; k: number }>();
  const both = (a: string, b: string): string => (a < b ? `${a}|${b}` : `${b}|${a}`);
  const on = new Set<string>();
  const raw: (Omit<Edge, 'faces'> | null)[] = [];
  for (let e = 0; e < s.edgeKinds.length; e++) {
    raw.push(edgeOf(s, e));
    for (let k = s.segStart[e]!; k < s.segStart[e + 1]!; k++) {
      const [a, b] = [name(s.edges, k * 6), name(s.edges, k * 6 + 3)];
      on.add(a).add(b);
      owner.set(both(a, b), { e, k });
    }
  }
  const found = new Map<number, Map<number, { c: V3; m: V3 }>>();
  const nameOf = new Array<string | null>(P.length / 3);
  for (let i = 0; i < P.length; i += 3) {
    const n = name(P, i);
    nameOf[i / 3] = on.has(n) ? n : null;
  }
  for (let t = 0; t < nt; t++)
    for (let k = 0; k < 3; k++) {
      const [i, j, l] = [t * 3 + k, t * 3 + ((k + 1) % 3), t * 3 + ((k + 2) % 3)].map((x) => (I ? I[x]! : x)) as [number, number, number];
      const [a, b] = [nameOf[i], nameOf[j]];
      if (!a || !b) continue;
      const had = owner.get(both(a, b));
      if (!had) continue;
      const list = found.get(had.e) ?? new Map<number, { c: V3; m: V3 }>();
      found.set(had.e, list);
      const f = faceOf[t]!;
      // 솔기는 한 면이 두 번 쓴다: 양쪽이 같은 면이면 가장자리가 아니다
      if (list.has(f)) continue;
      list.set(f, { c: [P[l * 3]!, P[l * 3 + 1]!, P[l * 3 + 2]!], m: [(P[i * 3]! + P[j * 3]!) / 2, (P[i * 3 + 1]! + P[j * 3 + 1]!) / 2, (P[i * 3 + 2]! + P[j * 3 + 2]!) / 2] });
    }
  const out: Solid = { s, bvh: buildBvh('triangle', P, I), faceOf, quads, sign, sag, edges: [], rims: Array.from({ length: nf }, () => []), lo, hi };
  raw.forEach((e, no) => {
    const list = found.get(no);
    if (!e || list?.size !== 2) return;
    const faces = [...list].map(([f, { c, m }]) => {
      const u = e.foot(m);
      const n = normalAt(out, f, m);
      return { f, s: dot(cross(n, e.tan(u)), sub(c, m)) < 0 ? -1 : 1 };
    });
    out.edges.push({ ...e, faces });
    for (const { f } of faces) out.rims[f]!.push(out.edges.length - 1);
  });
  return out;
}

/** 면 f의 p 곁의 바깥 법선(형상의 좌표). 식이 없으면 가장 가까운 삼각형의 것 */
export function normalAt(x: Solid, f: number, p: V3): V3 {
  const q = x.quads[f];
  if (q) {
    const { n } = offQuadric(q, p);
    return x.sign[f]! < 0 ? [0 - n[0], 0 - n[1], 0 - n[2]] : n;
  }
  const { positions: P, indices: I, triStart } = x.s;
  let [best, d]: [V3, number] = [[0, 0, 1], Infinity];
  for (let t = triStart[f]!; t < triStart[f + 1]!; t++) {
    const [a, b, c] = [0, 1, 2].map((k) => { const v = (I ? I[t * 3 + k]! : t * 3 + k) * 3; return [P[v]!, P[v + 1]!, P[v + 2]!] as V3; }) as [V3, V3, V3];
    const h = len(sub([(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3], p));
    if (h >= d) continue;
    const n = cross(sub(b, a), sub(c, a));
    if (len(n) > 0) [best, d] = [unit(n), h];
  }
  return best;
}

// ───────────────────────── 놓인 바디 ─────────────────────────

class Placed {
  readonly k: number;
  readonly point: (p: V3) => V3;
  readonly back: (p: V3) => V3;
  private readonly way: (v: V3) => V3;
  readonly lo: V3 = [Infinity, Infinity, Infinity];
  readonly hi: V3 = [-Infinity, -Infinity, -Infinity];
  constructor(readonly x: Solid, seat: FitSeat) {
    const { s, point, way, back } = placing(seat);
    [this.k, this.point, this.way, this.back] = [s, point, way, back];
    for (let i = 0; i < 8; i++) {
      const p = point([i & 1 ? x.hi[0] : x.lo[0], i & 2 ? x.hi[1] : x.lo[1], i & 4 ? x.hi[2] : x.lo[2]]);
      for (let c = 0; c < 3; c++) {
        this.lo[c] = Math.min(this.lo[c]!, p[c]!);
        this.hi[c] = Math.max(this.hi[c]!, p[c]!);
      }
    }
  }
  private boxes: Float64Array | null = null;
  /** 모서리마다의 세계 상자(짝마다 다시 셈하지 않게) */
  edgeBoxes(): Float64Array {
    if (this.boxes) return this.boxes;
    const { edges } = this.x;
    const out = new Float64Array(edges.length * 6);
    edges.forEach((e, n) => {
      for (let c = 0; c < 3; c++) [out[n * 6 + c], out[n * 6 + 3 + c]] = [Infinity, -Infinity];
      for (let i = 0; i < 8; i++) {
        const p = this.point([i & 1 ? e.hi[0] : e.lo[0], i & 2 ? e.hi[1] : e.lo[1], i & 4 ? e.hi[2] : e.lo[2]]);
        for (let c = 0; c < 3; c++) {
          out[n * 6 + c] = Math.min(out[n * 6 + c]!, p[c]!);
          out[n * 6 + 3 + c] = Math.max(out[n * 6 + 3 + c]!, p[c]!);
        }
      }
    });
    return (this.boxes = out);
  }
  /** 방향을 세계로(단위) */
  dir(v: V3): V3 {
    return unit(this.way(v));
  }
  /** 세계의 방향을 형상으로(단위): 직교하는 변환의 역은 옮긴 것과 같다 */
  into(v: V3): V3 {
    const o = this.back([0, 0, 0]);
    return unit(sub(this.back(v), o));
  }
  /** 거울에 비친 자리에서도 바깥 법선은 way로 옮긴 것이다(배율이 한결같다) */
  normal(f: number, p: V3): V3 {
    return this.dir(normalAt(this.x, f, this.back(p)));
  }
  /** o에서 d로 나아가 이 바디의 면을 만나는 자리(없으면 null)와, 거기서 살로 들어가는지. 굽은 면이면 식으로 다듬는다 */
  ray(o: V3, d: V3, from = 0): { t: number; raw: number; f: number; enter: boolean } | null {
    const { x } = this;
    const q = this.back(o);
    const v = this.into(d);
    // 두 삼각형이 나눠 쓰는 변을 꼭 지나면 둘 다 놓치기도 한다: 눈금보다 작게 비켜 쏜다
    const by = 1.7e-6 * len(sub(x.hi, x.lo));
    const h = raycastTriangles(x.bvh, x.s.positions, x.s.indices, [q[0] + 0.377 * by, q[1] + 0.529 * by, q[2] - 0.761 * by], v, Infinity, from / this.k);
    if (!h) return null;
    const f = x.faceOf[h.tri]!;
    const quad = x.quads[f];
    let t = h.t;
    for (let i = 0; quad && quad.kind !== 'plane' && i < 4; i++) {
      const w = offQuadric(quad, along(q, v, t));
      const slope = dot(w.n, v);
      if (Math.abs(slope) < 0.05 || Math.abs(w.d / slope) > 4 * x.sag + 1e-9) break;
      t -= w.d / slope;
    }
    return { t: t * this.k, raw: h.t * this.k, f, enter: dot(normalAt(x, f, along(q, v, h.t)), v) < 0 };
  }
  /** o에서 d로 갈 때 처음 지나는 살의 두께(살 속에서 떠나면 거기서부터). 끝없이 이어지면 Infinity, 살을 만나지 않으면 0 */
  through(o: V3, d: V3): number {
    let [from, start]: [number, number | null] = [0, null];
    for (let i = 0; i < 8; i++) {
      const h = this.ray(o, d, from);
      if (!h) return start === null ? 0 : Infinity;
      if (!h.enter) return Math.max(0, h.t - (start ?? 0));
      start ??= h.t;
      from = h.raw + 1e-6 * (1 + h.raw);
    }
    return Infinity;
  }
  /** 빈 데의 o에서 d로 가면 이 바디의 살을 처음 만나는 거리(없으면 Infinity) */
  clear(o: V3, d: V3): number {
    let from = 0;
    for (let i = 0; i < 8; i++) {
      const h = this.ray(o, d, from);
      if (!h) return Infinity;
      if (h.enter) return h.t;
      from = h.raw + 1e-6 * (1 + h.raw);
    }
    return Infinity;
  }
  /**
   * 세계의 점 p가, 바깥으로 n을 보는 상대의 면이 닿는 이 바디의 면 위인지: 마주 보고 gap 안에 있는 면과 그 거리. any면 어느 쪽을 보든(모서리로만 닿는지 볼 때).
   * 굽은 테두리 곁은 삼각형이 아니라 모서리의 식으로 안팎을 가린다
   */
  touch(p: V3, n: V3, gap: number, any = false, rough = false): { f: number; d: number } | null {
    const { x, k } = this;
    const q = this.back(p);
    const to = this.into(n);
    const g = gap / k;
    const r = g + x.sag + 1e-9;
    const { box, node, order } = x.bvh;
    const { positions: P, indices: I } = x.s;
    if (!x.bvh.count) return null;
    let best: { f: number; d: number } | null = null;
    const near = new Map<number, boolean>();
    const stack = [0];
    while (stack.length) {
      const i = stack.pop()!;
      const o = i * 6;
      if (q[0] < box[o]! - r || q[1] < box[o + 1]! - r || q[2] < box[o + 2]! - r || q[0] > box[o + 3]! + r || q[1] > box[o + 4]! + r || q[2] > box[o + 5]! + r) continue;
      const [a, c] = [node[i * 2]!, node[i * 2 + 1]!];
      if (!c) {
        if (a !== 0xffffffff) stack.push(a, a + 1);
        continue;
      }
      for (let j = a; j < a + c; j++) {
        const t = order[j]!;
        const f = x.faceOf[t]!;
        if (near.get(f)) continue;
        const [A, B, C] = [0, 1, 2].map((v) => { const w = (I ? I[t * 3 + v]! : t * 3 + v) * 3; return [P[w]!, P[w + 1]!, P[w + 2]!] as V3; }) as [V3, V3, V3];
        const m = cross(sub(B, A), sub(C, A));
        const l = len(m);
        if (!(l > 0)) continue;
        const flat = along([0, 0, 0], m, 1 / l);
        const h = dot(sub(q, A), flat);
        if (Math.abs(h) > r) continue;
        // 삼각형 위의 발이 안인지(변 위는 안)
        const foot = along(q, flat, -h);
        const eps = -1e-7 * l - 1e-6 * Math.sqrt(l);
        near.set(f, dot(cross(sub(B, A), sub(foot, A)), flat) >= eps && dot(cross(sub(C, B), sub(foot, B)), flat) >= eps && dot(cross(sub(A, C), sub(foot, C)), flat) >= eps);
      }
    }
    for (const [f, inMesh] of near) {
      const quad = x.quads[f];
      const w = quad ? offQuadric(quad, q) : null;
      const m = normalAt(x, f, q);
      const d = w ? Math.abs(w.d) : 0;
      if (d > g || (!any && dot(m, to) > (quad && !rough ? FACING : ROUGH))) continue;
      // 틈을 둔 점은 면 위로 내려서 안팎을 가린다: 뜬 채로는 틈이 처짐보다 클 때 굽은 테두리의 상자 밖으로 나가, 관 둘레의 반을 빠뜨렸다(612차)
      if ((this.beside(f, w ? along(q, w.n, 0 - w.d) : q) ?? inMesh) && (!best || d * k < best.d)) best = { f, d: d * k };
    }
    return best;
  }
  /** 굽은 테두리에서 꺾은선의 처짐 안이면 식으로 가른 안팎, 아니면 null */
  private beside(f: number, q: V3): boolean | null {
    let best: { d: number; in: boolean } | null = null;
    for (const no of this.x.rims[f]!) {
      const e = this.x.edges[no]!;
      const by = 1.5 * e.sag + 1e-9;
      if (e.line || q[0] < e.lo[0] - by || q[1] < e.lo[1] - by || q[2] < e.lo[2] - by || q[0] > e.hi[0] + by || q[1] > e.hi[1] + by || q[2] > e.hi[2] + by) continue;
      const u = e.foot(q);
      const c = e.at(u);
      const w = sub(q, c);
      const n = normalAt(this.x, f, c);
      // 면에 수직으로 뜬 만큼은 뺀다
      const flat = along(w, n, -dot(w, n));
      const d = len(flat);
      if (d > by || (best && d >= best.d)) continue;
      best = { d, in: dot(flat, cross(n, e.tan(u))) * e.faces.find((x) => x.f === f)!.s > 0 };
    }
    return best && best.in;
  }
}

// ───────────────────────── 가장자리 ─────────────────────────

/** 가장자리의 벽 하나: 공기 쪽에서 잰 각과 두께 */
interface Wall {
  /** 닿은 면이 끝나 이 벽이 올라간다(아니면 닿은 면이 이어진다) */
  ended: boolean;
  /** 가장자리에서 바로 나가는 각과, 좁은 면을 지난 벽의 각(닿은 면에서 밖으로 나가는 쪽이 0) */
  first: number;
  phi: number;
  /** 닿은 쪽으로 뚫은 깊이와, 벽을 뚫은(닿은 면이 이어지면 그 면을 따라간) 두께 */
  deep: number;
  thin: number;
  /** 벽을 따라 비스듬히(35°까지) 간 것까지 가장 긴 길이: 비스듬히 자른 봉은 가장자리에 수직으로 가면 곧 옆으로 나간다 */
  reach: number;
  /** 속이 빈 데의 깊은 안쪽 */
  inside: boolean;
}
/** contact 닿은 자리의 테두리, line 모서리로만 닿음, flare 벌어진 데, tip 두 모서리가 한 금에서 만남(605차) */
type Touch = 'contact' | 'line' | 'flare' | 'tip';
interface Piece {
  /** 그 모서리와 놓인 바디, 모서리에서 차지한 구간 */
  e: Edge;
  P: Placed;
  from: number;
  to: number;
  /** 세 부품이 모여 둘레에 공기가 없는 구간들(모서리의 u, 차례대로 — 604차) */
  hid: [number, number][];
  what: Touch;
  /** 이 모서리를 가진 쪽(0 첫 바디) */
  own: 0 | 1;
  long: number;
  /** 두 끝과 그린 점들 */
  pts: V3[];
  /** 첫 바디와 둘째 바디의 벽 */
  walls: [Wall, Wall];
  /** 닿은 자리에서 밖으로 나가는 쪽들(점마다) */
  outs: V3[];
  /** 가장자리를 따라가며 이 벽이 닿은 면과 이루는 각의 가장 좁은 데와 넓은 데(관의 새들은 둘레를 따라 바뀐다) */
  lean: [number, number];
  /** 두 벽 사이를 반으로 가르는 쪽: 조각의 가운데와, 모서리의 u마다(back은 모서리로만 닿은 것의 뒤쪽) */
  view: V3;
  ray(u: number, back?: boolean): V3;
  faces: [number, number];
  gap: number;
  /** 닿은 면이 둥근 것이면 그 축(세계) */
  round: { o: V3; a: V3 } | null;
}
interface Look {
  what: Touch;
  p: V3;
  m: V3;
  up: V3;
  fc: number;
  fw: number;
  fb: number;
  d: number;
  cont: boolean;
  /** 두 모서리가 만난 금: 상대의 모서리 */
  edge?: Edge;
}

/** A의 모서리들을 B에 대어 본다. flush면 B도 함께 끝나는 데까지(한 번만 세려고 첫 바디의 것만) */
function scan(A: Placed, B: Placed, own: 0 | 1, gap: number, mm: number): Piece[] {
  const out: Piece[] = [];
  const step = STEP * mm;
  const g = gap + NOISE * mm;
  const by = g + step;
  const lo = [0, 1, 2].map((k) => Math.max(A.lo[k]!, B.lo[k]!) - by) as V3;
  const hi = [0, 1, 2].map((k) => Math.min(A.hi[k]!, B.hi[k]!) + by) as V3;
  if ([0, 1, 2].some((k) => lo[k]! > hi[k]!)) return out;
  /** 그 자리에 걸친 모서리들 */
  const close = (P: Placed): Edge[] => {
    const box = P.edgeBoxes();
    return P.x.edges.filter((_, n) => [0, 1, 2].every((k) => box[n * 6 + k]! - by <= hi[k]! && box[n * 6 + 3 + k]! + by >= lo[k]!));
  };
  const rivals = close(B).map((h) => ({ h, other: h.pts.map((p) => B.point(p)) }));
  for (const e of close(A)) {
    const at = (u: number): V3 => A.point(e.at(u));
    const L = e.long(0, 1) * A.k;
    if (!(L > 2 * step)) continue;
    // ── 상대의 모서리와 만나는 자리들 ──
    const marks = [0, 1];
    const world = e.pts.map((p) => A.point(p));
    const add = (u: number): void => {
      if (u > 1e-9 && u < 1 - 1e-9) marks.push(u);
    };
    for (const { h, other } of rivals) {
      const slack = g + (e.sag * A.k + h.sag * B.k) * 1.5;
      for (const p of [other[0]!, other[other.length - 1]!]) {
        const u = e.foot(A.back(p));
        if (len(sub(at(u), p)) <= g) add(u);
      }
      for (let i = 0; i + 1 < world.length; i++) for (let j = 0; j + 1 < other.length; j++) {
        const [p0, p1, q0, q1] = [world[i]!, world[i + 1]!, other[j]!, other[j + 1]!];
        if ([0, 1, 2].some((k) => Math.min(p0[k]!, p1[k]!) - slack > Math.max(q0[k]!, q1[k]!) || Math.max(p0[k]!, p1[k]!) + slack < Math.min(q0[k]!, q1[k]!))) continue;
        const c = closestSegSeg(p0, p1, q0, q1);
        if (c.d2 > slack * slack) continue;
        // 두 곡선이 가장 가까워지는 자리로 다듬는다
        let u = e.foot(A.back(c.c1));
        let v = h.foot(B.back(c.c2));
        if (!e.line || !h.line)
          for (let n = 0; n < 12; n++) {
            const [p, q] = [at(u), B.point(h.at(v))];
            const [s, t] = [sub(A.point(along(e.at(u), e.tan(u), 1)), p), sub(B.point(along(h.at(v), h.tan(v), 1)), q)];
            const r = sub(q, p);
            const [aa, ab, bb] = [dot(s, s), dot(s, t), dot(t, t)];
            const det = aa * bb - ab * ab;
            if (!(det > 1e-9 * aa * bb)) break;
            const du = (dot(r, s) * bb - dot(r, t) * ab) / det;
            const dv = (dot(r, s) * ab - dot(r, t) * aa) / det;
            [u, v] = [clampU(u + du), clampU(v + dv)];
            if (Math.abs(du) + Math.abs(dv) < 1e-13) break;
          }
        if (len(sub(at(u), B.point(h.at(v)))) <= g) add(u);
      }
    }
    // 상대의 면을 벗어나는 자리는 모서리를 만나지 않고도 있다(둥근 면을 스치는 선): 고르게 나눈 자리에서 보고, 달라지면 좁힌다
    const soft = e.line ? 8 : Math.max(8, Math.min(96, e.pts.length - 1));
    const hard = [...new Set(marks)].sort((p, q) => p - q).filter((u, i, l) => !i || (u - l[i - 1]!) * L > 1e-6 * mm || u === 1);
    const cuts = hard.map((u) => ({ u, hard: true }));
    for (let i = 1; i < soft; i++) if (!hard.some((u) => Math.abs(u - i / soft) * L < step)) cuts.push({ u: i / soft, hard: false });
    cuts.sort((p, q) => p.u - q.u);
    // 두 모서리가 만난 금은 한 번만(첫 바디의 것)
    const beside = rivals.filter(({ other }) => other.some((p, i) => i && closestSegSeg(other[i - 1]!, p, world[0]!, world[world.length - 1]!).d2 <= (g + (e.sag * A.k + e.long(0, 1) * A.k * (e.line ? 0 : 1))) ** 2)).map(({ h }) => h);
    const see = (u: number): Look | null => {
      const x = lookAt(A, B, e, u, g, step);
      // 틈을 두고 나란한 두 모서리는 상대의 면 끝에 겨우 얹힌 것이 아니라 금끼리 만난 것이다
      if (x && (x.what !== 'line' || !beside.some((h) => meets(B, h, x.p, A.dir(e.tan(u)), g)))) return x;
      return own ? null : tipAt(A, B, e, u, g, beside);
    };
    const key = (x: Look | null): string => (x ? `${x.what}${x.fc}${x.cont}` : '');
    let run: { from: number; look: Look; key: string; best: number } | null = null;
    const finish = (to: number): void => {
      if (run && (to - run.from) * L > 2 * step) {
        const look = see((run.from + to) / 2) ?? run.look;
        if (look.edge) out.push(...tipPieces(A, B, e, run.from, to, look, look.edge, L, step));
        else out.push(pieceOf(A, B, e, own, run.from, to, look, L, step));
      }
      run = null;
    };
    let last: { u: number; look: Look | null } | null = null;
    for (let i = 0; i + 1 < cuts.length; i++) {
      const [c0, c1] = [cuts[i]!, cuts[i + 1]!];
      if ((c1.u - c0.u) * L <= 1e-6 * mm) continue;
      const u = (c0.u + c1.u) / 2;
      const look = see(u);
      let from = c0.u;
      if (last && key(last.look) !== key(look) && !c0.hard) {
        let [p, q] = [last.u, u];
        for (let n = 0; n < 34; n++) {
          const w = (p + q) / 2;
          if (key(see(w)) === key(last.look)) p = w;
          else q = w;
        }
        from = (p + q) / 2;
      }
      const k = key(look);
      if (run && (run as { key: string }).key !== k) finish(from);
      if (look && !run) run = { from, look, key: k, best: c1.u - c0.u };
      else if (look && run && c1.u - c0.u > (run as { best: number }).best) Object.assign(run, { look, best: c1.u - c0.u });
      last = { u, look };
    }
    finish(1);
  }
  return out;
}

/** 두 면이 한 곡면의 조각인지: 식이 있으면 식으로, 없으면 접하는 것으로 족하다 */
function same(x: Solid, f: number, h: number, p: V3): boolean {
  const [a, b] = [x.quads[f], x.quads[h]];
  if (!a || !b) return !a === !b;
  const tiny = 1e-5 * (1 + len(sub(x.hi, x.lo)));
  if (a.kind !== b.kind || Math.abs(offQuadric(b, p).d) > tiny) return false;
  return a.kind === 'plane' || (Math.abs(a.r1 - b.r1) <= tiny && Math.abs(dot(a.a, b.a)) > 1 - 1e-8);
}
/** 모서리 e의 u에서: 안쪽이 상대에 닿는지, 상대가 그 너머로 이어지는지 */
function lookAt(A: Placed, B: Placed, e: Edge, u: number, g: number, step: number): Look | null {
  const p = A.point(e.at(u));
  const local = e.at(u);
  const T = e.tan(u);
  const sides = e.faces.map(({ f, s }) => {
    const n = normalAt(A.x, f, local);
    const w = cross(n, T);
    return { f, n: A.dir(n), inn: A.dir([w[0] * s, w[1] * s, w[2] * s]) };
  }) as [{ f: number; n: V3; inn: V3 }, { f: number; n: V3; inn: V3 }];
  for (const i of [0, 1] as const) {
    const [c, w] = [sides[i], sides[(1 - i) as 0 | 1]];
    const rough = !A.x.quads[c.f];
    const hit = B.touch(along(p, c.inn, step), c.n, g, false, rough);
    if (!hit) continue;
    // 닿은 면이 모서리 너머로 이어진다: 한 평면(원기둥)을 나눈 금이다. 접해 나가는 둥글린 모는 이어지는 것이 아니다
    if (dot(c.n, w.n) > 1 - 1e-6 && same(A.x, c.f, w.f, local) && B.touch(along(p, w.inn, step), w.n, g, false, rough)) return null;
    const m: V3 = [0 - c.inn[0], 0 - c.inn[1], 0 - c.inn[2]];
    const up: V3 = [0 - c.n[0], 0 - c.n[1], 0 - c.n[2]];
    return { what: 'contact', p, m, up, fc: c.f, fw: w.f, fb: hit.f, d: hit.d, cont: !!B.touch(along(p, m, step), c.n, g, false, rough) };
  }
  // 모서리 하나로만 닿은 것: 상대의 평평한 면 위이고, 두 면이 모두 그 위로 올라간다
  const on = B.touch(p, sides[0].n, g, true);
  if (on && B.x.quads[on.f]?.kind === 'plane') {
    const n = B.normal(on.f, p);
    const w = unit(cross(n, A.dir(T)));
    // 상대의 면도 그 금에서 끝나면(끝이 뾰족한 V 홈) 금끼리 스치는 것이다: 좌표의 끝자리에 따라 토막토막 닿았다 떨어졌다 한다(604차)
    if (sides.every((x) => dot(x.inn, n) > 0.03) && [step, -step].every((v) => B.touch(along(p, w, v), sides[0].n, g, true)?.f === on.f)) {
      // 두 쪽 가운데 더 좁은 쪽을 앞으로
      const [c, w] = dot(sides[0].inn, n) >= dot(sides[1].inn, n) ? [sides[1], sides[0]] : [sides[0], sides[1]];
      return { what: 'line', p, m: unit(along(c.inn, n, -dot(c.inn, n))), up: n, fc: w.f, fw: c.f, fb: on.f, d: on.d, cont: true };
    }
  }
  // 벌어진 데: 잘린 끝의 바깥 둘레 밑에서 상대의 둥근 면이 물러난 것
  for (const i of [0, 1] as const) {
    const [c, w] = [sides[i], sides[(1 - i) as 0 | 1]];
    if (A.x.quads[c.f]?.kind !== 'plane' || Math.abs(dot(c.n, w.n)) > 0.5) continue;
    const up: V3 = [0 - c.n[0], 0 - c.n[1], 0 - c.n[2]];
    const t = A.through(along(along(p, up, 2 * step), w.n, 2 * step), [0 - w.n[0], 0 - w.n[1], 0 - w.n[2]]);
    if (!(t < A.through(along(along(p, up, -2 * step), w.n, -Math.min(t / 2, 2 * step + 1.5 * A.x.sag * A.k)), up))) continue;
    const h = B.ray(along(p, c.inn, step), c.n);
    if (!h || h.t > FLARE * t || B.x.quads[h.f]?.kind === 'plane' || !h.enter) continue;
    return { what: 'flare', p, m: [0 - c.inn[0], 0 - c.inn[1], 0 - c.inn[2]], up, fc: c.f, fw: w.f, fb: h.f, d: 0, cont: true };
  }
  return null;
}

/** 놓인 바디 P의 모서리 h가 점 p에서 g 안에 나란히 있으면 그 자리의 u와 거리 */
function meets(P: Placed, h: Edge, p: V3, T: V3, g: number): { v: number; d: number } | null {
  const v = h.foot(P.back(p));
  const w = sub(p, P.point(h.at(v)));
  const d = len(w);
  // 모서리의 끝을 지나친 자리는 아니다
  return d <= g && Math.abs(dot(w, T)) <= 1e-3 * g && Math.abs(dot(T, P.dir(h.tan(v)))) > 1 - 1e-5 ? { v, d } : null;
}
/** 한 금에서 만난 두 모서리의 그 자리: 둘 다 볼록하고 살이 겹치지 않을 때만. m은 두 살을 가르는 면을 따라 금에서 나가는 쪽, up은 그 면에서 A의 살 쪽 */
function tipAt(A: Placed, B: Placed, e: Edge, u: number, g: number, rivals: readonly Edge[]): Look | null {
  const local = e.at(u);
  const p = A.point(local);
  const T = A.dir(e.tan(u));
  const wedge = (P: Placed, h: Edge, v: number): { f: number; n: V3; inn: V3 }[] => h.faces.map(({ f, s }) => {
    const n = normalAt(P.x, f, h.at(v));
    const w = cross(n, h.tan(v));
    return { f, n: P.dir(n), inn: P.dir([w[0] * s, w[1] * s, w[2] * s]) };
  });
  const convex = ([a, b]: ReturnType<typeof wedge>): boolean => dot(a!.inn, b!.n) < -0.03;
  const within = (d: V3, w: ReturnType<typeof wedge>): boolean => w.every((x) => dot(d, x.n) < -0.01);
  for (const h of rivals) {
    const hit = meets(B, h, p, T, g);
    if (!hit) continue;
    const { v, d } = hit;
    const [a, b] = [wedge(A, e, u), wedge(B, h, v)];
    if (!convex(a) || !convex(b)) continue;
    const half = (w: typeof a): V3 => unit(along(w[0]!.inn, w[1]!.inn, 1));
    if ([half(a), ...a.map((x) => x.inn)].some((x) => within(x, b)) || [half(b), ...b.map((x) => x.inn)].some((x) => within(x, a))) continue;
    // 한 평면으로 이어지는 두 면이 있으면 그 쪽으로, 없으면(양쪽에 판 홈) 두 살의 가운데를 잇는 쪽으로
    const flush = b.find((y) => a.some((x) => dot(x.inn, y.inn) < -1 + 1e-4));
    const N = flush ? flush.inn : unit(sub(half(b), half(a)));
    const m = unit(cross(T, N));
    const side = (w: typeof a, s: number): number => (dot(w[0]!.inn, m) * s > dot(w[1]!.inn, m) * s ? w[0]! : w[1]!).f;
    return { what: 'tip', p, m, up: [0 - N[0], 0 - N[1], 0 - N[2]], fc: side(a, -1), fw: side(a, 1), fb: side(b, 1), d, cont: false, edge: h };
  }
  return null;
}
/** 만난 금의 앞뒤 두 쪽을 저마다 한 조각으로. 두 판의 두께가 서로 반 넘게 겹쳐 이어질 때만: 엇갈려 놓은 상자의 귀끼리도 한 금에서 만난다 */
function tipPieces(A: Placed, B: Placed, e: Edge, from: number, to: number, look: Look, h: Edge, L: number, step: number): Piece[] {
  const { p, d } = look;
  const T = A.dir(e.tan(e.foot(A.back(p))));
  const flip = (v: V3): V3 => [0 - v[0], 0 - v[1], 0 - v[2]];
  // 각이 다른 홈을 양쪽에 판 것은 두 살의 가운데가 판의 쪽과 다르다: 개선을 지난 넓은 벽을 따라 다시 잡는다
  const { phi } = wallOf(A, look.fw, e, p, T, look.m, look.up, step);
  const up = unit(along([look.m[0] * Math.cos(phi), look.m[1] * Math.cos(phi), look.m[2] * Math.cos(phi)], look.up, Math.sin(phi)));
  const m0 = unit(cross(T, flip(up)));
  const n = e.line ? 1 : Math.max(2, Math.ceil((to - from) * Math.max(24, e.pts.length)));
  const us = Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n);
  const pts = us.map((u) => A.point(e.at(u)));
  const long = e.line ? (to - from) * L : e.long(from, to) * A.k;
  const fb2 = h.faces.find((x) => x.f !== look.fb)!.f;
  const down = flip(up);
  const both = ([[1, look.fw, look.fb], [-1, look.fc, fb2]] as const).map(([s, fa, fb]) => {
    const m: V3 = [m0[0] * s, m0[1] * s, m0[2] * s];
    return { s, m, fa, fb, walls: [wallOf(A, fa, e, p, T, m, up, step), wallOf(B, fb, h, p, T, m, down, step)] as [Wall, Wall] };
  });
  /** 개선을 지난 데서 잰, 금에서 앞뒤로 차지한 데 */
  const [[a0, a1], [b0, b1]] = ([[A, up, 0], [B, down, 1]] as const).map(([P, way, k]): [number, number] => {
    const thin = Math.max(both[0]!.walls[k].thin, both[1]!.walls[k].thin);
    const far = P.k * len(sub(P.x.hi, P.x.lo));
    if (!(thin < far)) return [0, 0];
    const o = along(along(p, way, 2 * thin), m0, far);
    const back = flip(m0);
    const hit = P.ray(o, back);
    return hit?.enter ? [far - hit.t - P.through(along(o, back, hit.t - step), back), far - hit.t] : [0, 0];
  }) as [[number, number], [number, number]];
  if (!(Math.min(a1, b1) - Math.max(a0, b0) > Math.min(a1 - a0, b1 - b0) / 2)) return [];
  return both.map(({ s, m, fa, fb, walls }): Piece => {
    const outs = us.map((u) => {
      const at = tipAt(A, B, e, u, 2 * d + 1e-3 * step + step, [h]);
      return at ? unit([at.m[0] * s, at.m[1] * s, at.m[2] * s]) : m;
    });
    const turn = (walls[0].phi - walls[1].phi) / 2;
    return {
      e, P: A, from, to, hid: [], what: 'tip', own: 0, long, pts, outs, lean: [walls[0].phi, walls[0].phi], gap: d, view: unit(along([m[0] * Math.cos(turn), m[1] * Math.cos(turn), m[2] * Math.cos(turn)], up, Math.sin(turn))),
      walls, faces: [fa, fb], round: null,
      ray: (u) => {
        const at = tipAt(A, B, e, u, 2 * d + 1e-3 * step + step, [h]);
        const w = at ? unit([at.m[0] * s, at.m[1] * s, at.m[2] * s]) : m;
        return unit(along([w[0] * Math.cos(turn), w[1] * Math.cos(turn), w[2] * Math.cos(turn)], up, Math.sin(turn)));
      },
    };
  });
}

function pieceOf(A: Placed, B: Placed, e: Edge, own: 0 | 1, from: number, to: number, look: Look, L: number, step: number): Piece {
  const { m, up, p } = look;
  const T = A.dir(e.tan(e.foot(A.back(p))));
  const a = wallOf(A, look.fw, e, p, T, m, up, step);
  const down: V3 = [0 - up[0], 0 - up[1], 0 - up[2]];
  let b: Wall;
  if (look.cont) {
    // 상대의 닿은 면이 이어진다: 밑으로 뚫은 두께와, 면을 따라간 너비. 둥근 옆은 너비가 없다
    const q = B.x.quads[look.fb];
    const even = q?.kind === 'plane' || (q?.kind === 'cylinder' && Math.abs(dot(B.dir(q.a), m)) > 0.999);
    const deep = B.through(along(along(p, m, step), up, 4 * step), down);
    /** 두 쪽으로 간 것을 더한 너비: 가장자리에 수직으로와, 평평하면 가장자리를 따라서도(판 끝의 좁은 면은 한 쪽으로만 좁다) */
    const both = (o: V3, d: V3): number => B.through(o, d) + B.through(o, [0 - d[0], 0 - d[1], 0 - d[2]]);
    // 기울여 세운 것은 곧장 들어가면 곧 옆으로 나간다
    const reach = [m, T].reduce((x, side) => [20, 35, -20, -35].reduce((y, v) => Math.max(y, B.through(along(along(p, m, step), up, 4 * step), unit(along([down[0] * Math.cos(v * DEG), down[1] * Math.cos(v * DEG), down[2] * Math.cos(v * DEG)], side, Math.sin(v * DEG))))), x), deep);
    const start = along(along(p, m, step), down, look.d + Math.min(deep / 2, 2 * step + 1.5 * B.x.sag * B.k));
    b = { ended: false, first: 0, phi: 0, deep, reach, thin: even ? Math.min(both(start, m), q!.kind === 'plane' ? both(start, T) : Infinity) : Infinity, inside: false };
  } else {
    // 함께 끝난다: 상대의 그 모서리와 그 너머의 벽. 틈을 둔 p가 아니라 상대의 모서리에서 잰다(612차 — 비스듬히 자른 관의 안쪽 귀를 손이 닿는 바깥으로 보았다)
    const q = B.back(p);
    let [near, d]: [Edge | null, number] = [null, Infinity];
    for (const no of B.x.rims[look.fb]!) {
      const h = B.x.edges[no]!;
      const w = len(sub(h.at(h.foot(q)), q));
      if (w < d) [near, d] = [h, w];
    }
    const fw = near?.faces.find((x) => x.f !== look.fb)?.f;
    b = near && fw !== undefined ? wallOf(B, fw, near, B.point(near.at(near.foot(q))), T, m, down, step) : { ended: true, first: Math.PI / 2, phi: Math.PI / 2, deep: Infinity, reach: Infinity, thin: Infinity, inside: false };
  }
  // 벽을 뚫은 자리에서 더한 걸음은 두께에 들어 있다
  const n = e.line ? 1 : Math.max(2, Math.ceil((to - from) * Math.max(24, e.pts.length)));
  const us = Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n);
  const pts = us.map((u) => A.point(e.at(u)));
  const lean: [number, number] = [Infinity, 0];
  const side = e.faces.find((x) => x.f === look.fc)!;
  /** u에서 닿은 면을 따라 밖으로 나가는 쪽 v, 그 면의 바깥 법선 n, 벽이 닿은 면과 이루는 각 t */
  const seatAt = (u: number): { v: V3; n: V3; t: number } => {
    const local = e.at(u);
    const n = normalAt(A.x, look.fc, local);
    const w = cross(n, e.tan(u));
    const v = A.dir([w[0] * -side.s, w[1] * -side.s, w[2] * -side.s]);
    const wall = A.dir(normalAt(A.x, look.fw, local));
    return { v, n: A.dir(n), t: Math.atan2(0 - dot(wall, A.dir(n)), dot(wall, v)) + Math.PI / 2 };
  };
  const outs = us.map((u) => {
    const { v, t } = seatAt(u);
    [lean[0], lean[1]] = [Math.min(lean[0], t), Math.max(lean[1], t)];
    return look.what === 'line' ? m : v;
  });
  // 관의 새들은 벽의 각이 둘레를 따라 바뀐다: 잰 자리와의 차를 더한다
  const t0 = look.what === 'line' ? 0 : seatAt(e.foot(A.back(p))).t;
  const ray = (u: number, back = false): V3 => {
    if (look.what === 'line') {
      const w = back ? (Math.PI - a.phi) / 2 : a.phi / 2;
      const k = (back ? -1 : 1) * Math.cos(w);
      return unit(along([m[0] * k, m[1] * k, m[2] * k], up, Math.sin(w)));
    }
    const { v, n, t } = seatAt(u);
    const w = (a.phi + t - t0 - b.phi) / 2;
    return unit(along([v[0] * Math.cos(w), v[1] * Math.cos(w), v[2] * Math.cos(w)], n, 0 - Math.sin(w)));
  };
  const quad = B.x.quads[look.fb];
  const long = e.line ? (to - from) * L : e.long(from, to) * A.k;
  const turn = (a.phi - b.phi) / 2;
  return {
    e, P: A, from, to, hid: [], what: look.what, own, long, pts, outs, lean, gap: look.d, view: unit(along([m[0] * Math.cos(turn), m[1] * Math.cos(turn), m[2] * Math.cos(turn)], up, Math.sin(turn))),
    walls: own ? [b, a] : [a, b],
    faces: own ? [look.fb, look.fc] : [look.fc, look.fb], ray,
    round: quad?.kind === 'cylinder' && look.what === 'contact' ? { o: B.point(quad.o), a: B.dir(quad.a) } : null,
  };
}

/** 벽 하나를 잰다. up은 닿은 면에서 이 바디의 살 쪽 */
function wallOf(S: Placed, fw: number, e: Edge, p: V3, T: V3, m: V3, up: V3, step: number): Wall {
  /** 공기 쪽에서 잰 벽의 각: 닿은 면에서 밖으로 나가는 쪽이 0, 살 쪽으로 도는 것이 + */
  const phiOf = (n: V3): number => {
    const v = Math.atan2(dot(n, up), dot(n, m)) + Math.PI / 2;
    return v < -1e-6 ? v + TURN : Math.max(0, v);
  };
  const headOf = (phi: number): V3 => [0, 1, 2].map((k) => Math.cos(phi) * m[k]! + Math.sin(phi) * up[k]!) as V3;
  const first = phiOf(S.normal(fw, p));
  // ── 가장자리에 수직인 평면을 따라 벽들을 짚어 간다 ──
  interface Leaf {
    phi: number;
    wide: number;
    n: V3;
    /** 두께를 잴 자리들: 벽의 시작과 끝 쪽 */
    at: V3;
    far: V3;
    /** 벽을 따라 살 쪽으로 가는 방향 */
    way: V3;
  }
  const leaves: Leaf[] = [];
  /** 벽의 그 자리를 뚫은 두께 */
  const throughAt = (o: V3, n: V3): number => S.through(along(o, n, 2 * step), [0 - n[0], 0 - n[1], 0 - n[2]]);
  /** 벽 바로 밑을 벽을 따라 간 길이 */
  const deepOf = (w: Leaf, inset: number, way = w.way): number => S.through(along(along(w.at, way, -6 * step), w.n, -inset), way);
  const wideEnough = (w: Leaf): boolean => w.wide >= 1.5 * throughAt(w.far, w.n);
  let [f, edge, at]: [number, Edge, V3] = [fw, e, p];
  for (let i = 0; i < 5; i++) {
    const n0 = S.normal(f, at);
    let next: { q: V3; h: Edge; d: number } | null = null;
    const a0 = phiOf(n0);
    const q0 = S.x.quads[f];
    if (q0?.kind === 'cylinder') {
      // 관의 벽: 비스듬히 자른 끝에서도 벽은 축을 따라간다
      const a = S.dir(q0.a);
      const way: V3 = dot(a, up) < 0 ? [0 - a[0], 0 - a[1], 0 - a[2]] : a;
      if (dot(way, up) > 0.2) {
        const l = S.through(along(along(at, way, -6 * step), n0, -(2 * step + 1.5 * S.x.sag * S.k)), way);
        leaves.push({ phi: a0, wide: l, n: n0, at: along(at, way, Math.min(3 * step, l / 4)), far: along(at, way, 0.9 * l), way });
        if (wideEnough(leaves[leaves.length - 1]!) || leaves.length > 1) break;
        leaves.pop();
      }
    }
    const head = headOf(a0);
    // 벽을 따라 곧은 면: 평면과, 축이 그 쪽인 원기둥
    const even = q0?.kind === 'plane' || (q0?.kind === 'cylinder' && Math.abs(dot(S.dir(q0.a), head)) > 0.999);
    for (const no of S.x.rims[f]!) {
      const h = S.x.edges[no]!;
      if (h === edge) continue;
      let prev = S.point(h.pts[0]!);
      for (let j = 1; j < h.pts.length; j++) {
        const cur = S.point(h.pts[j]!);
        const [s, t] = [dot(sub(prev, at), T), dot(sub(cur, at), T)];
        if (s > 0 !== t > 0 || s === 0) {
          const q = Math.abs(s - t) > 0 ? along(prev, sub(cur, prev), s / (s - t)) : prev;
          const w = sub(q, at);
          const d = len(w);
          // 곧은 벽이면 그 선 위의 것만(둥근 벽의 맞은편에서 만난 것이 아니다)
          if (d > 4 * step && (!even || dot(w, head) > 0.99 * d) && (!next || d < next.d)) next = { q, h, d };
        }
        prev = cur;
      }
    }
    const n1 = next ? S.normal(f, next.q) : n0;
    const half = next ? mid(at, next.q) : at;
    // 굽은 벽의 가운데는 현이 아니라 면 위의 자리다
    // 원뿔 개선도 모선을 따라서는 곧다(605차 — 가운데의 얇은 두께로 넓은 벽이라 보아, 40°가 넘는 관의 개선을 벽으로 알았다)
    const flush = even || (!!next && q0?.kind === 'cone' && dot(n0, n1) > 1 - 1e-9 && dot(sub(next.q, at), head) > 0.999 * next.d);
    leaves.push(flush || !next ? { phi: a0, wide: next?.d ?? Infinity, n: n0, way: head, at: along(at, head, Math.min(3 * step, (next?.d ?? Infinity) / 4)), far: next ? along(at, sub(next.q, at), 0.9) : at } : { phi: (a0 + phiOf(n1)) / 2, wide: next.d, n: unit(along(n0, n1, 1)), way: headOf((a0 + phiOf(n1)) / 2), at: half, far: half });
    const f2 = next?.h.faces.find((x) => x.f !== f)?.f;
    if (!next || f2 === undefined || phiOf(S.normal(f2, next.q)) > 170 * DEG || wideEnough(leaves[leaves.length - 1]!)) break;
    [f, edge, at] = [f2, next.h, next.q];
  }
  const wall = leaves.find(wideEnough) ?? leaves.reduce((x, y) => (y.wide > x.wide * (1 + 1e-9) ? y : x));
  // 개선의 뿌리나 구멍 하나에 걸리지 않게 벽의 세 자리에서 가운데 것으로
  const long = Math.min(wall.wide, S.k * len(sub(S.x.hi, S.x.lo)));
  const spots = wall.wide < Infinity && wall.far !== wall.at ? [0.1, 0.3, 0.5].map((v) => throughAt(along(wall.at, wall.way, v * long), wall.n)).sort((x, y) => x - y) : [throughAt(wall.at, wall.n)];
  const thin = spots[spots.length >> 1]!;
  // 굽은 벽의 삼각형은 식보다 처진 만큼 안에 있다: 그보다 깊은 데를 지난다
  const inset = Math.min(thin / 2, 2 * step + 1.5 * S.x.sag * S.k);
  const deep = deepOf(wall, inset);
  const up0 = wall.way;
  const reach = [20, 35, -20, -35].reduce((x, v) => Math.max(x, deepOf(wall, inset, unit(along([up0[0] * Math.cos(v * DEG), up0[1] * Math.cos(v * DEG), up0[2] * Math.cos(v * DEG)], T, Math.sin(v * DEG))))), deep);
  // ── 속이 빈 데의 안쪽인지: 벽이 보는 쪽에 제 벽이 있고, 그 사이의 둘레가 모두 제 살이며, 깊이가 너비보다 크다 ──
  let inside = false;
  // 비스듬히 자른 관은 자른 자리 곁에서 맞은편 벽이 아직 없다: 벽을 따라 더 들어간 자리에서도 본다
  // 짧고 굵은 관을 뾰족하게 자르면 가운데까지도 없다(612차)
  for (const v of [0, 0.3, 0.5, 0.7]) {
    const root = along(along(wall.at, wall.way, v * (wall.wide < Infinity && wall.far !== wall.at ? long : 0)), wall.n, 2 * step);
    const across0 = S.clear(root, wall.n);
    if (!(across0 < Infinity)) continue;
    const c = along(root, wall.n, across0 / 2);
    let shut = true;
    for (let i = 0; i < 16 && shut; i++) {
      const w = (i * TURN) / 16 + 0.1;
      shut = S.clear(c, unit(along([wall.n[0] * Math.cos(w), wall.n[1] * Math.cos(w), wall.n[2] * Math.cos(w)], T, Math.sin(w)))) < Infinity;
    }
    // 막힌 뚜껑이 있으면 깊이와 상관없이 닿지 않는다
    if (shut && (deep > across0 || S.clear(c, up) < Infinity)) {
      inside = true;
      break;
    }
  }
  return { ended: true, first, phi: wall.phi, deep, reach, thin, inside };
}

// ───────────────────────── 이음 ─────────────────────────

const flat = (l: readonly V3[][], o: V3): Float32Array => Float32Array.from(l.flatMap((pts) => pts.slice(1).flatMap((q, i) => [...sub(pts[i]!, o), ...sub(q, o)])));
const sum = <X>(l: readonly X[], f: (x: X) => number): number => l.reduce((n, x) => n + f(x), 0);

// ── 세 부품이 모인 금(604차) ──
/** 조각의 u0 ~ u1의 길이와 그릴 점들 */
const lengthOf = ({ e, P }: Piece, u0: number, u1: number): number => e.long(u0, u1) * P.k;
function pointsOf({ e, P, from, to, pts }: Piece, u0: number, u1: number): V3[] {
  if (u0 === from && u1 === to) return pts;
  const n = Math.max(1, Math.ceil((pts.length - 1) * ((u1 - u0) / (to - from))));
  return Array.from({ length: n + 1 }, (_, i) => P.point(e.at(u0 + ((u1 - u0) * i) / n)));
}
/** 덮이지 않은 구간들 */
function bareOf({ from, to, hid }: Piece): [number, number][] {
  const out: [number, number][] = [];
  let at = from;
  for (const [a, b] of hid) {
    if (a > at) out.push([at, a]);
    at = Math.max(at, b);
  }
  if (to > at) out.push([at, to]);
  return out;
}
const bareLong = (x: Piece): number => (x.hid.length ? bareOf(x).reduce((n, [a, b]) => n + lengthOf(x, a, b), 0) : x.long);
const barePts = (x: Piece): V3[][] => (x.hid.length ? bareOf(x).map(([a, b]) => pointsOf(x, a, b)) : [x.pts]);
/** 토치를 대어 볼 줄: 곧은 것은 두 끝, 굽은 것은 2.5° 돌 때마다. at에서 잰다 */
function pathOf(x: Piece, at: V3, back = false): WeldPath[] {
  const { e, P } = x;
  return bareOf(x).map(([a, b]) => {
    let turn = 0;
    if (!e.line) {
      const n = Math.max(8, x.pts.length);
      const ts = Array.from({ length: n + 1 }, (_, i) => unit(e.tan(a + ((b - a) * i) / n)));
      for (let i = 1; i <= n; i++) turn += Math.acos(Math.min(1, dot(ts[i - 1]!, ts[i]!)));
    }
    const n = e.line ? 1 : Math.min(1440, Math.max(x.pts.length, Math.ceil(turn / (2.5 * DEG))));
    const out = new Float32Array((n + 1) * 6);
    for (let i = 0; i <= n; i++) {
      const u = a + ((b - a) * i) / n;
      out.set(sub(P.point(e.at(u)), at), i * 6);
      out.set(x.ray(u, back), i * 6 + 3);
    }
    return out;
  });
}
/** x가 y와 같은 금인 구간들(x의 u) */
function along2(x: Piece, y: Piece, tol: number, least: number): [number, number][] {
  const foot = (p: V3): number => Math.min(x.to, Math.max(x.from, x.e.foot(x.P.back(p))));
  const marks = [x.from, foot(y.pts[0]!), foot(y.pts[y.pts.length - 1]!), x.to].sort((a, b) => a - b);
  const near = (u: number): boolean => {
    const p = x.P.point(x.e.at(u));
    const v = y.e.foot(y.P.back(p));
    const q = y.P.point(y.e.at(Math.min(y.to, Math.max(y.from, v))));
    return len(sub(p, q)) <= tol;
  };
  const out: [number, number][] = [];
  for (let i = 1; i < marks.length; i++) {
    const [a, b] = [marks[i - 1]!, marks[i]!];
    if (lengthOf(x, a, b) > least && [0.1, 0.5, 0.9].every((k) => near(a + (b - a) * k))) out.push([a, b]);
  }
  return out;
}
/** 금의 한 자리 둘레를 돌며 어디가 공기인지: 쪽마다 이어진 공기의 번호(살이면 −1). 두 끝이 이어진 것은 한 번호 */
const ROUND = 64;
function airAt(p: V3, T: V3, bodies: readonly Placed[], r: number): { of(way: V3): number; open(way: V3): boolean; runs: number } {
  const x = unit(cross(T, Math.abs(T[0]) < 0.6 ? [1, 0, 0] : [0, 1, 0]));
  const y = cross(T, x);
  const free = Array.from({ length: ROUND }, (_, i) => {
    const w = ((i + 0.5) * TURN) / ROUND;
    const q = along(along(p, x, r * Math.cos(w)), y, r * Math.sin(w));
    return bodies.every((P) => P.ray(q, [0.5377, 0.6183, 0.5732])?.enter !== false);
  });
  const label = new Int32Array(ROUND).fill(-1);
  let runs = 0;
  const start = free.indexOf(false);
  for (let i = 0; i < ROUND; i++) {
    const k = (start + i + ROUND) % ROUND;
    if (!free[k] || label[k]! >= 0) continue;
    let n = 1;
    for (; n < ROUND && free[(k + n) % ROUND]; ) n++;
    // 부품 사이의 틈(좌표의 반올림, 넓힌 틈)은 용접할 데가 아니다: 17°보다 좁은 것은 살로 본다
    if (n >= 3) {
      for (let j = 0; j < n; j++) label[(k + j) % ROUND] = runs;
      runs++;
    }
    i += n;
  }
  const seat = (way: V3): number => Math.round((Math.atan2(dot(way, y), dot(way, x)) / TURN) * ROUND - 0.5) + ROUND;
  return { runs, open: (way) => label[seat(way) % ROUND]! >= 0, of: (way) => {
    const at = seat(way);
    for (let k = 0; k <= ROUND / 2; k++) for (const s of [k, -k]) if (label[(at + s + ROUND) % ROUND]! >= 0) return label[(at + s + ROUND) % ROUND]!;
    return -1;
  } };
}
/** 짝마다의 조각들에서 세 부품이 모인 금을 찾는다: 공기가 없는 구간은 조각의 hid에 적고, 한 줄의 용접으로 겹치는 구간들을 돌려준다. 일의 양: 부품마다 그 둘레의 조각들을 x로 늘어놓고 상자가 닿는 둘 */
function corners(lists: readonly { ids: [number, number]; list: Piece[] }[], placed: readonly (Placed | null)[], g: number, mm: number): { x: Piece; y: Piece; from: number; to: number }[] {
  interface Item {
    x: Piece;
    n: number;
    lo: V3;
    hi: V3;
  }
  const tol = 3 * (g + STEP * mm);
  const least = 4 * STEP * mm;
  const of = new Map<number, Item[]>();
  lists.forEach(({ ids, list }, n) => {
    for (const x of list) {
      if (x.what !== 'contact' && x.what !== 'tip') continue;
      const by = tol + x.e.sag * x.P.k;
      const item: Item = { x, n, lo: [0, 1, 2].map((k) => x.pts.reduce((m, p) => Math.min(m, p[k]!), Infinity) - by) as V3, hi: [0, 1, 2].map((k) => x.pts.reduce((m, p) => Math.max(m, p[k]!), -Infinity) + by) as V3 };
      for (const id of ids) of.set(id, [...(of.get(id) ?? []), item]);
    }
  });
  const met = new Map<Piece, { y: Piece; n: number; a: number; b: number }[]>();
  const put = (p: Item, q: Item): void => {
    for (const [a, b] of along2(p.x, q.x, tol, least)) met.set(p.x, [...(met.get(p.x) ?? []), { y: q.x, n: q.n, a, b }]);
  };
  for (const items of of.values()) {
    items.sort((p, q) => p.lo[0] - q.lo[0]);
    items.forEach((p, i) => {
      for (let j = i + 1; j < items.length && items[j]!.lo[0] <= p.hi[0]; j++) {
        const q = items[j]!;
        if (p.n === q.n || p.lo[1] > q.hi[1] || q.lo[1] > p.hi[1] || p.lo[2] > q.hi[2] || q.lo[2] > p.hi[2]) continue;
        put(p, q);
        put(q, p);
      }
    });
  }
  const out: { x: Piece; y: Piece; from: number; to: number }[] = [];
  const homes = new Map(lists.flatMap(({ ids, list }) => list.map((x) => [x, ids] as const)));
  for (const [x, list] of met) {
    const cuts = [...new Set(list.flatMap(({ a, b }) => [a, b]))].sort((p, q) => p - q);
    for (let i = 1; i < cuts.length; i++) {
      const [a, b] = [cuts[i - 1]!, cuts[i]!];
      const m = (a + b) / 2;
      const here = list.filter((q) => q.a <= m && q.b >= m);
      if (!here.length || lengthOf(x, a, b) <= least) continue;
      const bodies = [...new Set([homes.get(x)!, ...here.map((q) => homes.get(q.y)!)].flat())].map((k) => placed[k]!);
      const p = x.P.point(x.e.at(m));
      const sag = bodies.reduce((v, q) => Math.max(v, q.x.sag * q.k), 0);
      const air = airAt(p, x.P.dir(x.e.tan(m)), bodies, Math.max(10 * STEP * mm, 6 * Math.max(x.gap, ...here.map((q) => q.y.gap)), 3 * sag));
      const outAt = (q: Piece): V3 => q.outs[q.pts.reduce((best, w, k) => (len(sub(w, p)) < len(sub(q.pts[best]!, p)) ? k : best), 0)]!;
      // 만난 금의 한 쪽은 그 쪽이 막혔으면 덮인 것이다(받침을 댄 V 홈의 밑)
      if (!air.runs || (x.what === 'tip' && !air.open(outAt(x)))) {
        const last = x.hid[x.hid.length - 1];
        if (last && a - last[1] < 1e-9) last[1] = b;
        else x.hid.push([a, b]);
        continue;
      }
      const mine = air.of(outAt(x));
      for (const { y } of here) if ((y.what !== 'tip' || air.open(outAt(y))) && air.of(outAt(y)) === mine) out.push({ x, y, from: a, to: b });
    }
  }
  return out;
}

/** 조각이 어느 이음의 몇째 쪽인지와, 그 쪽을 따라 잰 시작 */
type Seats = Map<Piece, { joint: WeldJoint; side: number; at: number }>;
/** 짝 하나의 조각들을 이음으로 */
function jointsOf(all: Piece[], ids: [number, number], g: number, mm: number, seats: Seats): WeldJoint[] {
  const tol = 3 * (g + STEP * mm);
  const ends = (w: Wall): boolean => w.thin < w.reach;
  // 벌어진 데는 그 끝이 정말 닿은 데가 있을 때만
  const real = new Set(all.filter((x) => x.what === 'contact').flatMap((x) => [`0${x.faces[0]}`, `1${x.faces[1]}`]));
  let list = all.filter((x) => x.what !== 'flare' || real.has(`${x.own}${x.faces[x.own]}`));
  // 벌어진 데의 둘레를 세면, 상대의 둥글린 모가 시작하는 금은 살 속의 것이다
  const flared = new Set(list.flatMap((x) => (x.what === 'flare' ? [`${x.own}${x.faces[x.own]}`] : [])));
  list = list.filter((x) => {
    const [mine, other] = [x.walls[x.own], x.walls[1 - x.own]!];
    return !(x.what === 'contact' && !other.ended && mine.first < 5 * DEG && flared.has(`${1 - x.own}${x.faces[1 - x.own]}`));
  });
  // 모서리로만 닿은 것은 면이 닿은 데가 없을 때만(닿은 데의 귀에서 짧게 나온다)
  if (list.some((x) => x.what === 'contact')) list = list.filter((x) => x.what !== 'line' && x.what !== 'tip');
  if (!list.length) return [];

  // ── 두 면이 같은 조각들이 이음 하나 ──
  const up = list.map((_, i) => i);
  const root = (i: number): number => (up[i] === i ? i : (up[i] = root(up[i]!)));
  const join = (i: number, j: number): void => void (up[root(i)] = root(j));
  const tips = list.map((x) => [x.pts[0]!, x.pts[x.pts.length - 1]!] as const);
  const touching = (i: number, j: number): boolean => tips[i]!.some((p) => tips[j]!.some((q) => len(sub(p, q)) <= tol));
  for (let i = 0; i < list.length; i++)
    for (let j = 0; j < i; j++) {
      const [x, y] = [list[i]!, list[j]!];
      const same = (x.faces[0] === y.faces[0] && (x.faces[1] === y.faces[1] || x.what === 'flare' || y.what === 'flare')) || (x.faces[1] === y.faces[1] && (x.what === 'flare' || y.what === 'flare'));
      if (same ? x.what !== 'line' || touching(i, j) : touching(i, j)) join(i, j);
    }
  const groups = new Map<number, Piece[]>();
  list.forEach((x, i) => groups.set(root(i), [...(groups.get(root(i)) ?? []), x]));
  return [...groups.values()].flatMap((l): WeldJoint[] => {
    const inside = (x: Piece): boolean => x.walls.some((w) => w.ended) && x.walls.every((w) => !w.ended || w.inside);
    const outer = l.filter((x) => !inside(x));
    if (!outer.length) return [];
    const total = sum(outer, (x) => x.long);
    // 끝인지 옆인지는 닿은 면이 그 너머로 이어지는 데서 가장 잘 안다: 폭이 같은 관의 T는 함께 끝나는 데가 둘레의 반을 넘는다
    const E = [0, 1].map((k) => {
      const past = outer.filter((x) => !x.walls[k]!.ended);
      // 이어지는 데가 어디서나 좁은 끝이어야 끝이다: 납작하게 눕힌 각관은 옆벽 바로 위에서만 깊다
      const [from, most] = sum(past, (x) => x.long) > 0.1 * total ? [past, 0.95] : [outer, 0.5];
      return sum(from, (x) => (ends(x.walls[k]!) ? x.long : 0)) > most * sum(from, (x) => x.long);
    }) as [boolean, boolean];
    const line = outer.every((x) => x.what === 'line');
    const alpha = (x: Piece): number => x.walls[0].phi + x.walls[1].phi;
    const straight = (x: Piece): boolean => x.walls.every((w) => w.ended) && Math.abs(alpha(x) - Math.PI) < 20 * DEG;
    // 둥근 데에 닿아 그 축을 한 바퀴 두른 것은 축과 구멍이다
    const axis = l.find((x) => x.round)?.round;
    const wound = axis ? wraps(l, axis) : false;
    // ── 끝: 끝을 붙인 부품에서, 벽이 유난히 두꺼운(판의 옆이 아니라 끝을 뚫은) 짧은 조각 ──
    const over = (x: Piece): number => Math.min(...x.walls.map((w) => (w.ended ? w.thin : Infinity)));
    const t0 = outer.reduce((m, x) => (x.what === 'flare' ? m : Math.min(m, over(x))), Infinity);
    const lap = !E[0] && !E[1] && !line;
    // 또는 서로 등진 두 긴 쪽을 잇는 짧은 조각(뾰족하게 끝나는 거싯의 끝은 벽을 뚫은 두께도 얇다)
    const across = (x: Piece): boolean => {
      const by = outer.filter((y) => y !== x && y.long >= 3 * x.long && near(x, y, tol));
      return by.some((p) => by.some((q) => dot(p.outs[0]!, q.outs[0]!) < -0.7));
    };
    const tail = new Set(lap || line || wound ? [] : outer.filter((x) => x.long <= 2.2 * t0 && (over(x) > 3 * t0 || across(x))));
    // 끝에 이어진 둥글린 모도 끝이다
    if (tail.size) for (const x of outer) if (!tail.has(x) && x.pts.length > 2 && x.long < 1.6 * t0 && [...tail].some((y) => near(x, y, tol))) tail.add(x);
    let main = outer.filter((x) => !tail.has(x));
    if (!main.length) [main] = [outer];
    // ── 쪽: 이어진 줄마다, 밖으로 나가는 쪽이 같은 줄은 한 쪽으로 ──
    const chains = chain(main, tol);
    const facing = chains.map((c) => {
      const v = [0, 1, 2].map((k) => sum(c, (x) => (x.long * sum(x.outs, (o) => o[k]!)) / x.outs.length)) as V3;
      const n = sum(c, (x) => x.long);
      // 끊기지 않고 닫힌 둘레는 한쪽을 보지 않는다
      return { c, n, v: !closed(c, tol) && len(v) > 0.3 * n ? unit(v) : null };
    });
    const sides: { l: Piece[]; v: V3 | null }[] = [];
    for (const { c, v } of facing) {
      const had = v && sides.find((s) => s.v && dot(s.v, v) > 0.9);
      if (had) had.l.push(...c);
      else sides.push({ l: c, v });
    }
    if (line) sides.push({ l: main, v: null });
    // 다른 부품이 모두 덮은 쪽은 쪽이 아니다
    if (outer.some((x) => x.hid.length)) sides.splice(0, sides.length, ...sides.filter((s) => sum(s.l, bareLong) > 4 * STEP * mm));
    if (!sides.length) return [];
    sides.sort((p, q) => sum(q.l, bareLong) - sum(p.l, bareLong));
    // ── 꼴 ──
    const touched = main.filter((x) => x.what !== 'flare');
    const curved = !!axis || l.some((x) => x.round);
    const shut = chains.length === 1 && !tail.size && facing[0]!.v === null;
    const kind: WeldKind = line ? 'fillet' : lap ? 'lap' : E[0] && E[1] && !curved ? (touched.every((x) => straight(x) || x.walls.some((w) => !w.ended)) ? 'butt' : 'corner') : curved ? (wound || !shut ? 'fillet' : 'saddle') : touched.some((x) => straight(x) && !ends(x.walls[E[0] ? 1 : 0])) ? 'corner' : 'fillet';
    // 두 모서리가 만난 것은 두 판이 한 평면으로 이어질 때만 이음이다: 엇갈려 놓은 상자의 귀끼리도 한 금에서 만난다
    if (outer.every((x) => x.what === 'tip') && kind !== 'butt') return [];
    const swap = E[1] && !E[0];
    const thick = (k: 0 | 1): number => {
      const v = touched.length ? touched : outer;
      return v.reduce((m, x) => Math.min(m, x.walls[k].thin, x.walls[k].deep), Infinity);
    };
    // 각은 곧은 가장자리에서: 둥글린 모의 가운데는 두 부품이 이루는 각이 아니다
    const plain = touched.filter((x) => x.pts.length === 2);
    const sharp = plain.filter((x) => !straight(x));
    const angles = (sharp.length ? sharp : plain.length ? plain : touched.length ? touched : main).map(alpha);
    const tight = angles.reduce((m, v) => Math.min(m, v), Infinity);
    const broad = angles.reduce((m, v) => Math.max(m, v), 0);
    const angle: [number, number] = kind === 'lap' ? [0, 0] : kind === 'butt' ? [Math.PI, Math.PI] : line ? [Math.min(tight, Math.PI - tight), Math.max(tight, Math.PI - tight)] : kind === 'saddle' ? [main.reduce((v, x) => Math.min(v, x.lean[0]), Infinity), main.reduce((v, x) => Math.max(v, x.lean[1]), 0)] : [tight, kind === 'fillet' ? Math.max(tight, Math.min(broad, Math.PI)) : tight];
    const top = sides[0]!.l.filter((x) => x.what !== 'flare').sort((p, q) => q.long - p.long)[0] ?? sides[0]!.l[0]!;
    // 이름표는 덮이지 않은 가장 긴 데의 가운데
    const seen = barePts(top).sort((p, q) => len(sub(q[0]!, q[q.length - 1]!)) - len(sub(p[0]!, p[p.length - 1]!)))[0] ?? top.pts;
    const half = Math.floor((seen.length - 1) / 2);
    const at = seen.length === 2 ? mid(seen[0]!, seen[1]!) : seen[half]!;
    const faces = [0, 1].map((k) => [...new Set(l.map((x) => x.faces[k]!))].sort((p, q) => p - q)) as [number[], number[]];
    const [ta, tb] = swap ? [thick(1), thick(0)] : [thick(0), thick(1)];
    const joint: WeldJoint = {
        nth: 0, a: ids[swap ? 1 : 0], b: ids[swap ? 0 : 1], kind, angle, ta, tb,
        sides: sides.map((s, i) => ({ long: sum(s.l, bareLong), segs: flat(s.l.flatMap(barePts), at), path: s.l.flatMap((x) => pathOf(x, at, line && i > 0)) })),
        round: sum(outer, bareLong) * (line ? 2 : 1), ends: flat([...tail].flatMap(barePts), at), ...(tail.size ? { endPath: [...tail].flatMap((x) => pathOf(x, at)) } : {}), hid: sum(outer, (x) => (x.hid.length ? x.long - bareLong(x) : 0)),
        inner: sum(l.filter(inside), (x) => x.long), flare: sum(main, (x) => (x.what === 'flare' ? x.long : 0)),
        ...(line ? { line: true as const } : {}), gap: l.reduce((m, x) => Math.max(m, x.gap), 0),
        at, out: top.view, faces: swap ? [faces[1], faces[0]] : faces,
        ...(wound ? { why: 'fit' as const } : {}),
    };
    for (const [side, l2] of [...sides.map((s, i) => [i, s.l] as const), [-1, [...tail]] as const]) {
      let from = 0;
      for (const x of l2) {
        seats.set(x, { joint, side, at: from });
        from += x.long;
      }
    }
    return [joint];
  });
}
const near = (x: Piece, y: Piece, tol: number): boolean => !(x.what === 'tip' && y.what === 'tip' && dot(x.outs[0]!, y.outs[0]!) < 0) && x.walls.some((w, k) => w.ended && y.walls[k]!.ended) && [x.pts[0]!, x.pts[x.pts.length - 1]!].some((p) => [y.pts[0]!, y.pts[y.pts.length - 1]!].some((q) => len(sub(p, q)) <= tol));
/** 줄의 두 끝이 만나 닫혔는지: 조각마다 두 끝에 저마다 다른 조각(하나뿐이면 제 다른 끝)이 있다 */
function closed(l: readonly Piece[], tol: number): boolean {
  const tips = l.flatMap((x, i) => [{ i, k: 0, p: x.pts[0]! }, { i, k: 1, p: x.pts[x.pts.length - 1]! }]);
  return tips.every((a) => tips.some((b) => (b.i !== a.i || (l.length === 1 && b.k !== a.k)) && len(sub(a.p, b.p)) <= tol));
}
/** 끝이 이어진 조각들끼리 */
function chain(l: readonly Piece[], tol: number): Piece[][] {
  const out: Piece[][] = [];
  const left = new Set(l);
  for (const x of l) {
    if (!left.delete(x)) continue;
    const mine = [x];
    for (let i = 0; i < mine.length; i++) for (const y of left) if (near(mine[i]!, y, tol)) {
      left.delete(y);
      mine.push(y);
    }
    out.push(mine);
  }
  return out;
}
/** 조각들이 축을 한 바퀴(330° 넘게) 두르는지 */
function wraps(l: readonly Piece[], { o, a }: { o: V3; a: V3 }): boolean {
  const x = unit(cross(a, Math.abs(a[0]) < 0.6 ? [1, 0, 0] : [0, 1, 0]));
  const y = cross(a, x);
  // 축을 따라 같은 높이의 것끼리: 앞뒤의 두 원이 저마다 한 바퀴다
  const rows = new Map<number, number>();
  for (const q of l) {
    if (!q.round) continue;
    let turn = 0;
    for (let i = 1; i < q.pts.length; i++) {
      const [p, r] = [sub(q.pts[i - 1]!, o), sub(q.pts[i]!, o)];
      const d = Math.atan2(dot(r, y), dot(r, x)) - Math.atan2(dot(p, y), dot(p, x));
      turn += d - TURN * Math.round(d / TURN);
    }
    const h = Math.round(dot(sub(q.pts[0]!, o), a) / (1e-3 * (1 + len(sub(q.pts[0]!, o)))));
    rows.set(h, (rows.get(h) ?? 0) + Math.abs(turn));
  }
  return [...rows.values()].some((v) => v > 330 * DEG);
}

export function findWelds(shapes: readonly WeldShape[], seats: readonly FitSeat[], { gap, mm }: { gap: number; mm: number }, fast: FastenResult | null, onProgress: (done: number, total: number) => void = () => {}): WeldResult {
  const out: WeldResult = { joints: [], bare: [], graze: 0, fasteners: 0, unread: 0 };
  // ── 볼트 · 너트 · 와셔와, 그것이 함께 죄는 짝 ──
  const tools = new Set<number>();
  const bolted = new Set<string>();
  const key = (a: number, b: number): string => (a < b ? `${a} ${b}` : `${b} ${a}`);
  for (const x of fast?.list ?? []) {
    if (x.make === 'bolt' || x.make === 'set' || x.make === 'nut') tools.add(x.seat);
    if (x.make !== 'bolt' && x.make !== 'set') continue;
    const held = (x.passes ?? []).filter((p) => {
      if (p.make === 'nut' || p.make === 'ring') tools.add(p.seat);
      return p.make !== 'nut' && p.make !== 'ring';
    });
    for (const p of held) for (const q of held) if (p.seat !== q.seat) bolted.add(key(p.seat, q.seat));
  }
  const solids = new Map<number, Solid>();
  const placed = seats.map((seat, i) => {
    if (tools.has(i)) {
      out.fasteners++;
      return null;
    }
    let s = solids.get(seat.shape);
    if (!s) solids.set(seat.shape, (s = solidOf(shapes[seat.shape]!)));
    const p = new Placed(s, seat);
    if (p.k > 0) return p;
    out.unread++;
    return null;
  });
  // ── 상자가 닿는 짝: x로 늘어놓고 겹치는 것만 ──
  const by = gap + 2 * STEP * mm;
  const order = placed.flatMap((p, i) => (p ? [i] : [])).sort((i, j) => placed[i]!.lo[0] - placed[j]!.lo[0]);
  const pairs: [number, number][] = [];
  order.forEach((i, n) => {
    const a = placed[i]!;
    for (let k = n + 1; k < order.length; k++) {
      const j = order[k]!;
      const b = placed[j]!;
      if (b.lo[0] > a.hi[0] + by) break;
      if (b.lo[1] <= a.hi[1] + by && b.hi[1] >= a.lo[1] - by && b.lo[2] <= a.hi[2] + by && b.hi[2] >= a.lo[2] - by) pairs.push(i < j ? [i, j] : [j, i]);
    }
  });
  pairs.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  const lists = pairs.map(([i, j], n) => {
    onProgress(n, pairs.length);
    const [A, B] = [placed[i]!, placed[j]!];
    return { ids: [i, j] as [number, number], list: [...scan(A, B, 0, gap, mm), ...scan(B, A, 1, gap, mm).filter((x) => x.what !== 'contact' || !x.walls[0].ended)] };
  });
  const over = corners(lists, placed, gap, mm);
  const seats2: Seats = new Map();
  lists.forEach(({ ids: [i, j], list }) => {
    const [A, B] = [placed[i]!, placed[j]!];
    const joints = jointsOf(list, [i, j], gap, mm, seats2);
    for (const x of joints) x.nth = out.joints.push(x) - 1;
    if (bolted.has(key(i, j))) for (const x of joints) x.why = 'bolt';
    // 다른 부품이 다 덮은 짝도 닿아 있는 짝이다
    if (joints.length || list.some((x) => x.hid.length)) return;
    const how = clash(A, B, gap + NOISE * mm);
    if (how === 'deep') out.bare.push([i, j]);
    else if (how) out.graze++;
  });
  for (const { x, y, from, to } of over) {
    const [p, q] = [seats2.get(x), seats2.get(y)];
    if (p && q) (p.joint.shared ??= []).push({ side: p.side, joint: q.joint.nth, theirs: q.side, from: p.at + lengthOf(x, x.from, from), to: p.at + lengthOf(x, x.from, to) });
  }
  return out;
}

/** 이음을 찾지 못한 짝이 서로 파고들었는지(한쪽의 모서리 위의 점이 g보다 깊이 상대의 살 속에 있다), 아니면 선이나 점으로 스치는지 */
function clash(A: Placed, B: Placed, g: number): 'deep' | 'graze' | null {
  let graze = false;
  for (const [P, Q] of [[A, B], [B, A]] as const) {
    const box = P.edgeBoxes();
    for (const [n, e] of P.x.edges.entries()) {
      if ([0, 1, 2].some((k) => box[n * 6 + k]! > Q.hi[k]! + g || box[n * 6 + 3 + k]! < Q.lo[k]! - g)) continue;
      let last: V3 | null = null;
      for (let i = 0; i <= 16; i++) {
        const p = P.point(e.at(i / 16));
        // 두 자리 사이에서 상대의 겉을 뚫고 지나는 것(얇은 벽은 자리마다 보아서는 놓친다)
        if (last) {
          const way = sub(p, last);
          const l = len(way);
          const h = l > 2 * g ? Q.ray(last, unit(way)) : null;
          if (h && h.t > g && h.t < l - g) return 'deep';
        }
        last = p;
        if ([0, 1, 2].some((k) => p[k]! < Q.lo[k]! - g || p[k]! > Q.hi[k]! + g)) continue;
        if (Q.touch(p, [0, 0, 1], g + Q.x.sag * Q.k, true)) graze = true;
        else if (Q.ray(p, [0.5377, 0.6183, 0.5732])?.enter === false) return 'deep';
      }
    }
  }
  return graze ? 'graze' : null;
}
