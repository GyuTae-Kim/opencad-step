/**
 * 앞 판과 달라진 부품(595차 — 부품 도면과 가공 견적이 함께 쓰는 조각. DOM 없음): 견주기 워커(revisejob.ts)가 낸 부품 짝을 부품표의 종류끼리의 짝으로 모아, 종류마다 무엇이 바뀌었는지를 말한다.
 *
 * - 번호는 판마다 밀리므로 보지 않는다. 짝은 놓인 부품의 짝(모양 · 자리 · 이름 — compareparts.ts)이 가장 많은 앞 판의 종류이고, 앞 판의 한 종류는 지금의 한 종류하고만 짝짓는다. 둘로 갈라졌으면 나머지는 갈라진 것으로 적는다
 * - 도면을 다시 내야 하는 것: 새 부품 · 모양이 바뀐 것 · 견줄 수 없는 것 · 재질이나 이름, 치수 · 공차(PMI)가 바뀐 것. 개수나 자리만 바뀐 것과 면의 나눔 · 번호만 달라진 것은 아니다
 */
import { type KindRow, kindRows } from './bom';
import type { FaceBit } from './compareview';
import { faceBits } from './compareview';
import type { DetailLine } from './comparejob';
import type { Fmt } from './display';
import { createDoc } from './docmake';
import type { StepDoc } from './doc';
import { fmtCount } from './format';
import { massText } from './physics';
import type { FaceSurfacePayload } from '../facesurf';
import { errorText, failReason, friendlyError } from './protocol';
import type { ChangeLine, Link, ReviseRequest, ReviseResponse, Revised } from './revisejob';
import { isolateText } from './ftext';

/** new 새 부품 · shape 모양이 바뀜 · unknown 모양을 견줄 수 없음 · facts 재질 · 이름 · 치수 공차가 바뀜 · count 개수나 자리 · 색 · 속성만 · same 그대로 */
export type KindState = 'new' | 'shape' | 'unknown' | 'facts' | 'count' | 'same';
export interface KindWas {
  state: KindState;
  /** 앞 판의 종류 */
  was: KindRow | null;
  /** 앞 판의 한 종류에서 갈라져 개수를 견줄 수 없는 것 */
  split?: true;
  /** 모양이 바뀐 짝들(도면에 앞 판을 함께 그릴 것 — 놓인 자리마다) */
  links?: Link[];
  /** 자리가 바뀐 것의 수 */
  moved: number;
  /** 파일이 적은 치수 · 공차 · 데이텀이 달라진 건수와, 색 · 그 밖의 속성의 건수 */
  marks: number;
  props: number;
}
export interface Revision {
  /** 앞 판의 파일 이름 */
  name: string;
  doc: StepDoc;
  surfaces: FaceSurfacePayload | null;
  /** 지금 종류의 번호마다 */
  kinds: ReadonlyMap<number, KindWas>;
  /** 앞 판에만 있는 종류와, 그 자리에 놓인 지금 종류의 번호(있으면) */
  gone: { row: KindRow; by?: number }[];
  /** 한쪽 파일을 다 읽지 못했다 */
  partial: boolean;
  /** 부품 짝(고른 밀도가 바뀌면 이것에서 다시 셈한다) */
  links: readonly Link[];
}
/** 도면을 다시 내야 하는 것 */
export const redrawn = (x: KindWas | undefined): boolean => !!x && x.state !== 'count' && x.state !== 'same';

const PMI = new Set(['dimension', 'tolerance', 'datum', 'drawn']);
const close = (a: number, b: number): boolean => Math.abs(a - b) <= 1e-4 * Math.max(Math.abs(a), Math.abs(b));

