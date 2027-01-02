/**
 * 호스와 케이블의 물음과 말(626차 — 순수, DOM 없음): 줄마다 넣은 것, 그것으로 답할 수 있는 것과 없는 것, 자를 길이, 저장하고 다시 찾기. 셈은 hose.ts · hosenear.ts(워커), 화면은 hoseview.ts, 파일은 hosepaper.ts.
 *
 * - 지름 · 굽힘 반지름 · 물리는 길이 · 둘 틈 · 여유는 앱이 정하지 않는다. 비었으면 그것이 드는 답을 내지 않고 무엇이 비었는지 말한다
 * - 짧게 끊게 하지 않는다: 자를 길이는 늘 올림하고, 여유는 물리는 길이까지 더한 것에 곱한다. 반지름과 틈은 내림한다
 * 길이는 모두 mm이고 자리는 파일의 좌표에 장면 단위의 mm를 곱한 것
 */
import type { Viewer3d } from 'opencad-viewer3d';
import type { Annotation3d } from 'opencad-viewer3d/annotate';
import type { V3 } from '../math';
import type { Fmt } from './display';
import { sceneMm } from './display';
import type { StepDoc } from './doc';
import { fmtCount } from './format';
import { add, dot, len, sub, unit } from './hose';
import type { Close, HoseDone, HoseLine, HoseTie } from './hosenear';
import { bentFrom, type Seat } from './hoseroute';
import { type Body1, frameOf, readFace, type Seen } from './stackface';
import { findFaces, type KeptFace, keptFace } from './stackkeep';
import { safeLocalStorage } from './theme';
import type { Harness, Wire } from './wiresask';

export const mmOf = (d: Pick<StepDoc, 'scene'>): number => sceneMm(d.scene.units) || 1;

