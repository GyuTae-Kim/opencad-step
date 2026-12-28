/**
 * 용접 표(603차 — 뷰어 조각 viewerkit.ts에 든다): 제품 탭의 묶음. 누른 때 보이던 부품에서 용접할 수 있는 이음을 검사 워커(weld.ts)가 찾고, 같은 이음끼리 묶은 줄(weldtable.ts)을 보인다.
 * 앱은 「여기가 용접일 수 있음」까지만 말한다: 용접할지, 어느 쪽을, 다리 길이와 끊는 길이를 사람이 줄마다 또는 한꺼번에 정하고, 앱은 그대로 길이와 부피를 더한다. PDF · 엑셀 · CSV는 저장할 때 받는 조각(weldpaper.ts)
 *
 * - 줄을 누르면 두 부품만 보이고 그 이음을 굵은 선으로 그린다. 켠 이음은 3D에 번호와 선이 남는다. 부품을 숨기거나 분해하면 그 이음의 것도 거둔다
 * - 앞 판의 파일을 고르면 이음마다 달라진 것을 적고, 달라진 이음만 볼 수 있다(604차 — weldwas.ts)
 * - 정한 것은 이 브라우저에 남아(weldkeep.ts), 고친 파일을 열어 다시 찾으면 이름이 같은 부품의 이음에 이어진다
 */
import type { Viewer3d } from 'opencad-viewer3d';
import type { Annotation3d } from 'opencad-viewer3d/annotate';
import { type Fmt, fieldNum, sceneMm } from './display';
import { meshById, spread, type StepDoc } from './doc';
import { h } from './dom';
import { findGroup, hintLine, type Host, limitField, placeRow } from './findgroup';
import { sideNodes, sideText } from './fitsview';
import { type FitSide, sidesOf } from './fittable';
import { fmtCount } from './format';
import type { Hi } from './hipaint';
import { growList } from './panelview';
import type { TorchPane } from './torchview';
import { cameraLooking } from './viewhelp';
import type { WeldJoint, WeldResult } from './weld';
import { keepWelds, keptWelds } from './weldkeep';
import { carryWelds, keptWeld, type KeptWeld, KIND, placeNo, weldAsk, weldCost, weldOf, type WeldPick, type WeldRates, weldRows, type WeldRow, weldSums, type WeldSums, type WeldWhere, WHERE, wheres, WHY } from './weldtable';

export interface WeldTable {
  rows: WeldRow[];
  /** 자리 번호 → 그물 */
  ids: string[];
  shown: number;
  unread: number;
  /** 서로 파고들어 이음을 세지 못한 짝, 선이나 점으로만 스치는 짝, 보지 않은 볼트 · 너트 · 와셔 */
  bare: [string, string][];
  graze: number;
  fasteners: number;
  /** 앞에 정한 것을 이은 줄의 수와, 짝을 찾지 못한 것의 수. 이은 것이 없으면 null */
  carried: { joined: number; lost: number; rates: WeldRates } | null;
  /** 그물마다 부품표의 번호와 이름(611차 — 토치를 막는 부품을 말할 때) */
  who: ReadonlyMap<string, FitSide>;
}
export interface WeldMore {
  rates: WeldRates;
  /** 한꺼번에 정하는 칸들에 넣은 것 */
  base: Omit<WeldPick, 'on'>;
  open: WeldRow | null;
  tags: boolean;
  at: Map<WeldRow, number>;
  /** 앞 판과 견준 것, 달라진 이음만 볼지, 앞 판의 칸을 열어 두었는지(604차) */
  was: WeldWas | null;
  only: boolean;
  asked?: boolean;
  /** 용접 토치의 칸(611차 — torchview.ts)과, 그것을 끼울 데 */
  torch: TorchPane | null;
  place: HTMLElement;
}
/** 앞 판과 견준 것(604차 — weldwas.ts): 줄마다 자리들의 짝이던 앞 판의 줄(없던 이음은 null)과 그 수. gone은 앞 판에만 있는 이음, k는 앞 판의 길이를 지금 문서의 단위로 */
export interface WeldWas {
  name: string;
  k: number;
  of: Map<WeldRow, { old: WeldRow | null; n: number }[]>;
  gone: { row: WeldRow; n: number }[];
}
/** 3D에 단 것과 합(doc.ts StepDoc.weld) */
export interface WeldMarks {
  readonly tagged: boolean;
  marks(v: Viewer3d): Annotation3d[];
  /** 용접하기로 정한 이음(켜고 다리 길이를 넣은 줄)의 두 부품들: 빼는 차례가 떼지 않는 것으로 본다(616차) */
  pairs(): [string, string][];
  /** 켠 이음의 합과 넣은 값(가공 견적이 읽는다) */
  total(): { sums: WeldSums; money: number | null };
}

