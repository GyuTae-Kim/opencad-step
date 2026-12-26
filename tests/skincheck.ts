/** 569차: 삼각형으로만 적은 형상 견주기 시험의 도우미 — 답을 아는 부품을 삼각형으로 나눠(둥근 면 · 평평한 면의 나눔을 따로), 적는 꼴과 차례를 달리해 쓴다 */
import { stepToScene } from '../src/scene';
import type { Side } from '../src/compareparts';
import { type BakedText, blind, bolt, type Form, moved, type Node, NONE, shift, shuffled, side, through, write } from './comparecheck';
import { drilled } from './holeText';
import { type M, mulMM, rot } from './sameForms';
import { arched, extrude, slot } from './solids';
import { cone, cube, r, type P3 } from './stepText';

export type Solid = NonNullable<Node['solid']>;
/** 삼각형 묶음: 점과, 삼각형의 점 번호와 면 */
export interface Soup {
  P: P3[];
  T: { v: [number, number, number]; f: number }[];
}
const sub = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: P3, b: P3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: P3): P3 => a.map((v) => v / Math.hypot(...a)) as P3;

const seen = new Map<Solid, Map<string, Soup>>();
/** 정확한 면으로 적은 부품을 삼각형으로. deg는 둥근 면을 나누는 각, chord는 구멍의 둘레 같은 모서리가 곡선에서 벌어지는 거리(mm — 앱은 모서리를 허용 거리의 ¼로 나눈다, 602차) */
export function soupOf(solid: Solid, deg = 15, chord = 0.1): Soup {
  const memo = seen.get(solid) ?? seen.set(solid, new Map()).get(solid)!;
  const was = memo.get(`${deg}/${chord}`);
  if (was) return was;
  const scene = stepToScene(new TextEncoder().encode(write({ name: '', solid })), { angleTolerance: deg, chordTolerance: chord * 4, props: false });
  const out: Soup = { P: [], T: [] };
  const at = new Map<string, number>();
  let f0 = 0;
  for (const m of scene.meshes) {
    const { triStart } = (scene.meta as unknown as { faceTables: { triStart: Uint32Array }[] }).faceTables[0]!;
    // float32로 읽은 자리의 끝자리는 지운다
    const v = Array.from({ length: m.positions.length / 3 }, (_, i) => {
      const p = [0, 1, 2].map((c) => Number(m.positions[i * 3 + c]!.toFixed(4))) as P3;
      return at.get(p.join()) ?? at.set(p.join(), out.P.push(p) - 1).get(p.join())!;
    });
    let f = 0;
    for (let t = 0; t < m.indices!.length / 3; t++) {
      while (t >= triStart[f + 1]!) f++;
      const k = [0, 1, 2].map((i) => v[m.indices![t * 3 + i]!]!) as [number, number, number];
      if (new Set(k).size === 3) out.T.push({ v: k, f: f0 + f });
    }
    f0 += triStart.length - 1;
  }
  memo.set(`${deg}/${chord}`, out);
  return out;
}

