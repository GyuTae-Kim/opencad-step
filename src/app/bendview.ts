/**
 * 벤딩 표(602차 — 뷰어 조각 viewerkit.ts에 든다): 제품 탭의 묶음. 누른 때 보이던 부품에서 굽힌 관 · 봉 · 각관을 검사 워커(tubes.ts)가 찾고, 같은 벤딩끼리 묶은 줄(bendtable.ts)을 보인다.
 * 줄을 누르면 그 관만 보이고 3D에 꺾인 점의 번호와 이은 선을 그리고, 줄 밑에 보냄 · 돌림 · 굽힘과 XYZ의 두 표를 편다. PDF · 엑셀 · CSV · DXF는 저장할 때 받는 조각(bendpaper.ts)이 만든다.
 *
 * - 늘어남과 스프링백은 재료와 기계마다 달라 사용자가 넣은 것만 쓴다. 척이 무는 길이도 넣은 때만 짧은 데를 말한다
 * - 자리가 여럿이면 다시 누를 때마다 다음 자리로 가고, 파일의 좌표로 적은 XYZ는 지금 보는 자리의 것이다
 */
import type { Viewer3d } from 'opencad-viewer3d';
import type { Annotation3d } from 'opencad-viewer3d/annotate';
import { alike, type BendPlan, type BendTurn, bendTurns, type BendUse, cutLength, level, planOf, radii, reversed, seated, shorts, type Tube, type V3 } from './bendtable';
import { type Fmt, fieldNum, sceneMm, screenLanguage } from './display';
import { meshById, type StepDoc } from './doc';
import { h } from './dom';
import { findGroup, goTo, hintLine, type Host, limitField, placeRow } from './findgroup';
import { sideNodes, sideText } from './fitsview';
import { fitAsk, type FitSide, sidesOf } from './fittable';
import { fmtCount } from './format';
import { uiTranslate } from './i18n';
import { growList } from './panelview';
import type { TubeFail, TubeRequest, TubeResult } from './tubes';

/** 놓인 관 하나: 장면의 좌표로 옮긴 것 */
export interface BendPlace {
  id: string;
  tube: Tube;
}
/** 같은 벤딩끼리(첫 자리의 읽는 쪽에 모두 맞췄다) */
export interface BendGroup {
  /** 이 벤딩을 하는 부품들(부품표의 번호가 작은 것부터) */
  sides: FitSide[];
  places: BendPlace[];
}
export interface BendTable {
  groups: BendGroup[];
  shown: number;
  unread: number;
  /** 관도 봉도 아닌 바디의 까닭과 수 */
  rest: [TubeFail, number][];
}
/** 앞 판과 견준 것(603차 — bendwas.ts): 줄마다 앞 판의 관과 자리 수, new는 새 부품, other는 앞 판에서는 관도 봉도 아니던 것 */
export interface BendWas {
  name: string;
  of: Map<BendGroup, { tube: Tube; count: number } | 'new' | 'other'>;
  /** 앞 판에만 있는 것 */
  gone: BendGroup[];
}
/** 사용자가 고른 것 */
export interface BendMore {
  use: BendUse;
  was: BendWas | null;
  /** 펼친 줄과, 뒤에서부터 읽는 줄 */
  open: BendGroup | null;
  back: Set<BendGroup>;
  /** XYZ를 첫 끝과 첫 굽힘에서 잰다(아니면 파일의 좌표) */
  own: boolean;
  tags: boolean;
  at: Map<BendGroup, number>;
  /** 앞 판의 칸을 열었다 */
  asked?: boolean;
}
/** 3D에 단 번호(doc.ts StepDoc.bend) */
export interface BendMarks {
  readonly tagged: boolean;
  marks(v: Viewer3d): Annotation3d[];
}