/** 1 mm가 장면 단위로 얼마인지(단위를 모르면 1) */
export const unitOf = (d: Pick<StepDoc, 'scene'>): number => 1 / (sceneMm(d.scene.units) || 1);
/** 표를 찾을 때 보이던 그물: 토치를 막는 것으로 본다(볼트와 면의 표가 없는 것까지) */
const around = new WeakMap<StepDoc, string[]>();
/** 닿은 것으로 볼 틈(mm). 문서를 바꿔도 이 창에서 기억한다 */
let gap = 0.1;
export const gapNow = (): number => gap;
/** 문서마다 정한 것(다시 찾아도 이어진다) */
const mine = new WeakMap<StepDoc, { rows: KeptWeld[]; rates: WeldRates }>();
const shown = { on: new WeakMap<StepDoc, number>(), off: new WeakMap<StepDoc, number>() };
const SEAMS = 'weld-seams';
const COLOR = [0.92, 0.4, 0.02, 1] as const;
const HERE = { color: [0, 0.54, 0.66, 1], width: 5, hidden: 0.6 } as const;

const deg = (rad: number, f: Fmt): string => f.num((rad * 180) / Math.PI, 1);
/** 이음의 꼴과 각: 「필릿 90°」, 「새들 60° ~ 120°」 */
export function kindBits({ joint: j, kind }: Pick<WeldRow, 'joint' | 'kind'>, f: Fmt): [ko: string, value?: string] {
  const [a, b] = j.angle;
  if (kind === 'lap' || kind === 'butt') return [KIND[kind]];
  return [KIND[kind], b - a > 0.002 ? `${deg(a, f)}° ~ ${deg(b, f)}°` : `${deg(a, f)}°`];
}
/** 쪽마다의 길이: 「100 / 90 mm」 */
export const sidesText = ({ joint: j }: Pick<WeldRow, 'joint'>, f: Fmt): string => `${j.sides.map((s) => f.lenNum(s.long)).join(' / ')}${f.unit ? ` ${f.unit}` : ''}`;
/** 살펴볼 것 */
export function weldNotes({ joint: j }: Pick<WeldRow, 'joint'>, f: Fmt): string[] {
  const twice = sharedLong(j);
  return [
    ...(j.line ? ['모서리 하나로만 닿음'] : []),
    ...(j.flare ? [`벌어진 데 ${f.len(j.flare)} 포함`] : []),
    ...(j.inner ? [`손이 닿지 않는 안쪽은 뺌: ${f.len(j.inner)}`] : []),
    ...(j.hid ? [`다른 부품에 덮인 데는 뺌: ${f.len(j.hid)}`] : []),
    ...(twice ? [`다른 이음과 겹친 데 ${f.len(twice)}`] : []),
    ...(f.lenNum(j.gap) === '0' ? [] : [`틈 ${f.len(j.gap)}`]),
  ];
}
/** 쪽들 가운데 다른 이음과 같은 금인 길이(604차) */
function sharedLong(j: WeldRow['joint']): number {
  let [n, side, end] = [0, NaN, 0];
  for (const s of (j.shared ?? []).filter((x) => x.side >= 0).sort((p, q) => p.side - q.side || p.from - q.from)) {
    if (s.side !== side) [side, end] = [s.side, 0];
    n += Math.max(0, s.to - Math.max(end, s.from));
    end = Math.max(end, s.to);
  }
  return n;
}
/** 글 조각: 옮길 글은 { ko }, 그대로 적는 값은 글 */
export type WasBit = (string | { ko: string })[];
/** 앞 판에서 달라진 것(604차). 견주지 않았으면 null, 그대로면 빈 것. 자리마다 짝이 다르면 그 수를 함께 */
export function wasBits(x: WeldRow, st: Pick<WeldMore, 'was'>, f: Fmt): WasBit[] | null {
  const list = st.was?.of.get(x);
  if (!list) return null;
  const { k } = st.was!;
  const turn = (ko: string, was: string, now: string): WasBit[] => (was === now ? [] : [[{ ko }, ` ${was} → ${now}`]]);
  const all = list.map(({ old, n }): { bits: WasBit[]; n: number } => {
    if (!old) return { bits: [[{ ko: '새 이음' }]], n };
    const [p, q] = [x.joint, old.joint];
    const longs = (l: readonly number[], by = 1): string => l.map((v) => f.lenNum(v * by)).join(' / ');
    // 앞 판에서 두 부품의 앞뒤가 바뀌어 있었으면 맞춘다
    const back = Math.abs(p.ta - q.ta * k) + Math.abs(p.tb - q.tb * k) > Math.abs(p.ta - q.tb * k) + Math.abs(p.tb - q.ta * k);
    const sides = turn('길이', longs(q.sides.map((s) => s.long), k), longs(p.sides.map((s) => s.long)));
    const angle = (y: WeldRow): string => kindBits(y, f)[1] ?? '';
    return { n, bits: [
      ...(x.kind === old.kind ? turn('각', angle(old), angle(x)) : [[{ ko: '종류' }, ' ', { ko: KIND[old.kind] }, ' → ', { ko: KIND[x.kind] }] as WasBit]),
      ...sides,
      ...(sides.length ? [] : turn('한 바퀴의 길이', f.lenNum(q.round * k), f.lenNum(p.round))),
      ...turn('두께', longs(back ? [q.tb, q.ta] : [q.ta, q.tb], k), longs([p.ta, p.tb])),
    ] };
  });
  if (all.every((q) => !q.bits.length)) return [];
  return all.length === 1 ? all[0]!.bits : all.map(({ bits, n }): WasBit => [...(bits.length ? bits.flatMap((b, i) => (i ? [' · ', ...b] : b)) : [{ ko: '그대로' }]), ` ×${fmtCount(n)}`]);
}
/** 견준 것의 셈 */
export const wasTally = (rows: readonly WeldRow[], st: Pick<WeldMore, 'was'>, was: WeldWas, f: Fmt): string => `앞 판에서 달라졌거나 새로 생긴 이음 ${fmtCount(rows.filter((x) => wasBits(x, st, f)?.length).length)}줄 · 앞 판에만 있는 이음 ${fmtCount(was.gone.reduce((n, x) => n + x.n, 0))}곳`;
/** 정한 것의 글: 「다리 6 mm · 양쪽 · 50 mm씩 100 mm마다(토막 4개)」 */
export function pickBits(x: WeldRow, f: Fmt): string[] {
  const { pick: p } = x;
  const w = weldOf(x);
  return [
    ...(p.leg === null ? [] : [`다리 ${f.len(p.leg)}`]),
    WHERE[wheres(x).includes(p.where) ? p.where : p.where === 'one' || x.joint.sides.length < 2 ? 'one' : 'all'],
    ...(w.beads ? [`${f.len(p.bead!)}씩 ${f.len(p.pitch!)}마다(토막 ${fmtCount(w.beads)}개)`] : []),
    `용접 길이 ${f.len(w.weld)}`,
  ];
}
export function weldTitle(x: WeldRow, i: number, f: Fmt): string {
  const [a, b] = [x.a, x.b].map((s) => `${sideText(s)}${s.body ? `-${s.body}` : ''}`) as [string, string];
  return `이음 ${placeNo(x, i)} · ${a} ↔ ${b} · ${f.lenNum(x.joint.sides[0]!.long)}`;
}
/** 용접하는 시간의 글: 한 시간까지는 분으로 */
const timeText = (minutes: number, f: Fmt): string => (minutes < 60 ? `용접 시간 ${f.num(minutes, minutes < 10 ? 1 : 0)}분` : `용접 시간 ${fmtCount(Math.floor(Math.round(minutes) / 60))}시간 ${fmtCount(Math.round(minutes) % 60)}분`);
/** 켠 것의 합을 말하는 조각들 */
export function sumBits(s: WeldSums, rates: WeldRates, mm: number, f: Fmt): string[] {
  const { minutes, money } = weldCost(s, rates, mm);
  return [
    `켠 이음 ${fmtCount(s.places)}곳`,
    `이음 길이 ${f.len(s.seam)}`,
    `용접 길이 ${f.len(s.weld)}`,
    ...(s.volume ? [`용착 부피 ${f.vol(s.volume)}`] : []),
    ...(minutes === null ? [] : [timeText(minutes, f)]),
    ...(money === null ? [] : [`금액 ${f.num(money, 2)}`]),
  ];
}
/** 부피에 들지 않은 것 */
export const sumNotes = (s: WeldSums, f: Fmt): string[] => [...(s.twice ? [`두 이음이 함께 가진 금은 합에서 한 번만 셌습니다: ${f.len(s.twice)}`] : []), ...(s.butt ? [`맞대기 ${fmtCount(s.butt)}곳은 홈의 꼴을 몰라 용착 부피에 넣지 않았습니다.`] : []), ...(s.noLeg ? [`다리 길이를 넣지 않은 ${fmtCount(s.noLeg)}곳은 용착 부피에 넣지 않았습니다.`] : [])];
/** 파일이 적은 용접 기호(표현 PMI의 이름으로) */
export const weldSymbols = (d: Pick<StepDoc, 'pmi'>): string[] => (d.pmi?.presentations ?? []).map((x) => x.name).filter((n) => /weld|용접|schwei(ß|ss)|溶接|焊接|焊缝|soudure/i.test(n));

