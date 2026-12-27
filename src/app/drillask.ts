/**
 * 드릴 프로그램의 물음과 말(608차 — DOM 없음): 문서의 바디와 찾은 구멍을 가공할 바디로 옮기고, 처음 값과 나사 표, 화면에 적는 말을 둔다. 셈은 drill.ts, 도로 읽기는 drillread.ts
 */
import type { StepDoc } from './doc';
import { type Care, coreOf, type DrillPart, type DrillPlan, type DrillUse, type HoleUse, type Lack, type Origin, planDrill, sideOf, type Skip, type Thread, type Tool, type ToolUse, writeDrill } from './drill';
import type { V3 } from './drillbody';
import { checkDrill, type DrillCheck, type DrillFault, readDrill } from './drillread';
import { COARSE } from './fastname';
import { fmtCount } from './format';
import { shapeKind } from '../facekind';
import type { Hole, HoleResult, HoleShape } from './holes';
import { type HoleTable, scaleOf } from './holetable';
import { sceneMm } from './display';
import { type Seat, spotAt, wayAt } from './milltable';

type Mesh = StepDoc['scene']['meshes'][number];
/** 바디 하나를 놓인 자리 그대로(mm) 옮긴다. 거울에 비친 자리도 비친 모양 그대로다. 축마다 다르게 늘린 자리면 null */
export function drillPart(d: StepDoc, m: Mesh, s: HoleShape, found: HoleResult, table: HoleTable): DrillPart | null {
  const mm = sceneMm(d.scene.units) || 1;
  const scale = scaleOf(m.matrix);
  if (!scale) return null;
  const k = scale * mm;
  const seat = m as unknown as Seat;
  const go = (p: V3): V3 => spotAt(seat, p).map((v) => v * mm) as V3;
  const [P, I] = [s.positions, s.indices];
  const nt = s.triStart[s.triStart.length - 1]!;
  const tri = new Float64Array(nt * 9);
  const face = new Uint32Array(nt);
  for (let f = 0; f + 1 < s.triStart.length; f++) for (let t = s.triStart[f]!; t < s.triStart[f + 1]!; t++) face[t] = f;
  for (let i = 0; i < nt * 3; i++) {
    const v = (I ? I[i]! : i) * 3;
    tri.set(go([P[v]!, P[v + 1]!, P[v + 2]!]), i * 3);
  }
  const wall = Float64Array.from({ length: s.kinds.length }, (_, f) => {
    const kind = shapeKind(s, f, s.faceNames);
    return kind === 'cylinder' ? s.params[f * 8]! * k : kind === 'cone' ? -1 : 0;
  });
  const rim: number[] = [];
  for (let e = 0; e < s.edgeKinds.length; e++) {
    const [a, b] = [s.segStart[e]! * 6, s.segStart[e + 1]! * 6 - 3];
    if (s.edgeNames[s.edgeKinds[e]!] === 'line' && b > a) rim.push(...go([s.edges[a]!, s.edges[a + 1]!, s.edges[a + 2]!]), ...go([s.edges[b]!, s.edges[b + 1]!, s.edges[b + 2]!]));
  }
  const lines = new Float64Array(s.edges.length);
  for (let i = 0; i < s.edges.length; i += 3) lines.set(go([s.edges[i]!, s.edges[i + 1]!, s.edges[i + 2]!]), i);
  // 번호: 구멍 표에서 같은 바디 · 같은 자리의 것
  const seats = table.parts.flatMap((p) => p.rows.flatMap((r) => r.seats.flatMap((q, i) => (q.id === m.id ? [{ tag: `${r.tag}${i + 1}`, at: q.at.map((v) => v.map((c) => c * mm)) }] : []))));
  const holes = found.holes.map((h: Hole) => {
    const mouths = h.mouths.map((q) => ({ at: go(q.at), d: q.d * k }));
    const at = mouths[0]!.at;
    let [best, tag] = [Infinity, ''];
    for (const q of seats) for (const p of q.at) {
      const l = Math.hypot(p[0]! - at[0], p[1]! - at[1], p[2]! - at[2]);
      if (l < best) [best, tag] = [l, q.tag];
    }
    const by = ([a, b]: [number, number]): [number, number] => [a * k, b * k];
    return {
      ...h, tag, d: h.d * k, depth: h.depth * k, mouths, out: wayAt(seat, h.out),
      steps: h.steps.map((x) => ({ ...x, d: x.d * k, ...(x.depth === undefined ? {} : { depth: x.depth * k }) })),
      cuts: (h.cuts ?? []).map((c) => ({ kind: c.kind, near: by(c.near), far: by(c.far), r: by(c.r) })),
    };
  });
  return { tri, face, wall, rim: Float64Array.from(rim), lines, holes };
}

