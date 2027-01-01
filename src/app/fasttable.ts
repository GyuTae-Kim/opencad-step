/**
 * 체결 부품 표의 셈(593차 — 순수, DOM 없음): 형상에서 읽은 것(fasten.ts)을 부품 이름(fastname.ts)과 견줘 종류와 규격을 정하고, 볼트마다 지나는 부품 · 조이는 두께 · 물린 길이를 셈하고, 살 목록과 볼트의 줄로 묶는다.
 * 제품 탭의 묶음(fastview.ts)과 CSV · PDF(fastpaper.ts)가 이 줄을 함께 쓴다.
 *
 * - 형상이 먼저다. 이름은 형상만으로 가를 수 없는 것(공구 홈이 없는 둥근 머리 · 둥근 막대 · 고리)을 정할 때와, 잰 것과 다른지 견줄 때만 쓴다. 어느 쪽으로도 모르면 「모름」이고 살 목록에 넣지 않는다
 * - 공구 홈이 없는 둥근 머리와 막대는 너트가 끼워져 있거나 자루보다 가는 구멍(골지름으로 그린 나사 구멍)에 들었으면 볼트다. 고리는 볼트의 머리나 너트에 붙어 끼워졌거나 이름이 와셔일 때 와셔다
 * - 턱이 진 축의 가는 데에 꼭 맞은 구멍은 굵은 데보다 가늘어도 나사 구멍이 아니다(617차 — 축에 끼운 베어링을 스터드의 나사 구멍이라 했다). 그 가는 데가 나사의 골지름과 같고 둥근 몸도 아니면 스터드인지 축인지 모른다고 한다
 * - 네모 토막으로 그린 너트처럼 꼴이 다른 것도, 이름이 너트이고 볼트가 꼭 맞게 물렸으면 너트다(와셔도 이름이 와셔이고 얇으면)
 * - 조이는 두께는 머리 밑(접시머리는 머리 위)에서 첫 너트나 나사 구멍의 입구까지. 거기 든 부품들의 두께를 더한 것보다 길면 그만큼 살이 없는 틈이다
 * - 살펴볼 것(flags)은 두 값을 견준 사실이고, 좋고 나쁨의 한계는 사용자가 넣은 것뿐이다
 */
import type { PartAsk } from './bom';
import type { StepDoc } from './doc';
import type { FastenRequest, FastenResult, Found, Head, Pass } from './fasten';
import { type Named, readName, type Size, sizeOf, threadRange } from './fastname';
import { fitAsk, type FitSide, sidesOf } from './fittable';

