/**
 * O링 자리의 줄과 말(629차 — 순수, DOM 없음): 찾은 홈(gland.ts)을 같은 것끼리 한 줄로 묶고, 사람이 넣은 O링 · 공차 · 좋은 범위로 셈한 것(oring.ts)을 말로 옮긴다. 화면은 oringview.ts, 파일은 oringpaper.ts.
 *
 * - 좋은 눌림의 범위 · 규격표의 치수 · 재료의 성질은 앱이 말하지 않는다. 범위를 넣지 않으면 좋다 나쁘다를 말하지 않고 수만 낸다
 * - 범위가 없어도 말하는 것은 셈만으로 틀림없는 것이다: 눌리지 않음 · 홈을 넘게 채움 · 홈의 너비보다 굵음 · 홈에 걸리지 않고 빠짐
 * - 「넣은 범위 안」은 눌린 몫의 두 끝 · 늘어난 몫의 위 끝 · 채운 몫의 위 끝과 여섯 치수의 공차를 모두 넣었고, 가장 나쁜 때에도 벗어나지 않을 때만이다
 * - 가장 덜 눌리는 때의 몫은 내려 적고, 가장 많이 눌리는 때와 채운 몫은 올려 적는다: 반올림이 괜찮은 쪽으로 가지 않는다
 */
import type { PartAsk } from './bom';
import { fitAsk, type FitSide, sidesOf } from './fittable';
import { fmtCount } from './format';
import type { Gland, GlandRequest, GlandResult, GrooveSkip } from './gland';
import type { StepDoc } from './doc';
import type { Talk } from './hoseask';
import { type Dec, dec, limitsOf, show, type Tol } from './inspect';
import { codeLimits, type CodeFault } from './itgrade';
import { type Allowed, allowed, type Good, type Limit, nominalOf, type Pressed, type Seat, type Seen, type Side, type Size, SIZES, thinned, type Worst, worstOf } from './oring';

/** 한 줄: 부품 종류와 치수가 같은 자리들 */
export interface ORow {
  key: string;
  a: FitSide;
  b: FitSide;
  /** O링의 부품(그려지지 않았으면 null) */
  o: FitSide | null;
  g: Gland;
  places: Gland[];
}
/** 줄마다 사람이 넣은 것(mm) */
export interface OSet {
  /** O링이 그려지지 않은 홈을 O링 자리로 셈할지 */
  on: boolean;
  id: number | null;
  cs: number | null;
  /** 그려지지 않은 백업 링들의 너비의 합 */
  backs: number | null;
  tol: Partial<Record<Size, Tol | null>>;
  /** 평면에 판 홈: 압력이 오는 쪽(630차). 고르지 않으면 늘어난 몫을 말하지 않는다 */
  press?: Side | null;
}
export const freshSet = (): OSet => ({ on: false, id: null, cs: null, backs: null, tol: {} });
/** 표 전체에 넣은 것 */
export interface OGood extends Good {
  /** 옆의 틈(한쪽에 모일 때)의 위 끝 */
  gap: number | null;
  /** 축과 구멍이 한쪽으로 쏠릴 수 있는지 */
  slip: boolean;
}
export const freshGood = (): OGood => ({ squeeze: [null, null], stretch: [null, null], fill: null, gap: null, slip: true });

export const glandAsk = (d: Pick<StepDoc, 'scene' | 'faces' | 'edges'>, shown: (id: string) => boolean, mm: number): { ask: Omit<GlandRequest, 'id'>; ids: string[]; skipped: number } => { const { ask, ...rest } = fitAsk(d, shown); return { ask: { ...ask, type: 'glands', mm }, ...rest }; };

