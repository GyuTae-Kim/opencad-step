/**
 * 용접 표를 앞 판과 견주기(604차 — 「앞 판과 견주기…」를 누를 때 받는 조각): 앞 판의 파일을 골라(revisefield.ts — 벤딩 표 · 부품 도면 · 견적과 같은 칸이고 읽어 둔 것을 함께 쓴다) 그 이음들을 검사 워커에 물어,
 * 지금의 이음마다 짝인 두 부품(revise.ts의 종류끼리의 짝)의 이음과 견준다. 달라진 것의 글은 weldview.ts wasBits
 *
 * - 짝은 자리마다 짓는다: 살대 넷 가운데 하나만 길어졌으면 그 하나만 달라진 이음이다. 자리는 수가 적은 쪽 부품의 좌표로 본다(조립을 통째로 옮겨 놓아도 같은 자리다)
 * - 자리와 길이가 그대로인 것을 먼저 잇고, 남은 것은 옮긴 거리와 길이의 차가 작은 것부터 하나씩 잇는다. 꼴(필릿 · 귀)이 달라도 같은 두 부품이면 짝이다
 * 일의 양: 두 부품의 짝마다, 그대로가 아닌 자리의 수의 곱
 */
import { kindRows } from './bom';
import { meshById, type StepDoc } from './doc';
import { h } from './dom';
import type { Host } from './findgroup';
import type { FitSide } from './fittable';
import { errorText, failReason } from './protocol';
import { type Revision, revisionFor } from './revise';
import { type ReviseHost, reviseField } from './revisefield';
import { warningNodes } from './warnparts';
import type { WeldJoint, WeldRequest, WeldResponse, WeldResult } from './weld';
import { weldAsk, type WeldRow, weldRows } from './weldtable';
import { gapNow, unitOf, type WeldMore, type WeldTable, type WeldWas } from './weldview';

type V3 = [number, number, number];
/** 이음의 자리 하나: 부품의 좌표로 적은 자리(mm) */
interface Place {
  row: WeldRow;
  p: V3;
  long: number;
}
const seatKey = (no: number, body: number): string => `${no}/${body}`;

/** 장면의 점을 그 그물의 좌표로(mm). 배율이 한결같은 변환의 역 */
function inside(d: StepDoc, id: string, p: readonly number[], mm: number): V3 {
  const M = meshById(d.scene, id)?.matrix;
  if (!M) return p.map((v) => v / mm) as V3;
  const w = [0, 1, 2].map((k) => p[k]! - M[12 + k]!);
  const s = M[0]! ** 2 + M[1]! ** 2 + M[2]! ** 2;
  return [0, 1, 2].map((k) => (M[k * 4]! * w[0]! + M[k * 4 + 1]! * w[1]! + M[k * 4 + 2]! * w[2]!) / s / mm) as V3;
}
/** 줄마다의 자리들을 두 부품의 짝끼리 모은다. keyOf는 부품을 견줄 이름으로(null이면 앞 판에 없는 부품). 자리는 그 짝에서 놓인 수가 적은 부품의 좌표로 */
function gather(d: StepDoc, rows: readonly WeldRow[], ids: readonly string[], keyOf: (s: FitSide) => string | null, frame?: ReadonlyMap<string, string>): { of: Map<string, Place[]>; lone: Map<WeldRow, number>; frame: Map<string, string> } {
  const mm = unitOf(d);
  const of = new Map<string, { row: WeldRow; j: WeldJoint; a: string; b: string }[]>();
  const lone = new Map<WeldRow, number>();
  for (const row of rows) {
    const [a, b] = [keyOf(row.a), keyOf(row.b)];
    if (a === null || b === null) {
      lone.set(row, row.places.length);
      continue;
    }
    const key = a < b ? `${a} ${b}` : `${b} ${a}`;
    const list = of.get(key) ?? [];
    of.set(key, list);
    for (const j of row.places) list.push({ row, j, a, b });
  }
  const used = new Map<string, string>();
  const out = new Map<string, Place[]>();
  for (const [key, list] of of) {
    const seats = new Map<string, Set<number>>();
    for (const x of list) for (const [k, seat] of [[x.a, x.j.a], [x.b, x.j.b]] as const) seats.set(k, (seats.get(k) ?? new Set()).add(seat));
    const own = frame?.get(key) ?? [...seats].sort((p, q) => p[1].size - q[1].size || (p[0] < q[0] ? -1 : 1))[0]![0];
    used.set(key, own);
    out.set(key, list.map((x) => ({ row: x.row, p: inside(d, ids[x.a === own ? x.j.a : x.j.b]!, x.j.at, mm), long: x.j.sides[0]!.long / mm })));
  }
  return { of: out, lone, frame: used };
}
/** 두 이음의 생김이 같은지(k는 앞 판의 길이를 지금의 단위로). turned면 두 부품의 앞뒤가 바뀌었다 */
export function sameWeld(x: WeldRow, y: WeldRow, k: number, near: number): boolean {
  const [p, q] = [x.joint, y.joint];
  const eq = (a: number, b: number): boolean => Math.abs(a - b * k) <= near + 1e-5 * a;
  return x.kind === y.kind && p.sides.length === q.sides.length && p.sides.every((s, i) => eq(s.long, q.sides[i]!.long)) && eq(p.round, q.round) && ((eq(p.ta, q.ta) && eq(p.tb, q.tb)) || (eq(p.ta, q.tb) && eq(p.tb, q.ta))) && p.angle.every((v, i) => Math.abs(v - q.angle[i]!) < 2e-3);
}