export type Kind = 'bolt' | 'set' | 'stud' | 'nut' | 'washer' | 'pin' | 'rivet';
/** 이름과 다른 것: 호칭 · 길이 · 종류. name은 이름에 적힌 값, got은 잰 값(d와 long은 장면 단위) */
export interface Clash {
  what: 'd' | 'long' | 'kind';
  name: string | number;
  got: number;
}
/** 모르는 까닭: step 턱이 진 둥근 봉의 가는 데가 나사의 골지름이고 거기 꼭 맞은 구멍에 듦, head 둥근 머리에 공구 홈이 없음, slot 둥근 막대의 끝에 공구 홈이 있는데 나사 구멍에 들지 않음, rod 둥근 막대가 두 부품에 끼워짐, hex 구멍 난 육각 기둥인데 맞변과 구멍이 나사의 규격이 아니고 볼트에 끼워 있지도 않음, name 이름은 체결 부품인데 형상이 그 꼴이 아님 */
export type Doubt = 'head' | 'slot' | 'rod' | 'step' | 'hex' | 'name';
/** 체결 부품 하나 */
export interface Item {
  seat: number;
  side: FitSide;
  kind: Kind | null;
  doubt?: Doubt;
  head?: Head;
  /** 공구 홈을 그리지 않은 머리 */
  plain?: true;
  /** 육각이나 둥근 고리로 그리지 않아 이름으로 본 너트 · 와셔 */
  named?: true;
  size: Size | null;
  /** 잰 지름 · 길이(너트와 와셔는 두께) · 머리의 폭이나 바깥지름 · 머리의 높이 */
  d: number;
  long: number;
  wide: number;
  high: number;
  thread?: true;
  shoulder?: number;
  clash: Clash[];
  found: Found | null;
}
/** 살펴볼 것과 두 값: loose 너트도 나사 구멍도 없음, buried 끝 둘레에 살은 있음, short 나사 구멍에 물린 길이가 지름보다 짧음, hidden 끝이 너트 안, floor 끝이 막힌 구멍의 바닥을 지남, side 와셔가 한쪽에만, gap 살이 없는 틈, nut 너트의 호칭이 다름 */
export interface Flag {
  what: 'loose' | 'buried' | 'short' | 'hidden' | 'floor' | 'side' | 'gap' | 'nut';
  a: number | string;
  b: number | string;
}
/** 볼트 하나가 조인 것 */
export interface Joint {
  bolt: Item;
  /** 나사의 지름: 골지름으로 그린 자루면 호칭 */
  thread: number;
  /** 조인 부품들(머리 쪽부터) */
  parts: number[];
  /** 와셔: 머리 쪽 · 너트 쪽 */
  washers: [number[], number[]];
  /** 물린 것들 */
  into: { seat: number; how: 'nut' | 'tap'; long: number; /** passes의 몇째인지 */ at: number }[];
  /** 그 가운데 모자 너트 */
  caps: number[];
  grip: number | null;
  held: number | null;
  /** 끝이 나온 길이(음수면 덜 나왔다). 막힌 구멍이면 null이고 room이 끝에서 바닥까지 */
  out: number | null;
  room: number | null;
  flags: Flag[];
  passes: Pass[];
}

/** 보이는 그물들 → 검사 워커의 물음(끼움 표와 같은 형상과 자리) */
export function fastenAsk(d: Pick<StepDoc, 'scene' | 'faces' | 'edges'>, shown: (id: string) => boolean): { ask: Omit<FastenRequest, 'id'>; ids: string[]; skipped: number } {
  const { ask, ids, skipped } = fitAsk(d, shown);
  return { ask: { ...ask, type: 'fasteners' }, ids, skipped };
}

/** 구멍이 자루와 겹친다(골지름으로 그린 나사 구멍) · 같은 지름까지 */
const cuts = (p: Pass, d: number): boolean => p.make !== 'nut' && p.make !== 'ring' && p.d <= 0.97 * d && !p.on;
const snug = (p: Pass, d: number): boolean => p.make !== 'nut' && p.make !== 'ring' && p.d <= 1.005 * d;