/** 찾은 자리들을 줄로: O링이 그려진 것이 먼저. 치수는 늘어놓고 허용 안에서 직접 견준다 */
export function glandRows(r: Pick<GlandResult, 'list'>, ids: readonly string[], parts: Pick<PartAsk, 'list'>, nameOf: (id: string) => string): ORow[] {
  const side = sidesOf(parts);
  const sideOf = (k: number): FitSide => side.get(ids[k]!) ?? { no: null, name: nameOf(ids[k]!), body: 0 };
  const same = (s: FitSide | null, t: FitSide | null): boolean => s === t || (!!s && !!t && s.no === t.no && s.body === t.body && (s.no !== null || s.name === t.name));
  const close = (p: number, q: number): boolean => Math.abs(p - q) <= 1e-5 * Math.max(Math.abs(p), Math.abs(q)) + 1e-6;
  const sizes = (g: Gland): number[] => [g.floor, g.mate, ...g.lands, g.width, g.draft, g.cut, g.off, g.ring?.id ?? 0, g.ring?.cs ?? 0, g.backs.reduce((n, b) => n + b.wide, 0)];
  const out: ORow[] = [];
  for (const g of r.list) {
    const [a, b, o] = [sideOf(g.a), sideOf(g.b), g.o === null ? null : sideOf(g.o)];
    const own = sizes(g);
    const had = out.find((x) => x.g.kind === g.kind && x.g.odd === g.odd && same(x.a, a) && same(x.b, b) && same(x.o, o) && sizes(x.g).every((v, i) => close(v, own[i]!)));
    if (had) had.places.push(g);
    else out.push({ key: '', a, b, o, g, places: [g] });
  }
  const rank = (s: FitSide): number => (s.no ?? 1e9) + s.body / 1e4;
  out.sort((p, q) => Number(!p.o) - Number(!q.o) || rank(p.a) - rank(q.a) || rank(p.b) - rank(q.b) || p.g.floor - q.g.floor || p.g.width - q.g.width);
  // 다시 찾아도 넣은 값을 잇는 열쇠: 부품과 치수, 같으면 몇 번째인지
  const seen = new Map<string, number>();
  for (const x of out) {
    const name = `${x.a.no ?? x.a.name}/${x.a.body} ${x.b.no ?? x.b.name}/${x.b.body} ${x.g.kind} ${[x.g.floor, x.g.mate, x.g.width].map((v) => v.toFixed(2)).join(' ')}`;
    seen.set(name, (seen.get(name) ?? 0) + 1);
    x.key = `${name} ${seen.get(name)!}`;
  }
  return out;
}

type Kind = Gland['kind'];
export const SIZE_NAME: Record<Kind, Record<Size, string>> = {
  shaft: { floor: '홈 바닥의 지름', mate: '구멍 지름', land: '홈 밖 축의 지름', width: '홈의 너비', id: 'O링의 안지름', cs: 'O링의 굵기' },
  bore: { floor: '홈 바닥의 지름', mate: '축의 지름', land: '홈 밖 구멍의 지름', width: '홈의 너비', id: 'O링의 안지름', cs: 'O링의 굵기' },
  face: { floor: '홈의 깊이', mate: '두 평면의 틈', land: '홈의 안쪽 지름', width: '홈의 너비', id: 'O링의 안지름', cs: 'O링의 굵기' },
};
export const KIND_NAME: Record<Kind, string> = { shaft: '축에 판 홈', bore: '구멍에 판 홈', face: '평면에 판 고리 홈' };
/** 줄에 적는 치수: 「Ø25 / Ø30 × 4」, 평면의 홈이면 「Ø50 × 4 · 깊이 2.5」. len은 단위가 붙은 글, num은 수만 */
export const sizeBits = (g: Pick<Gland, 'kind' | 'floor' | 'mate' | 'lands' | 'width'>, num: (v: number) => string, len: (v: number) => string): string[] => (g.kind === 'face' ? [`Ø${num(g.lands[0])} × ${len(g.width)}`, `깊이 ${len(g.floor)}`] : [`Ø${num(g.floor)} / Ø${num(g.mate)} × ${len(g.width)}`]);
/** 홈의 깊이(맞은편까지가 아니라, 평면의 홈이면 홈이 난 평면까지) */
export const depthOf = (g: Pick<Gland, 'kind' | 'floor' | 'mate'>): number => (g.kind === 'face' ? g.floor : Math.abs(g.mate - g.floor) / 2);
export const PRESS: Record<Side | 'none', string> = { none: '고르지 않음', in: '안쪽에서(바깥 벽에 밀림)', out: '바깥쪽에서(안쪽 벽에 밀림)' };
/** 구멍처럼 커지는 쪽이 살이 적은 치수(끼움 기호의 대소문자를 가릴 때). 너비와 O링은 기호를 가리지 않는다 */
const INNER: Record<Kind, Partial<Record<Size, boolean>>> = { shaft: { floor: false, mate: true, land: false }, bore: { floor: true, mate: false, land: true }, face: { land: false } };