export function weldCompare(t: Pick<WeldTable, 'rows' | 'ids'>, d: StepDoc, r: Pick<Revision, 'name' | 'doc' | 'kinds'>, result: Pick<WeldResult, 'joints'>, ids: readonly string[]): WeldWas {
  const side = new Map<string, FitSide>();
  for (const row of kindRows(r.doc)) for (const { ids: own } of row.places) own.forEach((id, i) => side.set(id, { no: row.no, name: row.name || row.id, body: own.length > 1 ? i + 1 : 0 }));
  const olds = weldRows(result, ids, side, (id) => meshById(r.doc.scene, id)?.name ?? id, unitOf(r.doc), { where: 'one', leg: null, bead: null, pitch: null });
  const k = unitOf(d) / unitOf(r.doc);
  const near = 0.02 * unitOf(d);
  const now = gather(d, t.rows, t.ids, (s) => {
    const was = s.no === null ? null : r.kinds.get(s.no)?.was;
    return was ? seatKey(was.no, s.body) : null;
  });
  const past = gather(r.doc, olds, ids, (s) => (s.no === null ? null : seatKey(s.no, s.body)), now.frame);
  const of = new Map<WeldRow, Map<WeldRow | null, number>>();
  const put = (x: WeldRow, y: WeldRow | null, n = 1): void => {
    const m = of.get(x) ?? new Map<WeldRow | null, number>();
    of.set(x, m.set(y, (m.get(y) ?? 0) + n));
  };
  for (const [x, n] of now.lone) put(x, null, n);
  const gone = new Map<WeldRow, number>();
  for (const [key, list] of now.of) {
    const cell = (p: V3): string => p.map((v) => Math.round(v / 0.1)).join();
    /** 앞 판의 자리들: 0.1 mm 칸마다 */
    const at = new Map<string, Place[]>();
    for (const y of past.of.get(key) ?? []) at.set(cell(y.p), [...(at.get(cell(y.p)) ?? []), y]);
    const left: Place[] = [];
    for (const x of list) {
      const here = at.get(cell(x.p));
      const i = here?.findIndex((y) => sameWeld(x.row, y.row, k, near)) ?? -1;
      if (i < 0) left.push(x);
      else put(x.row, here!.splice(i, 1)[0]!.row);
    }
    const rest = [...at.values()].flat();
    const ties = left.flatMap((x, i) => rest.map((y, j) => ({ i, j, off: Math.hypot(...x.p.map((v, c) => v - y.p[c]!)) + Math.abs(x.long - y.long) + (x.row.kind === y.row.kind ? 0 : 1e-3) }))).sort((p, q) => p.off - q.off);
    const [done, used] = [new Set<number>(), new Set<number>()];
    for (const { i, j } of ties) {
      if (done.has(i) || used.has(j)) continue;
      done.add(i);
      used.add(j);
      put(left[i]!.row, rest[j]!.row);
    }
    left.forEach((x, i) => done.has(i) || put(x.row, null));
    rest.forEach((y, j) => used.has(j) || gone.set(y.row, (gone.get(y.row) ?? 0) + 1));
  }
  // 표를 찾을 때 숨겨 둔 부품의 이음은 없어진 것이 아니다
  const seen = new Set(t.ids);
  const hidden = new Set<string>();
  for (const row of kindRows(d)) {
    const was = r.kinds.get(row.no)?.was;
    for (const { ids: own } of was ? row.places : []) own.forEach((_, i) => !row.places.some((q) => seen.has(q.ids[i]!)) && hidden.add(seatKey(was!.no, own.length > 1 ? i + 1 : 0)));
  }
  for (const [key, list] of past.of) if (!now.of.has(key) && !key.split(' ').some((q) => hidden.has(q))) for (const y of list) gone.set(y.row, (gone.get(y.row) ?? 0) + 1);
  for (const [y, n] of past.lone) gone.set(y, n);
  return { name: r.name, k, of: new Map([...of].map(([x, m]) => [x, [...m].map(([old, n]) => ({ old, n }))])), gone: [...gone].map(([row, n]) => ({ row, n })).sort((p, q) => p.row.no - q.row.no) };
}