/** 끝 하나: 고른 면과, 구멍이나 원통이면 두 끝 가운데 어느 쪽인지(축을 따라 1이면 먼 쪽) */
export interface End {
  face: KeptFace;
  /** 그 면이 든 부품(같은 부품의 바디들을 묶는 열쇠)과 이름 */
  part: string;
  name: string;
  p: V3;
  dir: V3;
  /** 구멍 · 원통 · 평면 */
  kind: 'hole' | 'shaft' | 'flat';
  /** 구멍과 원통: 맞은편 끝 */
  other?: { p: V3; dir: V3 };
  /** 움직일 때 함께 가는 것(627차). 붙은 부품에서 알 수 없을 때 사람이 고른 것 */
  rides?: Rides;
  /** 끝의 이름(628차): 가닥의 표가 끝을 이것으로 가리킨다 */
  tag?: string;
}
/** 다른 줄의 한 점에 붙인 끝(628차): 그 줄의 표(Run.id)와, 그 줄의 첫 끝에서 줄을 따라간 길이(mm) 또는 그 줄의 첫 끝 · 뒤 끝. null은 가장 가까운 데에 붙이라고 했지만 아직 셈하지 못한 것: 그동안은 답하지 않는다 */
export interface Tie {
  run: string;
  at: number | 'from' | 'to' | null;
}
/** 가만히 있거나, 그 부품(그물의 id와 이름)과 함께 */
export type Rides = 'still' | readonly [mesh: string, name: string];
/** 지나갈 점이나 클램프 */
export interface Via {
  p: V3;
  /** 클램프의 쪽(없으면 지나갈 점) */
  dir: V3 | null;
  /** 고른 면의 부품: 클램프가 붙은 부품이다 */
  part: string;
  name: string;
  /** 평평한 면에서 고른 것: 면의 쪽과, 면에서 띄울 만큼(넣지 않았으면 바깥 지름의 반과 둘 틈을 더한 만큼) */
  off?: V3;
  lift?: number | null;
  /** 클램프(627차): 움직일 때 함께 가는 것, 첫 끝에서 이 클램프까지 둔 줄의 길이(넣지 않았으면 그린 줄의 자리), 다시 열 때 이름이 같은 부품이 여럿이라 어느 것인지 모르는지 */
  rides?: Rides;
  mark?: number | null;
  unsure?: true;
}
/** 줄 하나에 넣은 것 */
export interface Run {
  name: string;
  /** 다른 줄이 이 줄을 가리키는 표(628차) */
  id?: string;
  /** 다른 줄에 붙인 끝. 붙이면 그 끝의 from · to는 비어 있다 */
  ties?: [Tie | null, Tie | null];
  from: End | null;
  to: End | null;
  via: Via[];
  od: number | null;
  /** 가장 작은 굽힘 반지름과, 어디서 잰 값인지: in 굽은 안쪽의 겉, mid 가운데 줄 */
  bend: number | null;
  by: 'in' | 'mid';
  room: number | null;
  /** 두 끝에서 물리는 길이 */
  grips: [number | null, number | null];
  /** 두 끝의 이음에서 굽기 전에 곧게 나가야 하는 길이(628차). 넣지 않았으면 0으로 본다 */
  leads?: [number | null, number | null];
  /** 여유의 몫(%) */
  spare: number | null;
  /** 이미 자른 길이(627차 — 움직일 때 본다). 넣지 않았으면 셈한 자를 길이 */
  cutNow?: number | null;
  /** 똑같은 것을 몇 개 만드는지 */
  many: number;
}
export const NAME = { od: '바깥 지름', bend: '가장 작은 굽힘 반지름', room: '둘 틈', spare: '여유', gripA: '첫 끝에 물리는 길이', gripB: '뒤 끝에 물리는 길이', leadA: '첫 끝에서 곧게 나갈 길이', leadB: '뒤 끝에서 곧게 나갈 길이', many: '개수' } as const;
export const BY: Record<Run['by'], string> = { in: '굽은 안쪽에서 잰 값', mid: '가운데 줄에서 잰 값' };
/** 새 줄. 지름 · 굽힘 반지름 · 둘 틈 · 여유는 앞 줄의 것을 이어받는다(화면에 보인다) */
export const newRun = (was?: Run): Run => ({ name: '', from: null, to: null, via: [], od: was?.od ?? null, bend: was?.bend ?? null, by: was?.by ?? 'in', room: was?.room ?? null, grips: [null, null], spare: was?.spare ?? null, many: 1 });

/** 고른 면을 끝으로. 구멍과 원통은 누른 점에 가까운 쪽의 끝이고, 나가는 쪽은 그 면의 가운데에서 그 끝으로 */
export function endOf(body: Body1, f: number, kinds: readonly string[], mm: number, at: V3 | null, name: string): End | null {
  const first = readFace(body, f, kinds);
  if (!first || first.round === 'sphere') return null;
  const { use } = first;
  const face = keptFace(first, name);
  const big = (p: V3): V3 => p.map((v) => v * mm) as V3;
  if (use.kind === 'plane') return { face, part: body.part, name, kind: 'flat', p: big(at ?? use.at), dir: unit(use.dir!) };
  const a = unit(use.dir!);
  const { lo, hi } = readFace(body, f, kinds, frameOf(a))!;
  const on = (s: number): V3 => big(add(use.at, a, s - dot(use.at, a)));
  const ends = [{ p: on(lo[0]), dir: a.map((v) => 0 - v) as V3 }, { p: on(hi[0]), dir: a }] as const;
  const s = at ? dot(at, a) : hi[0];
  const [own, other] = s - lo[0] < hi[0] - s ? ends : [ends[1], ends[0]];
  return { face, part: body.part, name, kind: use.inner ? 'hole' : 'shaft', ...own!, other: other! };
}
/** 맞은편 끝으로 */
export const flipEnd = (e: End): End => (e.other ? { ...e, ...e.other, other: { p: e.p, dir: e.dir } } : { ...e, dir: e.dir.map((v) => 0 - v) as V3 });
/** 고른 면을 지나갈 데로: 구멍과 원통이면 그 가운데와 축(클램프), 평면이면 누른 점에서 띄운 데 */
export function viaOf(e: End): Via {
  if (e.other) return { p: e.p.map((v, k) => (v + e.other!.p[k]!) / 2) as V3, dir: e.dir, part: e.part, name: e.name };
  return { p: e.p, dir: null, part: e.part, name: e.name, off: e.dir, lift: null };
}
/** 지나갈 데의 실제 자리 */
export const placeOf = (v: Via, r: Pick<Run, 'od' | 'room'>): V3 => (v.off ? add(v.p, v.off, v.lift ?? (r.od ?? 0) / 2 + (r.room ?? 0)) : v.p);