/** 옆의 지름: 두 옆이 다르면 틈이 넓은 쪽 */
export const landOf = (g: Gland): number => (g.kind === 'shaft' ? Math.min(...g.lands) : Math.max(...g.lands));
/** 셈할 자리. O링의 크기를 모르면 null */
export function seatOf(x: ORow, s: OSet): Seat | null {
  const { g } = x;
  if (g.odd || (!g.ring && !s.on)) return null;
  const [id, cs] = [s.id ?? g.ring?.id ?? null, s.cs ?? g.ring?.cs ?? null];
  if (id === null || cs === null) return null;
  const wide = g.backs.reduce((n, b) => n + b.wide, 0) + (s.backs ?? 0);
  const [r0, r1] = g.kind === 'face' ? [g.lands[0] / 2, g.lands[0] / 2 + g.width] : [g.floor / 2, g.mate / 2];
  if (g.kind === 'face') return { kind: g.kind, draft: g.draft, cut: g.cut, floor: g.floor, mate: g.mate, land: g.lands[0], width: g.width, id, cs, backs: { wide, volume: (s.backs ?? 0) * Math.PI * (r0 + r1) * (g.floor + g.mate) }, off: 0, press: s.press ?? null };
  const volume = g.backs.reduce((n, b) => n + b.volume, 0) + (s.backs ?? 0) * Math.PI * Math.abs(r1 * r1 - r0 * r0);
  return { kind: g.kind, draft: g.draft, cut: g.cut, floor: g.floor, mate: g.mate, land: landOf(g), width: g.width, id, cs, backs: { wide, volume }, off: g.off };
}
const text = (v: number): string => show(dec(v.toFixed(9))!);
/** 치수 하나의 한계(mm). 공차를 넣지 않았거나 한쪽뿐이면 null, 기호를 풀지 못하면 까닭. k는 1 mm가 화면 단위로 얼마인지(공차의 글은 화면 단위다) */
export function limitFor(kind: Kind, key: Size, v: number, tol: Tol | null | undefined, k: number, unit: string): Limit | { fault: CodeFault } | null {
  if (!tol) return null;
  const nominal = text(v * k);
  let t = tol;
  if (t.fit && t.low === undefined && t.min === undefined) {
    const got = codeLimits(t.fit, dec(nominal)!, unit, INNER[kind][key]);
    if ('fault' in got) return got;
    t = { ...got };
  }
  const x = limitsOf({ group: 'size', nominal, tol: null, own: t, unit });
  const n = (d: Dec): number => Number(show(d)) / k;
  if (!x?.lo || !x.hi) return null;
  const [lo, hi] = [n(x.lo), n(x.hi)];
  // 맞닿은 두 평면의 틈은 0이기도 하다
  return hi >= lo && (lo > 0 || (kind === 'face' && key === 'mate' && lo >= 0)) ? [lo, hi] : null;
}
export function limitsFor(s: Seat, set: OSet, k: number, unit: string): Partial<Record<Size, Limit>> {
  const out: Partial<Record<Size, Limit>> = {};
  for (const key of SIZES) {
    const l = limitFor(s.kind, key, s[key], set.tol[key], k, unit);
    if (l && !('fault' in l)) out[key] = l;
  }
  return out;
}

/** 몫의 글(%): way가 1이면 올림, −1이면 내림, 0이면 반올림. 한 자리까지 */
export function share(v: number, way: 1 | -1 | 0, num: (v: number, places: number) => string): string {
  if (Number.isNaN(v)) return '—';
  if (!Number.isFinite(v)) return '∞';
  const t = v * 1000;
  return `${num((way > 0 ? Math.ceil(t - 1e-7) : way < 0 ? Math.floor(t + 1e-7) : Math.round(t)) / 10, 1)}%`;
}

