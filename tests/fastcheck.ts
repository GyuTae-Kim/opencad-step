/**
 * 593차: 체결 부품 표(src/app/fasten.ts · fastname.ts · fasttable.ts)를 답을 손으로 아는 합성 조립으로 견주는 도우미(실제 CAD 파일 아님). 볼트 · 너트 · 와셔를 짓고, 조립을 저장해 앱의 길로 다시 읽어 답을 글로 적는다.
 *
 * 무작위로 가기 전에 적은 실제 체결의 꼴: ① 육각 볼트 · 너트 · 와셔 둘 ② 카운터보어에 든 육각 홈 볼트와 막힌 탭 ③ 접시머리와 접시 구멍 ④ 골지름으로 그린 탭 · 같은 지름으로 그린 탭 ⑤ 자루를 골지름으로 그린 볼트
 * ⑥ 나사부만 골지름인 두 단 자루 ⑦ 나선 · 고리로 그린 나사산 ⑧ 스프링 와셔와 평와셔 ⑨ 이중 너트 ⑩ 거꾸로 넣은 볼트 ⑪ 멈춤 나사 ⑫ 양쪽에 너트를 끼운 전산볼트 ⑬ 한쪽을 탭에 박은 스터드 ⑭ 어깨 볼트
 * ⑮ 플랜지 볼트 · 좌면이 있는 볼트 ⑯ 용접 너트 · 모자 너트 ⑰ 공구 홈을 그리지 않은 둥근 머리 볼트 ⑱ 리벳 · 머리 달린 핀 · 평행 핀 ⑲ 볼트가 지나는 스페이서와 나사가 난 육각 스페이서 ⑳ 볼 달린 손잡이 · 단이 진 축 · 큰 고리
 * ㉑ 한 부품을 두 번 지나는 포크 ㉒ 너트를 빠뜨린 볼트 · 짧은 볼트 · 뜬 머리 ㉓ 볼트와 와셔가 한 부품인 것
 */
import { partAsk } from '../src/app/bom';
import { findFasteners } from '../src/app/fasten';
import { buyRows, fastenAsk, fastened, type Fastened, type Item, type Joint } from '../src/app/fasttable';
import type { Moved } from './centercheck';
import { Kit, n4 } from './fitcheck';
import { type Bore, drilled } from './holeText';
import { extrude, pts, rev, revolve, type Seg, turned } from './solids';
import type { P3, StepText } from './stepText';

type P2 = [number, number];
export const hexagon = (s: number, turn = 0): Seg[] => Array.from({ length: 6 }, (_, i): Seg => ({ p: [(s / Math.sqrt(3)) * Math.cos((i * Math.PI) / 3 + turn), (s / Math.sqrt(3)) * Math.sin((i * Math.PI) / 3 + turn)] }));
/** 곧은 변의 기둥 옆면: 바깥 고리면 밖을, 안쪽(시계 방향) 고리면 안을 본다. 밑면 · 윗면의 고리도 */
function walls(w: StepText, L: Seg[], z0: number, z1: number): { faces: number[]; under: number; over: number } {
  const at = (i: number, z: number): P3 => [...L[i % L.length]!.p, z];
  const [B, T] = [z0, z1].map((z) => L.map((_, i) => w.vertex(at(i, z)))) as [number[], number[]];
  const next = (i: number): number => (i + 1) % L.length;
  const [eb, et] = [([z0, B] as const), ([z1, T] as const)].map(([z, V]) => L.map((_, i) => w.edge(V[i]!, V[next(i)]!, w.line(at(i, z), at(i + 1, z))))) as [number[], number[]];
  const up = L.map((_, i) => w.edge(B[i]!, T[i]!, w.line(at(i, z0), at(i, z1))));
  const faces = L.map(({ p }, i) => {
    const q = L[next(i)]!.p;
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    return w.face([w.bound(w.loop([w.oe(eb[i]!, true), w.oe(up[next(i)]!, true), w.oe(et[i]!, false), w.oe(up[i]!, false)]))], w.plane(at(i, z0), [(q[1] - p[1]) / l, -(q[0] - p[0]) / l, 0], [0, 0, 1]));
  });
  return { faces, under: w.loop([...eb].reverse().map((e) => w.oe(e, false))), over: w.loop(et.map((e) => w.oe(e, true))) };
}
/** 공구 홈: 육각(맞변 s)이나 일자(길이 s, 폭 t) */
export interface Drive {
  s: number;
  deep: number;
  t?: number;
}
export interface Screw {
  /** 끝(z = 0)의 축 위에서 머리 밑까지의 (r, z) 길 — 끝점이 머리 밑 원 */
  stem: Seg[];
  /** 육각 머리(맞변 s · 높이 k) */
  hex?: { s: number; k: number };
  /** 둥근 머리: stem의 끝에서 윗면 테두리까지의 길(머리 밑의 점은 빼고) */
  head?: Seg[];
  drive?: Drive;
}
/** 볼트 하나: 끝이 z = 0, 머리가 위 */
export const screw = ({ stem, hex, head = [], drive }: Screw) => (w: Moved): number => {
  const prof = [...stem, ...head];
  const { faces, ring } = turned(w, prof, [0, 0], true);
  const rim = ring[ring.length - 1]!;
  const [, z] = prof[prof.length - 1]!.p;
  let top = z;
  let edge = w.loop([w.oe(rim, true)]);
  if (hex) {
    const side = walls(w, hexagon(hex.s), z, z + hex.k);
    faces.push(...side.faces, w.face([w.bound(side.under), w.bound(w.loop([w.oe(rim, true)]), false)], w.plane([0, 0, z], [0, 0, -1])));
    [top, edge] = [z + hex.k, side.over];
  }
  const cut: number[] = [];
  if (drive) {
    const shape = drive.t ? pts([-drive.s / 2, -drive.t / 2], [drive.s / 2, -drive.t / 2], [drive.s / 2, drive.t / 2], [-drive.s / 2, drive.t / 2]) : hexagon(drive.s);
    const pit = walls(w, rev(shape), top - drive.deep, top);
    faces.push(...pit.faces, w.face([w.bound(pit.under)], w.plane([0, 0, top - drive.deep])));
    cut.push(w.bound(pit.over, false));
  }
  faces.push(w.face([w.bound(edge), ...cut], w.plane([0, 0, top])));
  return w.solid(faces, '');
};
/** 자루: 지름 d · 길이 l · 끝의 모따기. thread면 끝에서 그만큼은 골지름 */
export const stem = (d: number, l: number, { thread, minor = 0.83 * d, tip = 0.08 * d }: { thread?: number | undefined; minor?: number; tip?: number } = {}): Seg[] =>
  pts([0, 0], ...(thread ? ([[minor / 2 - tip, 0], [minor / 2, tip], [minor / 2, thread], [d / 2, thread]] as P2[]) : ([[d / 2 - tip, 0], [d / 2, tip]] as P2[])), [d / 2, l]);