/** 켠 이음의 번호와 선. 보이는 두 부품의 것만 그리고, 분해해 벌린 동안에는 거둔다 */
class Marks implements WeldMarks {
  private key = '';
  constructor(private readonly d: StepDoc, private readonly host: Host, private readonly t: WeldTable, private readonly st: WeldMore) {}
  get tagged(): boolean {
    return this.st.tags && this.t.rows.some((x) => x.pick.on);
  }
  private live(): { x: WeldRow; j: WeldJoint; i: number }[] {
    if (spread(this.d)) return [];
    const on = (k: number): boolean => this.host.isVisible(this.t.ids[k]!);
    return this.t.rows.flatMap((x) => (x.pick.on ? x.places.flatMap((j, i) => (on(j.a) && on(j.b) ? [{ x, j, i }] : [])) : []));
  }
  marks(v: Viewer3d): Annotation3d[] {
    const live = this.st.tags ? this.live() : [];
    this.lines(v, live);
    return live.flatMap(({ x, j, i }): Annotation3d[] => (v.project(j.at)?.onScreen ? [{ kind: 'point', a: j.at, label: placeNo(x, i) }] : []));
  }
  /** 이음의 선: 부품의 모서리와 같은 자리라 그물 하나의 윤곽선으로 얹는다. 보이는 것이 달라졌을 때만 새로 */
  private lines(v: Viewer3d, live: ReturnType<Marks['live']>): void {
    const key = live.map(({ x, i }) => placeNo(x, i)).join();
    if (key === this.key) return;
    this.key = key;
    if (!live.length) return void v.removeMesh?.(SEAMS);
    const o = live[0]!.j.at;
    const segs = live.flatMap(({ j }) => j.sides.map((s) => ({ s: s.segs, by: j.at.map((c, k) => c - o[k]!) })));
    const edges = new Float32Array(segs.reduce((n, q) => n + q.s.length, 0));
    let at = 0;
    for (const { s, by } of segs) for (let k = 0; k < s.length; k++) edges[at++] = s[k]! + by[k % 3]!;
    v.setMesh?.({ id: SEAMS, positions: new Float32Array(), edges, origin: [...o], color: [...COLOR], triangleEdges: false, fit: false });
    v.setItemLooks?.([[SEAMS, { edgeColor: [...COLOR], pickable: false }]]);
  }
  drop(): void {
    if (this.key) this.host.viewer?.removeMesh?.(SEAMS);
    this.key = '';
  }
  pairs(): [string, string][] {
    return this.t.rows.flatMap((x) => (x.pick.on && x.pick.leg !== null ? x.places.map((j): [string, string] => [this.t.ids[j.a]!, this.t.ids[j.b]!]) : []));
  }
  total(): ReturnType<WeldMarks['total']> {
    const sums = weldSums(this.t.rows);
    return { sums, money: weldCost(sums, this.st.rates, unitOf(this.d)).money };
  }
}