export function matchKinds(rows: readonly KindRow[], olds: readonly KindRow[], links: readonly Link[]): Pick<Revision, 'kinds' | 'gone'> {
  const [now, old] = [rows, olds].map((l) => new Map(l.flatMap((r) => r.places.flatMap((p) => p.ids.map((id) => [id, r] as const))))) as [Map<string, KindRow>, Map<string, KindRow>];
  interface Tie {
    now: KindRow;
    old: KindRow;
    links: Link[];
    same: number;
  }
  const ties = new Map<string, Tie>();
  for (const l of links) {
    const [b, a] = [l.now.flatMap((id) => now.get(id) ?? [])[0], l.old.flatMap((id) => old.get(id) ?? [])[0]];
    if (!a || !b) continue;
    const key = `${b.no} ${a.no}`;
    const t = ties.get(key) ?? ties.set(key, { now: b, old: a, links: [], same: 0 }).get(key)!;
    t.links.push(l);
    if (l.kind === 'same') t.same++;
  }
  const named = (t: Tie): number => Number(t.now.name === t.old.name) + Number(t.now.id === t.old.id);
  const order = [...ties.values()].sort((p, q) => Number(q.same > 0) - Number(p.same > 0) || named(q) - named(p) || q.links.length - p.links.length || p.now.no - q.now.no || p.old.no - q.old.no);
  const kinds = new Map<number, KindWas>();
  const used = new Set<number>();
  const say = ({ now: b, old: a, links: l }: Tie, split: boolean): void => {
    const off = l.find((x) => x.kind === 'changed') ?? l.find((x) => x.kind === 'unknown');
    // 같은 종류인데 놓인 자리마다 짝의 꼴이 다르면(앞 판의 두 모양이 하나로) 같은 것이 있는 한 그대로다
    const shape = off && !l.some((x) => x.kind === 'same') ? off.kind : null;
    const facts = b.material !== a.material || b.name !== a.name || b.id !== a.id || (b.rho !== null && a.rho !== null && !b.picked && !a.picked && !close(b.rho, a.rho));
    const spec = l[0]!.spec;
    const marks = spec.filter((x) => PMI.has(x.what)).length;
    const props = spec.filter((x) => !PMI.has(x.what) && !['material', 'density', 'number'].includes(x.what)).length;
    const moved = l.filter((x) => x.moved).length;
    const state: KindState = shape === 'changed' ? 'shape' : shape === 'unknown' ? 'unknown' : facts || marks ? 'facts' : split || moved || props || a.count !== b.count ? 'count' : 'same';
    kinds.set(b.no, { state, was: a, ...(split ? { split: true } : {}), ...(shape === 'changed' ? { links: l.filter((x) => x.kind === 'changed') } : {}), moved, marks, props });
  };
  for (const t of order) {
    if (kinds.has(t.now.no) || used.has(t.old.no)) continue;
    used.add(t.old.no);
    say(t, false);
  }
  for (const t of order) if (!kinds.has(t.now.no)) say(t, true);
  // 형상이 없는 부품은 이름과 제품 번호로
  for (const b of rows) {
    if (kinds.has(b.no)) continue;
    const a = b.places.length ? undefined : olds.find((x) => !used.has(x.no) && !x.places.length && x.name === b.name && x.id === b.id);
    if (a) used.add(a.no);
    if (a) say({ now: b, old: a, links: [{ old: [], now: [], kind: 'same', moved: false, spec: [], over: [], lines: [] }], same: 1 }, false);
    else kinds.set(b.no, { state: 'new', was: null, moved: 0, marks: 0, props: 0 });
  }
  const gone = olds.flatMap((row) => {
    if (used.has(row.no) || order.some((t) => t.old === row && kinds.get(t.now.no)?.was === row)) return [];
    const by = order.find((t) => t.old === row)?.now.no;
    return [{ row, ...(by ? { by } : {}) }];
  });
  return { kinds, gone };
}

/** 앞 판과 견준 답 → 도면과 견적이 쓰는 꼴 */
export function revisionOf(d: StepDoc, name: string, size: number, r: Revised): Revision {
  const doc = createDoc(name, size, r.old);
  doc.density = d.density;
  return { name, doc, surfaces: r.surfaces, ...matchKinds(kindRows(d), kindRows(doc), r.links), partial: !!r.partial, links: r.links };
}