/** 고리 홈으로 그린 나사산 */
export const ridged = (d: number, l: number, pitch: number): Seg[] => {
  const n = Math.floor((l * 0.7) / pitch);
  const [a, b] = [d / 2 - 0.61 * pitch, d / 2];
  return pts([0, 0], [a, 0], ...Array.from({ length: n }, (_, i): P2[] => [[b, (i + 0.5) * pitch], [a, (i + 1) * pitch]]).flat(), [b, (n + 0.5) * pitch], [b, l]);
};
/** 육각 너트: 맞변 s · 구멍 지름 b · 높이 m, 양쪽 입구의 모따기 */
export const nut = (s: number, b: number, m: number, c = 0.06 * b) => (w: Moved): number => {
  const side = walls(w, hexagon(s), 0, m);
  const hole = turned(w, pts([b / 2 + c, m], [b / 2, m - c], [b / 2, c], [b / 2 + c, 0]), [0, 0], true);
  return w.solid([...side.faces, ...hole.faces, w.face([w.bound(side.under), w.bound(w.loop([w.oe(hole.ring[3]!, true)]), false)], w.plane([0, 0, 0], [0, 0, -1])), w.face([w.bound(side.over), w.bound(w.loop([w.oe(hole.ring[0]!, false)]), false)], w.plane([0, 0, m]))], '');
};
/** 모자 너트(618차): 맞변 s · 구멍 지름 b · 육각의 높이 m, 막힌 구멍의 깊이 */
export const acorn = (s: number, b: number, m: number, deep: number) => (w: Moved): number => {
  const side = walls(w, hexagon(s), 0, m);
  const R = 0.45 * s;
  const dome = turned(w, [{ p: [R, m], arc: [0, m, true] }, { p: [0, m + R] }], [0, 0], true);
  const hole = turned(w, pts([0, deep], [b / 2, deep], [b / 2, 0]), [0, 0], true);
  return w.solid([...side.faces, ...dome.faces, ...hole.faces, w.face([w.bound(side.under), w.bound(w.loop([w.oe(hole.ring[hole.ring.length - 1]!, true)]), false)], w.plane([0, 0, 0], [0, 0, -1])), w.face([w.bound(side.over), w.bound(w.loop([w.oe(dome.ring[0]!, false)]), false)], w.plane([0, 0, m]))], '');
};
/** 한쪽이 트인 스프링 와셔(평평하게 그린 것)의 밑그림 */
export const split = (r: number, R: number, gap = 0.12): Seg[][] => {
  const on = (q: number, a: number): P2 => [q * Math.cos(a), q * Math.sin(a)];
  return [[{ p: on(R, gap), arc: [0, 0, true] }, { p: on(R, -gap) }, { p: on(r, -gap), arc: [0, 0, false] }, { p: on(r, gap) }]];
};
/** 기둥머리 · 접시머리 · 둥근머리의 길 */
export const cap = (l: number, R: number, k: number): Seg[] => pts([R, l], [R, l + k]);
export const sunk = (l: number, d: number, R: number): Seg[] => pts([R, l + R - d / 2]);
export const pan = (l: number, R: number, k: number, top: number): Seg[] => {
  // 윗면 테두리까지의 원호(머리 밑 모서리에서 시작해 축 위에 중심이 있는 공)
  const c = (top * top + k * k - R * R) / (2 * k);
  return [{ p: [R, l], arc: [0, l + c, true] }, { p: [top, l + k] }];
};