/** 가운데 줄에서 잰 굽힘 반지름: 굽은 안쪽에서 잰 값이면 지름의 반을 더한다. 지름을 모르면 null */
export const midBend = (r: Pick<Run, 'bend' | 'by' | 'od'>): number | null => (r.bend === null ? null : r.by === 'mid' ? r.bend : r.od === null ? null : r.bend + r.od / 2);
/** 워커에 물을 줄. 끝이 비었으면 null. 클램프의 쪽은 앞뒤 점을 보아 지나가는 쪽으로 돌린다 */
export function lineOf(r: Run, runs: readonly Run[] = []): HoseLine | null {
  const { from, to } = r;
  const ties = ([from, to] as const).map((e, k) => { const t = e ? null : r.ties?.[k]; const line = t ? runs.findIndex((x) => x.id === t.run) : -1; return t && line >= 0 && t.at !== null ? { line, at: t.at } : null; }) as [HoseTie | null, HoseTie | null];
  if ((!from && !ties[0]) || (!to && !ties[1])) return null;
  const [a, b] = r.leads ?? [null, null];
  /** 붙인 끝의 자리는 그 줄을 놓은 뒤에야 안다(hosenear.ts). 클램프의 쪽도 거기서 돌린다 */
  const later: Seat = { p: [0, 0, 0] };
  const tied = !from || !to;
  const at = [from?.p ?? later.p, ...r.via.map((v) => placeOf(v, r)), to?.p ?? later.p];
  const stops: HoseLine['stops'] = [
    from ? { p: from.p, dir: from.dir, part: from.part, ...(a ? { lead: a } : {}) } : later,
    ...r.via.map((v, i) => {
      const w = sub(at[i + 2]!, at[i]!);
      const back = !tied && v.dir && dot(v.dir, w) < 0;
      return { p: at[i + 1]!, ...(v.dir ? { dir: back ? (v.dir.map((c) => 0 - c) as V3) : v.dir, part: v.part } : {}) };
    }),
    // 뒤 끝에서는 나가는 쪽의 반대로 들어간다
    to ? { p: to.p, dir: to.dir.map((c) => 0 - c) as V3, part: to.part, ...(b ? { lead: b } : {}) } : later,
  ];
  return { stops, od: r.od, room: r.room, R: midBend(r), ...(tied ? { ties } : {}) };
}
/** 겹친 점이 잇달아 있는 데(몇 번째와 그다음). 곧게 나갈 길이가 있으면 그만큼 나간 자리로 본다 */
export const sameSpot = (l: HoseLine): number => {
  const at = bentFrom(l.stops);
  // 붙인 끝의 자리는 아직 모른다
  return at.findIndex((s, i) => i > 0 && !(i === 1 && l.ties?.[0]) && !(i === at.length - 1 && l.ties?.[1]) && !(len(sub(s.p, at[i - 1]!.p)) > 1e-4));
};

// ───────────────────────── 답 ─────────────────────────

