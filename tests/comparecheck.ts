/** 566차: 두 파일 견주기 시험의 도우미 — 손질한 조립 둘을 STEP 글로 쓰고(좌표에 바로 적은 자리 · 단위 · 반올림 · 개체 섞기), 견준 줄을 글로 낸다 */
import { compareParts, type CompareResult, type Side } from '../src/compareparts';
import { stepToSceneDeferred } from '../src/scene';
import { SAME_MM } from '../src/shapesame';
import type { M } from './sameForms';
import { mulMM, rot } from './sameForms';
import { drilled, hexa, box as corners } from './holeText';
import { arched, bottle, extrude, FreeText, pts, revolve, slot } from './solids';
import { cone, cube, r, sphere, torus, type P3 } from './stepText';

/** 좌표에 자리(M)를 곱하고 단위와 소수 자리를 바꿔 적는 글쓴이 */
export class BakedText extends FreeText {
  bake: M | null = null;
  /** 마지막에 적은 껍질의 면들 */
  shell: number[] = [];
  constructor(readonly mm = 1, private readonly points = 0, private readonly ways = 0) {
    super();
  }
  override pt(p: P3): number {
    const q = this.bake ? moved(this.bake, p) : p;
    return super.pt(q.map((v) => (this.points ? Number((v / this.mm).toFixed(this.points)) : v / this.mm)) as P3);
  }
  override dir(p: P3): number {
    const q = this.bake ? turned3(this.bake, p) : p;
    return super.dir(this.ways ? (q.map((v) => Number(v.toFixed(this.ways))) as P3) : q);
  }
  /** 반지름도 단위대로 */
  override add(type: string, args: string): number {
    if (type === 'CLOSED_SHELL') this.shell = [...args.matchAll(/#(\d+)/g)].map((m) => Number(m[1]));
    // 원기둥을 다른 꼴로 적는 글쓴이는 점과 원으로 풀어 적는다 — 거기서 단위를 바꾼다
    if (this.mm === 1 || (this.form && type === 'CYLINDRICAL_SURFACE') || !/^(CIRCLE|CYLINDRICAL_SURFACE|SPHERICAL_SURFACE|TOROIDAL_SURFACE|CONICAL_SURFACE)$/.test(type)) return super.add(type, args);
    const a = args.split(',');
    const last = type === 'CONICAL_SURFACE' ? 3 : a.length;
    return super.add(type, a.map((x, i) => (i > 1 && i < last ? r(Number(x) / this.mm) : x)).join(','));
  }
}
const turned3 = (m: M, p: P3): P3 => [0, 1, 2].map((i) => m.R[i]![0] * p[0] + m.R[i]![1] * p[1] + m.R[i]![2] * p[2]) as P3;
export const moved = (m: M, p: P3): P3 => turned3(m, p).map((v, i) => v + m.t[i]!) as P3;
export const NONE: M = { R: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], t: [0, 0, 0] };
export const shift = (...t: P3): M => ({ ...NONE, t });

/** 조립 나무의 마디. solid가 같으면(같은 함수와 이름) 제품 하나를 여러 번 놓는다 */
export interface Node {
  name: string;
  at?: M;
  solid?: (w: BakedText) => number | number[];
  kids?: Node[];
  /** 568차: 제품을 적은 뒤에 더 적는 것(PMI · 색 · 재질). faces는 그 부품의 면(껍질에 적은 차례), all은 앞서 적은 부품들의 「부품 이름/차례」 → 면 */
  dress?: (w: BakedText, p: { pd: number; rep: number; item: number }, ctx: number, faces: readonly number[], all: ReadonlyMap<string, number>) => void;
}
export interface Form {
  /** 모두 이만큼 크게 */
  scale?: number;
  unit?: 'mm' | 'inch';
  /** 소수 자리(좌표 · 방향) */
  digits?: [number, number];
  /** 자리를 행렬이 아니라 좌표에 바로 적는다(부품마다 제품 하나) */
  flat?: boolean;
  /** 원기둥을 적는 꼴 */
  form?: FreeText['form'];
  /** 부품을 적는 차례와 개체 번호를 섞는다 */
  mix?: () => number;
}

export function write(root: Node, o: Form = {}): string {
  const w = new BakedText((o.unit === 'inch' ? 25.4 : 1) / (o.scale ?? 1), ...(o.digits ?? []));
  const ctx = w.context(o.unit);
  const made = new Map<string, Map<unknown, { pd: number; rep: number; origin: number }>>();
  const all = new Map<string, number>();
  const mix = <T>(l: readonly T[]): T[] => (o.mix ? shuffled(l, o.mix) : [...l]);
  const solidOf = (n: Node): { pd: number; rep: number; origin: number } => {
    const seen = made.get(n.name) ?? made.set(n.name, new Map()).get(n.name)!;
    let p = o.flat ? undefined : seen.get(n.solid);
    if (!p) {
      w.form = o.form ?? '';
      if (o.flat) w.bake = n.at ?? null;
      const s = n.solid!(w);
      [w.bake, w.form] = [null, ''];
      p = w.product(n.name, mix(Array.isArray(s) ? s : [s]), ctx);
      const faces = [...w.shell];
      faces.forEach((f, i) => all.set(`${n.name}/${i}`, f));
      n.dress?.(w, { ...p, item: Array.isArray(s) ? s[0]! : s }, ctx, faces, all);
      seen.set(n.solid, p);
    }
    return p;
  };
  const build = (n: Node): { pd: number; rep: number; origin: number } => {
    if (!n.kids) return solidOf(n);
    const kids = mix(n.kids).map((k) => ({ k, p: build(k), at: k.at && !(o.flat && k.solid) ? w.ax2(k.at.t, [k.at.R[0][2], k.at.R[1][2], k.at.R[2][2]], [k.at.R[0][0], k.at.R[1][0], k.at.R[2][0]]) : w.ax2([0, 0, 0]) }));
    const p = w.product(n.name, kids.map((k) => k.at), ctx, 'SHAPE_REPRESENTATION');
    kids.forEach(({ k, p: c, at }, i) => w.place(p, c, at, `${k.name}-${i}`));
    n.dress?.(w, { ...p, item: 0 }, ctx, [], all);
    return { ...p, origin: w.ax2([0, 0, 0]) };
  };
  build(root);
  const text = w.toString();
  return o.mix ? renumbered(text, o.mix) : text;
}
export const shuffled = <T>(l: readonly T[], R: () => number): T[] => l.map((x) => ({ x, k: R() })).sort((a, b) => a.k - b.k).map((e) => e.x);
/** 개체 번호와 줄 차례를 섞는다 */
export function renumbered(text: string, R: () => number): string {
  const lines = text.split('\n');
  const from = lines.indexOf('DATA;') + 1;
  const to = lines.indexOf('ENDSEC;', from);
  const body = lines.slice(from, to);
  const ids = shuffled(body.map((_, i) => i + 1), R);
  const out = body.map((l) => l.replace(/#(\d+)/g, (_, n: string) => `#${ids[Number(n) - 1]!}`));
  return [...lines.slice(0, from), ...shuffled(out, R), ...lines.slice(to)].join('\n');
}

export const side = (text: string): Side => {
  const { scene, props } = stepToSceneDeferred(new TextEncoder().encode(text), { name: 'a.stp' });
  return { scene, jobs: props?.sources() ?? new Map() };
};
export const compare = (a: string, b: string): CompareResult => compareParts(side(a), side(b));
/** 줄 하나 → 「종류 이름←앞 이름 ×수(부품 수) 거리/각 거울 까닭」 */
export const told = (c: CompareResult): string[] =>
  c.rows.map((x) => [x.kind, x.name + (x.was === undefined ? '' : `←${x.was}`), ...(x.count > 1 ? [`×${x.count}`] : []), ...(x.parts ? [`(${x.parts})`] : []), ...(x.move ? [`${Number(x.move.dist.toFixed(3))}/${Number(x.move.angle.toFixed(3))}`] : []), ...(x.mirror ? ['거울'] : []), ...(x.why ? [x.why] : [])].join(' '));

// ───────────────────────── 답을 아는 부품과 무작위 손질 ─────────────────────────

export const through = (rad: number, h: number) => pts([rad, h], [rad, 0]);
export const blind = (rad: number, h: number, deep: number) => pts([rad, h], [rad, h - deep], [0, h - deep]);
type Solid = NonNullable<Node['solid']>;
/** 막힌 구멍 하나와 뚫린 구멍 둘(왼손 · 오른손이 갈리는 판). dx는 막힌 구멍을 옮긴 거리, dr은 반지름에 더한 값 */
export const plate = (dx = 0, dr = 0): Solid => (w) => drilled(w, [80, 50, 8], [[10, 10, through(3, 8)], [30 + dx, 25, blind(4 + dr, 8, 5)], [70, 40, through(3, 8)]]);
/** 그 판의 거울상(구멍 수 · 지름 · 깊이는 그대로) */
export const plateMirror: Solid = (w) => drilled(w, [80, 50, 8], [[70, 10, through(3, 8)], [50, 25, blind(4, 8, 5)], [10, 40, through(3, 8)]]);
/** 가운데서 20 mm 떨어진 볼트 구멍 넷을 deg만큼 돌린 정사각 판 */
export const ring4 = (deg: number): Solid => (w) =>
  drilled(w, [60, 60, 8], [0, 1, 2, 3].map((i) => ((i * 90 + deg) * Math.PI) / 180).map((a) => [30 + 20 * Math.cos(a), 30 + 20 * Math.sin(a), through(3, 8)]));
export const bolt = (long = 20): Solid => (w) => revolve(w, pts([0, 20 - long], [3, 20 - long], [3, 20], [5, 20], [5, 25], [0, 25]));
/**
 * 윗면이 n × n 조절점의 3차 B-스플라인인 덮개(변 side, 두께 10). up은 조절점 [i, j]를 올린 높이, wave는 가운데가 솟은 높이, hole은 가운데 구멍의 반지름(그 둘레는 평평해야 한다),
 * knot은 u 방향에 더 넣을 매듭(같은 곡면을 조절점을 더 두어 적는다)
 */
export const cover = (up: readonly [number, number, number][] = [], { side = 200, n = 16, wave = 3, hole = 0, knot = 0 } = {}): Solid => (w) => {
  const H = 10;
  const U = Array.from({ length: n + 4 }, (_, i) => Math.min(Math.max((i - 3) / (n - 3), 0), 1));
  const at = U.slice(1, n + 1).map((_, i) => ((U[i + 1]! + U[i + 2]! + U[i + 3]!) / 3) * side);
  let net = at.map((x, i) => at.map((y, j): P3 => [x, y, H + (Math.min(i, j, n - 1 - i, n - 1 - j) ? wave * Math.sin((3 * x) / side) * Math.sin((3 * y) / side) : 0) + up.reduce((s, q) => s + (q[0] === i && q[1] === j ? q[2] : 0), 0)]));
  let K = U;
  if (knot) {
    const k = U.findIndex((u) => u > knot) - 1;
    const mid = (i: number, j: number): P3 => {
      const a = Math.min(Math.max((knot - U[i]!) / (U[i + 3]! - U[i]!), 0), 1);
      return [0, 1, 2].map((d) => a * (net[i]?.[j]![d] ?? 0) + (1 - a) * (net[i - 1]?.[j]![d] ?? 0)) as P3;
    };
    net = Array.from({ length: n + 1 }, (_, i) => at.map((_, j) => (i <= k - 3 ? net[i]![j]! : i > k ? net[i - 1]![j]! : mid(i, j))));
    K = [...U.slice(0, k + 1), knot, ...U.slice(k + 1)];
  }
  const knots = (u: number[]): [string, string] => {
    const d = [...new Set(u)];
    return [d.map((v) => u.filter((x) => x === v).length).join(','), d.map((v) => r(Number(v.toFixed(12)))).join(',')];
  };
  const [[mu, ku], [mv, kv]] = [knots(K), knots(U)];
  const flat = w.plane.bind(w);
  w.plane = (o, z, x) =>
    z?.[2] === 1 && o[2] === H ? w.add('B_SPLINE_SURFACE_WITH_KNOTS', `'',3,3,(${net.map((l) => `(${l.map((p) => `#${w.pt(p)}`).join(',')})`).join(',')}),.UNSPECIFIED.,.F.,.F.,.F.,(${mu}),(${mv}),(${ku}),(${kv}),.UNSPECIFIED.`) : flat(o, z, x);
  try {
    return drilled(w, [side, side, H], hole ? [[side / 2, side / 2, through(hole, H)]] : []);
  } finally {
    w.plane = flat;
  }
};
const openBox: Solid = (w) => w.add('SHELL_BASED_SURFACE_MODEL', `'',(#${w.add('OPEN_SHELL', `'',(${hexa(w, corners(0, 0, 0, 20, 10, 5)).slice(0, 5).map((f) => `#${f}`).join(',')})`)})`);
const facets = (top: number): Solid => (w) => {
  const at = w.add('COORDINATES_LIST', `'',4,(${([[0, 0, 0], [9, 0, 0], [0, 9, 0], [0, 0, top]] as P3[]).map((p) => `(${(w.bake ? moved(w.bake, p) : p).map((v) => r(v / w.mm)).join(',')})`).join(',')})`);
  return w.add('TESSELLATED_SOLID', `'',(#${w.add('TRIANGULATED_FACE', `'',#${at},4,(),$,(),((1,3,2),(1,2,4),(2,3,4),(3,1,4))`)}),$`);
};
const curve: Solid = (w) => w.add('GEOMETRIC_CURVE_SET', `'',(#${w.add('POLYLINE', `'',(${([[0, 0, 0], [30, 0, 0], [30, 9, 0]] as P3[]).map((p) => `#${w.pt(p)}`).join(',')})`)})`);
/** 종류마다: 만들기(v가 1이면 모양을 바꾼 것) · 돌려 놓는 손질을 해도 되는지 · 견주지 못하는 까닭 */
export const KINDS: Record<string, { make: (v: number) => Solid; turns?: true; why?: string }> = {
  구멍판: { make: (v) => plate(v * 2), turns: true },
  지름판: { make: (v) => plate(6, v * 0.5), turns: true },
  장원: { make: (v) => (w) => extrude(w, [slot(20 + v, 4)], 0, 5), turns: true },
  지붕: { make: (v) => (w) => arched(w, 12 + v), turns: true },
  병: { make: (v) => (w) => bottle(w, [[10, 0], [14, 10], [12 + v * 0.5, 30], [6, 40], [6, 60], [8, 70], [8, 80]]), turns: true },
  상자: { make: (v) => (w) => cube(w, 10 + v).solid, turns: true },
  공: { make: (v) => (w) => sphere(w, 5 + v) },
  고리: { make: (v) => (w) => torus(w, 10, 3 + v * 0.2), turns: true },
  뿔: { make: (v) => (w) => cone(w, 5, 9 + v), turns: true },
  열린면: { make: () => openBox, why: 'open' },
  // 삼각형으로만 적은 부품(569차부터 견준다)
  그물: { make: (v) => facets(12 + v), turns: true },
  선: { make: () => curve, why: 'lines' },
};
const solids = new Map<string, Solid>();
const solidOf = (kind: string, v: number): Solid => solids.get(`${kind}${v}`) ?? solids.set(`${kind}${v}`, KINDS[kind]!.make(v)).get(`${kind}${v}`)!;

export interface Scenario {
  a: string;
  b: string;
  /** 있어야 할 줄(돌린 것의 거리는 *) */
  want: string[];
  shift: boolean;
  tags: string[];
}
/** 무작위 조립과 아는 손질. 답이 하나로 정해지게 모양이 저마다 다른 부품에는 손질을 하나씩, 되풀이된 볼트에는 더하기 · 빼기 · 모두 바꾸기만 한다 */
export function scenario(R: () => number): Scenario {
  const pick = <T>(l: readonly T[]): T => l[Math.floor(R() * l.length)]!;
  const scale = pick([0.05, 1, 1, 1, 10, 400]);
  const kinds = shuffled(Object.keys(KINDS), R);
  const [use, extra] = [kinds.slice(0, 4 + Math.floor(R() * 5)), kinds[kinds.length - 1]!];
  const blank = R() < 0.2;
  const tags = [`크기 ${scale}`, blank ? '빈 이름' : '이름'];
  const want: string[] = [];
  const say = (kind: string, name: string, rest = ''): void => void want.push(`${kind} ${blank ? 'design' : name}${rest}`);
  const [A, B]: [Node[], Node[]] = [[], []];
  const seat = (i: number): M => ({ ...mulMM(rot(pick([0, 1, 2]), pick([0, 0, 30, 90])), NONE), t: [150 * i, pick([0, 40]), 0] });
  const ops: string[] = [];
  let still = 0;
  let moves = 0;
  use.forEach((k, i) => {
    const at = seat(i);
    const why = KINDS[k]!.why;
    const op = why ? pick(['그대로', '그대로', '뺌']) : pick(['그대로', '그대로', '그대로', '옮김', '돌림', '모양', '이름', '뺌']);
    tags.push(k, op);
    ops.push(op);
    const node = (name: string, v: number, m: M): Node => ({ name: blank ? '' : name, solid: solidOf(k, v), at: m });
    A.push(node(k, 0, at));
    if (op === '뺌') return say('removed', k);
    if (why) {
      B.push(node(k, 0, at));
      return say('unknown', k, ` ${why}`);
    }
    if (op === '모양') {
      B.push(node(k, 1, at));
      return say('changed', k);
    }
    if (op === '옮김' || (op === '돌림' && !KINDS[k]!.turns)) {
      // 부품마다 다른 옮김: 여럿이 같이 옮겨지면 전체가 옮겨진 것과 가릴 수 없다
      const d = ([[0.3, 0, 0], [0, 12, 5], [0, 0, -40], [7, 0, 1], [0, -0.02, 0], [0, 33, 0], [-9, 2, 0], [1, 1, 1]] as P3[])[i]!;
      B.push(node(k, 0, { R: at.R, t: at.t.map((v, j) => v + d[j]!) as P3 }));
      // 허용 거리 안쪽의 옮김은 그대로다
      if (Math.hypot(...d) * scale < SAME_MM) return void still++;
      moves++;
      return say('moved', k, ` ${Number((Math.hypot(...d) * scale).toFixed(3))}/0`);
    }
    if (op === '돌림') {
      const deg = [2, 20, 41, 5, 11, 33, 26, 38][i]!;
      B.push(node(k, 0, mulMM(at, rot(0, deg))));
      moves++;
      return say('moved', k, ` */${deg}`);
    }
    B.push(node(op === '이름' ? `새 ${k}` : k, 0, at));
    still++;
    if (op === '이름' && !blank) say('renamed', `새 ${k}←${k}`);
  });
  if (R() < 0.4 && !use.includes(extra)) {
    B.push({ name: blank ? '' : extra, solid: solidOf(extra, 0), at: seat(20) });
    tags.push(extra, '더함');
    say('added', extra);
  }
  // 되풀이된 볼트
  const n = pick([0, 1, 3, 9]);
  const seats = Array.from({ length: n + 3 }, (_, i): M => ({ ...rot(0, i % 2 ? 90 : 0), t: [40 * i, 300, 0] }));
  const bolts = (from: number, to: number, long: number): Node[] => seats.slice(from, to).map((at) => ({ name: blank ? '' : '볼트', solid: long === 20 ? stock : longer, at }));
  A.push(...bolts(0, n, 20));
  const op = n ? pick(['그대로', '더함', '뺌', '모두 바뀜']) : '그대로';
  tags.push(n ? `볼트 ${op}` : '볼트 없음');
  const [from, to] = [op === '뺌' ? Math.min(2, n - 1) : 0, op === '더함' ? n + 2 : n];
  B.push(...bolts(from, to, op === '모두 바뀜' ? 23 : 20));
  if (op !== '모두 바뀜') still += Math.min(to, n) - from;
  if (op === '더함') say('added', '볼트', ' ×2');
  if (op === '뺌' && from) say('removed', '볼트', from > 1 ? ` ×${from}` : '');
  if (op === '모두 바뀜') say('changed', '볼트', n > 1 ? ` ×${n}` : '');
  // 전체 옮김: 그대로인 것이 옮긴 것보다 많을 때만(그래야 답이 하나다)
  const whole = R() < 0.35 && still > moves && still > 1;
  const M = whole ? pick([shift(5000, 3, 0), mulMM(shift(100, -70, 40), rot(1, 35)), shift(0, 0.5, 0)]) : NONE;
  if (whole) tags.push('전체 옮김');
  const form = (side: string): Form => {
    const unit = pick(['mm', 'mm', 'inch'] as const);
    const digits = scale <= 10 && R() < 0.4 ? ([(scale < 1 ? 5 : 3) + (unit === 'inch' ? 2 : 0), 9] as [number, number]) : undefined;
    const o: Form = { scale, unit, flat: R() < 0.3, mix: R, form: pick(['', '', '돌출', '회전', 'B-스플라인'] as const), ...(digits ? { digits } : {}) };
    tags.push(`${side} ${unit}`, ...(digits ? [`${side} 반올림`] : []), ...(o.flat ? [`${side} 좌표에 바로`] : []), ...(o.form ? [`${side} ${o.form} 원기둥`] : []));
    return o;
  };
  // 층: 앞 두 부품을 하위 조립에 넣는다
  const nest = (l: Node[], deep: boolean): Node[] => (deep && l.length > 3 ? [{ name: '묶음', at: shift(0, 0, 9), kids: l.slice(0, 2).map((k) => ({ ...k, at: mulMM(shift(0, 0, -9), k.at!) })) }, ...l.slice(2)] : l);
  const flatten = (l: Node[], m: M): Node[] => l.flatMap((k) => (k.kids ? flatten(k.kids, mulMM(m, k.at ?? NONE)) : [{ ...k, at: mulMM(m, k.at ?? NONE) }]));
  const text = (l: Node[], m: M, side: string): string => {
    const o = form(side);
    // 하위 조립째 빼거나 옮긴 꼴이면 줄이 그 조립 하나가 된다 — 답이 갈리지 않게 그때는 층을 두지 않는다
    const both = side === '앞' ? ops[0] === '뺌' && ops[1] === '뺌' : false;
    const deep = R() < 0.4 && !both;
    if (deep) tags.push(`${side} 층`);
    return write({ name: '조립', kids: o.flat ? flatten(l, m) : whole && side === '지금' ? [{ name: '바깥', at: m, kids: nest(l, deep) }] : nest(l, deep) }, o);
  };
  return { a: text(A, NONE, '앞'), b: text(B, M, '지금'), want: want.sort(), shift: whole, tags };
}
const [stock, longer] = [bolt(20), bolt(23)];
/** 답과 다른 줄. 거리는 파일의 반올림만큼(크기의 1천만분의 1과 0.005 mm) 다를 수 있다 */
export function wrong(c: CompareResult, x: Scenario): string[] {
  const got = plain(c);
  const near = (p: string, q: string): boolean => {
    const [m, n] = [p, q].map((l) => / ([\d.]+)\/0$/.exec(l));
    return p === q || (!!m && !!n && p.slice(0, m.index) === q.slice(0, n.index) && Math.abs(Number(m[1]) - Number(n[1])) <= 0.005 + Number(n[1]) * 1e-6);
  };
  const out = got.length === x.want.length && got.every((l, i) => near(l, x.want[i]!)) ? [] : [`얻음 ${got.join(' | ')}`, `답 ${x.want.join(' | ')}`];
  if (!!c.shift !== x.shift) out.push(`전체 옮김 ${!!c.shift}`);
  return out;
}
/** 견준 줄에서 돌린 것의 거리를 지운 글(가나다 차례) */
export const plain = (c: CompareResult): string[] => told(c).map((l) => l.replace(/ [\d.]+\/([\d.]*[1-9][\d.]*)$/, ' */$1')).sort();
