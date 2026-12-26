/**
 * 벤딩 표를 앞 판과 견주기(603차 — 「앞 판과 견주기…」를 누를 때 받는 조각): 앞 판의 파일을 골라(revisefield.ts — 부품 도면 · 견적과 같은 칸이고 읽어 둔 것을 함께 쓴다) 그 관들의 벤딩을 검사 워커에 물어,
 * 지금의 줄마다 짝인 부품(revise.ts의 종류끼리의 짝)의 벤딩과 견준다. 무엇이 달라졌는지의 셈은 bendtable.ts bendTurns
 */
import { type BendGroup, bendGroups, type BendMore, type BendTable, type BendWas, unitOf } from './bendview';
import { kindRows } from './bom';
import type { StepDoc } from './doc';
import { h } from './dom';
import type { Host } from './findgroup';
import { fitAsk, type FitSide } from './fittable';
import { errorText, failReason } from './protocol';
import { type Revision, revisionFor } from './revise';
import { type ReviseHost, reviseField } from './revisefield';
import type { TubeRequest, TubeResponse, TubeResult } from './tubes';
import { warningNodes } from './warnparts';

const SEAT = (no: number, body: number): string => `${no}/${body}`;

/** 앞 판의 벤딩과 견준 것. result는 앞 판의 형상마다의 답 */
export function bendCompare(t: BendTable, d: StepDoc, r: Pick<Revision, 'name' | 'doc' | 'kinds'>, result: readonly TubeResult[], q: { ids: readonly string[]; seatOf: readonly number[] }): BendWas {
  const side = new Map<string, FitSide>();
  for (const row of kindRows(r.doc)) for (const { ids } of row.places) ids.forEach((id, i) => side.set(id, { no: row.no, name: row.name || row.id, body: ids.length > 1 ? i + 1 : 0 }));
  const olds = bendGroups(result, q.ids, q.seatOf, r.doc, side).groups;
  const at = new Map<string, BendGroup>();
  for (const g of olds) for (const s of g.sides) if (s.no !== null) at.set(SEAT(s.no, s.body), g);
  const used = new Set<BendGroup>();
  /** 앞 판의 길이를 지금 문서의 단위로 */
  const k = unitOf(d) / unitOf(r.doc);
  const of = new Map<BendGroup, BendWas['of'] extends Map<BendGroup, infer X> ? X : never>();
  for (const g of t.groups) {
    const old = g.sides.flatMap((s) => {
      const was = s.no === null ? null : r.kinds.get(s.no)?.was;
      return was ? [{ was, group: at.get(SEAT(was.no, s.body)) }] : [];
    });
    for (const x of old) if (x.group) used.add(x.group);
    const first = old.find((x) => x.group);
    if (!old.length) of.set(g, 'new');
    else if (!first) of.set(g, 'other');
    else of.set(g, { tube: scaled(first.group!.places[0]!.tube, k), count: first.group!.places.length });
  }
  return { name: r.name, of, gone: olds.filter((g) => !used.has(g)) };
}
const scaled = (t: BendGroup['places'][number]['tube'], k: number): BendGroup['places'][number]['tube'] => {
  if (k === 1) return t;
  const s = t.section;
  const by = (v: number): number => v * k;
  return {
    ...t, p: t.p.map(by) as typeof t.p, straights: t.straights.map(by), bends: t.bends.map((b) => ({ ...b, r: b.r * k })), ends: t.ends.map((e) => ({ ...e, more: e.more * k, ...(e.fit ? { fit: { long: e.fit.long * k, wide: e.fit.wide * k } } : {}) })) as typeof t.ends,
    section: s.kind === 'round' ? { ...s, d: s.d * k, wall: s.wall === null ? null : s.wall * k } : { ...s, w: s.w * k, h: s.h * k, corner: s.corner * k, wall: s.wall === null ? null : s.wall * k },
  };
};

let seq = 0;
/** 앞 판을 고르는 칸과, 그것을 읽어 견준 뒤(또는 뺀 뒤) 부르는 done. stop은 읽던 것과 찾던 것을 그만둔다 */
export function bendWas(host: Host, d: StepDoc, t: BendTable, st: BendMore, done: () => void): { el: HTMLElement; stop: () => void } {
  let worker: Worker | null = null;
  const note = h('div', {});
  /** 찾지 못한 까닭 */
  const wrong = (why: string): void => {
    worker?.terminate();
    worker = null;
    note.replaceChildren(h('p', { class: 'hint', role: 'alert' }, h('span', {}, '앞 판의 관을 찾지 못했습니다:'), ' ', ...warningNodes(why, true)));
  };
  const find = (r: Revision | null): void => {
    worker?.terminate();
    worker = null;
    note.replaceChildren();
    if (!r) {
      st.was = null;
      return done();
    }
    const { ask, ids } = fitAsk(r.doc, () => true);
    const seatOf = ask.seats.map((s) => s.shape);
    const mm = unitOf(r.doc);
    note.append(h('p', { class: 'hint', role: 'status' }, '앞 판에서 굽힌 관과 봉을 찾는 중…'));
    const id = ++seq;
    const gone = '검사 워커가 멈췄습니다(메모리가 모자랄 수 있습니다)';
    try {
      const w = (worker = new Worker(new URL('../worker/check.worker.ts', import.meta.url), { type: 'module', name: 'opencad-step-tubes' }));
      w.onmessage = ({ data: m }: MessageEvent<TubeResponse>) => {
        if (worker !== w || (m.id && m.id !== id) || m.type === 'progress') return;
        w.terminate();
        worker = null;
        if (m.type === 'error') return wrong(m.message ? failReason(m.message) : gone);
        note.replaceChildren();
        st.was = bendCompare(t, d, r, m.result, { ids, seatOf });
        done();
      };
      w.onerror = (ev) => {
        ev.preventDefault();
        wrong('message' in ev && ev.message ? failReason(ev.message) : gone);
      };
      w.onmessageerror = () => wrong(gone);
      w.postMessage({ id, type: 'tubes', shapes: ask.shapes.map((s) => ({ ...s, mm })) } satisfies TubeRequest);
    } catch (e) {
      wrong(failReason(errorText(e)));
    }
  };
  const field = reviseField(host as unknown as ReviseHost, d, '앞 판의 STEP 파일을 고르면 굽힘마다 무엇이 달라졌는지 함께 적습니다.', find);
  const r = revisionFor(d);
  // 다른 창에서 읽어 둔 앞 판이 있으면 바로
  if (r && st.was?.name !== r.name) find(r);
  return {
    el: h('div', {}, field.el, note),
    stop: () => {
      field.stop();
      worker?.terminate();
      worker = null;
    },
  };
}