/** 화면 단위로 적는 길이: up은 올림, down은 내림(마지막 자리까지) */
export type Talk = { up(v: number): string; down(v: number): string; near(v: number): string; n(v: number): number; nearNum(v: number): number; upNum(v: number): number; downNum(v: number): number; unit: string };
export function talkOf(d: Pick<StepDoc, 'scene'>, f: Pick<Fmt, 'factor' | 'places' | 'num' | 'unit'>): Talk {
  const k = f.factor / mmOf(d);
  // 끝자리의 거칠기(1억분의 1)로 한 눈금이 더 올라가거나 내려가지 않게
  const ten = 10 ** Math.min(f.places, 6);
  const round = (v: number, way: 1 | -1): number => (way > 0 ? Math.ceil(v * k * ten * (1 - 1e-10) - 1e-7) : Math.floor(v * k * ten * (1 + 1e-10) + 1e-7)) / ten + 0;
  const say = (v: number): string => `${f.num(v, f.places)}${f.unit ? ` ${f.unit}` : ''}`;
  return { up: (v) => say(round(v, 1)), down: (v) => say(round(v, -1)), near: (v) => say(v * k), n: (v) => Number((v * k).toPrecision(9)) + 0, nearNum: (v) => Math.round(v * k * ten) / ten + 0, upNum: (v) => round(v, 1), downNum: (v) => round(v, -1), unit: f.unit };
}
/** 그물 번호를 이름으로 */
export type NameOf = (body: number) => string;
/** 가까운 데 하나의 말 */
export interface Told {
  text: string;
  /** 상대의 이름(파일의 글)과 그 번호 */
  who?: string;
  body?: number;
  /** 줄을 따라간 자리(mm)와 그 점 */
  s?: number;
  at?: V3;
}
export interface Verdict {
  /** 가운데 줄의 길이 */
  long: number;
  /** 자를 길이(넣을 것이 비었으면 null) */
  cut: number | null;
  /** 가장 급한 데: 요구와 같은 데서 잰 반지름(곧으면 Infinity), 몇째 구간, 점. 지름이 없어 안쪽에서 잴 수 없으면 가운데 줄의 값 */
  tight: { r: number; seg: number; at: V3; mid: boolean };
  /** 고쳐야 하는 것들 */
  bad: Told[];
  /** 넣지 않아 답하지 않은 것들 */
  blank: string[];
  /** 가장 가까운 부품과 틈 */
  near: (Close & { body: number }) | null;
  /** 굽힘 반지름을 지키지 못한 구간이 있는지: 자를 길이는 그린 줄의 것일 뿐이다 */
  bent: boolean;
  /** 여러 가닥이 지나거나 다른 줄에 붙어, 이 줄만으로는 자를 길이를 내지 않는지(628차) */
  shared: boolean;
  /** 클램프마다 첫 끝에서 줄을 따라간 길이 */
  clamps: { no: number; s: number; via: Via }[];
}
const sum = (l: readonly number[]): number => l.reduce((n, v) => n + v, 0);
/** 여러 가닥이 지나는 줄의 답을 낼 때(628차): 그 줄에서 가장 굵은 묶음의 지름. 모르는 토막이 있으면 null */
export interface Bundled {
  od: number | null;
}
/** 한 줄의 답. titles는 줄마다의 이름. 여러 가닥이 지나면 묶음의 지름으로 재고 자를 길이는 내지 않는다(가닥마다 따로다) */
export function judge(run: Run, x: HoseDone, t: Talk, nameOf: NameOf, titles: readonly string[], bundle: Bundled | null = null): Verdict {
  // 튜브로 감싼 것처럼 넣은 지름이 더 굵으면 그것으로
  const r = bundle ? { ...run, od: bundle.od && Math.max(bundle.od, run.od ?? 0) } : run;
  const long = sum(x.long);
  const [a, b] = r.grips;
  /** 가지: 다른 줄에서 갈라져 나온 것이라 혼자서 끊는 줄이 아니다 */
  const branch = !!(r.ties?.[0] && !r.from) || !!(r.ties?.[1] && !r.to);
  const cut = bundle || branch || a === null || b === null || r.spare === null ? null : (long + a + b) * (1 + r.spare / 100);
  const mid = r.by === 'mid' || r.od === null;
  const less = mid ? 0 : r.od! / 2;
  const own = x.tight.map((q) => Math.max(0, q.r - less));
  /** 되돌아가느라 여러 번 굽는 구간 */
  const looped = x.seg.flatMap((k, i) => ((x.seg[i + 1] ?? x.route.length) - k - (i === 0 && r.leads?.[0] ? 1 : 0) - (i === x.seg.length - 1 && r.leads?.[1] ? 1 : 0) > 1 ? [i + 1] : []));
  const seg = own.reduce((m, v, i) => (v < own[m]! ? i : m), 0);
  const bad: Told[] = [];
  const before = (i: number): number => sum(x.long.slice(0, i));
  let bent = false;
  // 지름을 넣지 않아 안쪽의 반지름을 모르면 견주지 않는다
  if (r.bend !== null && (r.by === 'mid' || r.od !== null))
    own.forEach((v, i) => {
      if (v < r.bend! * (1 - 1e-9)) bent = true, bad.push({ text: `구간 ${i + 1}에서 굽힘 반지름이 ${t.up(r.bend! - v)} 모자랍니다: ${t.down(v)}`, s: before(i), at: x.tight[i]!.at });
    });
  else if (r.od !== null) own.forEach((_, i) => { if (x.tight[i]!.r <= r.od! / 2) bent = true, bad.push({ text: `구간 ${i + 1}에서 꺾입니다: 가운데 줄의 반지름이 바깥 지름의 반보다 작습니다`, s: before(i), at: x.tight[i]!.at }); });
  const room = r.room ?? 0;
  const touch = (c: Close): string => (c.within ? '부품의 속을 지납니다' : c.gap <= 0 ? '닿습니다' : `둘 틈보다 가깝습니다: ${t.down(c.gap)}`);
  for (const c of x.near ?? []) if (c.gap < room || c.gap <= 0) bad.push({ text: touch(c), who: nameOf(c.body), body: c.body, s: c.s, at: c.at });
  for (const c of x.others) if (c.gap < room || c.gap <= 0) bad.push({ text: c.gap <= 0 ? '다른 줄과 닿습니다' : `다른 줄과 둘 틈보다 가깝습니다: ${t.down(c.gap)}`, who: titles[c.line]!, s: c.s, at: c.at });
  if (x.self && (x.self.gap < room || x.self.gap <= 0)) bad.push({ text: x.self.gap <= 0 ? '제 몸과 닿습니다' : `제 몸과 둘 틈보다 가깝습니다: ${t.down(x.self.gap)}`, s: x.self.s, at: x.self.at });
  const blank = [
    ...(bundle && r.od === null ? ['묶음의 지름을 모르는 토막이 있습니다. 그 토막이 부품과 다른 줄에 닿는지는 보지 않았습니다.'] : r.od === null ? ['바깥 지름을 넣지 않아 부품과 다른 줄에 닿는지 보지 않았습니다.'] : r.room === null ? ['둘 틈을 넣지 않아 닿는지만 보았습니다.'] : []),
    ...(bundle && r.bend === null ? [] : r.bend === null ? [looped.length ? `가장 작은 굽힘 반지름을 넣지 않아 급하게 굽었는지 말하지 않습니다. 되돌아가는 구간 ${looped.join(', ')}의 길이는 반지름에 따라 크게 달라집니다.` : '가장 작은 굽힘 반지름을 넣지 않아 급하게 굽었는지 말하지 않습니다.'] : r.by === 'in' && r.od === null ? ['굽은 안쪽의 반지름은 바깥 지름이 있어야 압니다. 급하게 굽었는지 말하지 않습니다.'] : []),
    ...(cut !== null || bundle || branch ? [] : [r.spare !== null ? '자를 길이를 내려면 두 끝에 물리는 길이를 넣으십시오.' : a === null || b === null ? '자를 길이를 내려면 두 끝에 물리는 길이와 여유를 넣으십시오.' : '자를 길이를 내려면 여유를 넣으십시오.']),
  ];
  return { long, cut, tight: { r: own[seg]!, seg, at: x.tight[seg]!.at, mid }, bad, blank, bent, shared: !!bundle || branch, near: x.near?.[0] ?? null, clamps: r.via.flatMap((via, i) => (via.dir ? [{ no: i + 1, s: before(i + 1), via }] : [])) };
}
/** 줄 하나의 머리말: 걸리는 것이 있는지, 답하지 못한 것이 있는지 */
export const headText = (v: Verdict): string => (v.bad.length ? `고칠 데 ${fmtCount(v.bad.length)}곳` : v.blank.length ? '본 것에서는 걸리는 데가 없지만, 답하지 못한 것이 있습니다' : '넣은 값으로 본 것에서는 걸리는 데가 없습니다');
export const radiusText = (r: number, t: Talk): string => (Number.isFinite(r) ? t.down(r) : '곧음');

