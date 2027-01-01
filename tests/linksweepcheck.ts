/**
 * 621차: 이어 움직이는 동안 걸리는 데(src/app/linksweep.ts)를 답을 손으로 아는 합성 기구로 견주는 도우미(실제 CAD 파일 아님). 두께가 있는 막대 · 받침 · 핀을 STEP으로 짓고 앱의 길로 다시 읽는다.
 *
 * 무작위로 가기 전에 적은, 화면에서는 움직였는데 실제로 만들고 나서 안 움직일 일 스무 가지:
 * ① 처음과 끝은 비고 도중에만 닿는 것 ② 이어진 짝이라고 통째로 빼, 링크의 어깨가 받침의 옆면에 닿는 것을 놓침 ③ 핀의 머리나 너트가 옆 링크를 침 ④ 걸음 사이를 지나가는 아주 얇은 날
 * ⑤ 빠르기가 끝없이 커지는 죽는 점 바로 앞에서 닿는 것 ⑥ 둥근 끝이 삼각형의 현만큼 덜 나와 안 닿는다고 함 ⑦ 위아래로 맞닿아 미끄러지는 판을 걸렸다고 함(반대로, 미끄러지는 것이라고 옆면까지 빼 놓침) ⑧ 이음에 들지 않은 받침 · 덮개
 * ⑨ 이음에 넣는 것을 잊은 볼트와 처음부터 닿아 아무 데도 못 간다고 함 ⑩ 처음부터 맞닿은 스토퍼로 들어가는 쪽(떨어지는 쪽은 걸림이 아님) ⑪ 처음부터 겹쳐 있던 짝의 다른 데에 새로 닿음 ⑫ 흔들리는 팔이 가장 멀리 간 데에서만 닿음
 * ⑬ 뒤쪽으로 갈 때만 닿음 ⑭ 크랭크가 거의 한 바퀴 돌아 반대쪽 어깨에 닿음 ⑮ 움직이는 것끼리(막대와 팔이 저마다 움직이다) ⑯ 구멍 속을 지나는 핀이 구멍의 벽에 ⑰ 비탈진 옆면 · 원뿔: 높이에 따라 닿는 때가 다름
 * ⑱ 평행 링크의 막대: 돌지 않고 원을 그리며 옮겨 가 빠르기를 각으로만 재면 놓침 ⑲ 비스듬히 놓인 기구와 인치 파일 ⑳ 바디가 여럿인 부품의 한 바디만 닿음. 그리고 첫 걸림을 빼면 그다음이 무엇인지
 */
import type { StepDoc } from '../src/app/doc';
import { build, pointsOf, sweepOf, type Sweeping, type Tie, type TieKind } from '../src/app/linkask';
import { findLinkPinches } from '../src/app/linkpinch';
import { type LinkHits, LinkSweep } from '../src/app/linksweep';
import type { V3 } from '../src/app/moveask';
import type { Girth, Pinch, PinchAnswer, PinchAsk } from '../src/app/pinch';
import { type Form, type Node, NONE, write } from './comparecheck';
import type { M } from './sameForms';
import { extrude, pts, rev, revolve, type Seg, turned } from './solids';
import { readText } from './wallcheck';