/** 볼트 하나: 지나는 것들에서 물린 것과 조인 것을 가른다. d는 나사의 지름(골지름으로 그린 자루면 호칭) */
function jointOf(bolt: Item, x: Found, passes: Pass[], d: number): Joint {
  const L = x.hi;
  const near = Math.max(0.01 * d, L * 1e-5);
  const out: Joint = { bolt, thread: d, parts: [], washers: [[], []], into: [], caps: [], grip: null, held: null, out: null, room: null, flags: [], passes };
  const n = passes.length;
  const all = passes.map((_, i) => i);
  /** 너트와 골지름의 구멍, 그 밖의 조이는 살 */
  const holds = all.filter((i) => passes[i]!.make === 'nut' || cuts(passes[i]!, d));
  const mid = all.filter((i) => passes[i]!.make !== 'nut' && passes[i]!.make !== 'ring' && !cuts(passes[i]!, d));
  const [first, last] = [mid[0] ?? -1, mid[mid.length - 1] ?? -1];
  /** 물린 것들: 끝 쪽 묶음과, 스터드면 앞쪽 묶음 */
  let [front, tail]: [number[], number[]] = [[], []];
  if (bolt.kind === 'stud') {
    front = mid.length ? holds.filter((i) => i < first) : holds.slice(0, holds.length > 1 ? 1 : 0);
    tail = mid.length ? holds.filter((i) => i > last) : holds.slice(front.length);
    if (!holds.length && n && snug(passes[n - 1]!, d)) tail = [n - 1];
    if (!tail.length) [front, tail] = [[], front];
  } else if (passes.some((p) => p.make === 'nut')) {
    tail = holds.filter((i) => i > last);
    if (!tail.length) tail = holds.filter((i) => i > first);
    if (!tail.length) tail = holds;
  } else if (n && snug(passes[n - 1]!, d)) {
    tail = [n - 1];
    for (let i = n - 2; i >= 0 && cuts(passes[i]!, d); i--) tail.unshift(i);
  }
  const over = (p: Pass): number => Math.max(0, Math.min(p.hi, L) - Math.max(p.lo, 0));
  out.into = [...front, ...tail].map((i) => ({ seat: passes[i]!.seat, how: passes[i]!.make === 'nut' ? 'nut' : 'tap', long: over(passes[i]!), at: i }));
  const [a, b] = [front.length ? passes[front[front.length - 1]!]!.hi : 0, tail.length ? passes[tail[0]!]!.lo : null];
  const rest = all.filter((i) => !front.includes(i) && !tail.includes(i));
  // 와셔: 머리(앞 너트)와 너트에서 차례로 붙어 있는 고리
  const ring = (i: number): boolean => {
    const p = passes[i]!;
    return p.make === 'ring' && p.d <= 1.45 * d && p.hi - p.lo <= 0.55 * d;
  };
  const chain = (order: number[], at: number, from: (p: Pass) => number, to: (p: Pass) => number): number[] => {
    const got: number[] = [];
    let h = at;
    for (const i of order) {
      const p = passes[i]!;
      if (!ring(i) || Math.abs(from(p) - h) > Math.max(0.12 * d, 0.4 * (p.hi - p.lo))) break;
      got.push(i);
      h = to(p);
    }
    return got;
  };
  /** 스터드의 한쪽만 물렸으면 조이는 것이 없다 */
  const open = bolt.kind === 'stud' && !front.length;
  if (!open) out.washers[0] = chain(rest, a, (p) => p.lo, (p) => p.hi);
  if (b !== null && passes[tail[0]!]!.make === 'nut') out.washers[1] = chain(rest.filter((i) => !out.washers[0].includes(i)).reverse(), b, (p) => p.hi, (p) => p.lo).reverse();
  const set = new Set(out.washers.flat());
  out.parts = rest.filter((i) => !set.has(i)).map((i) => passes[i]!.seat);
  if (b !== null) {
    if (!open && (bolt.kind !== 'set' || rest.length)) out.grip = b - a;
    out.held = out.into.reduce((m, q) => m + q.long, 0);
    const end = passes[tail[tail.length - 1]!]!;
    if (end.blind) out.room = end.hi - L;
    else out.out = L - end.hi;
    if (out.room !== null && out.room < -near) out.flags.push({ what: 'floor', a: -out.room, b: end.hi - end.lo });
    // 살이 없는 틈
    let [h, bare] = [a, 0];
    for (const i of rest) {
      const p = passes[i]!;
      bare += Math.max(0, Math.min(p.lo, b) - h);
      h = Math.max(h, Math.min(p.hi, b));
    }
    bare += Math.max(0, b - h);
    // 두 너트 사이가 빈 전산볼트는 흔한 꼴이다
    if (rest.length && out.grip !== null && bolt.kind !== 'stud' && bare > near * 2) out.flags.push({ what: 'gap', a: bare, b: out.grip });
    for (const l of [front, tail]) {
      const long = l.reduce((m, i) => m + over(passes[i]!), 0);
      if (l.length && l.every((i) => passes[i]!.make !== 'nut') && long < d * 0.999) out.flags.push({ what: 'short', a: long, b: d });
    }
    if (end.make === 'nut' && L < end.hi - near / 10) out.flags.push({ what: 'hidden', a: end.hi - L, b: end.hi - end.lo });
    if (end.make === 'nut' && !out.washers[0].length !== !out.washers[1].length) out.flags.push({ what: 'side', a: out.washers[0].length, b: out.washers[1].length });
  } else if (bolt.kind !== 'stud') out.flags.push({ what: x.buried ? 'buried' : 'loose', a: '', b: '' });
  out.washers = out.washers.map((l) => l.map((i) => passes[i]!.seat)) as Joint['washers'];
  return out;
}

