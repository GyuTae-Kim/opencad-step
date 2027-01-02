/**
 * 여러 가닥의 배선: 물음과 말(628차 — 순수, DOM 없음). 끝의 이름, 가닥의 표 읽기, 가닥마다 자를 길이와 토막마다 묶음의 지름을 말로 옮기기. 셈은 wires.ts(워커), 화면은 wiresview.ts, 파일은 hosepaper.ts.
 *
 * - 바깥 지름 · 굽힘 반지름 · 여유는 앱이 지어내지 않는다. 비었으면 그것이 드는 답을 내지 않고 무엇이 비었는지 말한다
 * - 짧게 끊게 하거나 구멍을 작게 뚫게 하지 않는다: 길이와 「들어가는 지름」은 올림하고, 「이보다 작을 수는 없는 지름」은 내림한다
 * - 표에 읽지 못한 줄이 하나라도 있으면 나머지로 답하지 않는다: 빠진 가닥만큼 묶음이 가늘어진다. 소수의 쉼표와 칸을 나누는 쉼표를 가릴 수 없으면 묻는다
 */
import { fmtCount } from './format';
import { len, sub } from './hose';
import type { Run, Talk } from './hoseask';
import type { NetAsk, Stuck } from './hosenear';
import type { Lost, NetDone, Part } from './wires';
import type { V3 } from '../math';

/** 가닥 하나(mm). 지름과 굽힘 반지름(굽은 안쪽에서 잰 값)은 넣지 않았으면 null */
export interface Wire {
  name: string;
  from: string;
  to: string;
  od: number | null;
  bend: number | null;
}
export interface Harness {
  wires: Wire[];
  /** 가닥의 여유(%) */
  spare: number | null;
}

// ───────────────────────── 끝의 이름 ─────────────────────────

/** 이름이 붙은 끝 하나: 같은 이름이 한자리에 여럿(줄 둘이 같은 커넥터에서 나감)이면 하나다 */
export interface Term {
  tag: string;
  /** 부품의 이름 */
  name: string;
  at: { run: number; end: 0 | 1; p: V3 }[];
  /** 같은 이름이 다른 자리에도 있는지 */
  twice: boolean;
}
export function termsOf(runs: readonly Run[]): Term[] {
  const out: Term[] = [];
  runs.forEach((r, run) => ([r.from, r.to] as const).forEach((e, k) => {
    const tag = e?.tag?.trim();
    if (!e || !tag) return;
    const had = out.find((t) => t.tag === tag);
    const at = { run, end: k as 0 | 1, p: e.p };
    if (!had) out.push({ tag, name: e.name, at: [at], twice: false });
    else {
      if (len(sub(had.at[0]!.p, e.p)) > 1e-3) had.twice = true;
      had.at.push(at);
    }
  }));
  return out;
}
/** 이름이 없는 끝에 이름을 붙인다: 같은 자리의 끝이 있으면 그 이름, 아니면 아직 쓰지 않은 「E」와 번호 */
export function nameEnds(runs: readonly Run[]): void {
  const ends = runs.flatMap((r) => [r.from, r.to].flatMap((e) => (e ? [e] : [])));
  for (const e of ends) {
    if (e.tag) continue;
    const same = ends.find((x) => x.tag && len(sub(x.p, e.p)) < 1e-3);
    let n = 1;
    while (ends.some((x) => x.tag === `E${n}`)) n++;
    e.tag = same?.tag ?? `E${n}`;
  }
}
export function netAsk(runs: readonly Run[], h: Harness): NetAsk {
  const twice = new Set(termsOf(runs).filter((t) => t.twice).map((t) => t.tag));
  const tag = (e: Run['from']): { tag: string; twice?: true } | null => { const s = e?.tag?.trim(); return s ? { tag: s, ...(twice.has(s) ? { twice: true as const } : {}) } : null; };
  return { tags: runs.map((r) => [tag(r.from), tag(r.to)] as const), wires: h.wires.map((w) => ({ from: w.from, to: w.to, od: w.od, R: w.bend === null || w.od === null ? null : w.bend + w.od / 2 })) };
}

// ───────────────────────── 표 읽기 ─────────────────────────

