/**
 * 609차: 볼트를 조일 공구(src/app/wrench.ts)를 답을 손으로 아는 합성 조립으로 견주는 도우미(실제 CAD 파일 아님). 조립을 STEP으로 짓고 앱의 길(체결 부품 찾기 → 표 → 공구의 물음)로 다시 읽어 답을 낸다
 */
import { partAsk } from '../src/app/bom';
import type { StepDoc } from '../src/app/doc';
import { findFasteners } from '../src/app/fasten';
import { fastenAsk, fastened, type Fastened } from '../src/app/fasttable';
import type { FastTable } from '../src/app/fastview';
import { findWrench, type JointSay, type Tools, type WrenchAsk, type WrenchResult } from '../src/app/wrench';
import { seenEnds, startTools, wrenchAsk } from '../src/app/wrenchask';
import type { Kit } from './fitcheck';

export interface Got extends WrenchResult {
  t: Fastened;
  ask: WrenchAsk;
  /** 부품을 놓은 이름 → 자리 */
  name(seat: number): string;
  of(bolt: string): JointSay;
}
/** 공구의 치수를 주지 않으면 앱의 처음 값 */
export function reach(kit: Kit, tools: Partial<Tools> = {}, { gone = [], mirror = false, step = () => {}, to = {} }: { gone?: readonly string[]; mirror?: boolean; step?: (done: number, total: number) => void; /** 619차: 길이를 바꿔 볼 볼트의 이름 → mm */ to?: Record<string, number> } = {}): Got {
  const d = kit.load() as unknown as StepDoc;
  const at = d.scene.meshes.map((m) => m.id);
  const mm = d.scene.units === 'inch' ? 25.4 : 1;
  // 온 조립을 거울에 비춘 자리로
  if (mirror) for (const m of d.scene.meshes) m.matrix = Float64Array.from(m.matrix ?? [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], (v, i) => (i % 4 ? v : 0 - v));
  const q = fastenAsk(d, () => true);
  const t = fastened(findFasteners(q.ask.shapes, q.ask.seats), q.ids, partAsk(d as never, () => true), (id) => d.scene.meshes.find((m) => m.id === id)?.name ?? id, mm);
  const { ask, ids } = wrenchAsk(d, { ...t, ids: q.ids } as unknown as FastTable, at, mm, { ...startTools(), ...tools }, new Map(t.joints.flatMap((j, i) => { const long = to[kit.names[at.indexOf(q.ids[j.bolt.seat]!)]!]; return long === undefined ? [] : [[i, long] as const]; })));
  const name = (seat: number): string => kit.names[at.indexOf(ids[seat]!)] ?? '?';
  ask.seats.forEach((q, i) => gone.includes(name(i)) && (q.origin = [1e7, 1e7, 1e7]));
  const r = structuredClone(findWrench(structuredClone(ask), step));
  return { ...r, t, ask, name, of: (bolt) => r.joints[t.joints.findIndex((j) => name(j.bolt.seat) === bolt)]! };
}
const n1 = (v: number): string => String(Math.round(v * 10) / 10);
/** 답을 글로: 「yes 머리 소켓 360 스패너 seat 2.1(자루) …」 */
export function words(g: Got, bolt: string): string {
  const x = g.of(bolt);
  const names = (l: readonly number[]): string => [...new Set(l.map(g.name))].sort().join('+');
  const end = (e: JointSay['ends'][number]): string => [e.path.ok ? '' : `길 ${e.path.why}(${names(e.path.hits)})`, e.unknown ?? '', ...e.tools.map((s) => `${s.tool} ${s.ok ? '됨' : s.why} ${n1((s.turn * 180) / Math.PI)}${s.by === undefined ? '' : ` −${n1(s.by)}`}${!s.ok && s.hits.length ? `(${names(s.hits)})` : ''}${s.fix.length ? ` {${s.fix.map((f) => `${f.dim} ${n1(f.value)}`).join(', ')}}` : ''}`)].filter(Boolean).join(', ');
  return [`${x.state}${x.knot ? ' 매듭' : ''}`, ...(x.later.length ? [`뒤에 ${x.later.map((k) => g.name(g.t.joints[k]!.bolt.seat)).join('+')}`] : []), ...(x.parts.length ? [`뒤에 놓을 것 ${names(x.parts)}`] : []), ...x.ends.map(end), ...(x.then ? [`→ ${seenEnds(x).map(end).join(' / ')}`] : [])].join(' | ');
}
