/**
 * 619차: 손이 끼일 데(src/app/pinch.ts)를 답을 손으로 아는 합성 조립으로 견주는 도우미(실제 CAD 파일 아님). 부품을 STEP으로 짓고 앱의 길로 다시 읽어 답을 낸다.
 *
 * 무작위로 가기 전에 적은, 손이 끼이는데 괜찮다고(또는 괜찮은데 끼인다고) 틀리게 말할 일 스무 가지:
 * ① 처음과 끝 자세만 보고 도중에 좁아졌다 벌어지는 데를 놓침(캠 · 지나가는 레버) ② 처음부터 좁아 들어갈 수 없는 데를 끼인다고 함 ③ 밖에서 들어올 수 없는 속의 틈을 셈
 * ④ 되돌아올 때만 좁아지는 데를 놓침(문을 열 때의 경첩 뒤) ⑤ 걸음 사이를 얇은 날이 지나감 ⑥ 나란하지 않고 쐐기로 좁아지는 데(경첩의 안쪽) ⑦ 모서리와 모서리가 스쳐 지나는 가위
 * ⑧ 둥근 것과 평평한 것 사이를 삼각형의 현만큼 넓게 봄 ⑨ 움직이는 부품이 여럿인데(문과 손잡이) 하나만 봄 ⑩ 바닥과 벽이 만나는 구석에서 가장 가까운 면만 보고 마주 보는 면을 놓침
 * ⑪ 굵기보다 조금 좁은 것을 반올림해 괜찮다고 함 ⑫ 인치 파일에 mm로 넣은 굵기 ⑬ 구멍에 넣은 손가락을 가로질러 자르는 판 ⑭ 굵기와 거의 같은 폭의 홈으로만 들어갈 수 있는 데
 * ⑮ 어느 자세에서만 밖이 열림(처음에는 닫혀 있음) ⑯ 구멍과 모서리가 움직이는 쪽에 있음 ⑰ 그물뿐이거나 닫히지 않은 부품을 빼고 봐 상대가 없어짐 ⑱ 큰 조립에서 작은 자리를 성긴 칸으로 건너뜀
 * ⑲ 가는 굵기는 지나가지만 굵은 것은 물리는 데 ⑳ 굵기보다는 넓지만 늘 벌어져 있어야 할 틈보다 좁은 데. 그리고 처음 자세가 이미 닫힌 것(닫힌 문)이라 벌어졌다 돌아올 때 물리는 것을 처음부터 좁다고 뺌
 */
import { findPinches, type Girth, type Pinch, type PinchAnswer, type PinchAsk } from '../src/app/pinch';
import { type Form, NONE, write } from './comparecheck';
import { box, hexa } from './holeText';
import type { M } from './sameForms';
import { extrude, revolve, type Seg } from './solids';
import { readText, shapeOf, type Solid } from './wallcheck';

export type V = [number, number, number];
export interface Put {
  name: string;
  solid: Solid;
  at?: M;
  move?: true;
}
export const RAD = Math.PI / 180;
export const block = (...c: [number, number, number, number, number, number]): Solid => (w) => w.solid(hexa(w, box(...c)));
const circle = (r: number, x = 0, y = 0): Seg[] => [{ p: [x + r, y], arc: [x, y, true] }, { p: [x - r, y], arc: [x, y, true] }];
/** z로 선 원기둥 */
export const rod = (r: number, z0: number, z1: number, x = 0, y = 0): Solid => (w) => extrude(w, [circle(r, x, y)], z0, z1);
export const ball = (r: number): Solid => (w) => revolve(w, [{ p: [0, -r], arc: [0, 0, true] }, { p: [r, 0], arc: [0, 0, true] }, { p: [0, r] }]);
/** 밑그림(바깥 고리와 구멍들)을 z로 민 것 */
export const sheet = (loops: [number, number][][], z0: number, z1: number): Solid => (w) => extrude(w, loops.map((l): Seg[] => l.map((p) => ({ p }))), z0, z1);
export const ring = circle;

export const girth = (d: number, open: number | null = null, shut: number | null = null): Girth => ({ d, open, shut });
export interface Move {
  turn?: V;
  at?: V;
  slide?: V;
  from?: number;
  to: number;
  way?: PinchAsk['way'];
}
export interface Got extends PinchAnswer {
  names: string[];
  /** 그 두 부품의 것 */
  of(a: string, b: string): Pinch[];
  /** 「문 → 틀 −1 85 ~ 7.4 틈 1 yes 12.3」: 각은 도 */
  lines: string[];
}
/** 표의 1 mm가 읽은 장면에서 얼마인지 */
const lengthOf = (f: Form): number => (f.scale ?? 1) / (f.unit === 'inch' ? 25.4 : 1);
export const n1 = (v: number | null): string => (v === null ? '—' : String(Math.round(v * 10) / 10 + 0));
export function askOf(parts: readonly Put[], m: Move, girths: readonly Girth[], form: Form = {}): { ask: PinchAsk; names: string[]; unit: number } {
  const list = [...parts.filter((p) => p.move), ...parts.filter((p) => !p.move)];
  const d = readText(write({ name: '조립', kids: list.map((p) => ({ name: p.name, solid: p.solid, at: p.at ?? NONE })) }, form));
  const k = lengthOf(form);
  const u = m.turn ? RAD : k;
  const mm = d.scene.units === 'inch' ? 25.4 : 1;
  return {
    names: list.map((p) => p.name), unit: u,
    ask: {
      shapes: d.scene.meshes.map((_, i) => shapeOf(d, i)), moving: parts.filter((p) => p.move).length, mm,
      motion: m.turn ? { kind: 'turn', a: m.turn, o: (m.at ?? [0, 0, 0]).map((v) => v * k) as V } : { kind: 'slide', a: m.slide!, o: [0, 0, 0] }, from: (m.from ?? 0) * u, to: m.to * u, way: m.way ?? 'both', girths,
    },
  };
}
export function pinches(parts: readonly Put[], m: Move, girths: readonly Girth[], form: Form = {}): Got {
  const { ask, names, unit } = askOf(parts, m, girths, form);
  const r = findPinches(ask);
  const len = lengthOf(form);
  const list = r.list.map((x): Pinch => ({ ...x, first: x.first / unit, last: x.last / unit, at: x.at / unit, gap: x.gap / len, wide: x.wide / len, area: x.area / len ** 2, deep: x.deep === null ? null : x.deep / len, seen: x.seen === null ? null : x.seen / unit }));
  return {
    ...r, list, names, of: (a, b) => list.filter((x) => names[x.a] === a && names[x.b] === b),
    lines: list.map((x) => `${girths.length > 1 ? `Ø${girths[x.girth]!.d} ` : ''}${names[x.a]} → ${names[x.b]} ${x.way > 0 ? '+' : '−'}${x.always ? '늘' : ''} ${n1(x.first)} ~ ${n1(x.last)} 틈 ${n1(x.gap)} @${n1(x.at)} ${x.entry} ${n1(x.deep)}${x.approx ? ' 어림' : ''}`),
  };
}