/** 1 mm가 장면 단위로 얼마인지(단위를 모르면 1) */
export const unitOf = (d: Pick<StepDoc, 'scene'>): number => 1 / (sceneMm(d.scene.units) || 1);
const shown = { bent: new WeakMap<StepDoc, number>(), straight: new WeakMap<StepDoc, number>() };
const WHY: Record<Exclude<TubeFail, 'mesh'>, string> = {
  none: '같은 굵기로 이어지는 벽이 없음',
  thick: '굵기가 한결같지 않음',
  joined: '끝에 붙은 것이 관의 다른 데에도 닿음',
  free: '자유 곡면이 섞임',
  ring: '끝이 없는 고리',
  plate: '판금 전개도로 펴는 판',
  bar: '굽힌 데가 없는 봉',
  short: '길이가 굵기의 두 배보다 짧음',
};

/** 단면의 크기: Ø25 × 2, 40 × 20 × 2 */
const sizeText = ({ section: s }: Tube, f: Fmt): string => `${s.kind === 'round' ? `Ø${f.lenNum(s.d)}` : `${f.lenNum(Math.max(s.w, s.h))} × ${f.lenNum(Math.min(s.w, s.h))}`}${s.wall === null ? '' : ` × ${f.lenNum(s.wall)}`}`;
/** 단면의 글: 관 Ø25 × 2, 각관 40 × 20 × 2 */
export const sectionText = (t: Tube, f: Fmt): string => `${t.section.kind === 'round' ? (t.section.wall === null ? '봉' : '관') : t.section.wall === null ? '각봉' : '각관'} ${sizeText(t, f)}`;
/** 각(도)을 소수 둘째 자리까지 */
export const degText = (rad: number, f: Fmt): string => f.num((rad * 180) / Math.PI, 2);
/** 살펴볼 것: 짧은 곧은 데 · 여럿인 반지름 · 한 평면이 아닌 끝 */
export function bendNotes(t: Tube, use: BendUse, f: Fmt, near: number): { text: string; bad: boolean }[] {
  const short = shorts(t, use.grip);
  const all = radii(t, near);
  return [
    ...(short.length ? [{ text: `척이 무는 길이보다 짧은 곧은 데 ${fmtCount(short.length)}곳`, bad: true }] : []),
    ...(all.length > 1 ? [{ text: `굽힘 반지름이 여럿: ${all.map((r) => f.lenNum(r)).join(', ')}`, bad: false }] : []),
    ...(t.ends.some((e) => e.tilt) ? [{ text: `비스듬히 자른 끝: ${t.ends.map((e) => `${degText(e.tilt, f)}°`).join(' · ')}`, bad: false }] : []),
    ...(t.ends.some((e) => e.shaped) ? [{ text: '한 평면으로 자르지 않은 끝이 있어 가장 먼 데까지 쟀습니다', bad: false }] : []),
    ...t.ends.flatMap(({ fit }, i) => (fit ? [{ text: `${i ? '뒤' : '첫'} 끝에 붙은 것 Ø${f.lenNum(fit.wide)} × ${f.lenNum(fit.long)} 앞까지 쟀습니다`, bad: false }] : [])),
    ...(t.cut ? [{ text: '벽에 구멍이나 따낸 데가 있음', bad: false }] : []),
  ];
}
/** 앞 판에서 달라진 것의 글 조각들 [옮길 글, 그대로 적는 값]. 견주지 않았으면 null, 그대로면 빈 것 */
export function wasBits(x: BendGroup, st: Pick<BendMore, 'use' | 'was'>, f: Fmt, near: number): [ko: string, value?: string][] | null {
  const old = st.was?.of.get(x);
  if (!old) return null;
  if (old === 'new') return [['새 부품입니다.']];
  if (old === 'other') return [['앞 판에서는 관이나 봉이 아니었습니다.']];
  const nameOf = ({ what, at = 0 }: BendTurn): string => {
    const n = fmtCount(at + 1);
    return { bends: '굽힘 수', feed: `굽힘 ${n}의 보냄`, roll: `굽힘 ${n}의 돌림`, angle: `굽힘 ${n}의 각`, r: `굽힘 ${n}의 반지름`, tail: '마지막 곧은 길이', d: '바깥 지름', w: '넓은 쪽', h: '좁은 쪽', wall: '두께', tilt: at ? '뒤 끝의 각' : '첫 끝의 각', fitwide: at ? '뒤 끝에 붙은 것의 지름' : '첫 끝에 붙은 것의 지름', fitlong: at ? '뒤 끝에 붙은 것의 길이' : '첫 끝에 붙은 것의 길이', cut: '자를 길이' }[what];
  };
  const say = ({ what }: BendTurn, v: number | null): string => (v === null ? '—' : what === 'bends' ? fmtCount(v) : what === 'roll' || what === 'angle' || what === 'tilt' ? `${degText(v, f)}°` : f.lenNum(v));
  const turns = bendTurns(x.places[0]!.tube, old.tube, near, st.use);
  return [
    ...turns.map((t): [string, string] => [nameOf(t), `${say(t, t.was)} → ${say(t, t.now)}`]),
    ...(old.count === x.places.length ? [] : [['개수', `${fmtCount(old.count)} → ${fmtCount(x.places.length)}`] as [string, string]]),
  ];
}
/** 줄의 관을 지금 고른 쪽에서 읽은 것. own이면 첫 끝과 첫 굽힘에서 잰 좌표로 */
export function chosenTube(x: BendGroup, st: Pick<BendMore, 'back' | 'own'>, i = 0): Tube {
  const { tube } = x.places[i]!;
  const t = st.back.has(x) ? reversed(tube) : tube;
  return st.own ? level(t) : t;
}
/** 꺾인 점의 이름: 두 끝은 「첫 끝」과 「뒤 끝」, 나눈 굽힘은 3-1 · 3-2 */
export const pointName = (p: BendPlan['points'][number], i: number): string => (p.bend === null ? (i ? '뒤 끝' : '첫 끝') : `${p.bend + 1}${p.part ? `-${p.part}` : ''}`);
export const bendTitle = (x: BendGroup, f: Fmt): string => `벤딩 ${sideText(x.sides[0]!)}${x.sides[0]!.body ? `-${x.sides[0]!.body}` : ''} · ${sizeText(x.places[0]!.tube, f)} · ${f.lenNum(planOf(x.places[0]!.tube).long)}`;

