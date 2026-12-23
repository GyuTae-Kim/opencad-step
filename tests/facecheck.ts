/** 567차: 모양이 바뀐 부품의 달라진 면 시험의 도우미 — 면마다 이름표를 단 부품에 아는 손질을 하고(무엇이라고 말해야 하는지 · 어느 면을 칠해야 하는지), 나온 줄을 글로 낸다 */
import { type ChangedPair, compareParts } from '../src/compareparts';
import { type DiffSide, diffFaces, type FaceDiff, type FaceLine } from '../src/facediff';
import { invert, mul } from '../src/math';
import { SAME_MM } from '../src/shapesame';
import { type BakedText, cover, type Form, type Node, NONE, shift, shuffled, side, write } from './comparecheck';
import { box, hexa } from './holeText';
import { mulMM, rot } from './sameForms';
import { pts, type Seg, turned } from './solids';
import type { P3 } from './stepText';

type Solid = NonNullable<Node['solid']>;
/** 부품과, 면 차례대로의 이름표 */
export interface Tagged {
  solid: Solid;
  tags: string[];
}

// ───────────────────────── 나온 줄 → 글 ─────────────────────────

const n = (v: number): string => `${Number(v.toFixed(5))}`;
/** 줄 하나. 길이는 k로 나눈 값(크기를 바꿔 적은 파일) */
export const lineText = (l: FaceLine, k = 1): string =>
  [
    l.what, ...(l.n > 1 ? [`×${l.n}`] : []), ...(l.size ? [l.size[0] + n(l.size[1] / k)] : []), ...(l.op ? [l.op] : []),
    ...l.was.map((w) => (/angle|tip/i.test(w.name) ? `${w.name} ${n(w.a)}>${n(w.b)}` : `${w.name} ${n(w.a / k)}>${n(w.b / k)}`)), ...l.notes,
    ...(l.move ? [`move ${n(l.move / k)}`] : []), ...(l.turn ? [`turn ${n(l.turn)}`] : []), ...(l.gap ? ['gap'] : []),
  ].join(' ');
export const diffOf = (p: ChangedPair): FaceDiff => diffFaces(p.a, p.b, p.moves.map((D) => mul(mul(invert(p.b.pose)!, D), p.a.pose)));
/** 두 파일에서 모양이 바뀐 줄마다의 짝과 그 차이 */
export function diffs(a: string, b: string): { name: string; pair: ChangedPair; d: FaceDiff }[] {
  const out: { name: string; pair: ChangedPair; d: FaceDiff }[] = [];
  compareParts(side(a), side(b), undefined, (m) => {
    for (const [row, l] of m) out.push({ name: row.name, pair: l[0]!, d: diffOf(l[0]!) });
  });
  return out;
}
/** 부품의 달라진 줄(가나다 차례)과 머리말 */
export const told = (d: FaceDiff, k = 1): string[] => [...(d.why ? [d.why] : []), ...(d.found ? [d.many ? '찾은 자리(여럿)' : '찾은 자리'] : []), ...d.lines.map((l) => lineText(l, k)).sort()];
/** 줄에 든 면들의 이름표 */
export const painted = (d: FaceDiff, which: 'old' | 'now', tags: readonly string[]): string[] => d.lines.flatMap((l) => l[which].map(([, f]) => tags[f] ?? `?${f}`)).sort();
export const facesOf = (s: DiffSide): number => s.shape.bodies.reduce((m, b) => m + b.job.faces.length, 0);

// ───────────────────────── 이름표를 단 부품 ─────────────────────────

const tagged = (make: (w: BakedText, tag: (name: string, ...faces: number[]) => number[]) => number): Tagged => {
  let tags: string[] = [];
  const solid: Solid = (w) => {
    tags = [];
    return make(w, (name, ...f) => (f.forEach((_, i) => tags.push(f.length > 1 ? `${name}.${i}` : name)), f));
  };
  write({ name: '', solid });
  return { solid, tags };
};