/** 지름마다 자를 길이의 합. 적는 길이(올림한 것) × 개수를 더한다: 표의 수를 더한 것과 같다. 자를 길이나 지름을 모르는 줄은 left에 */
export function totals(runs: readonly Run[], got: readonly (Verdict | null)[], t: Talk): { list: { od: number; cut: number; many: number }[]; left: number } {
  const known = runs.flatMap((r, i) => { const v = got[i]; return v && v.cut !== null && r.od !== null ? [{ od: r.od, cut: t.upNum(v.cut) * r.many, many: r.many }] : []; }).sort((a, b) => a.od - b.od);
  const list: { od: number; cut: number; many: number }[] = [];
  for (const x of known) {
    const last = list[list.length - 1];
    if (last && x.od - last.od <= 1e-6 * x.od) [last.cut, last.many] = [last.cut + x.cut, last.many + x.many];
    else list.push({ ...x });
  }
  return { list, left: runs.length - known.length - got.filter((v) => v?.shared).length };
}

export const HOSE_LIMITS = [
  '두 끝과 지나갈 데를 잇는 매끈한 줄을 그려 잰 것입니다. 실제로 그 꼴로 놓이는지는 말하지 않습니다.',
  '부품을 돌아가는 길을 찾지 않습니다. 걸리면 지나갈 점이나 클램프를 더하십시오.',
  '끝과 클램프가 붙은 부품은 거기서 둘 틈만큼 떨어지는 데까지(많아야 바깥 지름의 세 배)는 닿아 있는 것으로 보고 빼고 잽니다.',
  '압력 · 전류 · 온도는 보지 않습니다. 꼬임은 「움직일 때」에서 각만 냅니다.',
] as const;
/** 지금 놓인 자리만 본 것이라는 말: 화면과, 움직일 때를 보지 않고 저장한 파일 */
export const STILL_NOTE = '「이 줄의 답」은 지금 놓인 자리에서만 잰 것입니다. 부품이 움직일 때는 「움직일 때」에서 따로 봅니다.';
export const STILL_ONLY = '지금 놓인 자리에서만 잰 길이입니다. 부품이 움직일 때 줄이 모자라거나 급하게 굽는지는 보지 않았습니다.';
/** 자를 길이의 셈 */
export const CUT_NOTE = '자를 길이 = (가운데 줄의 길이 + 두 끝에 물리는 길이) × (1 + 여유). 마지막 자리는 올림합니다.';
/** 굽힘 반지름을 지키지 못한 줄의 길이(628차) */
export const BENT_NOTE = '급하게 굽는 구간이 있는 줄의 길이입니다. 이대로 끊지 말고, 끝이나 지나갈 데를 옮겨 반지름을 지킨 뒤의 길이로 끊으십시오.';
/** 곧게 나갈 길이를 비웠을 때(628차) */
export const LEAD_NOTE = '끝에서 곧게 나갈 길이를 비워 두면 0으로 보고, 끝에서 바로 굽는 것으로 셈합니다.';