/** 그물 좌표의 관을 장면으로. 거울에 비친 자리면 도는 축이 뒤집힌다 */
function placed(t: Tube, m: { matrix?: ArrayLike<number>; origin?: ArrayLike<number> }): Tube {
  const o = m.origin ?? [0, 0, 0];
  const M = m.matrix;
  const spin = (v: V3): V3 => (M ? ([0, 1, 2].map((k) => M[k]! * v[0] + M[k + 4]! * v[1] + M[k + 8]! * v[2]) as V3) : v);
  const at = spin([t.p[0] + o[0]!, t.p[1] + o[1]!, t.p[2] + o[2]!]);
  const p: V3 = M ? [at[0] + M[12]!, at[1] + M[13]!, at[2] + M[14]!] : at;
  const flip = M && M[0]! * (M[5]! * M[10]! - M[6]! * M[9]!) - M[4]! * (M[1]! * M[10]! - M[2]! * M[9]!) + M[8]! * (M[1]! * M[6]! - M[2]! * M[5]!) < 0;
  return { ...t, p, d: spin(t.d), bends: t.bends.map((b) => ({ ...b, axis: spin(flip ? [0 - b.axis[0], 0 - b.axis[1], 0 - b.axis[2]] : b.axis) })) };
}

export function bendGroups(result: readonly TubeResult[], ids: readonly string[], shapeOf: readonly number[], d: Pick<StepDoc, 'scene'>, side: ReadonlyMap<string, FitSide>): Pick<BendTable, 'groups' | 'rest'> {
  const near = 0.01 * unitOf(d);
  const rest = new Map<TubeFail, number>();
  const groups: BendGroup[] = [];
  ids.forEach((id, i) => {
    const r = result[shapeOf[i]!]!;
    if ('why' in r) {
      rest.set(r.why, (rest.get(r.why) ?? 0) + 1);
      return;
    }
    const m = meshById(d.scene, id);
    let tube = seated(placed(r, m ?? {}), near);
    const own = side.get(id) ?? { no: null, name: m?.name ?? id, body: 0 };
    let how: ReturnType<typeof alike> = null;
    const had = groups.find((g) => (how = alike(tube, g.places[0]!.tube, near)));
    if (!had) {
      groups.push({ sides: [own], places: [{ id, tube }] });
      return;
    }
    if (how === 'back') tube = reversed(tube);
    had.places.push({ id, tube });
    if (!had.sides.some((x) => x.no === own.no && x.name === own.name && x.body === own.body)) had.sides.push(own);
  });
  const rank = (s: FitSide): number => (s.no ?? 1e9) + s.body / 1e4;
  for (const g of groups) g.sides.sort((a, b) => rank(a) - rank(b));
  return { groups: groups.sort((a, b) => Number(!a.places[0]!.tube.bends.length) - Number(!b.places[0]!.tube.bends.length) || rank(a.sides[0]!) - rank(b.sides[0]!)), rest: [...rest].sort((a, b) => b[1] - a[1]) };
}