export interface Told extends Fastened {
  /** 살 목록 · 볼트마다 · 모름 */
  buy: string[];
  bolts: string[];
  doubts: string[];
  unread: number;
}
const say = (x: Item): string => `${x.kind ?? '모름'}${x.head ? `/${x.head}` : ''}${x.plain ? '(홈 없음)' : ''}${x.named ? '(이름)' : ''} ${x.size ? `${x.size.label}${x.size.minor ? '(골)' : ''}` : `Ø${n4(x.d)}`}×${n4(x.long)}${x.shoulder ? ` 어깨 ${n4(x.shoulder)}` : ''}${x.clash.map((c) => ` !${c.what} ${typeof c.name === 'number' ? n4(c.name) : c.name}`).join('')}`;
/** 조립을 저장하고 다시 읽어 답을 글로. mirror면 온 조립을 거울에 비춘 자리로 놓는다 */
export function tell(kit: Kit, mirror = false): Told {
  const d = kit.load();
  const { ask, ids } = fastenAsk(d, () => true);
  if (mirror) for (const q of ask.seats) q.matrix = (q.matrix ?? [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]).map((v, i) => (i % 4 ? v : -v));
  const r = structuredClone(findFasteners(...(structuredClone([ask.shapes, ask.seats]) as [typeof ask.shapes, typeof ask.seats])));
  const at = d.scene.meshes.map((m) => m.id);
  const name = (seat: number): string => kit.names[at.indexOf(ids[seat]!)] ?? '?';
  const got = fastened(r, ids, partAsk(d as never, () => true), (id) => d.scene.meshes.find((m) => m.id === id)?.name ?? id, d.scene.units === 'inch' ? 25.4 : 1);
  const bolt = (j: Joint): string => {
    const num = (v: number | null): string => (v === null ? '-' : n4(v));
    return `${name(j.bolt.seat)}: ${j.parts.map(name).join('+') || '-'} | 와셔 ${j.washers.map((l) => l.length).join('/')} | ${j.into.map((q) => `${name(q.seat)}(${q.how} ${num(q.long)})`).join('+') || '-'} | 조임 ${num(j.grip)} 물림 ${num(j.held)} ${j.room === null ? `나옴 ${num(j.out)}` : `남음 ${num(j.room)}`}${j.flags.map((f) => ` !${f.what}${typeof f.a === 'number' && f.what !== 'side' ? ` ${num(f.a)}` : f.a === '' ? '' : ` ${f.a}`}`).join('')}`;
  };
  return { ...got, unread: r.unread, buy: buyRows(got.items.filter((x) => x.kind)).map((q) => `${say(q.first)} ×${q.items.length}`), bolts: got.joints.map(bolt).sort(), doubts: got.items.filter((x) => !x.kind).map((x) => `${name(x.seat)} ${x.doubt}`).sort() };
}