/** 그 이음으로 간다: 두 부품만 보이고, 두 벽 사이에서 들여다보며, 이음을 굵은 선으로 */
function go(d: StepDoc, host: Host, t: WeldTable, x: WeldRow, i: number): void {
  const j = x.places[i]!;
  const v = host.viewer;
  host.showFaces(new Map([[t.ids[j.a]!, j.faces[0]], [t.ids[j.b]!, j.faces[1]]]), weldTitle(x, i, host.fmt));
  if (host.isolated) host.unisolate?.();
  host.isolateSelection?.('hide');
  const lines = [...j.sides.map((s) => s.segs), ...(x.pick.where === 'round' ? [j.ends] : [])];
  const segs = new Float32Array(lines.reduce((n, l) => n + l.length, 0));
  lines.reduce((n, l) => (segs.set(l, n), n + l.length), 0);
  (host as { paint?: (h: Hi) => void }).paint?.({ old: { segs, origin: [...j.at], ...HERE } });
  if (!v || spread(d)) return;
  const [lo, hi] = [0, 1].map((s) => [0, 1, 2].map((k) => j.at[k]! + segs.reduce((m, c, q) => (q % 3 === k ? (s ? Math.max(m, c) : Math.min(m, c)) : m), 0))) as [number[], number[]];
  const by = 0.15 * Math.hypot(...lo.map((c, k) => hi[k]! - c)) + 3 * Math.min(j.ta, j.tb);
  void v.flyTo(cameraLooking(v.getCamera(), j.out, { min: lo.map((c) => c - by) as [number, number, number], max: hi.map((c) => c + by) as [number, number, number] }, v.canvas.clientWidth / Math.max(1, v.canvas.clientHeight)));
}