let seq = 0;
/** 앞 판을 고르는 칸과, 그것을 읽어 견준 뒤(또는 뺀 뒤) 부르는 done. stop은 읽던 것과 찾던 것을 그만둔다 */
export function weldWas(host: Host, d: StepDoc, t: WeldTable, st: WeldMore, done: () => void): { el: HTMLElement; stop: () => void } {
  let worker: Worker | null = null;
  const note = h('div', {});
  const halt = (): void => {
    worker?.terminate();
    worker = null;
  };
  /** 찾지 못한 까닭 */
  const wrong = (why: string): void => {
    halt();
    note.replaceChildren(h('p', { class: 'hint', role: 'alert' }, h('span', {}, '앞 판의 이음을 찾지 못했습니다:'), ' ', ...warningNodes(why, true)));
  };
  const find = (r: Revision | null): void => {
    halt();
    note.replaceChildren();
    if (!r) {
      st.was = null;
      return done();
    }
    // 틈은 지금 표를 찾은 것과 같게
    const { ask, ids } = weldAsk(r.doc, () => true, gapNow());
    note.append(h('p', { class: 'hint', role: 'status' }, '앞 판에서 맞닿은 가장자리를 찾는 중…'));
    const id = ++seq;
    const lost = '검사 워커가 멈췄습니다(메모리가 모자랄 수 있습니다)';
    try {
      const w = (worker = new Worker(new URL('../worker/check.worker.ts', import.meta.url), { type: 'module', name: 'opencad-step-welds' }));
      w.onmessage = ({ data: m }: MessageEvent<WeldResponse>) => {
        if (worker !== w || (m.id && m.id !== id) || m.type === 'progress') return;
        halt();
        if (m.type === 'error') return wrong(m.message ? failReason(m.message) : lost);
        note.replaceChildren();
        st.was = weldCompare(t, d, r, m.result, ids);
        done();
      };
      w.onerror = (ev) => {
        ev.preventDefault();
        wrong('message' in ev && ev.message ? failReason(ev.message) : lost);
      };
      w.onmessageerror = () => wrong(lost);
      w.postMessage({ id, ...ask } satisfies WeldRequest);
    } catch (e) {
      wrong(failReason(errorText(e)));
    }
  };
  const field = reviseField(host as unknown as ReviseHost, d, '앞 판의 STEP 파일을 고르면 이음마다 무엇이 달라졌는지 함께 적습니다.', find);
  const r = revisionFor(d);
  // 다른 창에서 읽어 둔 앞 판이 있으면 바로
  if (r && st.was?.name !== r.name) find(r);
  return {
    el: h('div', {}, field.el, note),
    stop: () => {
      field.stop();
      halt();
    },
  };
}