/** 규격 하나(그 조립의 길이 단위로): 지름 · 맞변 · 머리 높이 · 너트 높이 · 암나사 골지름 · 와셔(안 · 바깥 · 두께) · 볼트 구멍 */
type Spec = [label: string, d: number, s: number, k: number, m: number, core: number, washer: [number, number, number], hole: number];
const METRIC: Spec[] = [
  ['M4', 4, 7, 2.8, 3.2, 3.242, [4.3, 9, 0.8], 4.5],
  ['M5', 5, 8, 3.5, 4.7, 4.134, [5.3, 10, 1], 5.5],
  ['M6', 6, 10, 4, 5.2, 4.917, [6.4, 12, 1.6], 6.6],
  ['M8', 8, 13, 5.3, 6.8, 6.647, [8.4, 16, 1.6], 9],
  ['M10', 10, 16, 6.4, 8.4, 8.376, [10.5, 20, 2], 11],
  ['M12', 12, 18, 7.5, 10.8, 10.106, [13, 24, 2.5], 13.5],
  ['M16', 16, 24, 10, 14.8, 13.835, [17, 30, 3], 17.5],
  ['M20', 20, 30, 12.5, 18, 17.294, [21, 37, 3], 22],
];
const INCH: Spec[] = [
  ['1/4″', 0.25, 0.4375, 0.1719, 0.2188, 0.1959, [0.281, 0.625, 0.065], 0.2656],
  ['3/8″', 0.375, 0.5625, 0.25, 0.3281, 0.3073, [0.406, 0.8125, 0.065], 0.3906],
  ['1/2″', 0.5, 0.75, 0.3438, 0.4375, 0.4167, [0.531, 1.0625, 0.095], 0.5313],
];
export const FORMS = ['너트', '와셔 한쪽', '와셔 양쪽', '스프링 와셔', '이중 너트', '막힌 탭', '관통 탭', '카운터보어', '접시', '전산볼트', '스터드', '어깨', '멈춤', '너트 없음', '짧은 볼트', '뜬 머리', '다른 너트', '스페이서', '짧은 탭', '핀', '머리 핀', '리벳', '손잡이', '단 축', '육각 기둥', '큰 고리', '긴 축'] as const;
export interface Job {
  kit: Kit;
  buy: Map<string, number>;
  bolts: string[];
  doubts: string[];
  what: Set<string>;
}
/** 씨 하나의 무작위 조립: 칸마다 꼴 · 규격 · 판의 수와 두께 · 나사산을 그리는 법 · 이름(없음 · 맞음 · 틀림) · 뒤집기를 고르고, 답은 그 표에서 손셈한다. 온 조립의 자세와 단위도 흔든다 */
export function randomFast(seed: number, only?: (typeof FORMS)[number]): Job {
  let state = (seed * 2654435761) >>> 0 || 1;
  const R = (): number => ((state = (Math.imul(state ^ (state >>> 15), 2246822519) + 0x6d2b79f5) >>> 0), (state >>> 0) / 4294967296);
  const pick = <T>(l: readonly T[]): T => l[Math.floor(R() * l.length)]!;
  const inch = seed % 5 === 4;
  const u = inch ? 1 / 25.4 : 1;
  const num = (a: number, b: number): number => Number(((a + (b - a) * R()) * u).toFixed(inch ? 4 : 2));
  const kit = new Kit(inch ? 'inch' : 'mm');
  const what = new Set<string>([inch ? '인치' : 'mm']);
  const out: Job = { kit, buy: new Map(), bolts: [], doubts: [], what };
  const buy = (text: string, n = 1): void => void out.buy.set(text, (out.buy.get(text) ?? 0) + n);
  // 온 조립의 자세
  const norm = (v: number[]): P3 => v.map((c) => c / Math.hypot(...(v as P3))) as P3;
  const cross = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const Z = R() < 0.5 ? norm([R() - 0.5, R() - 0.5, R() - 0.5]) : pick<P3>([[0, 0, 1], [1, 0, 0], [0, -1, 0]]);
  const X = norm(cross(Z, Math.abs(Z[0]) < 0.8 ? [1, 0, 0] : [0, 1, 0]));
  const Y = cross(Z, X);
  const to = (p: readonly number[]): P3 => [0, 1, 2].map((i) => X[i]! * p[0]! + Y[i]! * p[1]! + Z[i]! * p[2]!) as P3;
  let serial = 0;
  const fresh = (stemName = '부품'): string => `${stemName} ${String.fromCharCode(97 + (serial % 26))}${Math.floor(serial++ / 26) || ''}`;

  for (let c = 0; c < 3 + Math.floor(R() * 3); c++) {
    const form = only ?? pick(FORMS);
    what.add(form);
    const at = [c * 400 * u, 0, 0];
    const flip = R() < 0.3;
    if (flip) what.add('뒤집음');
    /** 칸의 좌표(볼트의 축이 z)에 놓기 */
    const put = (name: string, solid: (w: Moved) => number, x: number, z: number, up = true): string => {
      const s = flip ? -1 : 1;
      kit.add(name, solid, to([at[0]! + x, at[1]!, s * z]), to([0, 0, up ? s : -s]), to([1, 0, 0]));
      return name;
    };
    const spec = pick(inch ? INCH : METRIC);
    const [label, d, s, k, m, core, [wi, wo, wt], hole] = spec;
    const many = 1 + Math.floor(R() * 3);
    const span = 3.2 * wo;
    const xs = Array.from({ length: many }, (_, i) => (i - (many - 1) / 2) * span);
    /** 볼트들이 지나는 판: 구멍의 길은 z = 0에서 t까지 */
    const board = (z0: number, t: number, prof: Seg[], name = fresh()): string => {
      const size: P3 = [many * span + wo, 2.6 * wo, t];
      const holes = xs.map((x) => [x, 0, prof] as [number, number, Seg[]]);
      return put(name, (w) => plateAt(w, size, holes), 0, z0);
    };
    const through = (r: number, t: number): Seg[] => pts([r, t], [r, 0]);
    // 판들: 머리 밑이 z = 0, 아래로 쌓는다
    const layers = 1 + Math.floor(R() * 3);
    const thick = Array.from({ length: layers }, () => num(3, 16));
    const deck = (from: number, first?: (t: number) => Seg[]): { names: string[]; end: number } => {
      const names: string[] = [];
      let z = from;
      thick.forEach((t, i) => {
        z -= t;
        names.push(board(z, t, !i && first ? first(t) : through(hole / 2, t)));
      });
      return { names, end: z };
    };
    /** 나사산을 그리는 법: 호칭 · 골지름 · 나사부만 골지름 · 고리 홈 */
    const drawn = form === '어깨' ? '호칭' : pick(inch ? (['호칭', '두 단'] as const) : (['호칭', '골지름', '두 단', '고리'] as const));
    const nutBore = R() < 0.6 ? core : d;
    what.add(`자루 ${drawn}`).add(nutBore === d ? '너트 호칭' : '너트 골지름');
    const shank = (l: number): Seg[] => (drawn === '골지름' ? stem(core, l) : drawn === '두 단' ? stem(d, l, { thread: Number((l * 0.7).toFixed(4)), minor: core }) : drawn === '고리' ? ridged(d, l, (d - core) / 1.0825) : stem(d, l));
    /** 이름: 없음 · 맞음 · 호칭이 틀림 · 길이가 틀림 → [이름, 답에 붙는 말] */
    const called = (word: string, long: number): [string, string] => {
      const how = inch ? 0 : Math.floor(R() * 5);
      const l = Number(long.toFixed(2));
      if (how === 1) return [`${word} ${label}x${l} ${fresh('')}`.trim(), ''];
      if (how === 2) {
        const other = METRIC[(METRIC.findIndex((q) => q[0] === label) + 3) % METRIC.length]![1];
        what.add('이름의 호칭이 다름');
        return [`${word}_M${other}X${l}_${serial++}`, ` !d M${other}`];
      }
      if (how === 3) {
        what.add('이름의 길이가 다름');
        return [`${label}*${l + 5} ${word} ${serial++}`, ` !long ${n4(l + 5)}`];
      }
      return [fresh(), ''];
    };
    const size = (l: number): string => `${label}${drawn === '골지름' ? '(골)' : ''}×${n4(l)}`;
    const nutText = (h: number, bore = nutBore, tag = label): string => `nut ${tag}${bore === d ? '' : '(골)'}×${n4(h)}`;
    /** 볼트를 xs마다 놓는다. 머리 밑이 z = top */
    const bolts = (l: number, top: number, kind: 'hex' | 'socket' | 'pan' | 'cheese', line: (name: string) => string): void => {
      const [word, more] = called(kind === 'hex' ? 'Hex Bolt' : '볼트', l);
      const part =
        kind === 'hex'
          ? screw({ stem: shank(l), hex: { s, k } })
          : kind === 'pan'
            ? screw({ stem: shank(l), head: pan(l, 0.95 * d, 0.55 * d, 0.5 * d), drive: { s: 0.6 * d, deep: 0.3 * d } })
            : screw({ stem: shank(l), head: cap(l, 0.8 * d, d), drive: kind === 'socket' ? { s: 0.8 * d, deep: 0.5 * d } : { s: 1.2 * d, t: 0.2 * d, deep: 0.35 * d } });
      const p = kit.part(word, part);
      for (const x of xs) {
        const sgn = flip ? -1 : 1;
        kit.put(p, to([at[0]! + x, at[1]!, sgn * (top - l)]), to([0, 0, sgn]), to([1, 0, 0]));
        out.bolts.push(line(word));
      }
      buy(`bolt/${kind} ${size(l)}${more}`, many);
    };
    const each = (name: string, solid: (w: Moved) => number, z: number): string => {
      const p = kit.part(name, solid);
      for (const x of xs) {
        const sgn = flip ? -1 : 1;
        kit.put(p, to([at[0]! + x, at[1]!, sgn * z]), to([0, 0, sgn]), to([1, 0, 0]));
      }
      return name;
    };
    const kind = pick(['hex', 'hex', 'socket', 'pan', 'cheese'] as const);
    const row = (names: string[], w: [number, number], into: string, grip: number, held: number, tail: string, flags = '') => (name: string): string => `${name}: ${names.join('+') || '-'} | 와셔 ${w.join('/')} | ${into} | 조임 ${n4(grip)} 물림 ${n4(held)} ${tail}${flags}`;
    const washer = (z: number, t = wt): void => {
      each(fresh(), (w) => plainRing(w, wi / 2, wo / 2, t), z);
      buy(`washer ${label}×${n4(t)}`, many);
    };
    const side = ' !side';

    if (['너트', '와셔 한쪽', '와셔 양쪽', '이중 너트', '짧은 볼트', '뜬 머리', '다른 너트', '스페이서', '스프링 와셔'].includes(form)) {
      let [top, w0, w1] = [0, 0, 0];
      const lift = form === '뜬 머리' ? num(0.6, 4) : 0;
      if (form === '와셔 한쪽' || form === '와셔 양쪽' || form === '스프링 와셔') {
        washer(0);
        [top, w0] = [wt, 1];
        if (form === '스프링 와셔') {
          const t = Number((0.25 * d).toFixed(4));
          each(fresh(), (w) => splitRing(w, 0.51 * d, 0.92 * d, t), top);
          buy(`washer ${label}×${n4(t)}`, many);
          [top, w0] = [top + t, 2];
        }
      }
      top += lift;
      const { names, end } = deck(0);
      let z = end;
      if (form === '스페이서') {
        const t = num(20, 40);
        z -= t;
        names.push(each(fresh(), (w) => plainRing(w, hole / 2, wo / 2, t), z));
        const q = num(4, 9);
        z -= q;
        names.push(board(z, q, through(hole / 2, q)));
      }
      if (form === '와셔 양쪽') {
        z -= wt;
        washer(z);
        w1 = 1;
      }
      const grip = top - z;
      const other = METRIC[METRIC.indexOf(spec) + 1];
      const wrong = form === '다른 너트' && !!other && !inch;
      const [nS, nB, nM, nL] = wrong ? [other[2], other[5], other[4], other[0]] : [s, nutBore, m, label];
      const one = each(fresh(), nut(nS, nB, nM), z - nM);
      buy(wrong ? `nut ${nL}(골)×${n4(nM)}` : nutText(nM), many);
      let into = `${one}(nut ${n4(nM)})`;
      let deep = nM;
      if (form === '이중 너트') {
        const h = Number((0.6 * m).toFixed(4));
        const two = each(fresh(), nut(s, nutBore, h), z - nM - h);
        buy(nutText(h), many);
        into += `+${two}(nut ${n4(h)})`;
        deep += h;
      }
      const past = form === '짧은 볼트' ? -Number((0.3 * nM).toFixed(4)) : num(1, 8);
      const l = Number((grip + deep + past).toFixed(4));
      const real = l - grip - deep;
      if (past < 0) into = `${one}(nut ${n4(nM + real)})`;
      const flags = `${lift ? ` !gap ${n4(lift)}` : ''}${past < 0 ? ` !hidden ${n4(-real)}` : ''}${w0 && !w1 ? `${side} ${w0}` : ''}${wrong ? ` !nut ${nL}` : ''}`;
      bolts(l, top, kind, row(names, [w0, w1], into, grip, Math.min(deep, deep + real), `나옴 ${n4(real)}`, flags));
    } else if (['막힌 탭', '관통 탭', '카운터보어', '짧은 탭', '너트 없음'].includes(form)) {
      const bare = form === '너트 없음';
      let sinkAt = 0;
      const { names, end } = deck(0, form === '카운터보어' ? (t) => ((sinkAt = Number((0.45 * t).toFixed(4))), pts([1.1 * d, t], [1.1 * d, t - sinkAt], [hole / 2, t - sinkAt], [hole / 2, 0])) : undefined);
      const grip = -sinkAt - end;
      const shown = form === '카운터보어' ? pick(['socket', 'cheese'] as const) : kind;
      if (bare) {
        const l = Number((grip + num(2, 12)).toFixed(4));
        bolts(l, -sinkAt, shown, (name) => `${name}: ${names.join('+')} | 와셔 0/0 | - | 조임 - 물림 - 나옴 - !loose`);
      } else {
        const tapR = R() < 0.6 ? core / 2 : d / 2;
        what.add(tapR === d / 2 ? '탭 호칭' : '탭 골지름');
        const held = Number((form === '짧은 탭' ? 0.6 * d : (1 + R()) * d).toFixed(4));
        const l = Number((grip + held).toFixed(4));
        const c = Number((0.1 * d).toFixed(4));
        if (form === '관통 탭') {
          const t = Number((held + num(-2, 5)).toFixed(4));
          const body = board(end - t, t, pts([tapR + c, t], [tapR, t - c], [tapR, c], [tapR + c, 0]));
          const real = Math.min(held, t);
          bolts(l, -sinkAt, shown, row(names, [0, 0], `${body}(tap ${n4(real)})`, grip, real, `나옴 ${n4(held - t)}`, real < d * 0.999 ? ` !short ${n4(real)}` : ''));
        } else {
          const deep = Number((held + num(1, 6)).toFixed(4));
          const t = deep + d;
          const body = board(end - t, t, pts([tapR + c, t], [tapR, t - c], [tapR, t - deep], [0, t - deep - 0.5 * tapR]));
          bolts(l, -sinkAt, shown, row(names, [0, 0], `${body}(tap ${n4(held)})`, grip, held, `남음 ${n4(deep - held)}`, held < d * 0.999 ? ` !short ${n4(held)}` : ''));
        }
      }
    } else if (form === '접시') {
      // 머리의 지름이 자루의 두 배, 원뿔 90°. 접시 구멍도 같은 원뿔이라 윗면에 꼭 묻힌다
      thick[0] = Math.max(thick[0]!, 0.75 * d);
      const wide = d;
      const { names, end } = deck(0, (t) => pts([wide, t], [hole / 2, t - (wide - hole / 2)], [hole / 2, 0]));
      const held = Number((1.2 * d).toFixed(4));
      const l = Number((held - end).toFixed(4));
      const t = 2 * d;
      const body = board(end - t, t, through(core / 2, t));
      const [word, more] = called('접시머리 나사', l);
      const long = l - d / 2;
      const p = kit.part(word, screw({ stem: shank(long), head: sunk(long, drawn === '골지름' ? core : d, drawn === '골지름' ? d / 2 + core / 2 : d), drive: { s: 0.5 * d, deep: 0.25 * d } }));
      for (const x of xs) {
        kit.put(p, to([at[0]! + x, at[1]!, (flip ? -1 : 1) * -l]), to([0, 0, flip ? -1 : 1]), to([1, 0, 0]));
        out.bolts.push(row(names, [0, 0], `${body}(tap ${n4(held)})`, -end, held, `나옴 ${n4(held - t)}`)(word));
      }
      buy(`bolt/sunk ${size(l)}${more}`, many);
    } else if (form === '전산볼트' || form === '스터드') {
      const { names, end } = deck(0);
      const a = num(2, 9);
      const upper = each(fresh(), nut(s, nutBore, m), 0);
      buy(nutText(m), many);
      let [foot, into, held, tail] = [0, '', 0, ''];
      if (form === '전산볼트') {
        const low = each(fresh(), nut(s, nutBore, m), end - m);
        buy(nutText(m), many);
        const b = num(2, 9);
        foot = end - m - b;
        // 막대의 방향은 파일에 적힌 축을 따르므로 나온 길이는 어느 쪽이든 된다
        [into, held, tail] = [`${low}|${upper}`, 2 * m, `${n4(a)}|${n4(b)}`];
      } else {
        const deep = Number((1.2 * d).toFixed(4));
        const t = 2.4 * d;
        const body = board(end - t, t, pts([core / 2, t], [core / 2, t - deep - 2 * u], [0, t - deep - 3 * u]));
        foot = end - deep;
        [into, held, tail] = [`${body}|${upper}`, m + deep, `${n4(a)}|`];
      }
      const l = Number((m + a - foot).toFixed(4));
      const word = each(fresh(), (w) => bar(w, d / 2, l), foot);
      buy(`stud ${label}×${n4(l)}`, many);
      for (const _ of xs) out.bolts.push(`${word}~${names.join('+')}~${into}~${n4(-end)}~${n4(held)}~${tail}`);
    } else if (form === '어깨') {
      const t = num(12, 30);
      const D = Number((1.5 * d).toFixed(4));
      const roll = each(fresh(), (w) => plainRing(w, D / 2 + 0.05 * u, D, t), -t);
      const deep = Number((1.3 * d).toFixed(4));
      const body = board(-t - 2.5 * d, 2.5 * d, pts([core / 2, 2.5 * d], [core / 2, 2.5 * d - deep - 2 * u], [0, 2.5 * d - deep - 3 * u]));
      const l = Number((t + deep).toFixed(4));
      const p = kit.part(fresh(), screw({ stem: pts([0, 0], [d / 2, 0], [d / 2, deep], [D / 2, deep], [D / 2, l]), head: cap(l, 1.3 * d, 0.8 * d), drive: { s: 0.8 * d, deep: 0.4 * d } }));
      for (const x of xs) {
        kit.put(p, to([at[0]! + x, at[1]!, (flip ? -1 : 1) * -l]), to([0, 0, flip ? -1 : 1]), to([1, 0, 0]));
        out.bolts.push(row([roll], [0, 0], `${body}(tap ${n4(deep)})`, t, deep, `남음 ${n4(2 * u)}`)(p.name));
      }
      buy(`bolt/socket ${label}×${n4(l)} 어깨 ${n4(D)}`, many);
    } else if (form === '멈춤') {
      const l = Number((1.4 * d).toFixed(4));
      const t = Number((2 * d).toFixed(4));
      const body = board(0, t, through(core / 2, t));
      const p = kit.part(fresh(), screw({ stem: stem(d, l), drive: { s: 0.5 * d, deep: 0.5 * d } }));
      for (const x of xs) {
        kit.put(p, to([at[0]! + x, at[1]!, (flip ? -1 : 1) * 0.2 * d]), to([0, 0, flip ? -1 : 1]), to([1, 0, 0]));
        out.bolts.push(`${p.name}: - | 와셔 0/0 | ${body}(tap ${n4(l)}) | 조임 - 물림 ${n4(l)} 나옴 ${n4(-0.2 * d)}`);
      }
      buy(`set ${label}×${n4(l)}`, many);
    } else if (form === '핀' || form === '머리 핀' || form === '리벳') {
      const [t0, t1] = [thick[0]!, num(4, 12)];
      for (const [z, t] of [[-t0, t0], [-t0 - t1, t1]] as const) board(z, t, through(0.505 * d, t));
      const l = Number((t0 + t1).toFixed(4));
      const named = R() < 0.5;
      what.add(named ? `이름 있는 ${form}` : `이름 없는 ${form}`);
      const say2 = `Ø${n4(d)}×${n4(l)}`;
      if (form === '핀') {
        const word = named ? `Dowel Pin ${n4(d)}x${n4(l)} ${serial++}` : fresh();
        each(word, (w) => bar(w, d / 2, l), -l);
        if (named) buy(`pin ${say2}`, many);
        else for (const _ of xs) out.doubts.push(`${word} rod`);
      } else {
        const word = named ? `${form === '리벳' ? '둥근머리 리벳' : 'clevis_pin'} ${fresh('')}` : fresh();
        each(word, screw({ stem: stem(d, l), head: form === '리벳' ? pan(l, 0.85 * d, 0.6 * d, 0.2 * d) : cap(l, 0.75 * d, 0.5 * d) }), -l);
        if (named) buy(`${form === '리벳' ? 'rivet/pan' : 'pin/cheese'} ${say2}`, many);
        else for (const _ of xs) out.doubts.push(`${word} head`);
      }
    } else if (form === '손잡이') each(fresh('손잡이'), (w) => knob(w, d / 2, 5 * d), 0);
    else if (form === '단 축') each(fresh(), (w) => turnedBar(w, [[d / 2, 6 * d], [0.8 * d, 4 * d]]), 0);
    else if (form === '육각 기둥') each(fresh(), R() < 0.5 ? nut(s, core, 3 * d) : hexBar(s, 3 * d), 0);
    else if (form === '큰 고리') {
      each(fresh(), (w) => plainRing(w, 2 * d, 4 * d, d), 0);
      each(fresh(), (w) => bar(w, 1.98 * d, 60 * d), -20 * d);
    } else {
      each(fresh(), (w) => bar(w, d / 2, 30 * d), -15 * d);
      for (const z of [-10 * d, 8 * d]) each(fresh(), (w) => plainRing(w, 0.505 * d, d, 2 * d), z);
    }
  }
  return out;
}
const plainRing = (w: Moved, r: number, R: number, h: number): number => revolve(w, pts([r, 0], [R, 0], [R, h], [r, h]));
const splitRing = (w: Moved, r: number, R: number, h: number): number => extrude(w, split(r, R), 0, h);
const bar = (w: Moved, r: number, h: number): number => revolve(w, pts([0, 0], [r, 0], [r, h], [0, h]));
const turnedBar = (w: Moved, steps: P2[]): number => {
  let z = 0;
  return revolve(w, pts([0, 0], ...steps.flatMap(([r, h]): P2[] => [[r, z], [r, (z += h)]]), [0, z]));
};
const knob = (w: Moved, r: number, l: number): number => {
  const R = 2 * r;
  return revolve(w, [{ p: [0, 0] }, { p: [r, 0] }, { p: [r, l - Math.sqrt(R * R - r * r)], arc: [0, l, true] }, { p: [0, l + R] }]);
};
const hexBar = (s: number, h: number) => (w: Moved): number => extrude(w, [hexagon(s)], 0, h);
const plateAt = (w: Moved, [a, b, t]: P3, holes: [number, number, Seg[]][]): number => drilled(w, [a, b, t], holes.map(([x, y, p]): Bore => [x + a / 2, y + b / 2, p]), [-a / 2, -b / 2]);