export interface Fastened {
  items: Item[];
  joints: Joint[];
  /** 바디마다의 번호와 이름 */
  sideOf(seat: number): FitSide;
}
/** 읽은 꼴들 → 체결 부품과 볼트마다의 답. mm은 장면 단위 하나가 몇 mm인지(모르면 NaN) */
export function fastened(r: Pick<FastenResult, 'list'>, ids: readonly string[], parts: Pick<PartAsk, 'list'>, nameOf: (id: string) => string, mm: number): Fastened {
  const sides = sidesOf(parts);
  const sideOf = (seat: number): FitSide => sides.get(ids[seat]!) ?? { no: null, name: nameOf(ids[seat]!), body: 0 };
  /** 바디가 여럿인 부품의 놓인 자리 하나에 든 바디들 */
  const own = new Map<string, readonly string[]>();
  const text = new Map<string, string>();
  for (const p of parts.list) for (const place of p.places) for (const id of place) {
    own.set(id, place);
    text.set(id, `${p.name} ${p.id}`);
  }
  const known = Number.isFinite(mm);
  const names = new Map<string, Named>();
  const read = (id: string): Named => {
    const t = `${text.get(id) ?? ''}${(own.get(id)?.length ?? 1) > 1 || !text.has(id) ? ` ${nameOf(id)}` : ''}`;
    const had = names.get(t);
    if (had) return had;
    const x = readName(t);
    if (x.bare && known) Object.assign(x, { d: x.d! * mm, long: x.long! * mm });
    names.set(t, x);
    return x;
  };
  const bySeat = new Map(r.list.map((x) => [x.seat, x]));
  const items = new Map<number, Item>();
  const joints: Joint[] = [];

  /** 규격을 고르고 이름과 견준다 */
  const make = (x: Found, kind: Kind | null, named: Named, more: Partial<Item> = {}): Item => {
    const screw = kind === 'bolt' || kind === 'set' || kind === 'stud';
    const across = x.make === 'nut' || x.head === 'hex' ? x.wide * mm : undefined;
    const size = known && (screw || kind === 'nut') ? sizeOf(x.d * mm, { hole: kind === 'nut', hex: across, want: named.d }) : null;
    const it: Item = { seat: x.seat, side: sideOf(x.seat), kind, ...(x.head ? { head: x.head } : {}), size, d: x.d, long: x.hi - x.lo, wide: x.wide, high: x.high, ...(x.thread ? { thread: true as const } : {}), ...(x.shoulder ? { shoulder: x.shoulder } : {}), clash: [], found: x, ...more };
    if (known && kind && named.d !== undefined) {
      const at = x.d * mm;
      const [low, top] = threadRange(named.d);
      const ok = screw ? at >= low && at <= top : kind === 'nut' ? at >= low * 1.01 && at <= named.d * 1.03 : kind === 'washer' ? at >= named.d * 0.99 && at <= named.d * 1.35 : Math.abs(at - named.d) <= 0.02 * named.d;
      if (!ok) it.clash.push({ what: 'd', name: named.label!, got: x.d });
      const long = it.long * mm;
      if (named.long && kind !== 'nut' && kind !== 'washer' && Math.abs(long - named.long) > Math.max(0.2, 0.015 * named.long)) it.clash.push({ what: 'long', name: named.long / mm, got: it.long });
    }
    const says = named.kind;
    if (says && ((x.make === 'nut' && says !== 'nut') || ((x.make === 'bolt' || x.make === 'set') && (says === 'nut' || says === 'washer')) || (x.make === 'ring' && kind === 'washer' && says !== 'washer' && says !== 'nut' && says !== 'bolt'))) it.clash.push({ what: 'kind', name: says, got: 0 });
    return it;
  };
  const put = (it: Item): void => {
    items.set(it.seat, it);
  };
  /** 나사의 지름: 골지름으로 그린 자루면 호칭으로 */
  const threadOf = (it: Item): number => (it.size && known ? Math.max(it.d, it.size.d / mm) : it.d);

  for (const seen of r.list) {
    if (seen.make === 'nut' || seen.make === 'ring') continue;
    let x = seen;
    const named = read(ids[x.seat]!);
    const passes = (x.passes ?? []).map((q): Pass => {
      const p = { ...q };
      // 「너트 플레이트」처럼 다른 말로 끝나는 이름은 그 부품이 아니다
      const other = p.make ? {} : read(ids[p.seat]!);
      const says = other.sure && other.kind;
      return says === 'nut' && snug(p, x.d) ? { ...p, make: 'nut' } : says === 'washer' && p.d <= 1.45 * x.d && p.hi - p.lo <= 0.55 * x.d ? { ...p, make: 'ring' } : p;
    });
    const says = named.kind;
    // 머리나 공구 홈 · 이름 · 그린 나사산이 있으면 나사이고, 가는 데는 골지름으로 그린 나사부다
    const sure = (x.make !== 'rod' && x.make !== 'head') || x.thread || says === 'stud' || says === 'bolt';
    const minor = (p: Pass): boolean => { const q = known ? sizeOf(p.on! * mm, { want: x.d * mm }) : null; return !!q?.minor && Math.abs(q.d - x.d * mm) <= 0.01 * q.d; };
    const nut = passes.some((p) => p.make === 'nut');
    let unsure = false;
    // 멈춤 너트를 끼운 축: 나사는 너트가 물린 가는 데이고 굵은 데는 어깨다
    const thin = sure ? undefined : passes.find((p) => p.make === 'nut' && p.on && !minor(p))?.on;
    for (const p of passes) {
      if (!p.on) continue;
      const bare = !sure && p.make !== 'nut' && p.make !== 'ring' && (p.round || !minor(p) || !nut);
      if (bare && !p.round && minor(p)) unsure = true;
      if (!bare) delete p.on;
    }
    const held = nut || passes.some((p) => cuts(p, x.d));
    if (thin) x = { ...x, d: thin, shoulder: x.d };
    const kind: Kind | null = x.make === 'bolt' ? 'bolt' : x.make === 'set' ? (held || says === 'bolt' || passes.some((p) => snug(p, x.d)) ? 'set' : null) : says === 'rivet' || says === 'pin' ? says : x.make === 'head' ? (held || says === 'bolt' ? 'bolt' : null) : held || says === 'stud' || says === 'bolt' ? 'stud' : null;
    if (!kind && x.make === 'rod' && !unsure) {
      // 두 부품의 구멍에 꼭 맞게 든 짧은 막대만 물어볼 거리다. 나머지는 축이나 봉이다
      const tight = new Set(passes.filter((p) => p.d <= 1.05 * x.d).map((p) => p.seat));
      if (tight.size < 2 || x.hi > 12 * x.d) continue;
    }
    const it = make(x, kind, named, { ...(kind ? {} : { doubt: unsure && x.make === 'rod' ? ('step' as const) : x.make === 'head' ? ('head' as const) : x.make === 'set' ? ('slot' as const) : ('rod' as const) }), ...(x.make === 'head' && kind === 'bolt' ? { plain: true as const } : {}) });
    put(it);
    if (kind === 'bolt' || kind === 'set' || kind === 'stud') joints.push(jointOf(it, x, passes, threadOf(it)));
  }
  for (const x of r.list) if (x.make === 'nut') put(make(x, 'nut', read(ids[x.seat]!)));
  // 이름으로 본 너트와 와셔: 치수는 볼트가 지나는 구멍에서
  for (const j of joints)
    for (const p of j.passes) {
      const nut = p.make === 'nut' && j.into.some((q) => q.seat === p.seat);
      if (items.has(p.seat) || bySeat.has(p.seat) || !(nut || j.washers.flat().includes(p.seat))) continue;
      put({ seat: p.seat, side: sideOf(p.seat), kind: nut ? 'nut' : 'washer', named: true, size: j.bolt.size && { label: j.bolt.size.label, d: j.bolt.size.d }, d: p.d, long: p.hi - p.lo, wide: 0, high: 0, clash: [], found: null });
    }
  // 볼트에 붙은 고리와, 이름이 와셔인 고리
  for (const j of joints)
    for (const seat of j.washers.flat()) {
      const x = bySeat.get(seat);
      if (x?.make === 'ring' && x.wide <= 4.2 * threadOf(j.bolt) && !items.has(seat)) put(make(x, 'washer', read(ids[seat]!), { size: j.bolt.size && { label: j.bolt.size.label, d: j.bolt.size.d } }));
    }
  for (const x of r.list) if (x.make === 'ring' && !items.has(x.seat) && read(ids[x.seat]!).kind === 'washer') {
    const it = make(x, 'washer', read(ids[x.seat]!));
    const { d, label } = read(ids[x.seat]!);
    put({ ...it, size: d === undefined || it.clash.length ? null : { d, label: label! } });
  }
  // 구멍만으로 호칭을 모르는 너트는 끼워진 볼트의 것으로
  for (const j of joints)
    for (const q of j.into) {
      const nut = items.get(q.seat);
      if (nut?.kind === 'nut' && !nut.size && j.bolt.size && nut.d <= 1.01 * j.thread && nut.d >= 0.72 * j.thread) nut.size = { label: j.bolt.size.label, d: j.bolt.size.d, ...(nut.d < 0.97 * j.thread ? { minor: true as const } : {}) };
    }
  for (const j of joints) j.caps = j.into.flatMap((q) => (items.get(q.seat)?.found?.cap ? [q.seat] : []));
  const worn = new Set(joints.flatMap((j) => j.into.map((q) => q.seat)));
  for (const it of items.values()) if (it.kind === 'nut' && !it.size && !worn.has(it.seat) && read(ids[it.seat]!).kind !== 'nut') Object.assign(it, { kind: null, doubt: 'hex' });
  // 너트의 호칭이 볼트와 다른 것
  for (const j of joints) {
    const nut = j.into.map((q) => items.get(q.seat)).find((q) => q?.kind === 'nut' && q.size && j.bolt.size && q.size.d !== j.bolt.size.d);
    if (nut) j.flags.push({ what: 'nut', a: nut.size!.label, b: j.bolt.size!.label });
  }
  // 한 부품에 볼트나 너트 하나와 고리들만 있으면(스프링 와셔가 붙은 볼트 · 나일론 링) 그 하나로 센다
  const bodies = new Map<readonly string[], number[]>();
  ids.forEach((id, i) => {
    const place = own.get(id);
    if (place && place.length > 1) bodies.set(place, [...(bodies.get(place) ?? []), i]);
  });
  for (const [place, seats] of bodies) {
    const main = seats.filter((i) => items.get(i)?.kind && items.get(i)!.kind !== 'washer');
    if (main.length !== 1 || seats.length !== place.length) continue;
    if (seats.every((i) => i === main[0] || bySeat.get(i)?.make === 'ring')) for (const i of seats) if (i !== main[0]) items.delete(i);
  }
  // 이름은 체결 부품이고 호칭까지 적혔는데 형상이 그 꼴이 아닌 것
  const seen = new Set<readonly string[] | string>();
  ids.forEach((id, i) => {
    const place = own.get(id) ?? id;
    if (items.has(i)) seen.add(place);
  });
  ids.forEach((id, i) => {
    const place = own.get(id) ?? id;
    const named = seen.has(place) ? {} : read(id);
    if (!named.kind || !named.sure || named.d === undefined) return;
    seen.add(place);
    put({ seat: i, side: sideOf(i), kind: null, doubt: 'name', size: null, d: 0, long: 0, wide: 0, high: 0, clash: [{ what: 'kind', name: named.kind, got: 0 }], found: null });
  });
  return { items: [...items.values()].sort((p, q) => p.seat - q.seat), joints, sideOf };
}