export interface Bore {
  id: string;
  at: [number, number];
  /** 반지름과, 막힌 깊이(없으면 관통) · 바닥 뾰족한 각의 절반(라디안) · 카운터보어 [반지름, 깊이] · 접시 [반지름, 각의 절반] */
  r: number;
  deep?: number;
  tip?: number;
  bore?: [number, number];
  sink?: [number, number];
}
/** 네 모서리를 둥글리거나(반지름) 딴(음수) 판에 구멍을 뚫은 것. 왼쪽 앞에서부터 반시계 */
export interface Panel {
  size: P3;
  corner: [number, number, number, number];
  bores: Bore[];
}
const profile = (b: Bore, h: number): Seg[] => {
  const top: [number, number][] = b.bore ? [[b.bore[0], h], [b.bore[0], h - b.bore[1]], [b.r, h - b.bore[1]]] : b.sink ? [[b.sink[0], h], [b.r, h - (b.sink[0] - b.r) / Math.tan(b.sink[1])]] : [[b.r, h]];
  if (b.deep === undefined) return pts(...top, [b.r, 0]);
  return pts(...top, [b.r, h - b.deep], [0, h - b.deep - (b.tip ? b.r / Math.tan(b.tip) : 0)]);
};
export const panel = ({ size: [W, D, H], corner, bores }: Panel): Tagged =>
  tagged((w, tag) => {
    const at: { p: [number, number]; arc?: [number, number, boolean]; name: string }[] = [];
    const turn: [P3, P3, P3][] = [[[0, 0, 0], [0, 1, 0], [1, 0, 0]], [[W, 0, 0], [-1, 0, 0], [0, 1, 0]], [[W, D, 0], [0, -1, 0], [-1, 0, 0]], [[0, D, 0], [1, 0, 0], [0, -1, 0]]];
    const sides = ['앞', '오른쪽', '뒤', '왼쪽'];
    turn.forEach(([o, u, v], i) => {
      const c = corner[i]!;
      const r = Math.abs(c);
      const on = (a: number, b: number): [number, number] => [o[0] + u[0] * a + v[0] * b, o[1] + u[1] * a + v[1] * b];
      if (r) at.push({ p: on(r, 0), name: `모${i}`, ...(c > 0 ? { arc: [...on(r, r), true] as [number, number, boolean] } : {}) });
      at.push({ p: on(0, r), name: sides[i]! });
    });
    const N = at.length;
    const V = [0, H].map((z) => at.map(({ p }) => w.vertex([...p, z])));
    const E = [0, H].map((z, k) => at.map(({ p, arc }, i) => w.edge(V[k]![i]!, V[k]![(i + 1) % N]!, arc ? w.circle([arc[0], arc[1], z], Math.hypot(p[0] - arc[0], p[1] - arc[1])) : w.line([...p, z], [...at[(i + 1) % N]!.p, z]))));
    const up = at.map(({ p }, i) => w.edge(V[0]![i]!, V[1]![i]!, w.line([...p, 0], [...p, H])));
    const faces = at.flatMap(({ p, arc, name }, i) => {
      const q = at[(i + 1) % N]!.p;
      const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
      const surf = arc ? w.add('CYLINDRICAL_SURFACE', `'',#${w.ax2([arc[0], arc[1], 0])},${Math.hypot(p[0] - arc[0], p[1] - arc[1])}`) : w.plane([...p, 0], [(q[1] - p[1]) / l, -(q[0] - p[0]) / l, 0], [0, 0, 1]);
      return tag(name, w.face([w.bound(w.loop([w.oe(E[0]![i]!, true), w.oe(up[(i + 1) % N]!, true), w.oe(E[1]![i]!, false), w.oe(up[i]!, false)]))], surf));
    });
    const [low, high]: number[][] = [[], []];
    for (const b of bores) {
      const prof = profile(b, H);
      const t = turned(w, prof, b.at, true);
      faces.push(...tag(`구멍 ${b.id}`, ...t.faces));
      high!.push(w.bound(w.loop([w.oe(t.ring[0]!, false)]), false));
      const last = t.ring[prof.length - 1]!;
      if (last) low!.push(w.bound(w.loop([w.oe(last, true)]), false));
    }
    faces.push(...tag('바닥', w.face([w.bound(w.loop([...E[0]!].reverse().map((e) => w.oe(e, false)))), ...low!], w.plane([0, 0, 0], [0, 0, -1]))));
    faces.push(...tag('위', w.face([w.bound(w.loop(E[1]!.map((e) => w.oe(e, true)))), ...high!], w.plane([0, 0, H]))));
    return w.solid(faces, '');
  });