/** 앞 판을 읽거나 그 이음을 찾던 것을 그만둔다(한 번에 하나) */
let quit: (() => void) | null = null;

export const weldView = findGroup<WeldTable, WeldMore, WeldResult>({
  title: '용접 표',
  about: '보이는 부품에서 맞닿아 용접할 수 있는 가장자리를 찾아, 종류와 길이를 번호를 붙여 표로 보입니다. 무엇을 용접할지와 다리 길이는 직접 정합니다',
  finding: '맞닿은 가장자리를 찾는 중…',
  failed: '이음을 찾지 못했습니다:',
  missing: '용접 표 기능을 받지 못했습니다. 새로 고친 뒤 다시 누르십시오.',
  waiting: '부피를 구하는 중입니다 — 끝나면 용접 표를 보입니다.',
  worker: 'opencad-step-welds',
  answer: 'welds',
  ask: (d, visible) => {
    around.set(d, d.scene.meshes.flatMap((m) => (visible(m.id) ? [m.id] : [])));
    return weldAsk(d, visible, gap);
  },
  table: (d, result, { ids, skipped }, parts) => {
    const mm = unitOf(d);
    const who = sidesOf(parts);
    const rows = weldRows(result, ids, who, (id) => meshById(d.scene, id)?.name ?? id, mm, { where: 'one', leg: null, bead: null, pitch: null });
    const had = mine.get(d) ?? keptWelds(d.name, new Set(rows.map((x) => keptWeld(x, mm)).map((k) => `${k.a} ${k.b}`)));
    const carried = had?.rows.length ? carryWelds(rows, had.rows, mm) : null;
    return { rows, ids, shown: ids.length + skipped, unread: skipped + result.unread, bare: result.bare.map(([a, b]) => [ids[a]!, ids[b]!]), graze: result.graze, fasteners: result.fasteners, who, carried: carried?.joined ? { ...carried, rates: had!.rates } : null };
  },
  more: (was) => ({ rates: was?.rates ?? { metre: null, speed: null }, base: was?.base ?? { where: 'one', leg: null, bead: null, pitch: null }, open: null, tags: was?.tags ?? true, at: new Map(), was: null, only: false, torch: null, place: h('div') }),
  reset: (d) => Object.values(shown).forEach((m) => m.delete(d)),
  gone: (d, host) => {
    quit?.();
    if (d.torch) {
      (d.torch as unknown as Pick<TorchPane, 'drop'>).drop();
      d.torch = undefined;
    }
    if (!d.weld) return;
    (d.weld as Marks).drop();
    d.weld = undefined;
    host?.drawMarks();
  },
  body: (d, host, { more }, t, fresh, open, again) => {
    const f = host.fmt;
    const kids: HTMLElement[] = [];
    const tools: [string, () => void][] = [];
    if (!d.weld) {
      // 남겨 둔 값이 있으면 함께 잇는다
      if (t.carried && more.rates.metre === null && more.rates.speed === null) more.rates = { ...t.carried.rates };
      d.weld = new Marks(d, host, t, more);
      host.drawMarks();
    }
    const count = (off: boolean): number => t.rows.reduce((n, x) => n + (!!x.why === off ? x.places.length : 0), 0);
    const say = !t.rows.length ? '맞닿은 가장자리를 찾지 못했습니다.' : count(true) ? `용접일 수 있는 이음 ${fmtCount(count(false))}곳 · 볼트나 끼움으로 보여 끈 것 ${fmtCount(count(true))}곳` : `용접일 수 있는 이음 ${fmtCount(count(false))}곳`;
    kids.push(hintLine(say), hintLine(`누른 때 보이던 바디 ${fmtCount(t.shown)}개에서 찾았습니다.`));
    if (fresh) host.say?.(say);
    const signs = weldSymbols(d);
    if (signs.length) kids.push(hintLine(h('span', {}, `파일에 적힌 용접 기호 ${fmtCount(signs.length)}개: PMI 탭에서 켜 보십시오. 어느 이음의 것인지는 앱이 정하지 않습니다.`)));
    if (t.carried) kids.push(hintLine(h('span', {}, `앞에 정한 것을 ${fmtCount(t.carried.joined)}줄에 이었습니다.`), ...(t.carried.lost ? [' ', h('span', {}, `이을 이음을 찾지 못한 것 ${fmtCount(t.carried.lost)}줄.`)] : [])));
    const { nodes, redraw } = body(d, host, more, t, again);
    if (t.rows.length) {
      const at = h('div', {});
      kids.push(at);
      /** 앞 판의 칸을 편다. 조각은 처음 누를 때 받는다 */
      const past = (): void => {
        const retry = host.fail?.('견주기 기능을 받지 못했습니다.', past);
        void import('./weldwas').catch(retry).then((m) => {
          if (!m || !open()) return;
          more.asked = true;
          quit?.();
          const x = m.weldWas(host, d, t, more, redraw);
          quit = x.stop;
          at.replaceChildren(x.el);
        });
      };
      // 제품 탭을 다시 그려도 열어 둔 칸은 그대로 연다
      if (more.asked) past();
      tools.push(['앞 판과 견주기…', past]);
    }
    kids.push(...nodes);
    more.place = h('div', {}, more.torch?.follow(host).el);
    kids.push(more.place);
    if (t.bare.length) kids.push(hintLine(`서로 파고들어 이음을 세지 못한 부품 ${fmtCount(t.bare.length)}쌍: 간섭 검사로 보십시오.`));
    if (t.graze) kids.push(hintLine(`선이나 점으로만 스치는 부품 ${fmtCount(t.graze)}쌍은 넣지 않았습니다.`));
    if (t.fasteners) kids.push(hintLine(`볼트 · 너트 · 와셔 ${fmtCount(t.fasteners)}개는 보지 않았습니다.`));
    if (t.unread) kids.push(hintLine(`닫힌 입체가 아니거나 삼각형 면뿐인 바디 ${fmtCount(t.unread)}개는 보지 못했습니다.`));
    if (t.rows.length) {
      kids.push(hintLine('앱은 두 부품이 맞닿은 가장자리를 말할 뿐, 정말 용접인지와 튼튼한지는 말하지 않습니다. 용착 부피는 다리 길이의 제곱의 반에 용접 길이를 곱한 값입니다.'));
      const save = (what: 'csv' | 'xlsx' | 'pdf') => (): void => {
        const retry = host.fail?.('용접 표 저장 기능을 받지 못했습니다.', save(what));
        void import('./weldpaper')
          .catch(retry)
          .then(async (m) => {
            if (m && open()) await host.saveDxf?.(await m.weldFile(what, d, t, more, f, host.viewer));
          });
      };
      const reach = (): void => {
        const see = (): void => {
          const box = more.place.closest('.panel-body');
          if (box) box.scrollTop += more.place.getBoundingClientRect().top - box.getBoundingClientRect().top;
        };
        if (more.torch) return see();
        const retry = host.fail?.('용접 토치 기능을 받지 못했습니다.', reach);
        void import('./torchview')
          .catch(retry)
          .then((m) => {
            if (!m || !open() || more.torch) return;
            const pane = new m.TorchPane(d, host, t, around.get(d) ?? t.ids, sceneMm(d.scene.units) || 1);
            more.torch = pane;
            d.torch = pane;
            more.place.append(pane.el);
            see();
          });
      };
      tools.unshift(['토치가 들어가는지 보기', reach]);
      tools.push(['용접 표 PDF로 저장', save('pdf')], ['용접 표 엑셀로 저장', save('xlsx')], ['용접 표 CSV로 저장', save('csv')]);
    }
    return { kids, tools };
  },
});