/** 삼각형을 나눈 꼴만 바꾼다: 평평한 면의 대각선을 뒤집거나(flip), 평평한 면의 변과 안에 점을 더한다(split). R이 없으면 그대로 */
export function recut(s: Soup, how: 'flip' | 'split', R: () => number): Soup {
  const out: Soup = { P: s.P.map((p) => [...p] as P3), T: s.T.map((t) => ({ v: [...t.v] as [number, number, number], f: t.f })) };
  const normal = (v: readonly number[]): P3 => unit(cross(sub(out.P[v[1]!]!, out.P[v[0]!]!), sub(out.P[v[2]!]!, out.P[v[0]!]!)));
  const pairs = (): Map<string, number[]> => {
    const m = new Map<string, number[]>();
    out.T.forEach(({ v }, t) => [0, 1, 2].forEach((i) => {
      const k = [v[i]!, v[(i + 1) % 3]!].sort((a, b) => a - b).join();
      (m.get(k) ?? m.set(k, []).get(k)!).push(t);
    }));
    return m;
  };
  for (const [k, l] of shuffled([...pairs()], R)) {
    if (l.length !== 2 || R() < 0.3) continue;
    const [t, u] = [out.T[l[0]!]!, out.T[l[1]!]!];
    const [a, b] = k.split(',').map(Number) as [number, number];
    // 앞에서 이미 손댄 삼각형은 그 변을 잃었을 수 있다
    if (![t, u].every((x) => x.v.includes(a) && x.v.includes(b)) || dot(normal(t.v), normal(u.v)) < 1 - 1e-7 || t.f !== u.f) continue;
    const i = [0, 1, 2].find((j) => t.v[j] !== a && t.v[j] !== b)!;
    const [c, p, q] = [t.v[i]!, t.v[(i + 1) % 3]!, t.v[(i + 2) % 3]!];
    const d = u.v.find((x) => x !== a && x !== b)!;
    if (how === 'flip') {
      // c-p-d-q가 볼록할 때만
      const n = normal(t.v);
      const wide = (x: number, y: number, z: number): boolean => dot(cross(sub(out.P[y]!, out.P[x]!), sub(out.P[z]!, out.P[y]!)), n) > 0.05;
      if (!wide(c, p, d) || !wide(p, d, q) || !wide(d, q, c) || !wide(q, c, p)) continue;
      [t.v, u.v] = [[c, p, d], [c, d, q]];
    } else {
      const w = 0.3 + 0.4 * R();
      const m = out.P.push(out.P[p]!.map((x, j) => x + (out.P[q]![j]! - x) * w) as P3) - 1;
      [t.v, u.v] = [[c, p, m], [d, q, m]];
      out.T.push({ v: [c, m, q], f: t.f }, { v: [d, m, p], f: u.f });
    }
  }
  return out;
}