/** 단 축: 단마다 [반지름, 끝 높이]. round는 첫 단 뿌리의 필렛 반지름, tip은 끝에 붙인 원뿔의 [끝 반지름, 높이] */
export interface Shaft {
  steps: [number, number][];
  round?: number;
  tip?: [number, number];
}
export const shaft = ({ steps, round = 0, tip }: Shaft): Tagged =>
  tagged((w, tag) => {
    const prof: Seg[] = [{ p: [0, 0] }];
    const names: string[] = [];
    let z = 0;
    steps.forEach(([r, to], i) => {
      prof.push({ p: [r, z] });
      names.push(i ? `턱${i}` : '밑');
      const next = steps[i + 1]?.[0];
      if (i === 0 && round && next! > r) {
        prof.push({ p: [r, to - round], arc: [r + round, to - round, false] });
        names.push('몸0', '필렛');
        prof.push({ p: [r + round, to] });
        z = to;
        return;
      }
      names.push(`몸${i}`);
      prof.push({ p: [r, to] });
      z = to;
    });
    if (tip) {
      prof.push({ p: [tip[0], z + tip[1]] });
      names.push('뿔');
      z += tip[1];
    }
    prof.push({ p: [0, z] });
    names.push('끝');
    // 필렛 뒤의 턱은 필렛 끝에서 시작한다
    const at = prof.filter((s, i) => i === 0 || s.p[0] !== prof[i - 1]!.p[0] || s.p[1] !== prof[i - 1]!.p[1]);
    const { faces } = turned(w, at);
    faces.forEach((f, i) => tag(names[i] ?? `?${i}`, f));
    return w.solid(faces, '');
  });

/** 윗면이 자유 곡면인 덮개. 구멍이 있으면(그 둘레는 평평해야 한다) 솟은 데가 없다 */
export const lid = (up: readonly [number, number, number][], hole = 0): Tagged => ({ solid: cover(up, { side: 200, n: 12, hole, wave: hole ? 0 : 3 }), tags: ['바닥', '위', '앞', '뒤', '왼쪽', '오른쪽', ...(hole ? ['구멍'] : [])] });
/** 윗면이 기운 덩어리: 오른쪽 끝의 높이 */
export const wedge = (h: number): Tagged => ({ solid: (w) => w.solid(hexa(w, box(0, 0, 0, 40, 25, 10).map((p, i): P3 => (i === 5 || i === 7 ? [p[0], p[1], h] : p))), ''), tags: ['바닥', '위', '앞', '뒤', '왼쪽', '오른쪽'] });

// ───────────────────────── 아는 손질 ─────────────────────────

/** 손질한 부품과 답: 말해야 할 줄, 칠해야 할 앞 · 지금 면 */
export interface Case {
  a: Tagged;
  b: Tagged;
  want: string[];
  old: string[];
  now: string[];
  ops: string[];
}
type Say = (line: string, old: readonly string[], now: readonly string[]) => void;
const tagsOf = (t: Tagged, id: string): string[] => t.tags.filter((x) => x === id || x.startsWith(`${id}.`));