/** 머리글로 아는 칸. 우리 파일의 다섯 언어와 흔한 말 */
const HEADS: readonly (readonly [keyof Wire | 'skip', RegExp])[] = [
  ['bend', /굽힘|bend|bieg|曲げ|弯曲/i],
  ['od', /지름|직경|외경|diam|durchmesser|\bo\.?d\b|ø|外径|直径|径/i],
  ['from', /^(?:첫 끝|시작|출발|from|first end|start|von|erstes ende|始端|から|起始端|起点)/i],
  ['to', /^(?:뒤 끝|도착|to\b|far end|end$|nach|bis|hinteres ende|終端|まで|末端|终点)/i],
  ['name', /^(?:이름|가닥|전선|name|wire|cable|ader|leitung|名前|線|電線|名称|导线|线)/i],
];
const EMPTY = /^[-–—]?$/;
const SIZE = /^(\d+(?:[.,]\d+)?|[.,]\d+)\s*(mm|in|inch|"|″)?$/i;
/** 읽지 못한 줄과 그 까닭 */
export interface BadRow {
  row: number;
  why: 'few' | 'many' | 'number' | 'comma' | 'zero';
}
export const BAD_ROW: Record<BadRow['why'], string> = {
  few: '이름과 두 끝이 있어야 합니다',
  many: '칸이 너무 많습니다',
  number: '지름이나 굽힘 반지름을 수로 읽지 못했습니다',
  zero: '지름과 굽힘 반지름은 0보다 커야 합니다',
  comma: '쉼표가 소수점인지 칸을 나눈 것인지 알 수 없습니다. 쌍반점(;)으로 나눠 적으십시오',
};
/**
 * 표의 줄들 → 가닥들. 머리글이 있으면 그 이름으로 칸을 찾고, 없으면 이름 · 첫 끝 · 뒤 끝 · 바깥 지름 · 굽힘 반지름의 차례다. unit은 화면 단위 하나가 몇 mm인지(머리글이나 칸에 단위가 적혀 있으면 그것이 앞선다).
 * comma는 칸을 쉼표로 나눈 표인지
 */
export function readWires(rows: readonly (readonly string[])[], unit: number, comma: boolean): { wires: Wire[]; bad: BadRow[] } {
  const wires: Wire[] = [];
  const bad: BadRow[] = [];
  const clean = rows.map((r) => r.map((c) => c.normalize('NFKC').trim()));
  const head = clean.findIndex((r) => r.some((c) => c));
  const col: Partial<Record<keyof Wire, number>> = {};
  const units: Partial<Record<keyof Wire, number>> = {};
  const first = clean[head] ?? [];
  first.forEach((c, x) => {
    const key = HEADS.find(([, re]) => re.test(c))?.[0] as keyof Wire | undefined;
    if (!key || col[key] !== undefined) return;
    col[key] = x;
    const u = /\((mm|in|inch)\)/i.exec(c)?.[1]?.toLowerCase();
    if (u) units[key] = u === 'mm' ? 1 : 25.4;
  });
  const named = col.from !== undefined && col.to !== undefined;
  const at: Partial<Record<keyof Wire, number>> = named ? col : { name: 0, from: 1, to: 2, od: 3, bend: 4 };
  const size = (c: string, key: 'od' | 'bend'): number | null | BadRow['why'] => {
    if (EMPTY.test(c)) return null;
    const m = SIZE.exec(c);
    if (!m) return 'number';
    const v = Number(m[1]!.replace(',', '.'));
    if (!(v > 0)) return 'zero';
    return v * (m[2] ? (/^mm$/i.test(m[2]) ? 1 : 25.4) : ((named && units[key]) || unit));
  };
  clean.forEach((r, y) => {
    if (y < head || (named && y === head) || !r.some((c) => c)) return;
    const fail = (why: BadRow['why']): void => {
      bad.push({ row: y + 1, why });
    };
    const last = r.reduce((m, c, x) => (c ? x + 1 : m), 0);
    const cell = (key: keyof Wire): string => (at[key] === undefined ? '' : (r[at[key]!] ?? ''));
    if (!cell('from') || !cell('to')) return fail('few');
    if (last > (named ? first.length : 5)) return fail('many');
    // 「w1,A,B,1,5」: 지름 1.5인지, 지름 1과 반지름 5인지
    if (comma && !named && /^\d+$/.test(rows[y]![3] ?? '') && /^\d+$/.test(rows[y]![4] ?? '')) return fail('comma');
    const [od, bend] = [size(cell('od'), 'od'), size(cell('bend'), 'bend')];
    if (typeof od === 'string') return fail(od);
    if (typeof bend === 'string') return fail(bend);
    wires.push({ name: cell('name'), from: cell('from'), to: cell('to'), od, bend });
  });
  return { wires, bad };
}
/** 글로 적은 표에서 칸을 쉼표로 나눴는지(첫 줄에서 가장 많은 것 — xlsx.ts readCsv와 같다) */
export const byComma = (text: string): boolean => { const first = text.trimStart().split(/\r?\n/)[0]!.replace(/"[^"]*"/g, ''); const n = (c: string): number => first.split(c).length; return n(',') >= n(';') && n(',') >= n('\t') && n(',') > 1; };
/** 가닥들을 고칠 수 있는 글로. k는 mm 하나가 화면 단위로 얼마인지 */
export function wiresText(wires: readonly Wire[], k: number): string {
  const num = (v: number | null): string => (v === null ? '' : String(Number((v * k).toPrecision(10))));
  const word = (s: string): string => (/[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  return wires.map((w) => [word(w.name), word(w.from), word(w.to), num(w.od), num(w.bend)].join('; ').replace(/(?:; )+$/, '')).join('\n');
}

// ───────────────────────── 답 ─────────────────────────

export const LOST: Record<Lost, string> = {
  blank: '끝의 이름이 비었습니다',
  none: '이 이름의 끝이 없습니다:',
  twice: '이 이름의 끝이 둘 이상이라 어느 것인지 모릅니다:',
  same: '두 끝이 같은 데입니다:',
  apart: '두 끝이 줄로 이어져 있지 않습니다',
  two: '갈 수 있는 길이 둘 이상이라 고르지 않았습니다. 고리를 이루는 줄 하나를 끊으십시오',
};
/** 끝은 있지만 그 줄을 놓지 못해(다른 끝을 고르지 않음 등) 길을 낼 수 없음 */
const UNLAID = '이 끝의 줄을 셈하지 못했습니다. 그 줄의 답을 먼저 보십시오:';
/** 줄을 놓지 못한 까닭 */
export const STUCK: Record<Stuck, string> = {
  loop: '줄들이 서로에게 붙어 있어 자리를 정할 수 없습니다. 하나는 부품의 면에 붙이십시오.',
  past: '붙인 자리가 그 줄의 길이를 넘습니다. 자리를 다시 정하십시오.',
  line: '붙인 줄을 셈하지 못해 이 줄도 셈하지 않았습니다.',
  same: '붙인 자리가 다음 자리와 겹칩니다. 자리를 옮기십시오.',
};

export interface WireSaid {
  no: number;
  wire: Wire;
  /** 지나는 길의 길이(올림하기 전)와 자를 길이. 모르면 null */
  long: number | null;
  cut: number | null;
  /** 길을 내지 못한 까닭과 그 끝의 이름 */
  why: string | null;
  tag: string | null;
  /** 지나는 매듭들(knots의 번호)과 토막들 */
  knots: number[];
  parts: number[];
  /** 갈라지는 데에서 꺾이는 것(매듭들과 각(°)): 더한 길이(굽힘 반지름을 몰라 자를 길이를 내지 않았으면 null)와, 돌 자리가 모자라면 거기서 돌 수 있는 가장 큰 반지름과 넣은 굽힘 반지름(굽은 안쪽에서 — 629차) */
  kinks: { knots: number[]; deg: number; more: number | null; room: { most: number; need: number } | null }[];
}
export interface PartSaid {
  no: number;
  part: Part;
  /** 들어가는 지름을 내지 못한 까닭들 */
  why: string[];
  /** 묶음의 굽은 안쪽의 반지름(지름을 모르면 null)과, 지나는 가닥 가운데 가장 큰 굽힘 반지름(넣은 것만) */
  inner: number | null;
  need: number | null;
  /** 굽힘 반지름을 지키지 못하는지 */
  tight: boolean;
  /** 굽힘 반지름을 넣지 않은 가닥의 수 */
  open: number;
}
export interface NetSaid {
  wires: WireSaid[];
  parts: PartSaid[];
  /** 매듭마다의 이름: 끝의 이름들이거나 「갈림 n」 */
  knots: { text: string; own: boolean }[];
  /** 끝마다 모이는 가닥들 */
  ends: { term: Term; wires: number[] }[];
  /** 이름이 같은 가닥들 */
  twins: { name: string; many: number }[];
  /** 길을 모르는 가닥과, 굽힘 반지름을 지키지 못하는 토막의 수 */
  lost: number;
  bent: number;
  /** 갈라지는 데에서 돌 자리가 모자란 가닥의 수(629차) */
  cramped: number;
  /** 넣지 않아 답하지 않은 것 */
  blank: string[];
}
export function judgeNet(runs: readonly Run[], h: Harness, net: NetDone): NetSaid {
  const ends = termsOf(runs);
  const wires = net.wires.map((x, i): WireSaid => {
    const wire = h.wires[i]!;
    const grips = x.ends?.map((e) => runs[e.line]!.grips[e.end]) ?? [null, null];
    const [a, b] = grips as [number | null, number | null];
    const kinks = (x.kinks ?? []).map((k) => ({ knots: k.knots, deg: Math.round((k.turn * 180) / Math.PI), more: k.more, room: k.room === undefined ? null : { most: Math.max(0, k.room - wire.od! / 2), need: wire.bend! } }));
    const more = kinks.some((k) => k.more === null) ? null : kinks.reduce((n, k) => n + k.more!, 0);
    const cut = x.long === null || more === null || a === null || b === null || h.spare === null ? null : (x.long + more + a + b) * (1 + h.spare / 100);
    const knots = x.path.map((p) => { const q = net.parts[p.part]!; return p.back ? q.v : q.u; });
    const last = x.path[x.path.length - 1];
    if (last) knots.push(last.back ? net.parts[last.part]!.u : net.parts[last.part]!.v);
    return { no: i + 1, wire, long: x.long, cut, why: x.why && (x.why === 'none' && ends.some((e) => e.tag === x.tag) ? UNLAID : LOST[x.why]), tag: x.tag ?? null, knots, parts: x.path.map((p) => p.part), kinks };
  });
  const parts = net.parts.map((part, i): PartSaid => {
    const bends = part.wires.flatMap((w) => h.wires[w]!.bend ?? []);
    const need = bends.length ? bends.reduce((m, v) => Math.max(m, v), 0) : null;
    const inner = part.hi === null || !part.tight ? null : Math.max(0, part.tight.r - part.hi / 2);
    return {
      no: i + 1, part, inner, need, tight: inner !== null && need !== null && inner < need * (1 - 1e-9), open: part.wires.length - bends.length,
      why: [...(part.bare.length ? [`지름을 넣지 않은 가닥 ${fmtCount(part.bare.length)}개가 지납니다`] : []), ...(part.maybe.length ? [`길을 모르는 가닥 ${fmtCount(part.maybe.length)}개가 지날 수도 있습니다`] : [])],
    };
  });
  let forks = 0;
  const knots = net.knots.map((k) => (k.tags.length ? { text: k.tags.join(' · '), own: true } : { text: `갈림 ${fmtCount(++forks)}`, own: false }));
  const names = new Map<string, number>();
  for (const w of h.wires) if (w.name) names.set(w.name, (names.get(w.name) ?? 0) + 1);
  const held = wires.filter((w) => !w.why);
  return {
    wires, parts, knots,
    ends: ends.map((term) => ({ term, wires: h.wires.flatMap((w, i) => (w.from === term.tag || w.to === term.tag ? [i] : [])) })),
    twins: [...names].filter(([, n]) => n > 1).map(([name, many]) => ({ name, many })),
    lost: wires.filter((w) => w.why).length, bent: parts.filter((p) => p.tight).length, cramped: wires.filter((w) => w.kinks.some((k) => k.room)).length,
    blank: [
      ...(held.some((w) => w.cut === null && (h.spare === null || !w.kinks.some((k) => k.more === null))) ? [h.spare === null ? '자를 길이를 내려면 가닥이 나가는 두 끝에 물리는 길이와 가닥의 여유를 넣으십시오.' : '자를 길이를 내려면 가닥이 나가는 두 끝에 물리는 길이를 넣으십시오.'] : []),
      ...(h.wires.some((w) => w.od === null) ? ['바깥 지름을 넣지 않은 가닥이 지나는 토막은 묶음의 지름을 말하지 않습니다. 그 가닥이 갈라지는 데에서 돌 자리가 있는지도 말하지 않습니다.'] : []),
      ...(h.wires.some((w) => w.bend === null) ? ['굽힘 반지름을 넣지 않은 가닥은 급하게 굽는지, 갈라지는 데에서 돌 자리가 있는지 말하지 않습니다.'] : []),
    ],
  };
}
/** 머리말 */
export const netHead = (s: NetSaid): string => (s.lost ? `길을 모르는 가닥 ${fmtCount(s.lost)}개` : s.bent ? `묶음이 급하게 굽는 토막 ${fmtCount(s.bent)}곳` : s.cramped ? `갈라지는 데에서 돌 자리가 모자란 가닥 ${fmtCount(s.cramped)}개` : s.blank.length ? '가닥마다 길은 하나씩이지만, 답하지 못한 것이 있습니다' : '가닥마다 길이 하나씩이고, 넣은 값으로 본 것에서는 걸리는 데가 없습니다');
/** 이 줄을 지나는 묶음의 가장 굵은 데(hoseask.ts judge). 가닥이 지나지 않으면 null */
export function bundleOf(net: NetDone | null, run: number): { od: number | null } | null {
  const own = net?.parts.filter((p) => p.line === run && (p.wires.length || p.maybe.length)) ?? [];
  return own.length ? { od: own.some((p) => p.hi === null) ? null : own.reduce((m, p) => Math.max(m, p.hi!), 0) } : null;
}
/** 적는 길이와 지름: 길이와 들어가는 지름은 올림, 작을 수 없는 지름은 내림 */
export const sizeText = (p: Pick<Part, 'hi' | 'lo' | 'wires'>, t: Talk): { hi: string | null; lo: string | null } => ({ hi: p.hi === null ? null : t.up(p.hi), lo: p.lo > 0 ? t.down(p.lo) : null });

/** 꺾이는 데의 말(하나나 둘). 매듭의 이름 뒤에 붙는다. bad는 고칠 데인지 */
export function kinkSaid(k: WireSaid['kinks'][number], t: Talk): { text: string; bad: boolean }[] {
  return [
    ...(k.more === null ? [{ text: `${k.deg}° 꺾입니다. 굽힘 반지름과 바깥 지름을 넣어야 자를 길이를 냅니다`, bad: true }] : k.more > 0 ? [{ text: `${k.deg}° 꺾입니다. 굽힘 반지름을 지키며 돌도록 ${t.up(k.more)} 더했습니다`, bad: false }] : []),
    ...(k.room ? [{ text: `${k.deg}° 꺾이는 데에 돌 자리가 모자랍니다. 줄을 따라 돌 수 있는 반지름 ${t.down(k.room.most)}, 굽힘 반지름 ${t.near(k.room.need)}, 모자람 ${t.up(k.room.need - k.room.most)}`, bad: true }] : []),
  ];
}
export const WIRE_CUT_NOTE = '가닥을 자를 길이 = (지나는 토막의 길이의 합 + 갈라지는 데에서 도느라 더 드는 길이 + 두 끝에 물리는 길이) × (1 + 가닥의 여유). 마지막 자리는 올림합니다.';
export const NET_LIMITS = [
  '「들어가는 지름」은 가닥을 겹치지 않게 실제로 놓아 본 원입니다. 묶는 사람이 달리 놓으면 이보다 굵어질 수 있고, 테이프나 튜브의 두께는 들어 있지 않습니다. 「이보다 작을 수는 없는 지름」보다 좁은 데에는 어떻게 놓아도 들어가지 않습니다.',
  '길이는 묶음의 가운데를 따라 잰 것입니다. 묶음의 바깥쪽으로 도는 가닥은 이보다 조금 더 깁니다. 그 몫은 여유에 넣으십시오.',
  '갈라지는 데에서 돌 자리는 끝 · 클램프 · 지나갈 점까지의 줄을 따라서만 봅니다. 거기서 도는 가닥이 부품에 닿는지와, 부품이 움직일 때의 묶음은 아직 보지 않습니다.',
  '전류 · 전압 강하 · 온도 · 잡음 · 커넥터의 핀 번호 · 규격의 허용은 말하지 않습니다.',
] as const;