// ───────────────────────── 처음 값과 나사 ─────────────────────────

/** 앱이 정한 처음 값(mm). 회전수와 이송은 비워 둔다 */
export const startUse = (inch: boolean): Omit<DrillUse, 'up' | 'x'> => ({
  origin: 'bl', zero: 'top', ...(inch ? { safe: 50.8, near: 2.54, over: 1.27, spot: 2.032 } : { safe: 50, near: 2, over: 1, spot: 2 }), flat: 'full', centre: true, offset: 'G54', number: 1000, mist: true, rigid: true, inch,
});
export const startTool = (t: Tool): ToolUse => ({ no: null, s: null, f: null, peck: null, wait: t.kind === 'bore' || t.kind === 'sink' ? null : 0, tip: t.kind === 'centre' ? 90 : 118, lead: 3 });
/** 처음에는 이보다 큰 구멍을 끈다(mm): 드릴보다 보링이나 엔드밀의 일이다 */
export const BIG = 25.4;

/** 가는 나사(mm)와 인치 나사(바깥지름 인치, 산의 수). 인치는 위키백과 Unified Thread Standard의 표(읽음) */
const FINE: readonly (readonly [number, number])[] = [[8, 1], [10, 1.25], [10, 1], [12, 1.5], [12, 1.25], [14, 1.5], [16, 1.5], [18, 1.5], [20, 1.5], [24, 2]];
const UNIFIED: readonly (readonly [name: string, d: number, unc: number, unf: number])[] = [
  ['#4', 0.112, 40, 48], ['#5', 0.125, 40, 44], ['#6', 0.138, 32, 40], ['#8', 0.164, 32, 36], ['#10', 0.19, 24, 32], ['#12', 0.216, 24, 28], ['1/4', 0.25, 20, 28], ['5/16', 0.3125, 18, 24], ['3/8', 0.375, 16, 24], ['7/16', 0.4375, 14, 20],
  ['1/2', 0.5, 13, 20], ['9/16', 0.5625, 12, 18], ['5/8', 0.625, 11, 18], ['3/4', 0.75, 10, 16], ['7/8', 0.875, 9, 14], ['1', 1, 8, 12],
];
const THREADS: readonly Thread[] = [
  ...[...COARSE, ...FINE].map(([d, p]): Thread => ({ label: `M${d}×${p}`, d, p })),
  ...UNIFIED.flatMap(([name, d, c, f]) => [c, f].map((n): Thread => ({ label: `${name}-${n}`, d: d * 25.4, p: 25.4 / n }))),
].sort((a, b) => a.d - b.d || b.p - a.p);
/** 지름 d(mm)인 구멍에 고를 나사: 밑구멍이 맞는 것이 먼저, 그다음 호칭 지름으로 그린 것, 조금 작거나 큰 것. 같으면 파일의 단위와 같은 계열(미터 · 인치), 흔한 탭 드릴(바깥지름 − 피치)에 가까운 것부터 */
export function threadsFor(d: number, inch: boolean): { t: Thread; fit: 'core' | 'nominal' | 'off' }[] {
  const list = THREADS.flatMap((t): { t: Thread; fit: 'core' | 'nominal' | 'off' }[] => {
    const [least, most] = coreOf(t);
    if (d >= least - 0.02 && d <= most + 0.02) return [{ t, fit: 'core' }];
    if (Math.abs(d - t.d) <= 0.02 * t.d) return [{ t, fit: 'nominal' }];
    return d >= least - 0.4 * t.p && d <= most + 0.25 * t.p ? [{ t, fit: 'off' }] : [];
  });
  const rank = { core: 0, nominal: 1, off: 2 };
  const other = (t: Thread): number => Number(t.label.startsWith('M') === inch);
  const off = ({ t, fit }: (typeof list)[number]): number => Math.abs(d - (fit === 'nominal' ? t.d : t.d - t.p));
  return list.sort((a, b) => rank[a.fit] - rank[b.fit] || other(a.t) - other(b.t) || off(a) - off(b));
}

// ───────────────────────── 한 번에 ─────────────────────────

