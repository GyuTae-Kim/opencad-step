/**
 * 공차 쌓기의 답을 말로(600차 — 순수, DOM 없음. 공차 쌓기 조각): 화면(stackview.ts)과 저장하는 표(stackpaper.ts)가 같은 줄 · 같은 수 · 같은 주의를 적게 한 곳에서 만든다. 글은 화면 글의 열쇠(한국어)다
 */
import { fmtCount } from './format';
import { cmp, type Dec, dec, minus, show } from './inspect';
import type { CodeFault } from './itgrade';
import { type Chain, drift, gotOf, lack, openOf, type Set1, shiftFor, shown, type Stack, stackOf, tighten, type Told, type Way } from './stack';

const FROM: Readonly<Record<NonNullable<Told['from']> | 'ref' | 'none' | 'code', string>> = { file: '파일에 적힌 공차', code: '파일의 끼움 기호를 ISO 286의 표로 푼 공차', own: '넣은 공차', general: '일반 공차', half: '한쪽 한계뿐이라 공차를 모름', ref: '참고 치수라 공차를 모름', none: '공차를 모름' };
/** 한계가 온 데 */
export const fromText = (t: Told, s: Set1): string => FROM[t.from === 'file' && s.code ? 'code' : (t.from ?? ((s.own === undefined ? s.tol : s.own)?.ref ? 'ref' : 'none'))];
/** 끼움 기호를 풀지 못한 까닭 */
export const CODE_FAULT: Readonly<Record<CodeFault, string>> = {
  code: '이 끼움 기호는 앱의 표에 없습니다. 도면의 허용차를 +0.021/0처럼 넣으십시오.',
  unit: '끼움 기호의 표는 mm 치수의 것입니다. 허용차를 수로 넣으십시오.',
  size: '끼움 기호의 표는 0보다 크고 500 mm까지입니다. 허용차를 수로 넣으십시오.',
  side: '구멍의 지름에는 대문자(H7), 축의 지름에는 소문자(h6)의 기호를 넣으십시오.',
};

/** 틈의 범위 한 줄: 이름 · 범위의 글 · 요구에 모자란 것이나 맞는 것 · 이 줄에 딸린 말. 답을 내지 못했으면 lo · hi가 null이다 */
export interface Verdict1 {
  label: string;
  lo: Dec | null;
  hi: Dec | null;
  text: string;
  bad: string[];
  fine: string[];
  hint?: string;
}
/** 틈을 흔드는 몫 하나: 치수(link) · 떠 있는 끼움(loose) · 직접 넣은 줄(extra)의 번호와 몫(0 ~ 1) */
export interface Share {
  link?: number;
  loose?: number;
  extra?: number;
  w: Dec;
  part: number;
  /** 요구를 지키지 못할 때: 이것만 조이면 되는 폭(지금 폭 → 그 폭). 그것만으로 안 되면 to가 null */
  tight?: { from: Dec; to: Dec | null };
}
export interface Report {
  lines: Verdict1[];
  /** 범위를 내지 않은 까닭들(냈으면 비었다) */
  blank: { text: string; nos?: string }[];
  /** 말해야 할 것. faces는 그 말이 가리키는 면들 */
  notes: { faces?: string; text: string }[];
  /** 틈을 크게 흔드는 차례 */
  shares: Share[];
}
export interface ReportAsk {
  unit: string;
  places: number;
  way: Way;
  soft: boolean;
  need: { min: Dec | null; max: Dec | null };
  /** 형상에서 떨어져 있지만 조립하면 맞닿는다고 사람이 정한 데(면의 차례 「3 ↔ 4」) */
  joined?: ReadonlySet<string>;
}
/** 길이의 글(소수 한 자리 더, 단위까지) */
export const longText = (v: Dec, { unit, places }: Pick<ReportAsk, 'unit' | 'places'>): string => `${shown(v, places + 1)}${unit ? ` ${unit}` : ''}`;
/** 두 면의 번호 */
export const pairText = (faces: readonly number[]): string => faces.map((i) => i + 1).join(' ↔ ');
/** 치수의 번호: 면의 차례. 직접 넣은 줄이면 「+1」 */
export const noText = (c: Chain, i: number): string => (i < c.links.length ? c.links[i]!.faces.map((f) => f + 1).join(' → ') : `+${i - c.links.length + 1}`);
/** 떨어진 데의 말. joined면 사람이 맞닿는 것으로 셈하게 한 데 */
export function apartText(gap: number, long: (v: Dec) => string, places: number, joined = false): string {
  const d = long(dec(Math.abs(gap).toFixed(places + 1))!);
  if (joined) return gap > 0 ? `형상에서는 ${d} 떨어져 있습니다. 맞닿은 것으로 셈했습니다.` : `형상에서는 ${d} 겹쳐 있습니다. 맞닿은 것으로 셈했습니다.`;
  return gap > 0 ? `형상에서는 ${d} 떨어져 있습니다.` : `형상에서는 ${d} 겹쳐 있습니다.`;
}