/** 적는 꼴 */
export interface Pen {
  /** 점을 한 목록에 · 면마다 · 삼각형마다 따로 */
  list?: 'one' | 'face' | 'each';
  /** 낱개 · 띠와 부채 */
  tri?: 'tri' | 'strip';
  /** 삼각형 면을 면마다 · 입체에 하나로 */
  faces?: 'each' | 'one';
  normals?: boolean;
  /** 소수 자리(적는 단위로) */
  digits?: number;
  /** 껍질로만 적는다 */
  shell?: boolean;
  /** 차례를 섞는다 */
  mix?: () => number;
}
/** 삼각형 묶음을 적는 solid */
export const inked = (s: Soup | (() => Soup), o: Pen = {}): Solid => (w: BakedText) => {
  const { P, T } = typeof s === 'function' ? s() : s;
  const mix = <X>(l: readonly X[]): X[] => (o.mix ? shuffled(l, o.mix) : [...l]);
  const turnOf = (v: readonly number[]): number[] => {
    const k = o.mix ? Math.floor(o.mix() * 3) : 0;
    return [0, 1, 2].map((i) => v[(i + k) % 3]!);
  };
  const point = (p: P3): string => `(${(w.bake ? moved(w.bake, p) : p).map((v) => r(o.digits === undefined ? v / w.mm : Number((v / w.mm).toFixed(o.digits)))).join(',')})`;
  const by = new Map<number, typeof T>();
  for (const t of mix(T)) (by.get(o.faces === 'one' ? 0 : t.f) ?? by.set(o.faces === 'one' ? 0 : t.f, []).get(o.faces === 'one' ? 0 : t.f)!).push(t);
  const groups = mix([...by.values()]);
  const listOf = (used: readonly number[]): { id: number; n: number; at: Map<number, number> } => {
    const l = mix(used);
    return { id: w.add('COORDINATES_LIST', `'',${l.length},(${l.map((i) => point(P[i]!)).join(',')})`), n: l.length, at: new Map(l.map((v, i) => [v, i + 1])) };
  };
  const all = o.list === 'one' || !o.list ? listOf([...new Set(T.flatMap((t) => t.v))]) : null;
  const ids = groups.map((g) => {
    if (o.list === 'each') {
      const id = w.add('COORDINATES_LIST', `'',${g.length * 3},(${g.flatMap((t) => turnOf(t.v).map((i) => point(P[i]!))).join(',')})`);
      return w.add('TRIANGULATED_FACE', `'',#${id},${g.length * 3},(),$,(),(${g.map((_, i) => `(${3 * i + 1},${3 * i + 2},${3 * i + 3})`).join(',')})`);
    }
    const { id, n, at } = all ?? listOf([...new Set(g.flatMap((t) => t.v))]);
    const tris = g.map((t) => turnOf(t.v).map((v) => at.get(v)!));
    const normals = o.normals && o.faces !== 'one' ? normalOf(P, g, w) : '';
    if (o.tri !== 'strip') return w.add('TRIANGULATED_FACE', `'',#${id},${n},(${normals}),$,(),(${tris.map((t) => `(${t.join(',')})`).join(',')})`);
    // 띠와 부채: 이어 붙일 수 있는 데까지 잇는다
    const left = new Set(tris);
    const [strips, fans]: number[][][] = [[], []];
    for (const t of tris) {
      if (!left.delete(t)) continue;
      const run = [...t];
      const fan = strips!.length % 2 === 1;
      for (;;) {
        const [a, b] = fan ? [run[0]!, run[run.length - 1]!] : run.length % 2 ? [run[run.length - 1]!, run[run.length - 2]!].reverse() as [number, number] : [run[run.length - 1]!, run[run.length - 2]!].reverse() as [number, number];
        // 띠의 홀수째 삼각형은 거꾸로 돈다
        const [x, y] = fan ? [a, b] : run.length % 2 ? [b, a] : [a, b];
        let next = -1;
        for (const u of left) {
          const i = [0, 1, 2].find((j) => u[j] === x && u[(j + 1) % 3] === y);
          if (i === undefined) continue;
          next = u[(i + 2) % 3]!;
          left.delete(u);
          break;
        }
        if (next < 0) break;
        run.push(next);
      }
      (fan ? fans : strips)!.push(run);
    }
    const text = (l: number[][]): string => l.map((x) => `(${x.join(',')})`).join(',');
    return w.add('COMPLEX_TRIANGULATED_FACE', `'',#${id},${n},(${normals}),$,(),(${text(strips!)}),(${text(fans!)})`);
  });
  w.shell = ids;
  const refs = ids.map((i) => `#${i}`).join(',');
  return o.shell ? w.add('TESSELLATED_SHELL', `'',(${refs}),$`) : w.add('TESSELLATED_SOLID', `'',(${refs}),$`);
};
/** 평평한 면이면 법선 하나(규격이 허락하는 줄임), 아니면 적지 않는다 */
function normalOf(P: readonly P3[], g: Soup['T'], w: BakedText): string {
  const n = g.map(({ v }) => unit(cross(sub(P[v[1]]!, P[v[0]]!), sub(P[v[2]]!, P[v[0]]!))));
  if (n.some((x) => dot(x, n[0]!) < 1 - 1e-6)) return '';
  const m = w.bake;
  const d = m ? sub(moved(m, n[0]!), moved(m, [0, 0, 0])) : n[0]!;
  return `(${d.map((v) => r(Number(v.toFixed(9)))).join(',')})`;
}

// ───────────────────────── 답을 아는 무작위 손질 ─────────────────────────

/** 구멍 뚫린 판(mm) */
export interface Board {
  size: P3;
  /** [x, y, 반지름, 깊이(없으면 뚫린 구멍)] */
  holes: [number, number, number, number?][];
}
export const board = (b: Board): Solid => (w) => drilled(w, b.size, b.holes.map(([x, y, a, deep]) => [x, y, deep ? blind(a, b.size[2], deep) : through(a, b.size[2])]));

