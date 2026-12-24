/**
 * 571차: 볼트 구멍 원(피치원)을 앱과 다른 셈으로 견주는 도우미. 구멍 난 판 · 원판을 만들 때 원마다의 중심 · 반지름 · 자리 수 · 빈 자리 · 벗어난 구멍을 함께 적어 두고, 저장한 DXF · PDF를 다시 읽은 선과
 * 구멍 표 · CSV의 글을 그 적어 둔 답과 견준다. 앱의 구멍 찾기 · 피치원 찾기 · 중심선 코드를 답에 쓰지 않는다.
 * 무늬(고른 것 · 빈 자리 · 하나 벗어난 것 · 핀과 보스 / 피치원이 아닌 직사각형 · 격자 · 엇갈린 격자 · 벌집 · 무작위 · 흔들린 것) × 구멍 꼴 × 몸(네모판 · 원판 · 옆면에도 난 덩어리) ×
 * 자리(세 축 · 기운 자세 · 원점에서 먼 것 · 같은 형상 둘 · 거울상 · 꽂힌 볼트 · 반을 가린 덮개) × 단위를 seed마다 함께 고른다
 */
import { DEFAULT_DISPLAY, Fmt } from '../src/app/display';
import { holeShape, holeTable } from '../src/app/holetable';
import { holeRows, seatRows } from '../src/app/holesview';
import { readHoles } from '../src/app/pitch';
import { FRONT, RIGHT, TOP } from '../src/app/projectdxf';
import { viewFrame } from '../src/app/projectrun';
import { cutBodies } from '../src/app/sectioncut';
import { type Axis, camera, compareCenters, type Loaded, load, Moved, type Ring, save, type Wheel } from './centercheck';
import { readTable } from './holecheck';
import { BOTTOM as FACE_BOTTOM, box, hexa, RIGHT as FACE_RIGHT, TOP as FACE_TOP } from './holeText';
import { savePdf, split } from './pdfcheck';
import { isText, type PdfPath } from './pdfread';
import { cross, dot, rng, unit, type V } from './projectcheck';
import { pts, turned, type Seg } from './solids';

type P2 = [number, number];
/** 구멍(핀)의 규격: 반지름, 여는 자리의 반지름, 도면의 표에 적히는 글, 여는 높이 t에서의 단면 길 */
interface Spec {
  key: string;
  r: number;
  mouth: number;
  size: (t: number) => string[];
  prof: (t: number) => Seg[];
  /** 축이 차지하는 높이(여는 높이에서 아래 · 위) */
  low: (t: number) => number;
  high: (t: number) => number;
  pin?: true;
}
interface Spot {
  at: P2;
  spec: Spec;
}
/** 적어 둔 피치원: 표에 적히는 수(핀이면 그림에만)와 원 위의 모든 축 */
interface Truth {
  c: P2;
  r: number;
  slots: number;
  gaps: number;
  off: number;
  n: number;
  spec: Spec;
  at: P2[];
  /** 원 위에 놓인 규격이 다른 것 */
  extra?: P2;
}
interface Pattern {
  spots: Spot[];
  rounds: Truth[];
}
const TURN = 2 * Math.PI;
const say = (v: number, d = 3): string => String(Number(v.toFixed(d)) + 0);
const polar = ([x, y]: P2, r: number, t: number): P2 => [x + r * Math.cos(t), y + r * Math.sin(t)];

/** 피치원인 무늬와 아닌 무늬. 근거: 가운데에 다른 둥근 면을 둔다 */
export const YES = ['고름 근거', '고름', '빈 자리', '하나 벗어남', '덤', '두 규격', '핀', '보스 구멍', '둘 겹', '가운데 같은 구멍'] as const;
export const NO = ['반만', '둘 벗어남', '빈 자리 근거 없음', '네모', '셋', '직사각형 근거', '격자', '격자 근거', '엇갈린 격자', '벌집', '무작위', '흔들림'] as const;
/** 원판의 바깥 테두리가 근거인 것들 */
const ON_DISC = ['고름', '빈 자리', '하나 벗어남', '덤', '두 규격', '핀', '보스 구멍', '둘 겹', '가운데 같은 구멍', '격자', '직사각형 근거', '반만', '둘 벗어남', '흔들림'] as const;

export interface PitchModel {
  d: Loaded;
  what: Set<string>;
  /** 세계의 답: 어느 놓인 부품 것인지(piece)와 규격마다의 줄 */
  axes: Axis[];
  rings: Ring[];
  rounds: Wheel[];
  /** 피치원마다의 부품 답 */
  truths: Map<Wheel, Truth>;
  poses: Pose[];
  spots: { at: V; out: V; spec: Spec; through: boolean; t: number; pose: number }[];
  /** 규격 → 부품 하나의 피치원들 */
  rows: Map<string, Truth[]>;
  /** 피치원이 아니라고 적어 둔 무늬의 수(부품 하나) */
  none: number;
  cover?: { z: V; mid: number; hides: (at: V) => boolean };
  inch: boolean;
  far: number;
  s: number;
}
interface Pose {
  x: V;
  y: V;
  z: V;
  o: V;
  flip: boolean;
}
const AXES: V[] = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];