export type At = readonly [number, number];
/** 기둥 하나: 네모난 것(둥근 구멍이나 모난 창 inner가 있을 수 있음)이나 둥근 것(r1이면 위의 반지름이 다른 원뿔, ball이면 공), 누운 둥근 봉(lie의 두 끝 사이), 원호가 섞인 둘레(path) */
export type Prism = { z: readonly [number, number] } & ({ poly: readonly At[]; holes?: readonly { at: At; r: number }[]; inner?: readonly At[] } | { at: At; r: number; r1?: number; ball?: true } | { lie: readonly [At, At]; r: number } | { path: Seg[] });
export interface Member {
  name: string;
  body: Prism[];
  /** 몸들을 바디 하나로(톱니에 한 몸으로 붙은 손잡이) */
  one?: true;
}
const circle = (r: number, [x, y]: At): Seg[] => [{ p: [x + r, y], arc: [x, y, true] }, { p: [x - r, y], arc: [x, y, true] }];
const solid = (p: Prism): NonNullable<Node['solid']> => (w) => {
  if ('poly' in p) return extrude(w, [pts(...p.poly.map(([x, y]): [number, number] => [x, y])), ...(p.holes ?? []).map((h) => rev(circle(h.r, h.at))), ...(p.inner ? [pts(...p.inner.map(([x, y]): [number, number] => [x, y]).reverse())] : [])], p.z[0], p.z[1]);
  if ('path' in p) return extrude(w, [p.path], p.z[0], p.z[1]);
  const mid = (p.z[0] + p.z[1]) / 2;
  const baked = (m: M, make: () => number): number => {
    w.bake = m;
    const s = make();
    w.bake = null;
    return s;
  };
  if ('lie' in p) {
    const [a, b] = p.lie;
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const [x, y] = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
    return baked({ R: [[0, -y, x], [0, x, y], [-1, 0, 0]], t: [a[0], a[1], mid] }, () => extrude(w, [circle(p.r, [0, 0])], 0, l));
  }
  if (p.ball) return baked({ ...NONE, t: [p.at[0], p.at[1], mid] }, () => revolve(w, [{ p: [0, -p.r], arc: [0, 0, true] }, { p: [p.r, 0], arc: [0, 0, true] }, { p: [0, p.r] }]));
  if (p.r1 === undefined) return extrude(w, [circle(p.r, p.at)], p.z[0], p.z[1]);
  return w.solid(turned(w, pts([0, p.z[0]], [p.r, p.z[0]], [p.r1, p.z[1]], [0, p.z[1]]), [p.at[0], p.at[1]]).faces, '');
};
/** 여러 입체의 면들을 바디 하나로 모은다 */
const fused = (l: readonly Prism[]): NonNullable<Node['solid']> => (w) => {
  const faces: number[] = [];
  const { solid: was } = w;
  w.solid = (f: number[]) => faces.push(...f);
  for (const p of l) solid(p)(w);
  w.solid = was;
  return w.solid(faces, '');
};
/** 반폭 w인 곧은 막대의 네 귀(두 끝에서 end만큼 더) */
export const strip = (a: At, b: At, w: number, end = w): At[] => {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const [x, y] = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
  return ([[a, -end, -w], [b, end, -w], [b, end, w], [a, -end, w]] as const).map(([p, s, t]): At => [p[0] + x * s - y * t, p[1] + y * s + x * t]);
};
export const box = (x0: number, y0: number, x1: number, y1: number): At[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
export interface Joint {
  kind: TieKind;
  at?: At;
  dir?: At;
  parts: string[];
  gap?: number;
  /** 맞물림의 잇수 */
  teeth?: [number, number];
}
export interface Rig {
  members: Member[];
  ties: Joint[];
  still: string[];
  driver: string[];
  /** 도는 축의 자리나 미는 방향 */
  turn?: At;
  slide?: At;
  /** 도나 mm */
  lo: number;
  hi: number;
}
export interface Swept {
  d: StepDoc;
  sweeping: Sweeping;
  /** 바디 번호 → 「부품/바디 차례」 */
  names: string[];
  answer: LinkHits;
  sweep: LinkSweep;
  /** 끄는 값 하나가 도(°)나 mm로 얼마인지 */
  unit: number;
  /** 「크랭크/0 벽/0 45.00」. 각은 도, 길이는 mm */
  lines(way: 'up' | 'down', places?: number): string[];
}
const RAD = Math.PI / 180;
export function rigAsk(rig: Rig, { form = {}, at = NONE, hide = [] }: { form?: Form; at?: M; hide?: string[] } = {}): { d: StepDoc; sweeping: Sweeping; names: string[]; unit: number } {
  const d = readText(write({ name: '조립', kids: rig.members.map((m) => ({ name: m.name, at, solid: m.one ? fused(m.body) : (w) => m.body.flatMap((p) => solid(p)(w)) })) }, form)) as StepDoc;
  const k = form.unit === 'inch' ? 1 / 25.4 : 1;
  const mm = form.unit === 'inch' ? 25.4 : 1;
  const lean = ([x, y]: At, z = 0): V3 => at.R.map((r) => r[0] * x + r[1] * y + r[2] * z) as V3;
  const put = (p: At): V3 => lean(p).map((v, i) => (v + at.t[i]!) * k) as V3;
  const partName = (id: string): string => d.scene.meshes.find((m) => m.id === id)!.name!.split(' / ')[0]!;
  const firsts = new Map<string, string>();
  const seen = new Map<string, number>();
  const label = new Map<string, string>();
  for (const m of d.scene.meshes) {
    const n = partName(m.id);
    if (!firsts.has(n)) firsts.set(n, m.id);
    seen.set(n, (seen.get(n) ?? -1) + 1);
    label.set(m.id, `${n}/${seen.get(n)!}`);
  }
  const id = (n: string): string => firsts.get(n)!;
  const n = lean([0, 0], 1);
  const ties = rig.ties.map((t): Tie => ({ kind: t.kind, o: put(t.at ?? [0, 0]), a: t.kind === 'slide' ? lean(t.dir!) : n, parts: t.parts.map(id), gap: (t.gap ?? 0) * k, ...(t.teeth ? { teeth: t.teeth } : {}) }));
  /** 부품을 그쪽으로 잰 두 끝(랙이 톱니의 어느 쪽에 있는지) */
  const span = (part: string, way: V3): [number, number] => {
    let [lo, hi] = [Infinity, -Infinity];
    for (const p of pointsOf(d, d.scene.meshes.filter((m) => partName(m.id) === partName(part)).map((m) => m.id))) {
      const v = p[0] * way[0] + p[1] * way[1] + p[2] * way[2];
      [lo, hi] = [Math.min(lo, v), Math.max(hi, v)];
    }
    return [lo, hi];
  };
  const got = build({ ties, still: new Set(rig.still.map(id)), driver: new Set(rig.driver.map(id)), motion: rig.turn ? { kind: 'turn', o: put(rig.turn), a: n } : { kind: 'slide', o: put([0, 0]), a: lean(rig.slide!) }, round: () => false, span });
  if ('why' in got) throw new Error(got.why.text);
  const unit = rig.turn ? RAD : k;
  const sweeping = sweepOf(d, got.built, { lo: rig.lo * unit, hi: rig.hi * unit }, mm, (m) => id(partName(m)), (m) => !hide.includes(partName(m)));
  return { d, sweeping, names: sweeping.ids.map((m) => label.get(m)!), unit };
}
export function sweepRig(rig: Rig, more: Parameters<typeof rigAsk>[1] = {}): Swept {
  const { d, sweeping, names, unit } = rigAsk(rig, more);
  const sweep = new LinkSweep(sweeping.ask);
  const answer = sweep.run();
  return { d, sweeping, names, answer, sweep, unit, lines: (way, places = 2) => answer[way].map((h) => `${[names[h.a]!, names[h.b]!].join(' ')} ${Number((h.s / unit).toFixed(places)) + 0}${h.held ? ' 겹침' : ''}`) };
}
/** 이어 움직일 때 손이 끼일 데(623차): 「막대/0 크랭크/0 + 12.3 ~ 45.6 틈 0 @50 [12.3 50]」. 부딪히지 않는 데(free)까지와 그 뒤를 나눈다 */
export interface Pinched extends Swept {
  answer2: PinchAnswer;
  rows: string[];
  /** 그 두 바디의 것 */
  of(a: string, b: string): Pinch[];
}
export function pinchRig(rig: Rig, girths: readonly Girth[], { way = 'both', free, ...more }: Parameters<typeof rigAsk>[1] & { way?: PinchAsk['way']; free?: [number, number] | null } = {}): Pinched {
  const got = sweepRig(rig, more);
  const { ask } = got.sweeping;
  const first = (w: 'up' | 'down'): number | undefined => got.answer[w].find((x) => !x.held)?.s;
  const path = got.sweep.path!;
  const answer2 = findLinkPinches({ shapes: ask.shapes, links: ask.links, mm: ask.mm, plane: ask.plane, mech: ask.mech, from: ask.from, to: ask.to, free: free === undefined ? [first('down') ?? path.down.end, first('up') ?? path.up.end] : free && [free[0] * got.unit, free[1] * got.unit], way, girths });
  const n = (v: number, k = 1): string => String(Math.round((v / k) * 10) / 10 + 0);
  const len = ask.mm === 25.4 ? 1 / 25.4 : 1;
  return {
    ...got, answer2, of: (a, b) => answer2.list.filter((x) => [got.names[x.a], got.names[x.b]].sort().join() === [a, b].sort().join()),
    rows: answer2.list.map((x) => `${girths.length > 1 ? `Ø${girths[x.girth]!.d} ` : ''}${got.names[x.a]} → ${got.names[x.b]} ${x.way > 0 ? '+' : '−'}${x.always ? '늘' : ''} ${n(x.first, got.unit)} ~ ${n(x.last, got.unit)} 틈 ${n(x.gap, len)} @${n(x.at, got.unit)} [${x.tight.map((v) => n(v, got.unit)).join(' ')}] ${x.entry}${x.past ? ' 지난 뒤' : ''}${x.twin ? ' 두 쪽' : ''}`),
  };
}