/** 문서마다 읽어 둔 앞 판: 두 창이 함께 쓰고, 창을 닫았다 열어도 남는다 */
const revisions = new WeakMap<StepDoc, Revision>();
/** 이 문서의 앞 판. 그사이 재질이 없는 부품의 밀도를 바꿔 골랐으면 앞 판에도 그 밀도를 쓴다 */
export function revisionFor(d: StepDoc): Revision | null {
  const r = revisions.get(d);
  if (!r) return null;
  if (r.doc.density !== d.density) {
    r.doc.density = d.density;
    Object.assign(r, matchKinds(kindRows(d), kindRows(r.doc), r.links));
  }
  return r;
}
export function dropRevision(d: StepDoc): void {
  revisions.delete(d);
}

/** 읽지 못한 까닭의 글 조각들 */
export class Unread extends Error {
  constructor(readonly parts: string[]) {
    super(parts.join(' '));
  }
}
const GONE = '견주기 워커가 멈췄습니다(메모리가 모자랄 수 있습니다)';
let seq = 0;
/** 앞 판의 파일을 읽어 지금 문서와 견준다. 그만두면 null. 워커 파일을 받지 못하면 Event로 거절한다 */
export function readRevision(d: StepDoc, file: File, now: () => Promise<Blob>, tell: (fraction: number, stage: string) => void): { done: Promise<Revision | null>; cancel: () => void } {
  let worker: Worker | null = null;
  let stop = (): void => {};
  let off = false;
  const done = (async (): Promise<Revision | null> => {
    const data = await now();
    if (off) return null;
    const id = ++seq;
    const got = await new Promise<Revised | null>((resolve, reject) => {
      stop = () => resolve(null);
      const w = (worker = new Worker(new URL('../worker/compare.worker.ts', import.meta.url), { type: 'module', name: 'opencad-step-revise' }));
      const dead = (message?: string): void => reject(new Unread([failReason(message || GONE)]));
      w.onmessage = ({ data: m }: MessageEvent<ReviseResponse>) => {
        if (m.id && m.id !== id) return;
        if (m.type === 'progress') tell(m.fraction, m.stage);
        else if (m.type === 'revised') resolve(m.result);
        else if (!m.id || !m.side) dead(m.message);
        else reject(new Unread([`${isolateText(m.side === 'old' ? file.name : d.name)}: 파일을 열지 못했습니다.`, friendlyError(m.message), ...(m.detail ? [m.detail] : [])]));
      };
      w.onerror = (ev) => {
        ev.preventDefault();
        if ('message' in ev) dead(ev.message);
        else reject(ev);
      };
      w.onmessageerror = () => dead();
      w.postMessage({ id, type: 'revise', old: { name: file.name, data: file }, now: { name: d.name, data }, hidden: !!d.hiddenShown, placements: d.most } satisfies ReviseRequest);
    });
    if (!got) return null;
    const r = revisionOf(d, file.name, file.size, got);
    revisions.set(d, r);
    return r;
  })();
  return {
    done: done.catch((e: unknown) => { throw e instanceof Event || e instanceof Unread ? e : new Unread([failReason(errorText(e))]); }).finally(() => worker?.terminate()),
    cancel: () => {
      off = true;
      worker?.terminate();
      stop();
    },
  };
}

// ───────────────────────── 말 ─────────────────────────

/** 달라진 면 한 줄의 글 조각들(견주기 탭과 같은 말) */
export function lineBits(l: ChangeLine, f: Fmt, mm: number): FaceBit[] {
  if (l.what === 'shape') return [['모양 전체'], ['어느 면이 달라졌는지 가리지 못했습니다.']];
  if (l.what === 'body') return [['바디 하나'], ...(l.op === 'moved' ? faceBits({ ...plainLine(l), what: 'plane', op: undefined } as unknown as DetailLine, f, mm).slice(1) : [[l.op === 'new' ? '더해짐' : '빠짐'] as FaceBit])];
  return faceBits(plainLine(l), f, mm);
}
const plainLine = (l: ChangeLine): DetailLine => ({ ...l, faces: l.now.length || l.old.length, segs: [0, 0], box: [[0, 0, 0], [0, 0, 0]] }) as unknown as DetailLine;