/** 무늬 하나를 (cx, cy)를 가운데로 ±42 안에 만든다. s는 크기, disc면 원판의 테두리가 근거다 */
function pattern(kind: string, R: () => number, c: P2, a: Spec, b: Spec, hub: Spec, pin: Spec, boss: Spec, s: number): Pattern {
  const int = (p: number, q: number): number => p + Math.floor(R() * (q - p + 1));
  const big = (p: number, q: number): number => Number(((p + (q - p) * R()) * s).toFixed(s === 1 ? 2 : 4));
  const start = R() < 0.4 ? 0 : R() * TURN;
  const put = (spec: Spec, list: readonly P2[]): Spot[] => list.map((at) => ({ at, spec }));
  const round = (r: number, m: number, skip: readonly number[] = []): P2[] => Array.from({ length: m }, (_, i) => i).filter((i) => !skip.includes(i)).map((i) => polar(c, r, start + (TURN * i) / m));
  const order = (l: readonly P2[]): P2[] => [...l].sort((p, q) => Math.atan2(p[1] - c[1], p[0] - c[0]) - Math.atan2(q[1] - c[1], q[0] - c[0]));
  const truth = (spec: Spec, r: number, slots: number, own: readonly P2[], x: Partial<Truth> = {}): Truth => ({ c, r, slots, gaps: 0, off: 0, n: own.length, spec, at: order(own), ...x });
  const some = (m: number, k: number): number[] => {
    const left = Array.from({ length: m }, (_, i) => i);
    return Array.from({ length: k }, () => left.splice(Math.floor(R() * left.length), 1)[0]!);
  };
  const center = put(hub, [c]);
  const r = big(24, 38);
  if (kind === '고름 근거' || kind === '고름') {
    const m = kind === '고름' ? [5, 6, 7, 8, 9, 10, 12][int(0, 6)]! : int(3, 12);
    const l = round(r, m);
    return { spots: [...put(a, l), ...(kind === '고름' ? [] : center)], rounds: [truth(a, r, m, l)] };
  }
  if (kind === '빈 자리' || kind === '빈 자리 근거 없음') {
    const m = int(6, 12);
    const most = m - Math.max(5, Math.ceil((2 * m) / 3 - 1e-9));
    const g = int(1, Math.max(1, most));
    const l = round(r, m, some(m, g));
    return kind === '빈 자리' ? { spots: [...put(a, l), ...center], rounds: [truth(a, r, m, l, { gaps: g })] } : { spots: put(a, l), rounds: [] };
  }
  if (kind === '반만') {
    const m = int(10, 12);
    return { spots: [...put(a, round(r, m, Array.from({ length: m - 5 }, (_, i) => i))), ...center], rounds: [] };
  }
  if (kind === '하나 벗어남' || kind === '덤') {
    const m = kind === '덤' ? int(5, 8) : int(6, 10);
    const by = (TURN / m) * (0.37 + 0.09 * R());
    const l = [...round(r, m, kind === '덤' ? [] : [2]), polar(c, r, start + (TURN * 2) / m + by)];
    return { spots: [...put(a, l), ...center], rounds: [truth(a, r, m, l, { off: 1 })] };
  }
  if (kind === '둘 벗어남') {
    const m = int(7, 9);
    const l = [...round(r, m, [2, 5]), polar(c, r, start + (TURN / m) * 2.41), polar(c, r, start + (TURN / m) * 5.33)];
    return { spots: [...put(a, l), ...center], rounds: [] };
  }
  if (kind === '두 규격') {
    const m = int(3, 7);
    const l = round(r, m);
    const extra = polar(c, r, start + (TURN / m) * 1.47);
    return { spots: [...put(a, l), ...put(b, [extra]), ...center], rounds: [truth(a, r, m, l, { at: order([...l, extra]), extra })] };
  }
  if (kind === '핀' || kind === '보스 구멍') {
    const m = int(3, 8);
    const l = round(r, m);
    return { spots: [...put(kind === '핀' ? pin : boss, l), ...center], rounds: [truth(kind === '핀' ? pin : boss, r, m, l)] };
  }
  if (kind === '둘 겹') {
    const [m, k] = [int(3, 6), int(5, 10)];
    const [p, q] = [big(15, 18), big(29, 38)];
    const [l, o] = [round(p, m), round(q, k)];
    const second = R() < 0.5 ? a : b;
    return { spots: [...put(a, l), ...put(second, o), ...center], rounds: [truth(a, p, m, l), truth(second, q, k, o)] };
  }
  if (kind === '가운데 같은 구멍') {
    const m = [5, 7, 8, 9][int(0, 3)]!;
    const l = round(r, m);
    return { spots: put(a, [...l, c]), rounds: [truth(a, r, m, l)] };
  }
  const turn = ([x, y]: P2): P2 => polar(c, Math.hypot(x, y), Math.atan2(y, x) + start);
  if (kind === '네모') return { spots: put(a, round(r, 4)), rounds: [] };
  if (kind === '셋') return { spots: put(a, round(r, 3)), rounds: [] };
  if (kind === '직사각형 근거') {
    const [u, v] = [big(24, 32), big(12, 20)];
    return { spots: [...put(a, ([[u, v], [-u, v], [-u, -v], [u, -v]] as P2[]).map(turn)), ...center], rounds: [] };
  }
  if (kind === '격자' || kind === '격자 근거') {
    // 가운데가 구멍이거나(홀수) 칸(짝수)인 정사각 · 직사각 격자
    const n = int(3, 5);
    const [p, q] = [big(10, 14), R() < 0.6 ? 1 : 1.5];
    const l: P2[] = [];
    for (let i = 0; i < n; i++) for (let j = 0; j < (q === 1 ? n : n - 1); j++) l.push([(i - (n - 1) / 2) * p, (j - ((q === 1 ? n : n - 1) - 1) / 2) * p * q]);
    const inner = kind === '격자 근거' ? l.filter(([x, y]) => Math.hypot(x, y) > 1e-9) : l;
    return { spots: [...put(a, inner.map(turn)), ...(kind === '격자 근거' ? put(b, [c]) : [])], rounds: [] };
  }
  if (kind === '엇갈린 격자' || kind === '벌집') {
    // 이웃한 여섯이 여러 번 닫히게 넉넉히
    const p = big(9, 10.5);
    const l: P2[] = [];
    for (let i = -5; i <= 5; i++)
      for (let j = -5; j <= 5; j++) {
        if (kind === '벌집' && (((i - j) % 3) + 3) % 3 === 0) continue;
        const at: P2 = [(i + j / 2) * p, (j * p * Math.sqrt(3)) / 2];
        if (Math.hypot(...at) < 40 * s) l.push(at);
      }
    return { spots: put(a, l.map(turn)), rounds: [] };
  }
  if (kind === '흔들림') {
    const m = int(5, 9);
    const l = Array.from({ length: m }, (_, i) => polar(c, r + (i % 2 ? 1 : -1) * a.r * (0.05 + 0.05 * i), start + (TURN * i) / m));
    return { spots: [...put(a, l), ...center], rounds: [] };
  }
  const l: P2[] = [];
  for (let k = 0; l.length < 9 && k < 400; k++) {
    const p: P2 = [c[0] + big(-38, 38), c[1] + big(-38, 38)];
    if (l.every((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) > 11 * s) && Math.hypot(p[0] - c[0], p[1] - c[1]) > 16 * s) l.push(p);
  }
  return { spots: [...put(a, l), ...center], rounds: [] };
}