/** told와 sets는 사슬의 치수(chain.links) 뒤에 직접 넣은 줄이 이어진다 */
export function reportOf(c: Chain, told: readonly Told[], sets: readonly Set1[], s: Stack, ask: ReportAsk): Report {
  const { places, need, way, soft, joined } = ask;
  const long = (v: Dec): string => longText(v, ask);
  const num = (v: number): Dec => dec(v.toFixed(places + 1))!;
  const lines: Verdict1[] = [];
  const line = (label: string, lo: Dec, hi: Dec, hint?: string): void => {
    const { low, high } = lack({ lo, hi }, need);
    const bad = [...(low ? [`가장 작을 때 요구보다 ${long(low)} 작습니다`] : []), ...(high ? [`가장 클 때 요구보다 ${long(high)} 큽니다`] : []), ...(!low && !high && lo.n < 0n ? [`가장 작을 때 ${long({ n: -lo.n, s: lo.s })} 겹칩니다`] : [])];
    lines.push({ label, lo, hi, text: cmp(lo, hi) ? `${long(lo)} ~ ${long(hi)}` : long(lo), bad, fine: !bad.length && (need.min || need.max) ? ['요구하는 틈을 지킵니다'] : [], ...(hint ? { hint } : {}) });
  };
  const nos = (l: readonly number[]): string => l.map((i) => noText(c, i)).join(', ');
  // ── 답을 내도 되는지 ──
  const cut: Report['blank'] = [];
  const gone = c.apart.filter((a) => !joined?.has(pairText(a.faces)));
  if (gone.length) cut.push({ text: '사슬이 끊겨 있습니다. 맞닿지 않은 데에 부품이 빠졌으면 그 면을 더하고, 조립하면 맞닿는 데면 그렇게 표시하십시오.', nos: gone.map((a) => pairText(a.faces)).join(', ') });
  const off = drift(c);
  if (Math.abs(off) > (c.links.length + 1) * 10 ** -places) cut.push({ text: `치수를 모두 더한 것이 형상에서 바로 잰 틈과 ${long(num(Math.abs(off)))} 다릅니다. 사슬의 면을 확인하십시오.` });
  const open = openOf(c, told);
  const clash: Report['blank'] = open.clash.length ? [{ text: '파일의 치수와 형상이 다릅니다. 어느 값으로 셈할지 고르십시오.', nos: nos(open.clash) }] : [];
  const blind = (l: readonly number[]): Report['blank'] => (l.length ? [{ text: '공차를 모르는 치수가 있어 틈의 범위를 내지 않습니다. 공차를 넣으십시오. 흔들리지 않는 치수면 0을 넣으십시오.', nos: nos(l) }] : []);
  const blank = [...cut, ...clash, ...blind(open.unknown)];
  const all = blank.length ? 0 : Number(show(minus(s.worst.hi, s.worst.lo)));
  if (blank.length) lines.push({ label: '가장 나쁠 때', lo: null, hi: null, text: '모름', bad: [], fine: [] });
  else {
    line('가장 나쁠 때', s.worst.lo, s.worst.hi);
    if (soft) line('제곱합', num(s.rss.lo), num(s.rss.hi), '제곱합은 치수들이 서로 상관없이 따로 퍼지고, 저마다 한계의 가운데에 모여 나온다고 볼 때의 범위입니다. 실제로 그렇게 만들어지는지는 앱이 모르므로, 몇 개가 이 안에 드는지는 말하지 않습니다. 떠 있는 끼움은 끝까지 밀린 것으로 봅니다.');
  }
  const got = gotOf(told, sets);
  if (got && !cut.length && openOf(c, got).unknown.every((i) => sets[i]?.got) && open.clash.every((i) => sets[i]?.got)) {
    const m = stackOf(c, got);
    const rest = sets.filter((x) => !x.got).length;
    line('잰 값으로', m.worst.lo, m.worst.hi, rest ? `재지 않은 치수 ${fmtCount(rest)}개는 공차의 범위로 셈했습니다.` : undefined);
  }
  const notes: Report['notes'] = [];
  if (way === 'auto' && s.nominal.n < 0n) notes.push({ text: '끝 면이 첫 면의 뒤쪽에 있습니다. 등진 두 면 사이의 길이를 재려면 방향에서 「바깥 길이」를 고르십시오.' });
  if (!blank.length && shiftFor(s.worst, need)) { const by = shiftFor(s.worst, need)!; notes.push({ text: by.n > 0n ? `공차는 그대로 두고 공칭 틈을 ${long(by)} 넓혀도 요구를 지킵니다.` : `공차는 그대로 두고 공칭 틈을 ${long({ n: -by.n, s: by.s })} 좁혀도 요구를 지킵니다.` }); }
  if (c.loose.length) notes.push({ text: `구멍에 끼운 ${fmtCount(c.loose.length)}곳은 두 지름의 차의 반만큼 어느 쪽으로든 밀릴 수 있는 것으로 셈했습니다.` });
  for (const a of c.apart) notes.push({ faces: pairText(a.faces), text: apartText(a.gap, long, places, !gone.includes(a)) });
  for (const a of c.loose) if (Math.abs(a.off) > 2 * 10 ** -places) notes.push({ faces: pairText(a.faces), text: `형상에서는 축이 구멍의 가운데에서 ${long(num(Math.abs(a.off)))} 벗어나 있습니다. 가운데 있는 것으로 셈했습니다.` });
  told.forEach((t, i) => {
    const own = sets[i]?.own;
    if (t.from === 'own' && own?.min !== undefined && (cmp(t.nominal, t.lo) < 0 || cmp(t.nominal, t.hi) > 0)) notes.push({ faces: noText(c, i), text: '공칭이 넣은 한계 치수의 밖에 있습니다. 한계를 확인하십시오.' });
  });
  const straight = num(c.measured);
  if (Math.abs(Number(show(minus(s.nominal, straight)))) > (told.length + 1) * 10 ** -places) notes.push({ text: `형상에서 바로 잰 틈은 ${long(straight)}입니다.` });
  notes.push({ text: '기울기 · 흔들림 · 온도는 이 셈에 들지 않습니다. 보려면 그 양을 직접 넣는 줄에 더하십시오.' });
  const poor = !blank.length && lines[0]!.bad.length > 0 && !!(need.min || need.max);
  const tight = (i: number): Pick<Share, 'tight'> => (poor && told[i]!.hi && cmp(told[i]!.lo, told[i]!.hi) ? { tight: { from: minus(told[i]!.hi, told[i]!.lo), to: tighten(c, told, i, need, places) } } : {});
  const shares = all > 0 ? [...s.spread.map((w, i): Omit<Share, 'part'> => ({ ...(i < c.links.length ? { link: i } : { extra: i - c.links.length }), w, ...tight(i) })), ...s.floats.map((w, loose) => ({ loose, w }))].filter((x) => x.w.n !== 0n).sort((a, b) => cmp(b.w, a.w)).map((x) => ({ ...x, part: Number(show(x.w)) / all })) : [];
  return { lines, blank, notes, shares };
}
/** 조일 폭의 말 */
export const tightText = ({ from, to }: NonNullable<Share['tight']>, long: (v: Dec) => string): string => (to ? `이것만 조이면 공차의 폭 ${long(from)} → ${long(to)}` : '이것만 조여서는 모자랍니다');
/** 공칭 뒤에 적을 공차: 한계 치수(49.9 ~ 50.2)는 괄호에. 공칭과 헷갈리지 않게 */
export const sizeTol = (tol: string): string => (tol && !/^(?:[±+-]|0\/|[A-Za-z]{1,2}\d)/.test(tol) ? ` (${tol})` : tol && ` ${tol}`);