export interface SkinTrial {
  a: Side;
  b: Side;
  /** 있어야 할 줄의 [종류, 까닭]. 여럿이면 어느 것이어도 된다 */
  want: string[];
  /** 옮긴 거리(mm)와 각(도, 대칭인 부품은 없음) */
  move?: [number, number | undefined];
  /** 여러 번 놓은 수 */
  count: number;
  /** 부품 단위 → mm */
  k: number;
  /** 손질한 자리(부품 좌표와 단위): [가운데, 반지름]들. 달라졌다고 한 조각은 이 안에 있어야 한다 */
  zone: [P3, number][];
  /** 그 부품의 넓이 차(지금 − 앞, mm²) */
  grown: number;
  /** 부품 좌표 → 지금 문서(부품 단위) */
  at: M;
  tags: string[];
}
/** 부피의 중심 */
function weigh3({ P, T }: Soup): P3 {
  let [V, c]: [number, P3] = [0, [0, 0, 0]];
  for (const { v } of T) {
    const [p, q, s] = v.map((i) => P[i]!) as [P3, P3, P3];
    const d = dot(p, cross(q, s));
    V += d;
    c = c.map((x, i) => x + (d * (p[i]! + q[i]! + s[i]!)) / 4) as P3;
  }
  return c.map((x) => x / V) as P3;
}
const areaOf = ({ P, T }: Soup): number => T.reduce((s, { v }) => s + Math.hypot(...cross(sub(P[v[1]]!, P[v[0]]!), sub(P[v[2]]!, P[v[0]]!))) / 2, 0);
/** x를 뒤집은 거울상 */
const glass = (s: Soup): Soup => ({ P: s.P.map((p) => [-p[0], p[1], p[2]]), T: s.T.map(({ v, f }) => ({ v: [v[0], v[2], v[1]], f })) });
const fixed: Record<string, { solid: Solid; round: boolean; same: boolean }> = {
  장원: { solid: (w) => extrude(w, [slot(20, 4)], 0, 5), round: true, same: true },
  지붕: { solid: (w) => arched(w, 12), round: true, same: true },
  상자: { solid: (w) => cube(w, 10).solid, round: false, same: true },
  뿔: { solid: (w) => cone(w, 5, 9), round: true, same: true },
  볼트: { solid: bolt(20), round: true, same: true },
};