/** 판의 손질. eps는 허용 거리(손질을 그 바로 안쪽과 바깥쪽에도 놓는다) */
export function panelCase(R: () => number, eps: number, tiny = eps * 0.7): Case {
  const pick = <T>(l: readonly T[]): T => l[Math.floor(R() * l.length)]!;
  const [cols, rows] = [2 + Math.floor(R() * 3), 1 + Math.floor(R() * 2)];
  const H = pick([8, 12]);
  const spec: (() => Omit<Bore, 'id' | 'at'>)[] = [
    () => ({ r: pick([2, 3]) }), () => ({ r: 3, deep: 5 }), () => ({ r: 2.5, deep: 4, tip: (59 * Math.PI) / 180 }), () => ({ r: 2, bore: [4, 2] }), () => ({ r: 2, sink: [4, Math.PI / 4] }), () => ({ r: 1.5, deep: 6, bore: [3, 2] }),
  ];
  const seats = Array.from({ length: cols * rows }, (_, i): [number, number] => [20 + 24 * (i % cols), 18 + 24 * Math.floor(i / cols) + (i % cols) * 1.5]);
  const bores = seats.flatMap((at, i): Bore[] => (R() < 0.8 ? [{ id: `${i}`, at, ...pick(spec)() }] : []));
  const corner = (): number => pick([0, 5, 5, 8, -4]);
  const A: Panel = { size: [20 + 24 * cols, 14 + 24 * rows + 6, H], corner: [corner(), corner(), corner(), corner()], bores };
  const B: Panel = { size: [...A.size], corner: [...A.corner], bores: bores.map((b) => ({ ...b })) };
  const says: ((a: Tagged, b: Tagged, say: Say) => void)[] = [];
  const ops: string[] = [];
  const act = (op: string, say: (a: Tagged, b: Tagged, say: Say) => void): void => {
    ops.push(op);
    says.push(say);
  };
  const tall = R() < 0.2 ? pick([2, -0.5, 3 * eps]) : 0;
  const wide = R() < 0.25 ? pick([6, -3, 3 * eps]) : 0;
  const same = (b: Bore): string => JSON.stringify({ ...b, id: '', at: 0 });
  let edits = 0;
  // 구멍
  B.bores = B.bores.flatMap((b, i) => {
    const a = A.bores[i]!;
    const id = `구멍 ${a.id}`;
    const hole = (line: string): ((x: Tagged, y: Tagged, say: Say) => void) => (x, y, say) => say(line, tagsOf(x, id), tagsOf(y, id));
    if (R() < 0.6 || edits > 2) {
      // 윗면이 옮겨지면 막힌 바닥과 단도 함께 옮겨진다
      if (tall && (a.deep || a.bore || a.sink)) says.push(hole(`hole d${n(2 * a.r)} move ${n(Math.abs(tall))}`));
      return [b];
    }
    edits++;
    const op = pick(['지름', '옮김', '깊이', '뚫음', '막음', '뺌', '단', '지름과 깊이', '살짝']);
    const was: string[] = [];
    const D = (d: number): void => {
      b.r += d;
      if (b.sink) b.sink = [b.sink[0] + d, b.sink[1]];
      was.push(`d ${n(2 * a.r)}>${n(2 * b.r)}`);
      if (b.sink) was.push(`sinkD ${n(2 * a.sink![0])}>${n(2 * b.sink[0])}`);
    };
    const line = (rest: string): void => act(op, hole(`hole d${n(2 * b.r)} ${rest}`));
    if (op === '살짝') {
      // 허용 거리의 바로 안쪽: 말하지 않는다
      b.at = [b.at[0] + tiny, b.at[1]];
      if (tall && (a.deep || a.bore || a.sink)) says.push(hole(`hole d${n(2 * a.r)} move ${n(Math.abs(tall))}`));
      ops.push(op);
    } else if (op === '지름') {
      D(pick([0.5, -0.4, 1.5 * eps]));
      line(was.join(' '));
    } else if (op === '옮김') {
      const [x, y] = pick([[3, 0], [0, -2], [1.2, 1.6], [2.5 * eps, 0], [6, 1]]);
      b.at = [b.at[0] + x!, b.at[1] + y!];
      const z = a.deep || a.bore || a.sink ? tall : 0;
      line(`move ${n(Math.hypot(x!, y!, z))}`);
    } else if ((op === '깊이' || op === '지름과 깊이') && a.deep) {
      const d = pick([0.6, -0.8, 3 * eps]);
      if (op !== '깊이') D(0.3);
      b.deep! += d;
      line([...was, `depth ${n(a.deep)}>${n(b.deep!)}`].join(' '));
    } else if (op === '뚫음' && a.deep) {
      delete b.deep;
      delete b.tip;
      line('opened');
    } else if (op === '막음' && !a.deep) {
      b.deep = 6.5;
      line('closed');
    } else if (op === '단' && a.bore) {
      b.bore = [a.bore[0] + pick([0, 0.5]), a.bore[1] + pick([0.4, 3 * eps])];
      line([...(a.bore[0] === b.bore[0] ? [] : [`boreD ${n(2 * a.bore[0])}>${n(2 * b.bore[0])}`]), `boreDepth ${n(a.bore[1])}>${n(b.bore[1])}`].join(' '));
    } else if (op === '단' && a.sink) {
      const deg = pick([41, 50]);
      b.sink = [a.sink[0], (deg * Math.PI) / 180];
      line(`sinkAngle 90>${2 * deg}`);
    } else if (op === '단' && !a.deep) {
      b.bore = [a.r + 2, 3];
      line('bore+');
    } else if (op === '뺌') {
      act(op, (x, _, say) => say(`hole d${n(2 * a.r)} gone`, tagsOf(x, id), []));
      return [];
    } else {
      edits--;
      if (tall && (a.deep || a.bore || a.sink)) says.push(hole(`hole d${n(2 * a.r)} move ${n(Math.abs(tall))}`));
    }
    return [b];
  });
  const gone = bores.filter((b) => !B.bores.some((x) => x.id === b.id));
  if (R() < 0.25) {
    const add: Bore = { id: '새', at: [32, 8], ...pick(spec)() };
    // 같은 규격을 빼고 더하면 옮긴 것과 가릴 수 없다
    if (!gone.some((g) => same(g) === same(add))) {
      B.bores.push(add);
      act('더함', (_, y, say) => say(`hole d${n(2 * add.r)} new`, [], tagsOf(y, '구멍 새')));
    }
  }
  // 모서리
  const touched = new Set<number>();
  for (let i = 0; i < 4; i++) {
    if (R() < 0.82) continue;
    const c = A.corner[i]!;
    const to = c === 0 ? pick([4, -3]) : pick([0, c + Math.sign(c) * pick([1, 3 * eps, 2]), c + Math.sign(c)]);
    B.corner[i] = to;
    touched.add(i);
    const tag = `모${i}`;
    const [x, y] = [c ? [tag] : [], to ? [tag] : []];
    // 오른쪽 모서리는 폭과 함께 옮겨진다
    const off = Math.abs((i % 3 ? wide : 0) - (Math.abs(to) - Math.abs(c))) / Math.SQRT2;
    if (c < 0 && to < 0 && off < eps) continue;
    if (c > 0 || to > 0) act(c && to ? '필렛' : to ? '필렛 더함' : '필렛 뺌', (_, __, say) => say(c && to ? `fillet r${n(to)} r ${n(c)}>${n(to)}` : `fillet r${n(c || to)} ${to ? 'new' : 'gone'}`, x, y));
    else act('모따기', (_, __, say) => say(c && to ? `plane move ${n(off)}` : `plane ${to ? 'new' : 'gone'}`, x, y));
  }
  if (tall) {
    B.size[2] += tall;
    act('두께', (_, __, say) => say(`plane move ${n(Math.abs(tall))}`, ['위'], ['위']));
  }
  if (wide) {
    B.size[0] += wide;
    act('폭', (_, __, say) => {
      // 옆면과, 손대지 않은 오른쪽 모서리는 한 거리로 함께 옮겨진다
      const all = ['오른쪽', ...[1, 2].filter((i) => A.corner[i] && !touched.has(i)).map((i) => `모${i}`)];
      say(`${all.length > 1 ? 'faces' : 'plane'} move ${n(Math.abs(wide))}`, all, all);
    });
  }
  return settle(panel(A), panel(B), says, ops);
}
/** 손질마다의 말 → 답 */
function settle(a: Tagged, b: Tagged, says: ((a: Tagged, b: Tagged, say: Say) => void)[], ops: string[]): Case {
  const lines = new Map<string, number>();
  const [old, now]: string[][] = [[], []];
  for (const f of says)
    f(a, b, (line, x, y) => {
      lines.set(line, (lines.get(line) ?? 0) + 1);
      old!.push(...x);
      now!.push(...y);
    });
  const want = [...lines].flatMap(([l, k]) => Array.from({ length: k }, () => l)).sort();
  return { a, b, want, old: old!.sort(), now: now!.sort(), ops };
}

