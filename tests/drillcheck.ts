/**
 * 608차: 드릴 프로그램(src/app/drill.ts)을 답을 아는 합성 부품으로 견주는 도우미(실제 CAD 파일 아님). 옆모습(x, z)을 y로 민 덩어리의 여러 면에 구멍을 뚫은 STEP을 짓고, 앱의 길로 다시 읽어 가공할 바디로 옮긴다.
 * 답은 부르는 쪽이 지은 치수에서 바로 셈한다
 */
import type { StepDoc } from '../src/app/doc';
import type { DrillPart, DrillUse, HoleUse, Tool, ToolUse } from '../src/app/drill';
import { drillPart, startTool, startUse } from '../src/app/drillask';
import { readHoles } from '../src/app/pitch';
import { holeShape, holeTable } from '../src/app/holetable';
import { type Loaded, load, Moved } from './centercheck';
import { type Seg, turned } from './solids';
import type { P3 } from './stepText';

type P2 = [number, number];
/** 옆모습의 i째 변(p[i] → p[i + 1])에 세운 면, 또는 y = 0 · y = 길이의 두 끝에 뚫은 구멍. at은 그 면에서의 자리(변을 따라 잰 것 · y, 끝이면 x · z), prof는 (반지름, 높이 — 여는 면이 0, 속은 음수) */
export interface Bored {
  face: number | 'front' | 'back';
  at: P2;
  prof: Seg[];
  /** 관통이면 나가는 면 */
  to?: number | 'front' | 'back';
}
/** 그 변에 세운 틀: 원점(변의 시작, y = 0)과 변을 따른 방향 · 밖으로 나가는 방향 */
export function sideOf(line: readonly P2[], i: number): { p: P2; t: P2; n: P2; l: number } {
  const [p, q] = [line[i]!, line[(i + 1) % line.length]!];
  const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
  const t: P2 = [(q[0] - p[0]) / l, (q[1] - p[1]) / l];
  return { p, t, n: [t[1], -t[0]], l };
}
/** 구멍의 자리와 밖으로 나가는 방향(부품의 좌표) */
export function spotOf(line: readonly P2[], long: number, b: Pick<Bored, 'face' | 'at'>): { at: P3; n: P3 } {
  if (b.face === 'front') return { at: [b.at[0], 0, b.at[1]], n: [0, -1, 0] };
  if (b.face === 'back') return { at: [b.at[0], long, b.at[1]], n: [0, 1, 0] };
  const s = sideOf(line, b.face);
  return { at: [s.p[0] + s.t[0] * b.at[0], b.at[1], s.p[1] + s.t[1] * b.at[0]], n: [s.n[0], 0, s.n[1]] };
}
/** 옆모습 line(반시계 — x 오른쪽, z 위)을 y = 0 ~ long으로 민 덩어리에 구멍들을 뚫은 닫힌 입체 */
export function bored(w: Moved, line: readonly P2[], long: number, holes: readonly Bored[] = []): number {
  const n = line.length;
  const [A, B] = [0, long].map((y) => line.map(([x, z]) => w.vertex([x, y, z])));
  const edge = (V: number[], y: number): number[] => line.map(([x, z], i) => w.edge(V[i]!, V[(i + 1) % n]!, w.line([x, y, z], [line[(i + 1) % n]![0], y, line[(i + 1) % n]![1]])));
  const [EA, EB] = [edge(A!, 0), edge(B!, long)];
  const up = line.map(([x, z], i) => w.edge(A![i]!, B![i]!, w.line([x, 0, z], [x, long, z])));
  const faces: number[] = [];
  const doors = new Map<number | string, number[]>();
  const door = (f: number | string, e: number): void => void doors.set(f, [...(doors.get(f) ?? []), w.bound(w.loop([e]), false)]);
  const [m, o] = [w.m, w.o];
  for (const h of holes) {
    const { at, n: z } = spotOf(line, long, h);
    // 구멍의 틀: z는 밖으로. x는 y축이거나(옆면) x축(끝)
    const x: P3 = z[1] ? [1, 0, 0] : [0, 1, 0];
    const y: P3 = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
    w.o = w.seat(at) as typeof w.o;
    w.m = m.map((r) => [x, y, z].map((v) => r[0] * v[0] + r[1] * v[1] + r[2] * v[2])) as typeof w.m;
    const t = turned(w, h.prof, [0, 0], true);
    faces.push(...t.faces);
    door(h.face, w.oe(t.ring[0]!, false));
    if (h.to !== undefined) door(h.to, w.oe(t.ring[h.prof.length - 1]!, true));
    [w.m, w.o] = [m, o];
  }
  line.forEach(([x, z], i) => {
    const s = sideOf(line, i);
    faces.push(w.face([w.bound(w.loop([w.oe(EA![i]!, false), w.oe(up[i]!, true), w.oe(EB![i]!, true), w.oe(up[(i + 1) % n]!, false)])), ...(doors.get(i) ?? [])], w.plane([x, 0, z], [s.n[0], 0, s.n[1]], [0, 1, 0])));
  });
  faces.push(w.face([w.bound(w.loop(EA!.map((e) => w.oe(e, true)))), ...(doors.get('front') ?? [])], w.plane([line[0]![0], 0, line[0]![1]], [0, -1, 0])));
  faces.push(w.face([w.bound(w.loop([...EB!].reverse().map((e) => w.oe(e, false)))), ...(doors.get('back') ?? [])], w.plane([line[0]![0], long, line[0]![1]], [0, 1, 0])));
  return w.solid(faces, '');
}

/** 지은 입체를 STEP으로 적고 다시 읽어 가공할 바디로. matrix는 놓인 자리(열 우선 — 거울도) */
export function drillOf(make: (w: Moved) => number, { unit = 'mm', w = new Moved(), matrix }: { unit?: 'mm' | 'inch'; w?: Moved; matrix?: number[] } = {}): { d: Loaded; part: DrillPart } {
  w.product('부품', [make(w)], w.context(unit));
  const d = load(w);
  const m = matrix ? Object.assign(d.scene.meshes[0]!, { matrix }) : d.scene.meshes[0]!;
  const s = { ...holeShape(m, d.faces, d.edges)!, cuts: true as const };
  const found = readHoles(structuredClone(s));
  return { d, part: drillPart(d as unknown as StepDoc, m, s, found, holeTable(d, [found], new Map([[m.id, 0]]), () => true, true))! };
}
export const useWith = (up: P3, x: P3, more: Partial<DrillUse> = {}): DrillUse => ({ ...startUse(more.inch ?? false), up, x, ...more });
export const plainHole: HoleUse = { on: true, tap: null, deep: null };
/** 공구의 번호는 처음 물은 차례대로, 회전수와 이송은 번호에서 */
export function toolBox(more: Partial<ToolUse> = {}): (t: Tool) => ToolUse {
  const nos = new Map<string, number>();
  return (t) => {
    const no = nos.get(t.key) ?? nos.set(t.key, nos.size + 1).get(t.key)!;
    return { ...startTool(t), no, s: 500 + no * 100, f: t.kind === 'tap' ? null : 50 + no * 10, ...(t.kind === 'bore' || t.kind === 'sink' ? { wait: 0.2 } : {}), ...more };
  };
}