/** 3D의 번호: 고른 관의 꺾인 점들과 그것을 이은 선. 옮기거나 벌려 둔 부품은 옮겨 그린 자리에 */
class Marks implements BendMarks {
  constructor(private readonly d: StepDoc, private readonly host: Host, private readonly st: BendMore) {}
  get tagged(): boolean {
    return this.st.tags && !!this.st.open;
  }
  marks(v: Viewer3d): Annotation3d[] {
    const { st } = this;
    if (!st.tags || !st.open) return [];
    const i = st.at.get(st.open) ?? 0;
    const { id } = st.open.places[i]!;
    if (!this.host.isVisible(id) || !meshById(this.d.scene, id)) return [];
    const M = v.itemLook(id)?.matrix;
    const put = (p: V3): V3 => (M ? ([0, 1, 2].map((k) => M[k]! * p[0] + M[k + 4]! * p[1] + M[k + 8]! * p[2] + M[k + 12]!) as V3) : p);
    const { points } = planOf(chosenTube(st.open, { back: st.back, own: false }, i));
    const at = points.map((p) => put(p.at));
    const on = at.map((p) => !!v.project(p)?.onScreen);
    const lines = at.slice(1).flatMap((b, k): Annotation3d[] => (on[k] || on[k + 1] ? [{ kind: 'distance', a: at[k]!, b, label: '' }] : []));
    return [...lines, ...points.flatMap((p, k): Annotation3d[] => (on[k] ? [{ kind: 'point', a: at[k]!, label: uiTranslate(pointName(p, k), screenLanguage()) }] : []))];
  }
}

/** 앞 판을 읽거나 그 관을 찾던 것을 그만둔다(한 번에 하나) */
let quit: (() => void) | null = null;