/** 단 축의 손질: 단 하나의 지름 · 턱의 자리 · 뿌리 필렛 · 끝 원뿔 */
export function shaftCase(R: () => number, eps: number): Case {
  const pick = <T>(l: readonly T[]): T => l[Math.floor(R() * l.length)]!;
  const A: Shaft = { steps: [[6, 14], [15, 20], [9, 32], [7, 40]], ...(R() < 0.6 ? { round: 2 } : {}), ...(R() < 0.5 ? { tip: [4, 5] as [number, number] } : {}) };
  const B: Shaft = { ...A, steps: A.steps.map((s) => [...s] as [number, number]) };
  const says: ((a: Tagged, b: Tagged, say: Say) => void)[] = [];
  const ops: string[] = [];
  const op = pick(['몸', '턱', '필렛', '뿔', '몸과 턱']);
  if (op.includes('몸')) {
    const i = pick([1, 2]);
    B.steps[i]![0] += pick([1, -0.5, 1.5 * eps]);
    says.push((_, __, say) => say(`cylinder d${n(2 * B.steps[i]![0])} d ${n(2 * A.steps[i]![0])}>${n(2 * B.steps[i]![0])}`, [`몸${i}`], [`몸${i}`]));
  }
  if (op.includes('턱')) {
    const d = pick([1.5, -1, 2.5 * eps]);
    B.steps[1]![1] += d;
    says.push((_, __, say) => say(`plane move ${n(Math.abs(d))}`, ['턱2'], ['턱2']));
  }
  if (op === '필렛' && A.round) {
    B.round = A.round + pick([1, -0.5, 1.5 * eps]);
    says.push((_, __, say) => say(`fillet r${n(B.round!)} r ${n(A.round!)}>${n(B.round!)}`, ['필렛'], ['필렛']));
  }
  if (op === '뿔' && A.tip) {
    // 밑동이 그대로인 채 끝만 가늘게: 원뿔의 각이 바뀐다
    B.tip = [3, 5];
    const deg = (r: number): number => (2 * Math.atan((7 - r) / 5) * 180) / Math.PI;
    says.push((_, __, say) => say(`cone angle ${n(deg(4))}>${n(deg(3))}`, ['뿔'], ['뿔']));
  }
  if (says.length) ops.push(op);
  return settle(shaft(A), shaft(B), says, ops);
}
/** 자유 곡면 덮개의 손질: 조절점 하나나 둘 · 가운데 구멍의 지름 */
export function lidCase(R: () => number, k = 1): Case {
  const pick = <T>(l: readonly T[]): T => l[Math.floor(R() * l.length)]!;
  const up: [number, number, number][] = [[2 + Math.floor(R() * 2), 2 + Math.floor(R() * 7), pick([0.1, 0.5, -2]) / Math.min(1, k)]];
  if (R() < 0.4) up.push([8, 2 + Math.floor(R() * 7), pick([0.2, 1]) / Math.min(1, k)]);
  const says: ((a: Tagged, b: Tagged, say: Say) => void)[] = [(_, __, say) => say('free gap', ['위'], ['위'])];
  const hole = R() < 0.6 ? 6 : 0;
  const wider = hole > 0 && R() < 0.5;
  if (wider) says.push((_, __, say) => say('hole d13 d 12>13', ['구멍'], ['구멍']));
  return settle(lid([], hole), lid(up, wider ? 6.5 : hole), says, ['자유 곡면', ...(wider ? ['지름'] : [])]);
}
export function wedgeCase(R: () => number): Case {
  const h = [12, 8.5, 10.4][Math.floor(R() * 3)]!;
  return settle(wedge(10), wedge(h), [(_, __, say) => say(`plane turn ${n((Math.atan2(Math.abs(h - 10), 40) * 180) / Math.PI)}`, ['위'], ['위'])], ['기울임']);
}