/** 종류 하나에서 바뀐 것의 글 조각들(값은 옮기지 않는다). 형상의 줄은 lines로 따로 */
export function kindBits(row: KindRow, x: KindWas, f: Fmt): FaceBit[] {
  const { was: a } = x;
  if (!a) return [['새 부품입니다.']];
  const turn = (p: string, q: string): string => `${p || '—'} → ${q || '—'}`;
  const kg = (v: number): string => massText(v, (n, g) => f.num(n, g));
  return [
    ...(x.split ? [[`갈라지기 전 앞 판의 번호: ${fmtCount(a.no)}`] as FaceBit] : a.count !== row.count ? [['개수', `${fmtCount(a.count)} → ${fmtCount(row.count)}`] as FaceBit] : []),
    ...(a.name !== row.name ? [['이름', turn(isolateText(a.name), isolateText(row.name))] as FaceBit] : []),
    ...(a.id !== row.id && !(a.id === a.name && row.id === row.name) ? [['제품 번호', turn(isolateText(a.id), isolateText(row.id))] as FaceBit] : []),
    ...(a.material !== row.material ? [['재질', turn(isolateText(a.material), isolateText(row.material))] as FaceBit] : []),
    ...(a.kg !== null && row.kg !== null && !close(a.kg, row.kg) ? [['질량', kg(a.kg) === kg(row.kg) ? `${f.num(a.kg, 6)} → ${f.num(row.kg, 6)} kg` : `${kg(a.kg)} → ${kg(row.kg)}`] as FaceBit] : []),
    ...(x.links?.[0]!.mirror ? [['앞 판의 거울상입니다.'] as FaceBit] : x.state === 'shape' ? [['모양이 바뀌었습니다.'] as FaceBit] : x.state === 'unknown' ? [['모양을 견줄 수 없는 부품입니다.'] as FaceBit] : []),
    ...(x.marks ? [[`파일에 적힌 치수·공차 ${fmtCount(x.marks)}건이 다릅니다.`] as FaceBit] : []),
    ...(x.moved ? [[`자리가 바뀐 것 ${fmtCount(x.moved)}개`] as FaceBit] : []),
    ...(x.props ? [[`색·속성 ${fmtCount(x.props)}건이 다릅니다.`] as FaceBit] : []),
  ];
}
/** 갈래마다의 짧은 이름 */
export const STATES: Record<KindState | 'gone', string> = { new: '새 부품', shape: '모양 바뀜', unknown: '모양 모름', facts: '재질·이름·공차 바뀜', count: '개수·자리만', same: '그대로', gone: '빠짐' };
/** 갈래마다의 수를 말하는 조각들(0인 것은 뺀다) */
export function tallyWords(r: Pick<Revision, 'kinds' | 'gone'>): string[] {
  const n = (s: KindState): number => [...r.kinds.values()].filter((x) => x.state === s).length;
  const say: [number, (k: number) => string][] = [
    [n('shape'), (k) => `모양이 바뀐 부품 ${fmtCount(k)}종`],
    [n('new'), (k) => `새 부품 ${fmtCount(k)}종`],
    [n('facts'), (k) => `재질·이름·공차가 바뀐 부품 ${fmtCount(k)}종`],
    [n('unknown'), (k) => `모양을 견줄 수 없는 부품 ${fmtCount(k)}종`],
    [r.gone.length, (k) => `빠진 부품 ${fmtCount(k)}종`],
    [n('count'), (k) => `개수나 자리만 바뀐 부품 ${fmtCount(k)}종`],
    [n('same'), (k) => `그대로인 부품 ${fmtCount(k)}종`],
  ];
  return say.flatMap(([k, f]) => (k ? [f(k)] : []));
}