/** 살 목록의 한 줄: 종류 · 규격 · 길이가 같은 것들 */
export interface BuyRow {
  first: Item;
  items: Item[];
  /** 부품표의 번호들과 이름들 */
  nos: number[];
  names: string[];
}
/** 볼트의 한 줄: 같은 부품을 같은 두께로 조인 볼트들 */
export interface JointRow {
  first: Joint;
  list: Joint[];
}
const ORDER: readonly (Kind | null)[] = ['bolt', 'set', 'stud', 'nut', 'washer', 'pin', 'rivet', null];
const HEADS: readonly (Head | undefined)[] = ['hex', 'socket', 'cheese', 'sunk', 'pan', undefined];
const same = (a: number | null, b: number | null, by: number): boolean => (a === null || b === null ? a === b : Math.abs(a - b) <= by);

export function buyRows(items: readonly Item[]): BuyRow[] {
  const groups = new Map<string, BuyRow[]>();
  for (const x of items) {
    const key = [x.kind, x.doubt, x.head, x.plain, x.named, x.size?.label ?? '', x.size?.minor ?? '', x.kind === null ? (x.side.no ?? x.side.name) : '', x.clash.map((c) => `${c.what}${c.name}`).join()].join('|');
    const list = groups.get(key) ?? [];
    groups.set(key, list);
    const by = Math.max(x.long, x.d) * 1e-4;
    let had = list.find(({ first: q }) => same(q.d, x.d, by) && same(q.long, x.long, by) && (x.kind !== 'washer' || same(q.wide, x.wide, by)));
    if (!had) list.push((had = { first: x, items: [], nos: [], names: [] }));
    had.items.push(x);
    if (x.side.no !== null && !had.nos.includes(x.side.no)) had.nos.push(x.side.no);
    if (!had.names.includes(x.side.name)) had.names.push(x.side.name);
  }
  const rank = (r: BuyRow): number[] => [ORDER.indexOf(r.first.kind), HEADS.indexOf(r.first.head), r.first.size?.d ?? r.first.d, r.first.long, r.first.wide];
  for (const r of [...groups.values()].flat()) r.nos.sort((a, b) => a - b);
  return [...groups.values()].flat().sort((p, q) => {
    const [a, b] = [rank(p), rank(q)];
    const i = a.findIndex((v, k) => v !== b[k]);
    return i < 0 ? 0 : a[i]! - b[i]!;
  });
}