export const bendView = findGroup<BendTable, BendMore, TubeResult[]>({
  title: '벤딩 표',
  alone: true,
  about: '보이는 부품에서 굽힌 관과 봉을 찾아, 꺾인 점의 XYZ와 보냄 · 돌림 · 굽힘, 자를 길이를 표로 보입니다',
  finding: '굽힌 관과 봉을 찾는 중…',
  failed: '굽힌 관과 봉을 찾지 못했습니다:',
  missing: '벤딩 표 기능을 받지 못했습니다. 새로 고친 뒤 다시 누르십시오.',
  waiting: '부피를 구하는 중입니다 — 끝나면 벤딩 표를 보입니다.',
  worker: 'opencad-step-tubes',
  answer: 'tubes',
  ask: (d, visible) => {
    const { ask, ids, skipped } = fitAsk(d, visible);
    const seatOf = ask.seats.map((s) => s.shape);
    return { ask: { type: 'tubes', shapes: ask.shapes.map((s) => ({ ...s, mm: unitOf(d) })) } satisfies Omit<TubeRequest, 'id'>, ids, skipped, seatOf };
  },
  table: (d, result, { ids, skipped, seatOf }, parts) => {
    const { groups, rest } = bendGroups(result, ids, seatOf!, d, sidesOf(parts));
    const mesh = rest.find(([why]) => why === 'mesh')?.[1] ?? 0;
    return { groups, shown: ids.length + skipped, unread: skipped + mesh, rest: rest.filter(([why]) => why !== 'mesh') };
  },
  more: (was) => ({ was: null, use: was?.use ?? { stretch: null, spring: null, grip: null }, open: null, back: new Set(), own: was?.own ?? false, tags: was?.tags ?? true, at: new Map() }),
  reset: (d) => Object.values(shown).forEach((m) => m.delete(d)),
  gone: (d, host) => {
    quit?.();
    if (!d.bend) return;
    d.bend = undefined;
    host?.drawMarks();
  },
  body: (d, host, { more }, t, fresh, open) => {
    const f = host.fmt;
    const kids: HTMLElement[] = [];
    const tools: [string, () => void][] = [];
    d.bend ??= new Marks(d, host, more);
    const many = (bent: boolean): number => t.groups.reduce((n, x) => n + (!!x.places[0]!.tube.bends.length === bent ? x.places.length : 0), 0);
    const say = t.groups.length ? `굽힌 관과 봉 ${fmtCount(many(true))}개 · 곧은 관 ${fmtCount(many(false))}개` : '굽힌 관이나 봉을 찾지 못했습니다.';
    kids.push(hintLine(say), hintLine(`누른 때 보이던 바디 ${fmtCount(t.shown)}개에서 찾았습니다.`));
    if (fresh) host.say?.(say);
    if (t.groups.length) {
      const { nodes, redraw } = body(d, host, more, t);
      kids.push(...nodes);
      const at = h('div', {});
      kids.splice(2, 0, at);
      /** 앞 판의 칸을 편다. 조각은 처음 누를 때 받는다 */
      const past = (): void => {
        const again = host.fail?.('견주기 기능을 받지 못했습니다.', past);
        void import('./bendwas').catch(again).then((m) => {
          if (!m || !open()) return;
          more.asked = true;
          quit?.();
          const x = m.bendWas(host, d, t, more, redraw);
          quit = x.stop;
          at.replaceChildren(x.el);
        });
      };
      // 제품 탭을 다시 그려도 열어 둔 칸은 그대로 연다
      if (more.asked) past();
      tools.push(['앞 판과 견주기…', past]);
      kids.push(hintLine('돌림은 보내는 쪽으로 보아 시계 방향이 +입니다. 첫 굽힘은 돌림이 없습니다. 150°가 넘는 굽힘은 꺾인 점이 너무 멀어 둘로 나눠 적습니다.'));
      const save = (what: 'csv' | 'xlsx' | 'pdf' | 'dxf') => (): void => {
        const again = host.fail?.('벤딩 표 저장 기능을 받지 못했습니다.', save(what));
        void import('./bendpaper')
          .catch(again)
          .then(async (m) => {
            if (m && open()) await host.saveDxf?.(await m.bendFile(what, d, t, more, f));
          });
      };
      tools.push(['벤딩 표 PDF로 저장', save('pdf')], ['벤딩 표 엑셀로 저장', save('xlsx')], ['벤딩 표 CSV로 저장', save('csv')], ['가운데 선 DXF로 저장', save('dxf')]);
    }
    if (t.rest.length) kids.push(hintLine(`관이나 봉으로 보지 않은 바디 ${fmtCount(t.rest.reduce((n, x) => n + x[1], 0))}개:`, ...t.rest.flatMap(([why, n], i) => [i ? ' · ' : ' ', h('span', {}, WHY[why as keyof typeof WHY]), ` ${fmtCount(n)}`])));
    if (t.unread) kids.push(hintLine(`닫힌 입체가 아니거나 삼각형 면뿐인 바디 ${fmtCount(t.unread)}개는 보지 못했습니다.`));
    return { kids, tools };
  },
});