/** 3D에서 이 묶음이 그리는 것(doc.ts StepDoc.hose) */
export interface HoseMarks {
  readonly tagged: boolean;
  marks(v: Viewer3d): Annotation3d[];
  /** 627차: 움직여 보기의 자세나 기구가 바뀌었다 */
  reposed(): void;
}

// ───────────────────────── 남겨 두기 ─────────────────────────

type KeptEnd = { face: KeptFace; far: boolean; at: V3; rides?: Rides; tag?: string };
type KeptRun = Omit<Run, 'from' | 'to'> & { from: KeptEnd | null; to: KeptEnd | null };
const keyOf = (file: string): string => `opencad-step.hose.${file}`;
/** 구멍과 원통은 축을 따라 먼 쪽 끝인지, 평면은 나가는 쪽을 뒤집었는지 */
const farOf = (e: End): boolean => (e.other ? dot(sub(e.p, e.other.p), e.face.dir!) > 0 : dot(e.dir, e.face.dir!) < 0);
/** 이 브라우저에 남긴다. 넣은 것이 없으면 빈 목록으로. 남기지 못했으면 false */
export function keepRuns(file: string, runs: readonly Run[], harness: Harness | null = null): boolean {
  const end = (e: End | null): KeptEnd | null => e && { face: e.face, far: farOf(e), at: e.p, ...(e.rides ? { rides: e.rides } : {}), ...(e.tag ? { tag: e.tag } : {}) };
  try {
    const store = safeLocalStorage();
    const used = !!harness?.wires.length || runs.some((r) => r.from || r.to || r.via.length || r.od !== null);
    store?.setItem(keyOf(file), JSON.stringify({ v: 1, runs: used ? runs.map((r): KeptRun => ({ ...r, from: end(r.from), to: end(r.to) })) : [], ...(harness && (harness.wires.length || harness.spare !== null) ? { harness } : {}) }));
    return !!store;
  } catch {
    return false;
  }
}
const num = (v: unknown, least = 0): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= least ? v : null);
const vec = (v: unknown): v is V3 => Array.isArray(v) && v.length === 3 && v.every((c) => typeof c === 'number' && Number.isFinite(c));
/** 남긴 「함께 가는 것」: 그 이름의 그물이 그대로 있을 때만 */
const ridesOf = (v: unknown, bodies: readonly Body1[], nameOf: (mesh: string) => string): { rides?: Rides } => (v === 'still' ? { rides: v } : Array.isArray(v) && bodies.some((b) => b.mesh.id === v[0]) && nameOf(v[0] as string) === v[1] ? { rides: [v[0], v[1]] as Rides } : {});
/** 남긴 「다른 줄에 붙인 끝」: 그 줄이 있을 때만 */
const tieOf = (v: unknown, runs: readonly { id?: string }[]): Tie | null => { const t = v as Tie | null; return t && typeof t.run === 'string' && runs.some((r) => r.id === t.run) && (t.at === null || t.at === 'from' || t.at === 'to' || num(t.at) !== null) ? { run: t.run, at: t.at } : null; };
/** 남긴 줄들을 지금 파일에서 다시 잇는다. 찾지 못한 끝은 비우고(lost) 자리나 크기가 달라진 끝은 그 자리로 옮긴다(moved): 「줄 번호, 첫째 · 둘째」 */
export function keptRuns(file: string, bodies: readonly Body1[], kinds: readonly string[], nameOf: (mesh: string) => string, mm: number, near: number): { runs: Run[]; lost: [number, 0 | 1][]; moved: [number, 0 | 1][]; harness: Harness } | null {
  try {
    const x = JSON.parse(safeLocalStorage()?.getItem(keyOf(file)) ?? 'null') as { v: number; runs: KeptRun[]; harness?: Harness } | null;
    if (x?.v !== 1 || !Array.isArray(x.runs) || !x.runs.length) return null;
    const ends = x.runs.flatMap((r, i) => ([r.from, r.to] as const).flatMap((e, k) => (e && vec(e.at) && e.face && typeof e.face.name === 'string' && vec(e.face.at) ? [{ e, i, k: k as 0 | 1 }] : [])));
    const got = findFaces(ends.map(({ e }) => e.face), bodies, kinds, nameOf, near);
    const lost: [number, 0 | 1][] = [];
    const moved: [number, 0 | 1][] = [];
    const found = new Map<string, End>();
    ends.forEach(({ e, i, k }, n) => {
      const seen: Seen | null = got.faces[n]!;
      const body = seen && bodies.find((b) => b.mesh.id === seen.mesh);
      const made = body && endOf(body, seen.face, kinds, mm, e.at.map((v) => v / mm) as V3, nameOf(seen.mesh));
      if (!made) {
        lost.push([i, k]);
        return;
      }
      const end = farOf(made) !== e.far ? flipEnd(made) : made;
      // 평면은 누른 점 그대로라, 면이 옮겨 갔으면 그만큼 따라간다
      if (end.kind === 'flat') end.p = add(e.at, end.dir, dot(sub(seen!.use.at.map((v) => v * mm) as V3, e.at), end.dir));
      if (len(sub(end.p, e.at)) > near * mm) moved.push([i, k]);
      found.set(`${i} ${k}`, { ...end, ...ridesOf(e.rides, bodies, nameOf), ...(typeof e.tag === 'string' && e.tag ? { tag: e.tag } : {}) });
    });
    const runs = x.runs.map((r, i): Run => ({
      name: typeof r.name === 'string' ? r.name : '', from: found.get(`${i} 0`) ?? null, to: found.get(`${i} 1`) ?? null,
      via: (Array.isArray(r.via) ? r.via : []).flatMap((v): Via[] => {
        if (!v || !vec(v.p)) return [];
        const same = [...new Set(bodies.filter((b) => nameOf(b.mesh.id) === v.name).map((b) => b.part))];
        return [{ p: v.p, dir: vec(v.dir) ? v.dir : null, part: same[0] ?? '', name: String(v.name ?? ''), ...(vec(v.off) ? { off: v.off, lift: num(v.lift) } : {}), ...(same.length === 1 ? {} : { unsure: true as const }), ...ridesOf(v.rides, bodies, nameOf), ...(num(v.mark) === null ? {} : { mark: num(v.mark) }) }];
      }),
      ...(typeof r.id === 'string' ? { id: r.id } : {}), ...(Array.isArray(r.ties) ? { ties: [tieOf(r.ties[0], x.runs), tieOf(r.ties[1], x.runs)] as [Tie | null, Tie | null] } : {}),
      od: num(r.od, 1e-9), bend: num(r.bend, 1e-9), by: r.by === 'mid' ? 'mid' : 'in', room: num(r.room), grips: [num(r.grips?.[0]), num(r.grips?.[1])], ...(num(r.leads?.[0]) === null && num(r.leads?.[1]) === null ? {} : { leads: [num(r.leads?.[0]), num(r.leads?.[1])] as [number | null, number | null] }), spare: num(r.spare), ...(num(r.cutNow, 1e-9) === null ? {} : { cutNow: num(r.cutNow, 1e-9) }), many: Math.max(1, Math.round(num(r.many, 1) ?? 1)),
    }));
    const kept = x.harness;
    const wires = (Array.isArray(kept?.wires) ? kept.wires : []).filter((w) => w && [w.name, w.from, w.to].every((s) => typeof s === 'string')).map((w): Wire => ({ name: w.name, from: w.from, to: w.to, od: num(w.od, 1e-9), bend: num(w.bend, 1e-9) }));
    return { runs, lost, moved, harness: { wires, spare: num(kept?.spare) } };
  } catch {
    return null;
  }
}