/** 놓는 꼴: 놓은 행렬이 그대로 · 옮긴 채 · 옮기고 돌린 채 좌표에 바로 적음(찾아야 하는 자리) */
export type Seat = '제자리' | '옮김' | '좌표에 바로';
export interface Trial extends Case {
  seat: Seat;
  k: number;
  textA: string;
  textB: string;
  tags: string[];
}
export function trial(R: () => number): Trial {
  const pick = <T>(l: readonly T[]): T => l[Math.floor(R() * l.length)]!;
  const seat = pick(['제자리', '제자리', '옮김', '좌표에 바로'] as const);
  // 아주 작은 부품은 손질과 허용 거리의 크기가 비슷해 찾은 자리가 여럿이 된다: 자리를 아는 꼴에서만
  const k = pick([seat === '좌표에 바로' ? 0.3 : 0.05, 1, 1, 1, 10, 100]);
  // 허용 거리(파일에서 0.003 mm)를 부품 좌표로
  const [tol, eps] = [SAME_MM / k, (SAME_MM / k) * (k > 10 ? 2 : 1)];
  const kind = pick(['판', '판', '판', '판', '축', '덮개', '쐐기']);
  const c = kind === '판' ? panelCase(R, eps, tol * 0.7) : kind === '축' ? shaftCase(R, eps) : kind === '덮개' ? lidCase(R, k) : wedgeCase(R);
  const at = mulMM(shift(...pick([[0, 0, 0], [120, -40, 7], [5000, 800, -300]] as P3[])), rot(pick([0, 1, 2]), pick([0, 0, 25, 90])));
  const to = seat === '제자리' ? at : mulMM(shift(37, 11, -5), mulMM(rot(pick([0, 1, 2]), pick([0, 15, 90])), at));
  const form = (): Form => {
    const unit = pick(['mm', 'mm', 'inch'] as const);
    const digits = k >= 1 && k <= 10 && R() < 0.3 ? ([unit === 'inch' ? 6 : 5, 9] as [number, number]) : undefined;
    // 원기둥을 회전 곡면 · 돌출 곡면 · B-스플라인으로 적은 파일(두 판이 저마다)
    return { scale: k, unit, mix: R, flat: seat === '좌표에 바로', form: pick(['', '', '돌출', '회전', 'B-스플라인'] as const), ...(digits ? { digits } : {}) };
  };
  const other = box(0, 0, 0, 7, 11, 13);
  const text = (t: Tagged, m: typeof NONE, o: Form): string =>
    write({ name: '조립', kids: shuffled([{ name: '부품', solid: t.solid, at: m }, { name: '곁', solid: (w: BakedText) => w.solid(hexa(w, other), ''), at: shift(-300, 0, 0) }, { name: '곁2', solid: (w: BakedText) => w.solid(hexa(w, box(0, 0, 0, 5, 6, 17)), ''), at: shift(-300, 90, 0) }], R) }, o);
  const [fa, fb] = [form(), form()];
  return { ...c, seat, k, textA: text(c.a, at, fa), textB: text(c.b, to, fb), tags: [kind, seat, `크기 ${k}`, ...c.ops, `${fa.unit}→${fb.unit}`, `${fa.form}→${fb.form}`] };
}