function body(d: StepDoc, host: Host, st: BendMore, t: BendTable): { nodes: HTMLElement[]; redraw: () => void } {
  const f = host.fmt;
  const near = 0.01 * unitOf(d);
  const span = (s: string): HTMLElement => h('span', {}, s);
  const list = h('div', {});
  const wrong = h('p', { class: 'dlg-error', role: 'alert', hidden: true });
  const check = (label: string, on: boolean, set: (v: boolean) => void): HTMLElement => {
    const box = h('input', { type: 'checkbox' });
    box.checked = on;
    box.addEventListener('change', () => {
      set(box.checked);
      host.drawMarks();
    });
    return h('label', { class: 'check' }, box, span(label));
  };
  const unit = f.unit ? ` (${f.unit})` : '';
  const grid = (label: string, heads: [string, string][], rows: (Node | string)[][]): HTMLElement =>
    h('div', { class: 'flat-grid' }, h('table', { class: 'grid bend-table', 'aria-label': label }, h('thead', {}, h('tr', {}, ...heads.map(([ko, tail], i) => h('th', { class: i ? 'num' : false, scope: 'col' }, span(ko), tail)))), h('tbody', {}, ...rows.map((r) => h('tr', {}, ...r.map((c, i) => h('td', { class: i ? 'num' : false }, c)))))));
  /** 펼친 줄의 두 표. 다시 그려도 켠 칸의 초점은 남는다(표만 갈아 끼운다) */
  const detail = (x: BendGroup): HTMLElement => {
    const box = h('div', {});
    const fillIn = (): void => {
      const tube = chosenTube(x, st, st.at.get(x) ?? 0);
      const plan = planOf(tube);
      const { spring } = st.use;
      const short = new Set(shorts(tube, st.use.grip));
      const feed = (v: number, i: number): HTMLElement => (short.has(i) ? h('b', { class: 'fit-why', title: '척이 무는 길이보다 짧습니다' }, f.lenNum(v)) : span(f.lenNum(v)));
      box.replaceChildren(
        ...(plan.rows.length
          ? [
              grid('보냄 · 돌림 · 굽힘', [['굽힘', ''], ['보냄', unit], ['돌림', ' (°)'], ['굽힘 각', ' (°)'], ...(spring === null ? [] : [['스프링백까지', ' (°)'] as [string, string]]), ['반지름', unit]], [
                ...plan.rows.map((r, i) => [h('b', {}, fmtCount(i + 1)), feed(r.feed, i), r.roll === null ? '—' : degText(r.roll, f), degText(r.angle, f), ...(spring === null ? [] : [degText(r.angle * (1 + spring), f)]), f.lenNum(r.r)]),
                [span('뒤 끝'), feed(plan.tail, plan.rows.length), '', '', ...(spring === null ? [] : ['']), ''],
              ]),
            ]
          : []),
        grid('꺾인 점의 XYZ', [['점', ''], ['X', unit], ['Y', unit], ['Z', unit]], plan.points.map((p, i) => [p.bend === null ? span(pointName(p, i)) : h('b', {}, pointName(p, i)), ...p.at.map((v) => f.lenNum(v))])),
      );
    };
    fillIn();
    return h(
      'div',
      { class: 'bend-open' },
      check('뒤 끝에서부터 읽기', st.back.has(x), (v) => {
        st.back[v ? 'add' : 'delete'](x);
        fillIn();
      }),
      check('XYZ를 첫 끝에서 재기(첫 곧은 데가 +X, 첫 굽힘이 +Y 쪽)', st.own, (v) => {
        st.own = v;
        fillIn();
      }),
      box,
    );
  };
  const item = (x: BendGroup): HTMLElement => {
    const { tube } = x.places[0]!;
    const plan = planOf(tube);
    const notes = bendNotes(tube, st.use, f, near);
    const label = bendTitle(x, f);
    const many = x.places.length;
    const row = placeRow(d, {
      at: st.at, key: x, many, label, off: notes.some((n) => n.bad),
      title: many > 1 ? '누르면 그 관만 보이고 꺾인 점의 번호와 표를 엽니다. 다시 누르면 다음 자리로 갑니다.' : '누르면 그 관만 보이고 꺾인 점의 번호와 표를 엽니다.',
      nodes: [...sideNodes(x.sides[0]!), ...(x.sides.length > 1 ? [' ', span(`외 ${fmtCount(x.sides.length - 1)}종`)] : [])],
      under: [
        span(sectionText(tube, f)),
        ...(plan.rows.length ? [span(`굽힘 ${fmtCount(plan.rows.length)}곳`)] : []),
        span(`온 길이 ${f.len(plan.long)}`),
        span(`자를 길이 ${f.len(cutLength(tube, plan, st.use))}`),
        ...notes.map((n) => (n.bad ? h('b', { class: 'fit-why' }, n.text) : span(n.text))),
      ],
      go: (i) => {
        st.open = x;
        const { id, tube: q } = x.places[i]!;
        const pts = planOf(q).points.map((p) => p.at);
        const [lo, hi] = [0, 1].map((s) => [0, 1, 2].map((k) => pts.reduce((m, p) => (s ? Math.max(m, p[k]!) : Math.min(m, p[k]!)), s ? -Infinity : Infinity))) as [V3, V3];
        const wide = q.section.kind === 'round' ? q.section.d : Math.max(q.section.w, q.section.h);
        const faces = d.faces!.tables[d.faces!.tableOf.get(id) ?? -1];
        const [a, b, c] = q.d;
        goTo(d, host, new Map([[id, Array.from({ length: faces?.kinds.length ?? 0 }, (_, k) => k)]]), label, { at: lo.map((v, k) => (v + hi[k]!) / 2), dir: q.bends[0]?.axis ?? (Math.abs(c) < 0.9 ? [b, -a, 0] : [1, 0, 0]), half: Math.max(...lo.map((v, k) => (hi[k]! - v) / 2)) + wide });
        host.drawMarks();
        if (list.isConnected) fill();
      },
    });
    const was = wasBits(x, st, f, near);
    if (was) {
      row.classList.add('weld-line');
      row.append(h('div', { class: 'vol-line bend-was' }, ...(was.length ? [span('앞 판에서:'), ' ', ...was.flatMap(([ko, v], i) => [i ? ' · ' : '', h('span', {}, span(ko), v ? ` ${v}` : '')])] : [span('앞 판과 같은 벤딩입니다.')])));
    }
    if (st.open === x) row.append(detail(x));
    return row;
  };
  function fill(): void {
    list.replaceChildren(
      ...(['bent', 'straight'] as const).flatMap((kind) => {
        const some = t.groups.filter((x) => !!x.places[0]!.tube.bends.length === (kind === 'bent'));
        if (!some.length) return [];
        const title = kind === 'bent' ? '굽힌 것' : '곧은 관';
        return [h('h3', { class: 'fit-kind' }, title), ...growList(d, shown[kind], 200, some, h('div', { role: 'list', 'aria-label': title }), item, (n) => `그 밖 ${fmtCount(some.length - n)}줄은 목록에 넣지 않았습니다.`)];
      }),
      ...(st.was?.gone.length ? [hintLine(span('앞 판에만 있는 관과 봉:'), ' ', ...st.was.gone.flatMap((g, i) => [i ? ' · ' : '', h('span', {}, ...sideNodes(g.sides[0]!)), ` ×${fmtCount(g.places.length)}`]))] : []),
    );
  }
  const field = (label: string, key: keyof BendUse): HTMLElement => {
    const k = key === 'grip' ? f.factor : 100;
    const v = st.use[key];
    return limitField(label, key === 'grip' ? unit : ' (%)', v === null ? '' : fieldNum(v * k, Math.max(6, f.places)), wrong, (n) => {
      if (n !== null && !(n >= 0 && (key === 'grip' || n < 100))) return key === 'grip' ? '길이는 0이거나 그보다 큰 수입니다. 비우면 가리지 않습니다.' : '0부터 100보다 작은 수까지입니다. 비우면 셈하지 않습니다.';
      st.use = { ...st.use, [key]: n === null ? null : n / k };
      fill();
      return null;
    });
  };
  fill();
  const nodes = [
    h('div', { class: 'fit-limits', role: 'group', 'aria-label': '쓰는 기계의 값' }, field('굽은 데가 늘어나는 만큼', 'stretch'), field('스프링백', 'spring'), field('척이 무는 길이', 'grip')),
    wrong,
    hintLine('늘어남과 스프링백은 재료와 기계마다 달라, 넣은 값만 셈에 씁니다.'),
    check('3D에 꺾인 점의 번호 보이기', st.tags, (v) => void (st.tags = v)),
    list,
  ];
  return { nodes, redraw: fill };
}