/** seed의 무작위 모형 */
export function randomPitch(seed: number, only?: string): PitchModel {
  const R = rng(seed * 6151);
  const pick = <T>(l: readonly T[]): T => l[Math.floor(R() * l.length)]!;
  const inch = seed % 6 === 5;
  const s = inch ? 0.05 : 1;
  const num = (a: number, b: number): number => Number(((a + (b - a) * R()) * s).toFixed(inch ? 4 : 2));
  const what = new Set<string>([inch ? 'inch' : 'mm']);
  const w = new Moved();
  const ctx = w.context(inch ? 'inch' : 'mm');
  w.form = seed % 5 === 2 ? pick(['돌출', '회전', 'B-스플라인'] as const) : '';
  // 다른 꼴의 원기둥은 길이가 ±99로 정해져 있어 단위가 mm일 때만
  if (inch) w.form = '';
  if (w.form) what.add('다른 꼴의 원기둥');
  const disc = seed % 3 === 0;
  const side = !disc && seed % 3 === 1;
  const T = side ? 60 * s : num(8, 14);
  what.add(disc ? '원판' : side ? '옆면' : '네모판');

  // 규격들
  const deep = Number((Math.min(T, 14 * s) * 0.5).toFixed(5));
  const specOf = (kind: string, r: number): Spec => {
    const D = Number((r * 1.7).toFixed(5));
    const h = Number((deep * 0.6).toFixed(5));
    const e = Number((r * 0.4).toFixed(5));
    const cone = Number((r / Math.tan((59 * Math.PI) / 180)).toPrecision(12));
    const thru = (size: (t: number) => string[], mouth: number, prof: (t: number) => Seg[]): Spec => ({ key: `${kind}${r}`, r, mouth, size, prof, low: () => 0, high: (t) => t });
    if (kind === '관통') return thru((t) => [`%%c${say(2 * r)} Through ${say(t)}`], r, (t) => pts([r, t], [r, 0]));
    if (kind === '카운터보어') return thru((t) => [`%%c${say(2 * r)} Through ${say(t)}`, `Counterbore %%c${say(2 * D)} depth ${say(h)}`], D, (t) => pts([D, t], [D, t - h], [r, t - h], [r, 0]));
    if (kind === '접시 자리') return thru((t) => [`%%c${say(2 * r)} Through ${say(t)}`, `Countersink/chamfer %%c${say(2 * (r + e))} x 90%%d`], r + e, (t) => pts([r + e, t], [r, t - e], [r, 0]));
    if (kind === '나사') return { key: `${kind}${r}`, r, mouth: r, size: () => [`%%c${say(2 * r)} Blind ${say(deep)}`, 'Conical bottom 118%%d'], prof: (t) => pts([r, t], [r, t - deep], [0, t - deep - cone]), low: (t) => t - deep - cone, high: (t) => t };
    return { key: `${kind}${r}`, r, mouth: r, size: () => [`%%c${say(2 * r)} Blind ${say(deep)}`, 'Flat bottom'], prof: (t) => pts([r, t], [r, t - deep], [0, t - deep]), low: (t) => t - deep, high: (t) => t };
  };
  const HOLES = ['관통', '카운터보어', '접시 자리', '나사', '막힘'] as const;
  const kinds = [pick(HOLES), pick(HOLES)];
  const a = specOf(kinds[0]!, num(1, 1.6));
  const b = specOf(kinds[1]!, num(1.8, 2.3));
  const c0 = num(6, 8);
  const hub: Spec = R() < 0.3 ? { key: '보스', r: c0, mouth: c0, size: () => [], prof: (t) => pts([c0, t], [c0, t + 5 * s], [0, t + 5 * s]), low: (t) => t, high: (t) => t + 5 * s, pin: true } : specOf(R() < 0.6 ? '관통' : '막힘', c0);
  const pr = num(2.4, 3);
  const pin: Spec = { key: '핀', r: pr, mouth: pr, size: () => [], prof: (t) => pts([pr, t], [pr, t + 7 * s], [0, t + 7 * s]), low: (t) => t, high: (t) => t + 7 * s, pin: true };
  // 보스에 판 막힌 구멍: 보스와 구멍의 축이 같다
  const br = num(1.1, 1.5);
  const up = 6 * s;
  const down = 9 * s;
  const boss: Spec = { key: '보스 구멍', r: br, mouth: br, size: () => [`%%c${say(2 * br)} Blind ${say(down)}`, 'Flat bottom'], prof: (t) => pts([3.4 * s, t], [3.4 * s, t + up], [br, t + up], [br, t + up - down], [0, t + up - down]), low: (t) => Math.min(t, t + up - down), high: (t) => t + up };
  /** 축에서 가장 큰 반지름(십자의 크기) */
  const most = (x: Spec): number => x.prof(T).reduce((m, p) => Math.max(m, p.p[0]), 0);

  const cells = disc ? 1 : side ? 1 : 1 + Math.floor(R() * 3);
  const pats: { kind: string; p: Pattern }[] = [];
  for (let i = 0; i < cells; i++) {
    const kind = only ?? (disc ? pick(ON_DISC) : R() < 0.6 ? pick(YES) : pick(NO));
    const c: P2 = disc ? [0, 0] : [(50 + 100 * i) * s, 50 * s];
    pats.push({ kind, p: pattern(kind, R, c, a, b, hub, pin, boss, s) });
  }
  // 옆면(+X)에 난 막힌 구멍의 피치원: 판의 구멍과 만나지 않는 자리
  const sr = Number((a.r + 0.07 * s).toFixed(5));
  const sideSpec: Spec = { key: `막힘${sr}옆`, r: sr, mouth: sr, size: () => [`%%c${say(2 * sr)} Blind ${say(8 * s)}`, 'Flat bottom'], prof: () => pts([sr, 0], [sr, -8 * s], [0, -8 * s]), low: () => -8 * s, high: () => 0 };
  const sidePat: Pattern | null = side ? { spots: [], rounds: [] } : null;
  if (sidePat) {
    const [m, r, t0] = [5 + Math.floor(R() * 5), num(14, 22), R() * TURN];
    const l = Array.from({ length: m }, (_, i) => polar([0, 0], r, t0 + (TURN * i) / m));
    sidePat.spots.push(...l.map((at) => ({ at, spec: sideSpec })));
    sidePat.rounds.push({ c: [0, 0], r, slots: m, gaps: 0, off: 0, n: m, spec: sideSpec, at: [...l].sort((p, q) => Math.atan2(p[1], p[0]) - Math.atan2(q[1], q[0])) });
  }
  const [W, D] = disc ? [0, 0] : [(100 * cells + (side ? 20 : 0)) * s, 100 * s];
  const rim = Number((44 * s).toFixed(4));

  /** 부품 좌표가 원점에서 먼 것(그물에 바탕 점이 붙는다) */
  const shift: V = seed % 4 === 1 ? [120_000 * s, 0, 0] : [0, 0, 0];
  if (shift[0]) what.add('부품 좌표가 먼 것');
  w.o = [...shift];
  const drill = (spots: readonly Spot[], t: number, z: number): { faces: number[]; top: number[][]; bottom: number[][] } => {
    const out = { faces: [] as number[], top: [] as number[][], bottom: [] as number[][] };
    for (const { at, spec } of spots) {
      const prof = spec.prof(t);
      const g = turned(w, prof, at, true);
      out.faces.push(...g.faces);
      out.top.push([w.oe(g.ring[0]!, false)]);
      const last = g.ring[prof.length - 1]!;
      if (last && prof[prof.length - 1]!.p[1] === z) out.bottom.push([w.oe(last, true)]);
    }
    return out;
  };
  const all = pats.flatMap((x) => x.p.spots);
  const main = drill(all, T, 0);
  let body: number;
  if (disc) {
    const edge = turned(w, pts([rim, 0], [rim, T]), [0, 0], true);
    const flat = (z: number, up: boolean, rings: number[][]): number => w.face([w.bound(w.loop([w.oe(edge.ring[up ? 1 : 0]!, up)])), ...rings.map((h) => w.bound(w.loop(h), false))], w.plane([0, 0, z], [0, 0, up ? 1 : -1]));
    body = w.solid([flat(0, false, main.bottom), flat(T, true, main.top), ...edge.faces, ...main.faces], '');
  } else {
    let own: ReturnType<typeof drill> | null = null;
    if (sidePat) {
      // 옆면의 틀: 바깥(+X)이 위
      w.m = [[0, 0, 1], [1, 0, 0], [0, 1, 0]];
      w.o = [shift[0] + W, shift[1] + D / 2, shift[2] + T / 2];
      const form = w.form;
      w.form = '';
      own = drill(sidePat.spots, 0, -Infinity);
      w.form = form;
      w.m = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
      w.o = [...shift];
    }
    body = w.solid([...hexa(w, box(0, 0, 0, W, D, T), { [FACE_TOP!]: main.top, [FACE_BOTTOM!]: main.bottom, ...(own ? { [FACE_RIGHT!]: own.top } : {}) }), ...main.faces, ...(own?.faces ?? [])], '');
  }
  w.o = [0, 0, 0];
  const part = w.product('판', [body], ctx);

  // 놓은 자리들
  const far = seed % 7 === 3 ? 50_000 * s : 0;
  if (far) what.add('먼 자리');
  const tilted = seed % 4 === 2;
  if (tilted) what.add('기운 자세');
  const poses: Pose[] = [];
  const span = disc ? 2 * rim : Math.hypot(W, D);
  const copies = seed % 5 === 1 ? 2 : 1;
  if (copies > 1) what.add('같은 형상 둘');
  for (let i = 0; i < copies; i++) {
    const z = tilted ? unit([R() - 0.5, R() - 0.5, R() - 0.5].map((v) => Number(v.toFixed(3)))) : pick(AXES);
    const x = tilted ? unit(cross(z, Math.abs(z[0]) < 0.8 ? [1, 0, 0] : [0, 1, 0])) : AXES[(AXES.indexOf(z) + 2) % 6]!;
    poses.push({ x, y: cross(z, x), z, o: [far + num(-30, 30) + i * 3 * span, far + num(-30, 30) + i * 2.1 * span, far + num(-30, 30) - i * 2.7 * span], flip: false });
  }
  const kids: { p: ReturnType<typeof w.product>; at: number }[] = poses.map((q) => ({ p: part, at: w.ax2(q.o.map((v, k) => v - [0, 1, 2].reduce((n, j) => n + [q.x, q.y, q.z][j]![k]! * shift[j]!, 0)) as V, q.z, q.x) }));
  const world = (q: Pose, p: readonly number[]): V => [0, 1, 2].map((k) => q.o[k]! + (q.flip ? -1 : 1) * q.x[k]! * p[0]! + q.y[k]! * p[1]! + q.z[k]! * p[2]!) as V;
  const way = (q: Pose, d: readonly number[]): V => [0, 1, 2].map((k) => (q.flip ? -1 : 1) * q.x[k]! * d[0]! + q.y[k]! * d[1]! + q.z[k]! * d[2]!) as V;

  const axes: Axis[] = [];
  const rings: Ring[] = [];
  const first = poses[0]!;
  // 꽂힌 볼트: 첫 무늬가 관통 구멍의 피치원이면 구멍마다 같은 부품 하나
  const lead = pats[0]!.p.rounds[0];
  const bolted = seed % 4 === 3 && lead && lead.spec === a && a.key.startsWith('관통');
  const bolts: P2[] = bolted ? lead.at.filter((p) => all.some((x) => x.spec === a && x.at === p)) : [];
  if (bolts.length) {
    what.add('볼트');
    const r = Number((a.r * 0.8).toFixed(5));
    const rod = w.product('볼트', [w.solid(turned(w, pts([0, 0], [r, 0], [r, 2 * T], [0, 2 * T])).faces, '')], ctx);
    for (const p of bolts) kids.push({ p: rod, at: w.ax2(world(first, [...p, -T / 2]), first.z, first.x) });
  }
  // 덮개: 판의 반을 가리는 상자(단면은 덮개의 가운데를 지난다). 어느 구멍의 가장자리에도 걸리지 않는 자리에서 끝난다
  let cover: PitchModel['cover'];
  let lid: { p: ReturnType<typeof w.product>; x0: number } | null = null;
  if (seed % 5 === 4 && !side && !bolts.length) {
    const free = Array.from({ length: 60 }, () => (disc ? num(-30, 30) : num(20, 80))).find((x) => all.every((q) => Math.abs(q.at[0] - x) > most(q.spec) + 0.4 * s) && all.some((q) => q.at[0] > x) && all.some((q) => q.at[0] < x));
    if (free !== undefined) {
      what.add('덮개');
      const [x1, y0, y1] = disc ? [rim + 5 * s, -rim - 5 * s, rim + 5 * s] : [W + 5 * s, -5 * s, D + 5 * s];
      const base = T + 12 * s;
      lid = { p: w.product('덮개', [w.solid(hexa(w, box(free, y0, base, x1, y1, base + 10 * s)), '')], ctx), x0: free };
      kids.push({ p: lid.p, at: w.ax2(first.o, first.z, first.x) });
      cover = { z: first.z, mid: dot(first.o, first.z) + base + 5 * s, hides: (p) => dot(p.map((v, k) => v - first.o[k]!), first.x) > free };
      for (const z of [base, base + 10 * s]) for (const x of [free, x1]) for (const y of [y0, y1]) rings.push({ c: world(first, [x, y, z]), a: null, r: 0 });
    }
  }
  const root = w.product('조립', kids.map((k) => k.at), ctx, 'SHAPE_REPRESENTATION');
  kids.forEach(({ p, at }, i) => w.place(root, p, at, `자리-${i}`));
  const d = load(w);
  // 거울상: 자리 행렬의 X를 뒤집는다(덮개 · 볼트가 없을 때)
  poses.forEach((q, i) => {
    if (bolts.length || lid || seed % 3 !== i % 3) return;
    what.add('거울상');
    q.flip = true;
    const m = d.scene.meshes[i]!;
    const M = m.matrix ? [...m.matrix] : [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    for (let k = 0; k < 3; k++) {
      M[12 + k] = M[12 + k]! + 2 * M[k]! * shift[0];
      M[k] = -M[k]!;
    }
    m.matrix = Float64Array.from(M);
  });

  const rows = new Map<string, Truth[]>();
  for (const t of [...pats.flatMap((x) => x.p.rounds), ...(sidePat?.rounds ?? [])]) if (!t.spec.pin) rows.set(t.spec.key, [...(rows.get(t.spec.key) ?? []), t]);
  const spots: PitchModel['spots'] = [];
  const rounds: Wheel[] = [];
  const truths = new Map<Wheel, Truth>();
  const round = (t: Truth, x: Wheel): void => void (rounds.push(x), truths.set(x, t));
  poses.forEach((q, pose) => {
    const z = way(q, [0, 0, 1]);
    for (const { at, spec } of all) {
      // 원판의 가운데 것은 테두리와 한 축이다
      if (!disc || Math.hypot(...at) > 0) axes.push({ a: z, from: world(q, [...at, spec.low(T)]), to: world(q, [...at, spec.high(T)]), r: most(spec) });
      if (spec.pin || spec === boss) rings.push({ c: world(q, [...at, spec.high(T)]), a: z, r: spec === boss ? 3.4 * s : spec.r });
      if (!spec.pin) spots.push({ at: world(q, [...at, spec.high(T)]), out: z, spec, through: spec.low(T) === 0, t: T, pose });
    }
    for (const t of pats.flatMap((x) => x.p.rounds)) round(t, { c: world(q, [...t.c, T]), a: z, r: t.r, at: t.at.map((p) => world(q, [...p, T])) });
    if (sidePat) {
      const x = way(q, [1, 0, 0]);
      const place = (p: P2, h: number): V => world(q, [W + h, D / 2 + p[0], T / 2 + p[1]]);
      for (const { at, spec } of sidePat.spots) {
        axes.push({ a: x, from: place(at, spec.low(0)), to: place(at, 0), r: spec.r });
        spots.push({ at: place(at, 0), out: x, spec, through: false, t: 0, pose });
      }
      for (const t of sidePat.rounds) round(t, { c: place(t.c, 0), a: x, r: t.r, at: t.at.map((p) => place(p, 0)) });
    }
    if (disc) {
      axes.push({ a: z, from: world(q, [0, 0, 0]), to: world(q, [0, 0, all.reduce((h, x) => (Math.hypot(...x.at) > 0 ? h : Math.max(h, x.spec.high(T))), T)]), r: rim });
      for (const h of [0, T]) rings.push({ c: world(q, [0, 0, h]), a: z, r: rim });
    } else for (const h of [0, T]) for (const x of [0, W]) for (const y of [0, D]) rings.push({ c: world(q, [x, y, h]), a: null, r: 0 });
  });
  for (const p of bolts) {
    const r = Number((a.r * 0.8).toFixed(5));
    const [from, to] = [world(first, [...p, -T / 2]), world(first, [...p, 1.5 * T])];
    axes.push({ a: first.z, from, to, r });
    for (const c of [from, to]) rings.push({ c, a: first.z, r });
  }
  for (const { kind } of pats) what.add(kind);
  for (const k of new Set(all.map((x) => x.spec.key.replace(/[\d.]+/, '')))) what.add(k);
  return { d, what, axes, rings: rings.map((r) => ({ ...r })), rounds, truths, poses, spots, rows, none: pats.filter((x) => !x.p.rounds.length).length, ...(cover ? { cover } : {}), inch, far: far + shift[0], s };
}

export interface PitchTally {
  models: number;
  /** 그어야 할 피치원, 견준 원의 자리, 견준 중심선의 자리 */
  rounds: number;
  arcs: number;
  spots: number;
  /** 피치원이 아니라고 적어 둔 무늬와, 거기 그은 피치원 */
  none: number;
  wrong: number;
  /** 표의 줄 · CSV의 줄 · 자리의 줄 */
  cells: number;
  rows: number;
  seats: number;
  /** PDF에서 견준 원의 토막과, 그 위에서 긴 선이 지나는지 본 구멍 */
  pdf: number;
  beats: number;
  /** 견주지 않은 것: 비스듬히 보여 긋지 않는 피치원, 옆이나 뒤라 표에 없는 구멍 */
  aslant: number;
  unlisted: number;
}
export const tallyPitch = (): PitchTally => ({ models: 0, rounds: 0, arcs: 0, spots: 0, none: 0, wrong: 0, cells: 0, rows: 0, seats: 0, pdf: 0, beats: 0, aslant: 0, unlisted: 0 });

/** 같은 원(치수 · 수)을 묶은 것: 지름, 구멍 수 차례 */
const grouped = (l: readonly Truth[]): (Truth & { many: number })[] => {
  const out: (Truth & { many: number })[] = [];
  for (const t of l) {
    const had = out.find((x) => Math.abs(x.r - t.r) < 1e-6 * t.r && x.n === t.n && x.slots === t.slots && x.gaps === t.gaps && x.off === t.off);
    if (had) had.many++;
    else out.push({ ...t, many: 1 });
  }
  return out.sort((p, q) => p.r - q.r || p.n - q.n);
};
/** 도면의 표에 적혀야 할 피치원의 줄들 */
const words = (l: readonly Truth[]): string[] =>
  grouped(l).flatMap((t) => [`Pitch circle %%c${say(2 * t.r)}${t.many > 1 ? ` x${t.many}` : ''}`, `${t.n} x ${say(360 / t.slots)}%%d`, ...(t.gaps ? [`Empty positions ${t.gaps}`] : []), ...(t.off ? [`Holes off the spacing ${t.off}`] : [])]);

export type PitchHow = 'view' | 'third' | 'first' | 'section';
/** seed 하나를 how로 저장해 그림 · 표 · CSV · PDF를 적어 둔 답과 견준다 */
export function comparePitch(m: PitchModel, how: PitchHow, sum: PitchTally, tag: string, pdf = true): string[] {
  const bad: string[] = [];
  const cry = (x: string): void => void bad.push(`${tag} ${how} ${[...m.what].join('·')}: ${x}`);
  const n = m.poses[0]!.z;
  const offset = m.cover?.mid ?? Infinity;
  const cut = how === 'section';
  const what = { how, notes: true, holes: DEFAULT_DISPLAY, ...(cut ? { plane: { normal: n, offset } } : {}) } as const;
  // 중심선은 표를 넣지 않은 도면에서(표가 붙으면 용지 배율이 달라진다): 구멍 표를 끄고도 같은 원을 긋는다
  const plain = save(m.d, { ...what, holes: undefined }, n);
  const r = save(m.d, what, n);
  if (plain.circles !== r.circles) cry(`표를 끄면 피치원 ${plain.circles}, 켜면 ${r.circles}`);
  sum.models++;
  const frames = (how === 'third' || how === 'first' ? [FRONT, TOP, RIGHT] : [cut ? { ...(cutBodies([], { normal: n, offset }, { faces: [], edges: [] }) as unknown as { X: V; Y: V }), n } : viewFrame(camera(n))]) as { X: V; Y: V; n: V }[];
  const shut = (p: V): boolean => cut && m.cover!.hides(p);
  /** 단면에서 보이는 자리. 규격이 다른 것은 피치원의 자리가 아니라 가려지면 없는 셈이다 */
  const seenOf = (w: Wheel): Wheel => {
    const t = m.truths.get(w)!;
    const at = w.at.filter((p, i) => t.at[i] !== t.extra || !shut(p));
    return { ...w, at, seen: at.map((p) => !shut(p)) };
  };
  // 단면에서는 덮개에 가려진 축을 긋지 않는다. 원판의 테두리처럼 조금이라도 보이는 것은 남는다
  const made = cut ? { axes: m.axes.filter((x) => !shut(x.from) || x.r > 40 * m.s), rings: m.rings.filter((x) => dot(x.c, n) < offset), rounds: m.rounds.map(seenOf) } : m;
  const c = compareCenters(made, plain.dxf, frames, how === 'section' ? 'view' : how, m.inch, m.far * 2e-6);
  for (const x of c.bad.slice(0, 4)) cry(x);
  sum.wrong += c.bad.filter((x) => x.includes('답에 없는 피치원')).length;
  sum.rounds += c.rounds;
  sum.arcs += c.arcs;
  sum.spots += c.spots;
  sum.none += m.none * m.poses.length;
  sum.aslant += frames.reduce((k, f) => k + m.rounds.filter((w) => Math.abs(dot(w.a, f.n)) < 1 - 1e-12).length, 0);
  if ((r.circles ?? 0) !== c.rounds - (cut ? 0 : twice(m.rounds, frames))) cry(`알림의 피치원 ${r.circles} ≠ ${c.rounds}`);

  // 도면의 표: 줄마다 그 자리의 구멍을 찾아 글을 견준다
  const table = readTable(r.dxf);
  const names = ['Front', 'Top', 'Right'];
  const seen = new Set<number>();
  frames.forEach((f, i) => {
    const lines = table.filter((l) => l.view === (frames.length > 1 ? names[i] : ''));
    if (!lines.length) return;
    // 표의 좌표는 그림의 왼쪽 아래에서 잰다: 테두리의 식에서
    const low = ([X, Y]: [V, V]): P2 => [X, Y].map((q) => Math.min(...made.rings.map((x) => dot(x.c, q) - x.r * (x.a ? Math.sqrt(Math.max(0, 1 - dot(x.a, q) ** 2)) : 1)))) as P2;
    const o = low([f.X, f.Y]);
    for (const l of lines) {
      sum.cells++;
      const k = m.spots.findIndex((x, j) => !seen.has(j) && Math.abs(dot(x.out, f.n)) > 1 - 1e-9 && Math.hypot(dot(x.at, f.X) - o[0] - l.x, dot(x.at, f.Y) - o[1] - l.y) < 2e-3 + m.far * 2e-6 && l.size.join().startsWith(x.spec.size(x.t).join()));
      if (k < 0) {
        cry(`표의 줄에 맞는 구멍이 없음 ${l.tag} ${l.size.join(' / ')} (${l.x}, ${l.y})`);
        continue;
      }
      seen.add(k);
      const { spec, t } = m.spots[k]!;
      const want = [...spec.size(t), ...words(m.rows.get(spec.key) ?? [])];
      if (l.size.join('/') !== want.join('/')) cry(`표의 글 ${l.size.join(' / ')} ≠ ${want.join(' / ')}`);
    }
  });
  sum.unlisted += m.spots.length - seen.size;
  bad.push(...compareSheets(m, sum, tag));
  if (pdf) bad.push(...comparePaper(m, r.dxf, what, n, sum, tag));
  return bad;
}
/** 같은 자리에 겹쳐 보이는 피치원은 하나로 긋는다 */
const twice = (rounds: readonly Wheel[], frames: readonly { X: V; Y: V; n: V }[]): number =>
  frames.reduce((k, f) => {
    const on = rounds.filter((w) => Math.abs(dot(w.a, f.n)) > 1 - 1e-12);
    return k + on.filter((w, i) => on.slice(0, i).some((q) => Math.abs(q.r - w.r) < 1e-9 && Math.hypot(...[f.X, f.Y].map((d) => dot(q.c, d) - dot(w.c, d))) < 1e-6)).length;
  }, 0);

/** 속성 탭의 두 CSV */
function compareSheets(m: PitchModel, sum: PitchTally, tag: string): string[] {
  const bad: string[] = [];
  const cry = (x: string): void => void bad.push(`${tag} CSV ${[...m.what].join('·')}: ${x}`);
  const { d } = m;
  const kinds = [...new Set(d.scene.meshes.map((x) => x.positions))];
  const of = new Map(d.scene.meshes.map((x) => [x.id, kinds.indexOf(x.positions)]));
  const results = kinds.map((k) => readHoles(holeShape(d.scene.meshes.find((x) => x.positions === k)!, d.faces, d.edges)!));
  const t = holeTable(d, results, of, () => true, true);
  const f = new Fmt(d.scene.units, { ...DEFAULT_DISPLAY, unit: 'file' }, 'ko', d.scene.bounds);
  const at = (head: (string | number)[], name: string): number => head.findIndex((x) => String(x).startsWith(name));
  const [head, ...rows] = holeRows(t, f);
  const [cd, cn, ca, cg, cr, ck] = ['피치원 지름', '피치원 구멍 수', '피치원 간격', '피치원 빈 자리', '지름', '비고'].map((x) => at(head!, x)) as [number, number, number, number, number, number];
  const specs = new Map<string, Spec>();
  for (const x of m.spots) specs.set(x.spec.key, x.spec);
  const near = (v: unknown, w: number): boolean => Math.abs(Number(v) - w) <= 2e-5 * Math.max(1, w);
  for (const row of rows) {
    if (row[at(head!, '이름')] === '볼트') continue;
    sum.rows++;
    const spec = [...specs.values()].filter((x) => near(row[cr], 2 * x.r));
    if (spec.length !== 1) {
      cry(`모르는 줄 ${row.join()}`);
      continue;
    }
    const want = grouped(m.rows.get(spec[0]!.key) ?? []);
    const cell = (c: number): string[] => (row[c] === '' ? [] : String(row[c]).split('; '));
    const big = want.flatMap((w) => Array<number>(w.many).fill(2 * w.r));
    const list = want.flatMap((w) => Array<Truth>(w.many).fill(w));
    if (cell(cd!).length !== big.length || !cell(cd!).every((v, i) => near(v, big[i]!))) cry(`피치원 지름 ${row[cd!]} ≠ ${big.join()}`);
    if (cell(cn!).join() !== list.map((w) => w.n).join()) cry(`구멍 수 ${row[cn!]}`);
    if (!cell(ca!).every((v, i) => Math.abs(Number(v) - 360 / (list[i]?.slots ?? NaN)) < 1e-5)) cry(`간격 ${row[ca!]}`);
    if (cell(cg!).join() !== list.map((w) => w.gaps).join()) cry(`빈 자리 ${row[cg!]}`);
    if (String(row[ck!]).includes('간격에서 벗어난 구멍') !== want.some((w) => w.off)) cry(`비고 ${row[ck!]}`);
  }
  const [lead, ...seats] = seatRows(t, f);
  const [x, y, z, sd, sx, sy, sz] = ['X', 'Y', 'Z', '피치원 지름', '피치원 중심 X', '피치원 중심 Y', '피치원 중심 Z'].map((v) => at(lead!, v)) as number[];
  const eps = 3e-4 * m.s + m.far * 2e-6;
  for (const row of seats) {
    sum.seats++;
    const p = [x!, y!, z!].map((k) => Number(row[k])) as V;
    // 구멍이 든 피치원: 자리가 원 위이고 그 원의 규격이 같다
    const own = m.spots.find((q) => Math.hypot(...q.at.map((v, k) => v - p[k]!)) < eps || (q.through && Math.hypot(...q.at.map((v, k) => v - q.out[k]! * q.t - p[k]!)) < eps));
    if (!own) {
      cry(`모르는 자리 ${p.join()}`);
      continue;
    }
    const ring = m.rounds.filter((w) => Math.abs(dot(w.a, own.out)) > 1 - 1e-9 && w.at.some((q) => Math.hypot(...cross(q.map((v, k) => v - own.at[k]!), w.a)) < eps) && (m.rows.get(own.spec.key) ?? []).some((g) => Math.abs(g.r - w.r) < 1e-9));
    if (!ring.length !== (row[sd!] === '')) cry(`자리의 피치원 ${row[sd!]} ≠ ${ring.map((w) => 2 * w.r).join()}`);
    else if (ring.length) {
      const c = [sx!, sy!, sz!].map((k) => Number(row[k])) as V;
      const hit = ring.find((w) => near(row[sd!], 2 * w.r));
      // 중심은 구멍의 여는 자리와 같은 높이
      if (!hit || Math.hypot(...cross(c.map((v, k) => v - hit.c[k]!), hit.a)) > eps || Math.abs(dot(c.map((v, k) => v - p[k]!), hit.a)) > eps + (own.through ? own.t : 0)) cry(`피치원 중심 ${c.join()} ≠ ${ring.map((w) => w.c.join()).join(' / ')}`);
    }
  }
  if (seats.length !== m.spots.length) cry(`자리 ${seats.length} ≠ ${m.spots.length}`);
  return bad;
}

/** PDF: 피치원의 토막이 DXF의 같은 원 위에 같은 수로 있고, 구멍마다 일점쇄선의 긴 선이 지난다 */
function comparePaper(m: PitchModel, dxf: ReturnType<typeof save>['dxf'], what: Parameters<typeof savePdf>[1], n: V, sum: PitchTally, tag: string): string[] {
  const bad: string[] = [];
  const cry = (x: string): void => void bad.push(`${tag} PDF ${[...m.what].join('·')}: ${x}`);
  const r = savePdf(m.d, what, {}, n);
  if (!r.text) return dxf.entities.length ? ['PDF가 비었음'] : [];
  const k = r.sheet!.scale * (m.inch ? 25.4 : 1);
  const arcs = split(r.pdf.pages[0]!)[1].filter((x): x is PdfPath => !isText(x) && !x.fill && x.dash.length > 2 && x.curves > 0);
  const want = dxf.entities.filter((e) => e.layer === 'CENTER' && e.type !== 'LINE');
  if (arcs.length !== want.length) cry(`피치원의 토막 ${arcs.length} ≠ ${want.length}`);
  arcs.forEach((x, i) => {
    const e = want[i];
    if (!e) return;
    sum.pdf++;
    const at = x.at[0]!;
    const rad = e.c.get(40)![0]! * k;
    // 원은 세 점에서
    const [p, q, s] = [at[0]!, at[Math.floor(at.length / 3)]!, at[Math.floor((2 * at.length) / 3)]!];
    const g = 2 * (p[0] * (q[1] - s[1]) + q[0] * (s[1] - p[1]) + s[0] * (p[1] - q[1]));
    const [a, b, c] = [p, q, s].map(([u, v]) => u * u + v * v) as [number, number, number];
    const o: P2 = [(a * (q[1] - s[1]) + b * (s[1] - p[1]) + c * (p[1] - q[1])) / g, (a * (s[0] - q[0]) + b * (p[0] - s[0]) + c * (q[0] - p[0])) / g];
    if (at.some((u) => Math.abs(Math.hypot(u[0] - o[0], u[1] - o[1]) - rad) > 0.02 + rad * 1e-3)) cry(`원이 아니거나 반지름이 다름 ${rad}`);
    // 그 원의 중심선(구멍마다의 짧은 선)의 가운데 자리마다: 처음부터의 길이를 무늬에 대어 긴 선 안인지
    const period = x.dash.reduce((u, v) => u + v, 0);
    const wheel = m.rounds.filter((w) => Math.abs(w.r * k - rad) < 0.01);
    if (!wheel.length) return;
    const t0 = Math.atan2(at[0]![1] - o[1], at[0]![0] - o[0]);
    const way = Math.sign((at[0]![0] - o[0]) * (at[1]![1] - o[1]) - (at[0]![1] - o[1]) * (at[1]![0] - o[0]));
    const long = at.reduce((u, v, j) => u + (j ? Math.hypot(v[0] - at[j - 1]![0], v[1] - at[j - 1]![1]) : 0), 0);
    const lines = split(r.pdf.pages[0]!)[1].filter((y): y is PdfPath => !isText(y) && !y.fill && y.dash.length > 2 && !y.curves);
    const step = Math.min(...wheel.map((w) => TURN / m.truths.get(w)!.slots)) * rad;
    for (const y of lines) {
      const [u, v] = [y.at[0]![0]!, y.at[0]![1]!];
      const c0: P2 = [(u[0] + v[0]) / 2, (u[1] + v[1]) / 2];
      const [dx, dy] = [c0[0] - o[0], c0[1] - o[1]];
      // 중심을 보는 선이고 가운데가 원 위인 것
      if (Math.abs(Math.hypot(dx, dy) - rad) > 0.02 || Math.abs(dx * (v[1] - u[1]) - dy * (v[0] - u[0])) > 1e-2 * rad) continue;
      const s0 = ((((Math.atan2(dy, dx) - t0) * way) % TURN) + TURN) % TURN;
      const run = s0 * rad;
      // 간격에 맞는 구멍만: 벗어난 구멍 · 다른 규격은 무늬의 어디든 온다. 간격이 무늬의 반보다 좁으면 몇 개에 하나씩 맞는다
      const beat = (((run + x.phase - x.dash[0]! / 2) % period) + period) % period;
      const off = Math.min(beat, period - beat);
      const plain = wheel.every((w) => !m.truths.get(w)!.off && m.truths.get(w)!.n === w.at.length);
      if (!plain || step < 4.5 || run > long + 0.05) continue;
      sum.beats++;
      if (off > 0.06 * period) cry(`긴 선이 구멍을 지나지 않음 ${off.toFixed(3)} / ${period.toFixed(3)}`);
    }
  });
  return bad;
}