export interface Verdict {
  /** 견주지 않은 까닭 */
  skip?: string;
  wrong: string[];
}
/** 답과 견준다. 찾은 자리는 똑같은 말이 여럿일 수 있어 면 이름표는 자리가 하나일 때만 본다 */
export function judge(x: Trial): Verdict {
  if (!x.want.length) return { skip: '바뀐 것 없음', wrong: [] };
  // 멀리 옮긴 구멍과 같은 크기의 구멍을 더하거나 뺐으면 어느 것이 옮긴 것인지 정해지지 않는다
  const far = x.want.flatMap((l) => (/^hole d([\d.]+) move ([\d.]+)$/.exec(l) ?? []).slice(1).map(Number)).reduce<Map<number, number>>((m, v, i, l) => (i % 2 ? m.set(l[i - 1]!, Math.max(v, m.get(l[i - 1]!) ?? 0)) : m), new Map());
  if ([...far].some(([d, v]) => v > 1.5 * d && x.want.some((l) => new RegExp(`^hole d${d} (new|gone)$`).test(l)))) return { skip: '옮긴 것과 더하고 뺀 것이 갈리지 않음', wrong: [] };
  const [one, ...more] = diffs(x.textA, x.textB).filter((d) => d.name === '부품');
  if (!one) return { skip: '모양이 같다고 나옴', wrong: [] };
  if (more.length) return { wrong: ['줄이 둘'] };
  const { d, pair } = one;
  // 두께는 마주 보는 면이 구멍에 끊기지 않을 때만 나온다. 「×n」은 줄 n개로
  const got = d.lines.flatMap((l) => Array.from({ length: l.n }, () => lineText({ ...l, n: 1 }, x.k).replace(/ thick [\d.]+>[\d.]+/, '')));
  const near = (p: string, q: string): boolean => p === q || (p.replace(/[\d.]+/g, '#') === q.replace(/[\d.]+/g, '#') && (p.match(/[\d.]+/g) ?? []).every((v, i) => Math.abs(Number(v) - Number(q.match(/[\d.]+/g)![i])) <= 0.0021 + 0.001 / x.k + 1e-4 * Number(v)));
  const left = [...x.want];
  const same = got.length === left.length && got.every((l) => {
    const i = left.findIndex((w) => near(l, w));
    if (i >= 0) left.splice(i, 1);
    return i >= 0;
  });
  const all = `얻음 ${told(d, x.k).join(' | ')} — 답 ${x.want.join(' | ')}`;
  if (d.found) {
    if (d.why) return { wrong: [all] };
    // 다른 자리에서 겹치면 다른 말이 될 수 있다: 줄과 면이 둘 다 더 많으면 안 된다
    const faces = d.lines.reduce((m, l) => m + l.old.length + l.now.length, 0);
    if (!same) return got.length <= x.want.length || faces <= x.old.length + x.now.length ? { skip: '다른 자리에서 같거나 적은 말', wrong: [] } : { wrong: [all] };
    // 같은 말이라도 가리키는 면은 다를 수 있다(두꺼워진 판의 윗면과 바닥)
    return { wrong: [] };
  } else if (!same) return { wrong: [all] };
  const wrong: string[] = [];
  for (const [w, t, want] of [['old', x.a, x.old], ['now', x.b, x.now]] as const) {
    const p = painted(d, w, t.tags);
    if (p.join() !== [...want].sort().join()) wrong.push(`${w} 면 ${p.join()} — 답 ${[...want].sort().join()}`);
  }
  if (facesOf(pair.a) !== x.a.tags.length || facesOf(pair.b) !== x.b.tags.length) wrong.push('이름표 수가 다름');
  return { wrong };
}