export interface Made {
  plan: DrillPlan;
  /** 없는 값이 있으면 글이 없다 */
  text: string | null;
  check: DrillCheck | null;
}
/** 짓고, 지은 글을 도로 읽어 견준다. ready가 거짓이면(없는 값이 있으면) 일만 낸다 */
export function makeDrill(part: DrillPart, use: DrillUse, useOf: (hole: number) => HoleUse, toolOf: (t: Tool) => ToolUse, words: Parameters<typeof writeDrill>[4], ready: (p: DrillPlan) => boolean): Made {
  const plan = planDrill(part, use, useOf, toolOf);
  return plan.ops.length && ready(plan) ? finishDrill(part, use, useOf, toolOf, words, plan) : { plan, text: null, check: null };
}
/** 낸 일을 글로 짓고 도로 읽어 견준다 */
export function finishDrill(part: DrillPart, use: DrillUse, useOf: (hole: number) => HoleUse, toolOf: (t: Tool) => ToolUse, words: Parameters<typeof writeDrill>[4], plan: DrillPlan): Made {
  const text = writeDrill(part, use, plan, toolOf, words);
  const wants = part.holes.flatMap((h, i) => (sideOf(h, use.up) && useOf(i).on && !plan.skips.has(i) ? [i] : []));
  return { plan, text, check: checkDrill(readDrill(text), part, plan.frame, wants, new Map(plan.tools.map((t) => [toolOf(t).no!, { t, x: toolOf(t) }])), use, useOf) };
}

// ───────────────────────── 말 ─────────────────────────