/** 답과 견준다. 스터드는 막대의 방향이 파일의 축을 따라 어느 쪽이 앞인지 정해지지 않으므로 두 쪽을 다 받는다 */
export function checkFast(job: Job, mirror = false): { bad: string[]; got: Told } {
  const got = tell(job.kit, mirror);
  /** 글은 같고 수는 끝자리의 반올림까지 */
  const alike = (a: string, b: string): boolean => {
    const [p, q] = [a, b].map((s) => s.split(/(-?\d+(?:\.\d+)?)/)) as [string[], string[]];
    return p.length === q.length && p.every((v, i) => (i % 2 ? Math.abs(Number(v) - Number(q[i])) < 1.5e-4 : v === q[i]));
  };
  const bad: string[] = [];
  const left = [...got.bolts];
  for (const want of job.bolts) {
    let i = left.findIndex((g) => alike(g, want));
    if (want.includes('~')) {
      const [word, parts, into, grip, held, tail] = want.split('~') as [string, string, string, string, string, string];
      const [ends, outs] = [into.split('|'), tail.split('|')];
      const flip = parts.split('+').reverse().join('+');
      i = left.findIndex((g) => {
        const m = /^(.*): (.*) \| 와셔 0\/0 \| (.*)\((?:nut|tap) .*?\)\+(.*)\((?:nut|tap) .*?\) \| 조임 (.*) 물림 (.*) (나옴|남음) (.*)$/.exec(g);
        return !!m && m[1] === word && (m[2] === parts || m[2] === flip) && [m[3], m[4]].sort().join() === ends.slice().sort().join() && alike(m[5]!, grip) && alike(m[6]!, held) && (m[7] === '남음' || outs.some((o) => alike(o, m[8]!)));
      });
    }
    if (i < 0) bad.push(`없음 ${want}`);
    else left.splice(i, 1);
  }
  bad.push(...left.map((x) => `헛것 ${x}`));
  /** 한쪽에만 있는 것 */
  const lone = (a: readonly string[], b: readonly string[]): string[] => {
    const rest = [...b];
    return a.filter((x) => {
      const k = rest.findIndex((y) => alike(x, y));
      if (k >= 0) rest.splice(k, 1);
      return k < 0;
    });
  };
  const buy = [...job.buy].map(([t, n]) => `${t} ×${n}`);
  for (const [what, a, b] of [['살 것', got.buy, buy], ['모름', got.doubts, job.doubts]] as const) {
    const [more, less] = [lone(a, b), lone(b, a)];
    if (more.length || less.length) bad.push(`${what} ${more.join(' ; ') || '-'} ≠ ${less.join(' ; ') || '-'}`);
  }
  if (got.unread) bad.push(`못 읽음 ${got.unread}`);
  return { bad, got };
}
