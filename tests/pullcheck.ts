/**
 * 616차: 「이 부품을 빼려면」(src/app/pullout.ts · pullplan.ts · pullask.ts)을 답을 손으로 아는 합성 조립으로 견주는 도우미(실제 CAD 파일 아님). 조립을 STEP으로 짓고 앱의 길(체결 부품 · 끼움 → 물음 → 셈 → 걸음의 줄)로 답을 낸다
 */
import { kindRows } from '../src/app/bom';
import { Fmt } from '../src/app/display';
import { findFasteners } from '../src/app/fasten';
import { fastenAsk } from '../src/app/fasttable';
import { findFits } from '../src/app/fits';
import { dirText, pullAsk, pullBase, type PullBase, pullTable, type PullTable, pullWrench, UPS } from '../src/app/pullask';
import { Bench } from '../src/app/pullout';
import { planPull } from '../src/app/pullplan';
import { nut, screw, stem } from './fastcheck';
import type { Kit } from './fitcheck';

/** 육각 볼트(축은 +Z, 끝이 0, 머리는 자루 위 — r 자루의 반지름, l 길이, s 맞변, k 머리 높이)와 너트 · 멈춤 나사 */
export const hexBolt = (r: number, l: number, s: number, k: number): ReturnType<typeof screw> => screw({ stem: stem(2 * r, l), hex: { s, k } });
export const setScrew = (r: number, l: number, s: number): ReturnType<typeof screw> => screw({ stem: stem(2 * r, l), drive: { s, deep: 0.4 * l } });
export const hexNut = (r: number, s: number, m: number): ReturnType<typeof nut> => nut(s, 2 * r, m);

/** 이름으로 고른다. 같은 이름이 여럿이면 「볼트@0」 */
export interface Asked {
  target: string[];
  fixed?: string[];
  gone?: string[];
  ties?: string[][];
  room?: number;
  tools?: boolean;
}
export function pull(k: Kit, q: Asked): { t: PullTable; base: PullBase; bench: Bench; say: (ids: readonly string[]) => string } {
  const d = k.load();
  const ids = d.scene.meshes.map((m) => m.id);
  const { ask, ids: seats } = fastenAsk(d as never, () => true);
  const base = pullBase(d as never, new Set(ids), seats, { bolts: findFasteners(ask.shapes, ask.seats), fits: findFits(ask.shapes, ask.seats) }, kindRows(d as never));
  const of = (l: readonly string[] = []): string[] =>
    l.flatMap((n) => {
      const [name, no] = n.split('@');
      const all = k.names.flatMap((x, i) => (x === name ? [ids[i]!] : []));
      return no === undefined ? all : [all[Number(no)]!];
    });
  const target = of(q.target);
  const wrench = q.tools ? pullWrench(base) : null;
  const bench = new Bench(base.pieces, base.atoms);
  const plan = planPull(bench, pullAsk(base, { target, fixed: of(q.fixed), gone: of(q.gone), ties: (q.ties ?? []).map((l) => ({ ids: of(l) })) }, { room: q.room ?? 0, up: UPS[0]! }), wrench);
  const say = (l: readonly string[]): string => {
    const by = new Map<string, number>();
    for (const id of l) by.set(k.names[ids.indexOf(id)]!, (by.get(k.names[ids.indexOf(id)]!) ?? 0) + 1);
    return [...by].map(([n, c]) => (c > 1 ? `${n}×${c}` : n)).join('+');
  };
  return { t: pullTable(base, plan, target, wrench), base, bench, say };
}
/** 걸음마다 한 줄: 「풀기 볼트×4 +Z 24 ▼drop:덮개 공구2 먼저:토막」 */
export function steps({ t, say, base }: ReturnType<typeof pull>): string[] {
  const f = new Fmt('mm');
  const names = (atoms: readonly number[]): string => say(atoms.flatMap((a) => base.meshes[a]!));
  return [
    ...t.rows.map((r) =>
      [r.kind === 'bolt' ? '풀기' : r.kind === 'lump' ? '함께' : '빼기', ...(r.bench ? ['밖'] : []), say(r.meshes), dirText(r.way, f), String(Number(r.go.toFixed(3))), ...r.falls.map((x) => `▼${x.how}:${say(x.meshes)}`), ...(r.tight.length ? ['꼭맞음'] : []), ...r.holes.map((h) => `구멍${h.count}`), ...(r.spring.length ? ['고리'] : []), ...(r.tool ? [`공구${r.tool.can}`] : []), ...(r.before.length ? [`먼저:${r.before.map((x) => x.name).join()}`] : [])].join(' '),
    ),
    ...(t.answer.ok ? [] : [`안 됨 ${names(t.answer.stuck?.atoms ?? [])} 볼트${t.answer.stuck?.joints.length ?? 0}`]),
  ];
}