export function jointRows(joints: readonly Joint[], sideOf: (seat: number) => FitSide): JointRow[] {
  const groups = new Map<string, JointRow[]>();
  const name = (seat: number): string => {
    const s = sideOf(seat);
    return `${s.no ?? s.name}/${s.body}`;
  };
  for (const j of joints) {
    const key = [name(j.bolt.seat), j.parts.map(name).join(), j.into.map((q) => q.how + name(q.seat)).join(), j.washers.map((l) => l.map(name).join()).join(';'), j.flags.map((f) => f.what).join()].join('|');
    const list = groups.get(key) ?? [];
    groups.set(key, list);
    const by = j.bolt.d * 1e-3;
    const had = list.find(({ first: q }) => same(q.grip, j.grip, by) && same(q.held, j.held, by) && same(q.out, j.out, by) && same(q.room, j.room, by));
    if (had) had.list.push(j);
    else list.push({ first: j, list: [j] });
  }
  const rank = ({ first: j }: JointRow): number => sideOf(j.bolt.seat).no ?? 1e9;
  return [...groups.values()].flat().sort((p, q) => rank(p) - rank(q) || (p.first.grip ?? Infinity) - (q.first.grip ?? Infinity));
}

/** 사용자가 넣은 한계: 나사 구멍에 물린 길이 ÷ 지름의 최소, 너트 밖으로 나온 길이의 최소와 최대(장면 단위). 없으면 null */
export interface FastLimits {
  held: number | null;
  least: number | null;
  most: number | null;
}
export type FastFault = 'held' | 'least' | 'most';
export function boltFaults(j: Joint, l: FastLimits): FastFault[] {
  const tapped = j.into.length > 0 && j.into.every((q) => q.how === 'tap');
  const nut = j.into.some((q) => q.how === 'nut') && j.out !== null;
  const by = j.thread * 1e-6;
  return [
    ...(tapped && l.held !== null && j.held! < l.held * j.thread - by ? (['held'] as const) : []),
    ...(nut && l.least !== null && j.out! < l.least - by ? (['least'] as const) : []),
    ...(nut && l.most !== null && j.out! > l.most + by ? (['most'] as const) : []),
  ];
}