export function skinTrial(R: () => number): SkinTrial {
  const pick = <X>(l: readonly X[]): X => l[Math.floor(R() * l.length)]!;
  const tags: string[] = [];
  // 부품: 답을 손질할 수 있는 판과, 대칭인 부품들
  const whole = R() < 0.72;
  const name = whole ? '판' : pick(Object.keys(fixed));
  const n = 1 + Math.floor(R() * 3);
  // 저마다 다른 반지름이라 거울상도 대칭도 아니다
  const A: Board = { size: [46, 30, pick([4, 7])], holes: ([[8, 9, 2, 2.5], [22, 20, 3], [37, 11, 2.4]] as Board['holes']).slice(0, n) };
  const B: Board = { size: [...A.size], holes: A.holes.map((h) => [...h] as Board['holes'][number]) };
  const mm = pick([5, 20, 100, 2000]);
  const k = mm / (whole ? 46 : 20);
  const deg = pick([12, 15, 20]);
  const solidA = whole ? board(A) : fixed[name]!.solid;
  const soupA = soupOf(solidA, deg);
  let solidB = solidA;
  let edit: ((s: Soup) => Soup) | null = null;
  const zone: [P3, number][] = [];
  let sure = true;
  const op = pick(['없음', '없음', '없음', '없음', ...(whole ? ['더함', '뺌', '옮김', '지름', '두께', '맞바꿈'] : []), '꼭짓점', '빠짐', '뒤집힘']);
  const H = A.size[2];
  const hole = ([x, y, a]: Board['holes'][number]): void => void zone.push([[x, y, H / 2], Math.hypot(a, H / 2)]);
  if (op === '더함' || op === '맞바꿈') {
    const add: Board['holes'][number] = [pick([30, 31.5]), pick([23.5, 24]), pick([1.2, 2])];
    B.holes.push(add);
    hole(add);
  }
  if (op === '뺌' || op === '맞바꿈') hole(B.holes.shift()!);
  if (op === '옮김' || op === '지름') {
    const h = pick(B.holes);
    hole(h);
    // 가장 작은 손질도 0.03 mm
    const d = Math.max(pick([0.05, 0.4, 1.5]), 0.03 / k);
    if (op === '옮김') h[0] += d;
    else h[2] += d;
    hole(h);
    // 둥근 면을 나눈 만큼(0.02 mm 남짓)의 손질은 나눔이 다르면 가릴 수 없다
    sure = d > 0.3;
  }
  if (op === '두께') {
    B.size[2] += pick([0.5, 1]);
    zone.push([[23, 15, H / 2], 60]);
  }
  if (zone.length) solidB = board(B);
  if (op === '꼭짓점' || op === '빠짐' || op === '뒤집힘')
    edit = (s) => {
      const out: Soup = { P: s.P.map((p) => [...p] as P3), T: s.T.map((t) => ({ ...t, v: [...t.v] as [number, number, number] })) };
      const size = ({ v }: Soup['T'][number]): number => Math.hypot(...cross(sub(out.P[v[1]]!, out.P[v[0]]!), sub(out.P[v[2]]!, out.P[v[0]]!)));
      // 실오라기 같은 삼각형을 빼거나 뒤집는 것은 허용 거리 안이다
      const t = pick(out.T.filter((x) => size(x) > 1 && size(x) / Math.max(...[0, 1, 2].map((i) => Math.hypot(...sub(out.P[x.v[i]!]!, out.P[x.v[(i + 1) % 3]!]!)))) > 0.15));
      const ball = (v: readonly number[]): void => {
        const l = v.map((i) => out.P[i]!);
        const c = [0, 1, 2].map((i) => (Math.min(...l.map((p) => p[i]!)) + Math.max(...l.map((p) => p[i]!))) / 2) as P3;
        zone.push([c, Math.max(...l.map((p) => Math.hypot(...sub(p, c))))]);
      };
      if (op === '꼭짓점') {
        const v = t.v[0];
        const round = out.T.filter((x) => x.v.includes(v));
        ball(round.flatMap((x) => x.v));
        // 닿은 면들의 바깥쪽으로 0.1 mm
        const out3 = unit(round.map(({ v: [a, b, c] }) => unit(cross(sub(out.P[b]!, out.P[a]!), sub(out.P[c]!, out.P[a]!)))).reduce((a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]));
        out.P[v] = out.P[v]!.map((x, i) => x + (out3[i]! * 0.1) / k) as P3;
      } else {
        ball(t.v);
        if (op === '빠짐') out.T.splice(out.T.indexOf(t), 1);
        else t.v.reverse();
      }
      return out;
    };
  // 나눔
  const round = whole || fixed[name]!.round;
  const cut = pick(['같음', '평면', '평면', ...(edit ? [] : ['둥근 면'])]);
  let soupB = cut === '둥근 면' ? soupOf(solidB, deg === 15 ? pick([11, 20]) : 15) : soupOf(solidB, deg);
  // 점을 더하는 쪽은 손질한 뒤에: 손질할 삼각형이 앞 판의 것과 같아야 한다
  if (edit) soupB = edit(soupB);
  const grown = (areaOf(soupB) - areaOf(soupA)) * k * k;
  if (cut === '평면') soupB = recut(soupB, pick(['flip', 'split'] as const), R);
  tags.push(name, op, `나눔 ${cut}`, `크기 ${mm}`);
  // 자리
  const mirror = whole && n > 1 && op === '없음' && cut !== '둥근 면' && R() < 0.2;
  if (mirror) soupB = glass(soupB);
  const seat = pick(['제자리', '제자리', '행렬', '좌표에 바로']);
  const turn: M = seat === '제자리' ? NONE : mulMM(shift(...pick([[30, -4, 9], [0, 0, 700]] as P3[])), rot(pick([0, 1, 2]), pick([0, 25, 77])));
  const count = seat === '좌표에 바로' || R() < 0.75 ? 1 : 3;
  tags.push(seat, ...(mirror ? ['거울상'] : []), ...(count > 1 ? ['여러 번'] : []));
  const base = mulMM(shift(...pick([[0, 0, 0], [12, 700, -50]] as P3[])), rot(pick([0, 1]), pick([0, 40])));
  const exact = !mirror && !edit && op === '없음' && R() < 0.15;
  const pen = (label: string): [Pen, Form] => {
    const u = pick(['mm', 'mm', 'inch'] as const);
    const o: Pen = { list: pick(['one', 'face', 'each'] as const), tri: pick(['tri', 'strip'] as const), faces: pick(['each', 'each', 'one'] as const), normals: R() < 0.4, shell: R() < 0.15, mix: R, ...(R() < 0.4 ? { digits: (u === 'inch' ? 5 : 3) + (mm < 10 ? 1 : 0) } : {}) };
    tags.push(`${label} ${u}`, `${label} 점 ${o.list}`, `${label} ${o.tri}`, `${label} 면 ${o.faces}`, ...(o.digits ? [`${label} 반올림`] : []), ...(o.shell ? [`${label} 껍질`] : []));
    return [o, { unit: u, scale: k, flat: seat === '좌표에 바로', mix: R }];
  };
  const [[pa, fa], [pb, fb]] = [pen('앞'), pen('지금')];
  const text = (solid: Solid, at: M, f: Form): Side =>
    side(write({ name: '조립', kids: [...Array.from({ length: count }, (_, i): Node => ({ name: '부품', solid, at: mulMM(shift(0, 0, i * 200), at) })), { name: '곁', solid: near, at: shift(-300, 0, 0) }, { name: '곁2', solid: near2, at: shift(-300, 900, 0) }] }, f));
  const to = mulMM(turn, base);
  const [a, b] = [text(exact ? solidA : inked(soupA, pa), base, fa), text(inked(soupB, pb), to, fb)];
  if (exact) tags.push('앞은 정확한 면');
  const moves = Math.hypot(...turn.t) > 0 || turn.R[0][0] + turn.R[1][1] + turn.R[2][2] < 3 - 1e-9;
  // 점이 같아도 굽은 면의 대각선이 다르면 다르게 나눈 것이다
  const spots = (s: Soup): string => s.T.map((t) => t.v.map((v) => s.P[v]!.join()).sort().join(' ')).sort().join('/');
  const facets = cut === '둥근 면' && spots(soupB) !== spots(soupA);
  let want: string[];
  // 큰 둥근 면에서 0.1 mm 옮긴 꼭짓점은, 평평한 조각에 점까지 더하면 나눈 탓과 가려지지 않는다
  if (op !== '없음' || mirror) want = (facets && !sure) || (op === '꼭짓점' && cut === '평면' && round && mm > 1000) ? ['changed', 'unknown facets'] : ['changed'];
  else if (exact && round) want = ['unknown mixed'];
  // 5 mm 부품의 둥근 면과, 점은 같고 대각선만 다른 지붕은 벌어진 거리가 허용 거리 안일 수 있다
  else if (facets) want = ['unknown facets', ...(mm < 10 || name === '지붕' ? [moves ? 'moved' : ''] : [])];
  else want = [moves ? 'moved' : ''];
  const out: SkinTrial = { a, b, want, count, zone, grown, k, at: to, tags };
  if (moves && !mirror) {
    const mid = weigh3(soupB);
    const trace = turn.R[0][0] + turn.R[1][1] + turn.R[2][2];
    out.move = [Math.hypot(...sub(moved(to, mid), moved(base, mid))) * k, whole ? (Math.acos(Math.min(1, (trace - 1) / 2)) * 180) / Math.PI : undefined];
  }
  return out;
}
const near: Solid = (w) => cube(w, 33).solid;
const near2: Solid = (w) => cube(w, 41).solid;