function body(d: StepDoc, host: Host, st: WeldMore, t: WeldTable, again: () => void): { nodes: HTMLElement[]; redraw: () => void } {
  const f = host.fmt;
  const mm = unitOf(d);
  const span = (s: string): HTMLElement => h('span', {}, s);
  const unit = f.unit ? ` (${f.unit})` : '';
  const list = h('div', {});
  const past = h('div', {});
  const total = h('div', { class: 'weld-total', role: 'status' });
  const wrong = h('p', { class: 'dlg-error', role: 'alert', hidden: true });
  const check = (label: string, on: boolean, set: (v: boolean) => void): HTMLElement => {
    const box = h('input', { type: 'checkbox' });
    box.checked = on;
    box.addEventListener('change', () => set(box.checked));
    return h('label', { class: 'check' }, box, span(label));
  };
  /** 정한 것을 남기고 합과 3D를 새로 */
  const keep = (): void => {
    const kept = { rows: t.rows.map((x) => keptWeld(x, mm)), rates: st.rates };
    mine.set(d, kept);
    keepWelds({ file: d.name, ...kept });
    sum();
    st.torch?.picked();
    host.drawMarks();
  };
  const sum = (): void => {
    const s = weldSums(t.rows);
    total.replaceChildren(h('p', { class: 'quote-sum' }, ...sumBits(s, st.rates, mm, f).flatMap((x, i) => [...(i ? [' · '] : []), span(x)])), ...sumNotes(s, f).map((x) => hintLine(x)));
  };
  /** 쪽 · 다리 길이 · 토막의 칸들. some은 고를 수 있는 쪽, set은 바꾼 뒤에 부른다 */
  const pickers = (p: Omit<WeldPick, 'on'>, some: readonly WeldWhere[], label: string, set: (key: keyof Omit<WeldPick, 'on'>) => void): HTMLElement => {
    const select = h('select', { class: 'dlg-select' }, ...some.map((w) => h('option', { value: w }, WHERE[w]))) as HTMLSelectElement;
    select.value = some.includes(p.where) ? p.where : some[some.length > 1 && p.where !== 'one' ? 1 : 0]!;
    select.addEventListener('change', () => {
      p.where = select.value as WeldWhere;
      set('where');
    });
    const len = (text: string, key: 'leg' | 'bead' | 'pitch'): HTMLElement =>
      limitField(text, unit, p[key] === null ? '' : fieldNum(p[key]! * f.factor, Math.max(6, f.places)), wrong, (n) => {
        if (n !== null && !(n > 0)) return '길이는 0보다 큰 수입니다. 비우면 셈에 넣지 않습니다.';
        p[key] = n === null ? null : n / f.factor;
        set(key);
        return p.bead !== null && p.pitch !== null && p.pitch <= p.bead ? '토막의 간격은 토막의 길이보다 커야 합니다. 그때까지는 끊지 않은 것으로 셈합니다.' : null;
      });
    return h('div', { class: 'fit-limits weld-four', role: 'group', 'aria-label': label }, len('다리 길이', 'leg'), h('label', { class: 'fit-field' }, span('용접할 쪽'), select), len('토막 길이', 'bead'), len('토막 간격', 'pitch'));
  };
  /** 아직 아무것도 정하지 않은 줄을 켜면 한꺼번에 정한 것을 따른다 */
  const lit = (x: WeldRow, on: boolean): void => {
    const p = x.pick;
    if (on && !p.on && p.leg === null && p.bead === null && p.pitch === null) Object.assign(p, st.base);
    p.on = on;
  };
  const item = (x: WeldRow): HTMLElement => {
    const many = x.places.length;
    const [kind, angle] = kindBits(x, f);
    const row = placeRow(d, {
      at: st.at, key: x, many, label: weldTitle(x, 0, f), off: false,
      title: many > 1 ? '누르면 두 부품만 보이고 그 이음으로 갑니다. 다시 누르면 다음 자리로 갑니다.' : '누르면 두 부품만 보이고 그 이음으로 갑니다.',
      nodes: [h('span', { class: 'insp-no num' }, String(x.no)), ' ', ...sideNodes(x.a), ' ↔ ', ...sideNodes(x.b)],
      under: [h('span', {}, span(kind), ...(angle ? [` ${angle}`] : [])), span(`길이 ${sidesText(x, f)}`), span(`두께 ${f.lenNum(x.joint.ta)} / ${f.len(x.joint.tb)}`), ...weldNotes(x, f).map(span), ...(x.why ? [span(WHY[x.why])] : [])],
      go: (i) => {
        st.open = x;
        go(d, host, t, x, i);
        host.drawMarks();
        if (list.isConnected) fill();
      },
    });
    const box = check('용접함', x.pick.on, (v) => {
      lit(x, v);
      keep();
      fill();
    });
    box.querySelector('input')!.setAttribute('aria-label', `이음 ${x.no}: 용접함`);
    row.append(h('div', { class: 'weld-set' }, box, ...(x.pick.on ? [h('span', { class: 'hint num' }, ...pickBits(x, f).flatMap((s, i) => [...(i ? [' · '] : []), span(s)]))] : [])));
    const was = wasBits(x, st, f);
    if (was) row.append(h('div', { class: 'vol-line bend-was' }, ...(was.length ? [span('앞 판에서:'), ' ', ...was.flatMap((bit, i) => [i ? ' · ' : '', h('span', {}, ...bit.map((q) => (typeof q === 'string' ? q : span(q.ko))))])] : [span('앞 판과 같은 이음입니다.')])));
    if (st.open === x && x.pick.on) row.append(pickers(x.pick, wheres(x), `이음 ${x.no}`, () => { keep(); fill(); }));
    row.classList.add('weld-line');
    if (!x.pick.on) row.classList.add('weld-off');
    return row;
  };
  function fill(): void {
    // 칸을 고치고 나온 초점은 같은 줄의 같은 칸으로
    const held = list.contains(document.activeElement) ? [...list.querySelectorAll('input, select, button')].indexOf(document.activeElement as HTMLElement) : -1;
    const turned = (x: WeldRow): boolean => !!wasBits(x, st, f)?.length;
    const { was } = st;
    past.replaceChildren(
      ...(was
        ? [
            check('달라진 이음만 보기', st.only, (v) => {
              st.only = v;
              fill();
            }),
            hintLine(wasTally(t.rows, st, was, f)),
            ...(was.gone.length ? [hintLine(span('앞 판에만 있는 이음:'), ' ', ...was.gone.flatMap(({ row, n }, i) => [i ? ' · ' : '', h('span', {}, ...sideNodes(row.a), ' ↔ ', ...sideNodes(row.b), ' ', span(KIND[row.kind]), ` ${f.lenNum(row.joint.sides[0]!.long * was.k)} ×${fmtCount(n)}`)]))] : []),
          ]
        : []),
    );
    list.replaceChildren(
      ...(['on', 'off'] as const).flatMap((kind) => {
        const some = t.rows.filter((x) => !x.why === (kind === 'on') && (!was || !st.only || turned(x)));
        if (!some.length) return [];
        const title = kind === 'on' ? '용접일 수 있는 이음' : '볼트나 끼움으로 보이는 짝';
        return [h('h3', { class: 'fit-kind' }, title), ...growList(d, shown[kind], 200, some, h('div', { role: 'list', 'aria-label': title }), item, (n) => `그 밖 ${fmtCount(some.length - n)}줄은 목록에 넣지 않았습니다.`)];
      }),
    );
    if (held >= 0) [...list.querySelectorAll<HTMLElement>('input, select, button')][held]?.focus({ preventScroll: true });
  }
  const turn = (label: string, on: boolean): HTMLElement => {
    const b = h('button', { type: 'button', class: 'btn small' }, label);
    b.addEventListener('click', () => {
      // 볼트와 끼움은 하나씩 켠다
      for (const x of t.rows) if (!on || !x.why) lit(x, on);
      keep();
      fill();
    });
    return b;
  };
  const rate = (label: string, tail: string, key: keyof WeldRates): HTMLElement =>
    limitField(label, tail, st.rates[key] === null ? '' : fieldNum(st.rates[key]!, 6), wrong, (n) => {
      if (n !== null && !(key === 'metre' ? n >= 0 : n > 0)) return '값은 0이거나 그보다 큰 수, 빠르기는 0보다 큰 수입니다. 비우면 셈하지 않습니다.';
      st.rates = { ...st.rates, [key]: n };
      keep();
      return null;
    });
  const near = limitField('맞닿은 것으로 볼 틈', unit, fieldNum(gap * mm * f.factor, 6), wrong, (n) => {
    if (n === null || !(n >= 0)) return '틈은 0이거나 그보다 큰 수입니다.';
    gap = n / f.factor / mm;
    again();
    return null;
  });
  if (!t.rows.length) return { nodes: [h('div', { class: 'fit-limits' }, near), wrong], redraw: () => {} };
  fill();
  sum();
  const nodes = [
    h('h3', { class: 'fit-kind' }, '켠 이음 모두에'),
    pickers(st.base, ['one', 'all', 'round'], '켠 이음 모두에', (key) => {
      for (const x of t.rows) if (x.pick.on) (x.pick[key] as WeldPick[typeof key]) = st.base[key];
      keep();
      fill();
    }),
    h('div', { class: 'fit-limits', role: 'group', 'aria-label': '값과 빠르기' }, rate('1 m의 값', '', 'metre'), rate('1분에 용접하는 길이', ' (mm)', 'speed'), near),
    wrong,
    total,
    h('div', { class: 'tree-tools' }, turn('모두 켜기', true), turn('모두 끄기', false)),
    check('3D에 이음의 번호와 선 보이기', st.tags, (v) => {
      st.tags = v;
      host.drawMarks();
    }),
    past,
    list,
  ];
  return { nodes, redraw: fill };
}