/** 말 하나: 조각마다 따로 옮겨 띄어 잇는다. 안의 목록은 가운뎃점으로 잇는다 */
export type Said = readonly (string | readonly string[])[];
/** 말을 한 줄의 글로 */
export const saidText = (x: Said, tr: (ko: string) => string = (v) => v): string => x.map((q) => (typeof q === 'string' ? tr(q) : q.map(tr).join(' · '))).join(' ');
export interface Verdict {
  /** 머리말 */
  head: string;
  state: 'bad' | 'ok' | 'plain';
  /** 걸리는 것 · 모르는 것 · 알아 둘 것 */
  bad: Said[];
  open: Said[];
  notes: Said[];
  seat: Seat;
  seen: Seen;
  worst: Worst | null;
  limits: Partial<Record<Size, Limit>>;
  /** 넣은 범위를 지키는 홈(범위를 넣지 않았으면 모두 null) */
  free: Allowed;
}
/** 같다고 볼 만큼(그린 치수가 홈의 치수를 베낀 것인지) */
const COPIED = 2e-3;
const WORST = '공차로 가장 나쁜 때:';
const SLIP = '한쪽으로 쏠릴 때:';
const BOTH = '공차로 가장 나쁜 때 한쪽으로 쏠리면:';
export function judge(x: ORow, set: OSet, good: OGood, t: Talk, num: (v: number, places: number) => string, k: number): Verdict | null {
  const s = seatOf(x, set);
  if (!s) return null;
  const { g } = x;
  const shaft = s.kind === 'shaft';
  const face = s.kind === 'face';
  const limits = limitsFor(s, set, k, t.unit);
  const [seen, worst] = [nominalOf(s), worstOf(s, limits)];
  const bad: Said[] = [];
  const open: Said[] = [];
  const notes: Said[] = [];
  const pct = (v: number, way: 1 | -1 | 0): string => share(v, way, num);
  const { mid, slip } = seen;
  const inner = face ? s.land : shaft ? s.floor : s.mate;
  /** 홈의 바깥 벽의 지름(평면의 홈) */
  const wall = s.land + 2 * s.width;

  // ── 셈만으로 틀림없는 것 ──
  if (face && (s.id >= wall || s.id + 2 * s.cs <= s.land)) bad.push(['O링의 지름이 홈의 안쪽 벽과 바깥 벽 사이에 들지 않습니다']);
  const falls = !face && (shaft ? s.id >= s.land : s.id + 2 * s.cs <= s.land);
  if (falls) bad.push([shaft ? 'O링의 안지름이 홈 밖 축의 지름보다 작지 않아 홈에 걸리지 않고 빠집니다' : 'O링의 바깥지름이 홈 밖 구멍의 지름보다 크지 않아 홈에 걸리지 않고 빠집니다']);
  // 적힌 치수는 반올림, 가장 나쁜 때는 눌리지 않는 쪽으로
  const limp = (p: Pressed, late = false): string => `눌리지 않습니다. 굵기 ${late ? t.down(p.thin) : t.near(p.thin)}, 홈의 깊이 ${late ? t.up(p.deep) : t.near(p.deep)}`;
  if (!(mid.deep > 0)) bad.push([face ? '두 부품의 살이 겹쳐 홈의 깊이가 없습니다' : '축과 구멍의 살이 겹쳐 홈의 깊이가 없습니다']);
  else if (mid.squeeze <= 1e-9) bad.push([limp(mid)]);
  else if (worst && worst.least.mid.squeeze <= 1e-9) bad.push([WORST, limp(worst.least.mid, true)]);
  else if (good.slip && slip.loose.squeeze <= 1e-9) bad.push([SLIP, limp(slip.loose)]);
  else if (good.slip && worst && worst.least.slip.squeeze <= 1e-9) bad.push([BOTH, limp(worst.least.slip, true)]);
  const full = worst ? worst.fill[1] : seen.fill;
  if (mid.deep > 0 && full >= 1) bad.push([...(worst && seen.fill < 1 ? [WORST] : []), `O링의 부피가 홈보다 큽니다. 채운 몫 ${pct(full, 1)}`]);
  // 벌어진 홈이면 입구의 너비까지는 들어간다
  const mouth = Math.max(0, s.width + s.draft * Math.max(0, mid.deep) - s.backs.wide);
  if ((face ? mid.thin : thinned(s.id, s.cs, inner)) > mouth * (1 + 1e-9)) bad.push([s.backs.wide ? `O링이 백업 링을 뺀 홈의 너비보다 굵습니다. 굵기 ${t.near(mid.thin)}, 남은 너비 ${t.near(mouth)}` : `O링이 홈의 너비보다 굵습니다. 굵기 ${t.near(mid.thin)}, 홈의 너비 ${t.near(mouth)}`]);

  // ── 넣은 범위 ──
  const slid = !face && good.slip && (seen.gap > 1e-9 || s.off > 1e-9);
  const [least, most] = worst ? (good.slip ? [worst.least.slip, worst.most.slip] : [worst.least.mid, worst.most.mid]).map((p) => p.squeeze) as [number, number] : ([good.slip ? slip.loose : mid, good.slip ? slip.tight : mid].map((p) => p.squeeze) as [number, number]);
  const at = worst ? (slid ? [BOTH] : [WORST]) : slid ? [SLIP] : [];
  const late = worst ? [WORST] : [];
  const stretch: Limit = worst ? worst.stretch : [seen.stretch, seen.stretch];
  const gap = worst ? worst.gapSide : seen.gapSide;
  const under = (v: number, lo: number | null): boolean => lo !== null && v < lo - 1e-9 * Math.abs(lo) - 1e-12;
  const over = (v: number, hi: number | null): boolean => hi !== null && v > hi + 1e-9 * Math.abs(hi) + 1e-12;
  if (least > 1e-9 && under(least, good.squeeze[0])) bad.push([...at, `눌린 몫이 넣은 최소보다 작습니다. ${pct(least, -1)} < ${pct(good.squeeze[0]!, 0)}`]);
  if (over(most, good.squeeze[1])) bad.push([...at, `눌린 몫이 넣은 최대보다 큽니다. ${pct(most, 1)} > ${pct(good.squeeze[1]!, 0)}`]);
  if (under(stretch[0], good.stretch[0])) bad.push([...late, `늘어난 몫이 넣은 최소보다 작습니다. ${pct(stretch[0], -1)} < ${pct(good.stretch[0]!, 0)}`]);
  if (over(stretch[1], good.stretch[1])) bad.push([...late, `늘어난 몫이 넣은 최대보다 큽니다. ${pct(stretch[1], 1)} > ${pct(good.stretch[1]!, 0)}`]);
  if (full < 1 && over(full, good.fill)) bad.push([...late, `홈을 채운 몫이 넣은 최대보다 큽니다. ${pct(full, 1)} > ${pct(good.fill!, 0)}`]);
  if (over(gap, good.gap)) bad.push([...late, face ? `두 평면의 틈이 넣은 최대보다 넓습니다. ${t.up(gap)} > ${t.near(good.gap!)}` : `한쪽에 모인 틈이 넣은 최대보다 넓습니다. ${t.up(gap)} > ${t.near(good.gap!)}`]);

  // ── 모르는 것 ──
  const lack = SIZES.filter((q) => !limits[q]);
  if (lack.length) open.push(['공차를 넣지 않아 가장 나쁜 때를 말하지 않습니다:', lack.map((q) => SIZE_NAME[s.kind][q])]);
  if (face && !s.press) open.push(['압력이 오는 쪽을 고르지 않아 늘어난 몫을 말하지 않습니다.', '그만큼 가늘어지는 것도 눌린 몫에 들어 있지 않습니다.']);
  const blank = [...(good.squeeze[0] === null || good.squeeze[1] === null ? ['눌린 몫'] : []), ...(good.stretch[1] === null ? ['늘어난 몫'] : []), ...(good.fill === null ? ['홈을 채운 몫'] : [])];
  if (blank.length) open.push(['범위를 넣지 않아 좋은지 나쁜지 말하지 않습니다:', blank]);
  // 끼운 꼴로 그린 O링의 치수를 눌리지 않은 것으로 읽으면 눌린 몫이 크거나 0으로 나온다
  if (g.ring && set.id === null && Math.abs(s.id - inner) <= COPIED * inner) open.push([face ? '그린 O링의 안지름이 홈의 안쪽 벽과 같습니다.' : shaft ? '그린 O링의 안지름이 홈의 바닥과 같습니다.' : '그린 O링의 안지름이 축의 지름과 같습니다.', '끼운 꼴로 그린 것이면 늘어난 몫이 0으로, 눌린 몫이 크게 나옵니다. 늘어나지 않은 안지름을 넣으십시오.']);
  else if (face && g.ring && set.id === null && Math.abs(s.id + 2 * s.cs - wall) <= COPIED * wall) open.push(['그린 O링의 바깥지름이 홈의 바깥 벽과 같습니다.', '끼운 꼴로 그린 것이면 늘어난 몫이 0으로, 눌린 몫이 크게 나옵니다. 늘어나지 않은 안지름을 넣으십시오.']);
  if (g.ring && set.cs === null && Math.abs(s.cs - mid.deep) <= 2.5 * COPIED * s.cs) open.push(['그린 O링의 굵기가 홈의 깊이와 같습니다. 눌린 꼴로 그린 것이면 눌리지 않은 굵기를 넣으십시오.']);

  // ── 알아 둘 것 ──
  const outer = s.id + 2 * s.cs;
  const squash = 1 - (face ? wall : shaft ? s.mate : s.floor) / outer;
  // 부피가 그대로면 굵기는 길이의 제곱근만큼 는다
  if (face ? squash > 1e-6 && s.id >= inner : s.id >= inner) notes.push([squash > 1e-6 ? `늘어나지 않고, 바깥지름이 ${pct(squash, 1)} 조여 들어갑니다. 그만큼 굵어지는 몫(많아야 ${pct(1 / Math.sqrt(1 - Math.min(0.9, squash * (outer / (outer - s.cs)))) - 1, 1)})은 눌린 몫에 넣지 않았습니다` : '늘어나지 않습니다']);
  if (face && s.mate > 1e-4) notes.push([`두 평면이 ${t.near(s.mate)} 떨어져 그려져 있습니다. 그만큼 깊은 것으로 셈했습니다`]);
  if (face && s.mate < -1e-4) notes.push([`두 평면이 ${t.near(-s.mate)} 겹쳐 그려져 있습니다. 그만큼 얕은 것으로 셈했습니다`]);
  if (!face && Math.abs(g.lands[0] - g.lands[1]) > 1e-6 * g.floor) notes.push([`홈을 사이에 둔 두 지름이 다릅니다. ${t.near(g.lands[0])}, ${t.near(g.lands[1])}: 틈이 넓은 쪽으로 셈했습니다`]);
  if (!face && seen.gap < -1e-7) notes.push(['홈 밖의 지름이 맞은편과 겹쳐 그려져 있습니다']);
  if (s.off > Math.max(0, seen.gap) + 1e-4) notes.push([`축과 구멍이 ${t.near(s.off)} 어긋나 그려져 있습니다. 쏠릴 때를 그만큼으로 셈했습니다`]);
  if (g.tilt > 0.01) notes.push([`축과 구멍이 ${num(g.tilt, 2)}° 기울어 그려져 있습니다. 홈의 가운데에서 나란한 것으로 셈했습니다`]);
  if (g.backs.length) notes.push([`백업 링의 너비를 뺐습니다. 백업 링 ${fmtCount(g.backs.length)}개, 너비의 합 ${t.near(g.backs.reduce((n, b) => n + b.wide, 0))}`]);

  const ok = !bad.length && !open.length;
  return {
    bad, open, notes, seat: s, seen, worst, limits, state: bad.length ? 'bad' : ok ? 'ok' : 'plain',
    head: bad.length ? `걸리는 것 ${fmtCount(bad.length)}개` : ok ? '가장 나쁜 때에도 넣은 범위 안입니다' : '수만 냅니다',
    free: allowed(s, limits, good, good.slip),
  };
}
/** 셈하지 못하는 까닭 */
export const ODD: Record<NonNullable<Gland['odd']>, string> = { twin: '홈 하나에 O링이 둘 이상 그려져 있어 셈하지 않습니다', other: 'O링과 함께 백업 링이 아닌 것이 들어 있어 셈하지 않습니다' };
export const whyNot = (x: ORow, set: OSet): string => (x.g.odd ? ODD[x.g.odd] : x.g.ring || set.on ? 'O링의 안지름과 굵기를 넣으면 셈합니다' : 'O링이 그려져 있지 않아 O링 자리인지 모릅니다');
/** 자리로 치지 않은 홈의 까닭 */
export const SKIP: Record<GrooveSkip, string> = { bare: '맞은편이 없음', part: '맞은편이 홈의 너비를 다 덮지 않음', open: '맞은편이 온 바퀴를 감싸지 않음', far: '맞은편이 홈의 깊이의 반보다 멂', other: '다른 부품이 들어 있음' };
export const LOST = { groove: '셈할 수 있는 홈을 찾지 못함(더브테일 · 원이 아닌 고리 홈 · 두 부품이 만나 이루는 홈)', mate: '홈의 맞은편을 찾지 못함' } as const;
export const LIMITS = [
  '눌린 몫은 (늘어나 가늘어진 굵기 − 홈의 깊이) ÷ 늘어나 가늘어진 굵기입니다. 홈의 깊이는 바닥과 맞은편의 지름의 차의 반(평면에 판 홈이면 홈의 깊이와 두 평면의 틈의 합)이고, 고무는 늘어나도 부피가 그대로라고 봅니다.',
  '채운 몫은 O링의 부피를 바닥에서 맞은편까지의 홈의 부피로 나눈 것입니다. 기름에 붇거나 데워져 커지는 몫은 들어 있지 않습니다.',
  '더브테일 홈, 사각이나 타원 꼴의 고리 홈, 두 부품이 만나 이루는 홈은 아직 보지 않습니다.',
  '재료와 온도와 압력에 견디는지, 움직이는 자리의 닳음, 면의 거칠기, 끼울 때 모서리나 구멍에 베이는지, 규격에 맞는 크기인지는 말하지 않습니다.',
] as const;