type Len = (mm: number) => string;
export const ORIGINS: readonly [Exclude<Origin, `hole:${string}`>, string][] = [['bl', '왼쪽 아래 모서리'], ['br', '오른쪽 아래 모서리'], ['tl', '왼쪽 위 모서리'], ['tr', '오른쪽 위 모서리'], ['mid', '두른 네모의 가운데'], ['file', '파일의 원점']];
export const ZEROS: readonly [DrillUse['zero'], string][] = [['top', '부품의 가장 높은 데'], ['low', '부품의 가장 낮은 데'], ['file', '파일의 원점']];
export const FLATS: readonly [DrillUse['flat'], string][] = [['full', '온지름이 깊이까지'], ['point', '드릴 끝이 깊이까지']];
export function originWords(o: Origin, zero: DrillUse['zero']): string {
  const at = { bl: 'LOWER LEFT CORNER', br: 'LOWER RIGHT CORNER', tl: 'UPPER LEFT CORNER', tr: 'UPPER RIGHT CORNER', mid: 'CENTER', file: 'FILE ORIGIN' };
  return `${o.startsWith('hole:') ? `HOLE ${o.slice(5)}` : at[o as keyof typeof at]}, Z0 ${{ top: 'TOP OF PART', low: 'BOTTOM OF PART', file: 'FILE ORIGIN' }[zero]}`;
}
export function skipText({ why, has = 0, need = 0 }: Skip, len: Len): string {
  switch (why) {
    case 'covered': return '위에 살이 있어 공구가 내려가지 못함';
    case 'back': return has < 0 ? '드릴 끝이 뒤로 뚫고 나감' : `드릴 끝 뒤에 남는 살이 ${len(has)}뿐임`;
    case 'far': return has < 0 ? '뚫고 나간 끝이 맞은편 살에 닿음' : `뚫고 나간 끝에서 맞은편 살까지 ${len(has)}뿐임`;
    case 'small': return `나사의 밑구멍이 작음: 구멍 ${len(has)}, 있어야 하는 것 ${len(need)} 이상`;
    case 'wide': return `나사의 밑구멍이 큼: 구멍 ${len(has)}, 있어야 하는 것 ${len(need)} 이하`;
    case 'deep': return `나사의 밑구멍이 얕음: 온지름 ${len(has)}, 있어야 하는 것 ${len(need)}`;
    case 'tapless': return '막힌 구멍의 나사 깊이를 넣으십시오';
  }
}
export function careText({ why, v = 0, w = 0, tags = [] }: Care, len: Len, deg: (v: number) => string): string {
  switch (why) {
    case 'thin': return `드릴 끝에서 맞은편 면까지 ${len(v)}`;
    case 'tilt': return `여는 면이 기울거나 굽음(높이 차 ${len(v)}): 드릴이 미끄러질 수 있음`;
    case 'overlap': return '다른 구멍과 겹쳐 드릴이 옆으로 밀릴 수 있음';
    case 'meets': return '다른 구멍의 속으로 뚫고 나감';
    case 'rough': return '깊이를 화면의 꺾은선에서 읽음';
    case 'flat': return '평평한 바닥은 드릴로 나오지 않음';
    case 'tip': return `바닥의 각이 드릴 끝과 다름: 바닥 ${deg(v)}, 드릴 ${deg(w)}`;
    case 'raised': return `곁의 벽이나 위의 구멍 때문에 접근 높이를 ${len(v)} 올림`;
    case 'nominal': return `나사의 바깥지름으로 그린 구멍: 밑구멍은 ${len(v)}`;
    case 'undercut': return '안쪽 홈이나 반대쪽의 넓은 자리는 남음';
    case 'key': return '키 홈은 남음';
    case 'round': return '둥글린 모서리는 남음';
    case 'above': return `이 프로그램에 없는 위의 구멍을 먼저 뚫어 두어야 함: ${tags.join(' · ')}`;
  }
}
export const LACK: Record<Lack, string> = { no: '공구 번호', s: '회전수', f: '이송', wait: '머무는 시간', twice: '겹치지 않는 공구 번호' };
export function toolText(t: Tool, len: Len, deg: (v: number) => string): string {
  if (t.kind === 'centre') return '센터 드릴';
  if (t.kind === 'drill') return t.angle === undefined ? `드릴 Ø${len(t.d)}` : `끝이 ${deg(t.angle)}인 드릴 Ø${len(t.d)}`;
  if (t.kind === 'bore') return `카운터보어 Ø${len(t.d)}`;
  if (t.kind === 'sink') return t.exact ? `카운터싱크 ${deg(t.angle!)}, Ø${len(t.d)}(더 굵으면 살에 걸림)` : `카운터싱크 ${deg(t.angle!)}, Ø${len(t.d)} 이상`;
  return `나사 탭 ${t.thread!.label}`;
}
export function faultText(f: DrillFault, len: Len): string {
  const by = f.by === undefined ? '' : ` ${len(Math.abs(f.by))}`;
  switch (f.why) {
    case 'read': return `읽지 못한 줄: ${fmtCount(f.line ?? 1)}`;
    case 'frame': return '좌표축이 거울에 비침';
    case 'count': return '뚫는 수가 다름';
    case 'order': return '차례가 다름';
    case 'place': return `자리가 다름${by}`;
    case 'size': return `지름이 다름${by}`;
    case 'depth': return `깊이가 다름${by}`;
    case 'rapid': return '급속이 살에 닿음';
    case 'gouge': return '남길 살을 팜';
    case 'feed': return '이송이 다름';
    case 'stray': return `구멍이 아닌 데를 뚫는 줄: ${fmtCount(f.line ?? 1)}`;
    case 'tool': return '공구가 다름';
  }
}
/** 어느 쪽으로 놓아도 곧게 내려가지 못하는 구멍. lean은 놓이는 면에서 기운 각의 글 */
export const leanText = (lean: string | null): string => (lean === null ? '이쪽을 위로 놓을 평평한 바닥이 없음' : `축이 놓이는 면에서 ${lean} 기울어 곧게 내려가지 못함`);
export const LEAN_HINT = '기운 바이스에 놓고 「뚫을 쪽」에서 그 방향을 골라 따로 지으십시오';
export const RESTS = { flat: '평평한 바닥에 놓음', round: '원기둥 면으로 놓음(V 블록)' } as const;
/** 앞 놓기에서 돌리는 법 */
export const turnText = (t: { axis: string; deg: number } | null, deg: (v: number) => string): string => (!t ? '그림의 축을 보고 새로 놓음' : Math.abs(t.deg) < 0.01 ? '그대로' : `기계의 ${t.axis}축 둘레로 ${Math.abs(t.deg) > 179.99 ? '' : t.deg > 0 ? '+' : '−'}${deg(Math.abs(t.deg))} 돌림`);
/** 셈하지 않은 것: 화면에 */
export const DRILL_LIMITS = [
  '바이스와 클램프, 공구의 길이와 홀더는 모릅니다. OpenCAD NC에서 프로그램을 열어 움직임을 보고, 기계에서는 부품 위에서 한 번 헛돌려 확인하십시오.',
  '구멍 말고 다른 데(포켓과 면)는 이미 깎은 것으로 봅니다. 공차가 있는 구멍의 리머와 보링은 넣지 않습니다.',
] as const;
