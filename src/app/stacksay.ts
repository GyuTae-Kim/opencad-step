/**
 * 공차 쌓기의 답을 말로(600차 — 순수, DOM 없음. 공차 쌓기 조각): 화면(stackview.ts)과 저장하는 표(stackpaper.ts)가 같은 줄 · 같은 수 · 같은 주의를 적게 한 곳에서 만든다. 글은 화면 글의 열쇠(한국어)다
 */
import { fmtCount } from './format';
import { cmp, type Dec, dec, minus, show } from './inspect';
import { type Chain, gotOf, lack, type Set1, shown, type Stack, stackOf, type Told, type Way } from './stack';

const FROM: Readonly<Record<NonNullable<Told['from']> | 'ref' | 'none', string>> = { file: '파일에 적힌 공차', own: '넣은 공차', general: '일반 공차', half: '한쪽 한계뿐이라 흔들리지 않는 것으로 셈함', ref: '참고 치수라 흔들리지 않는 것으로 셈함', none: '공차가 없어 흔들리지 않는 것으로 셈함' };
/** 한계가 온 데 */
export const fromText = (t: Told, s: Set1): string => FROM[t.from ?? ((s.own === undefined ? s.tol : s.own)?.ref ? 'ref' : 'none')];

/** 틈의 범위 한 줄: 이름 · 범위의 글 · 요구에 모자란 것이나 맞는 것 · 이 줄에 딸린 말 */
export interface Verdict1 {
  label: string;
  lo: Dec;
  hi: Dec;
  text: string;
  bad: string[];
  fine: string[];
  hint?: string;
}
export interface Report {
  lines: Verdict1[];
  /** 말해야 할 것. faces는 그 말이 가리키는 면들 */
  notes: { faces?: string; text: string }[];
  /** 틈을 크게 흔드는 차례: 치수(link)나 떠 있는 끼움(loose)의 번호와 몫(0 ~ 1) */
  shares: { link?: number; loose?: number; w: Dec; part: number }[];
}
export interface ReportAsk {
  unit: string;
  places: number;
  way: Way;
  soft: boolean;
  need: { min: Dec | null; max: Dec | null };
}
/** 길이의 글(소수 한 자리 더, 단위까지) */
export const longText = (v: Dec, { unit, places }: Pick<ReportAsk, 'unit' | 'places'>): string => `${shown(v, places + 1)}${unit ? ` ${unit}` : ''}`;

export function reportOf(c: Chain, told: readonly Told[], sets: readonly Set1[], s: Stack, ask: ReportAsk): Report {
  const { places, need, way, soft } = ask;
  const long = (v: Dec): string => longText(v, ask);
  const num = (v: number): Dec => dec(v.toFixed(places + 1))!;
  const lines: Verdict1[] = [];
  const line = (label: string, lo: Dec, hi: Dec, hint?: string): void => {
    const { low, high } = lack({ lo, hi }, need);
    const bad = [...(low ? [`가장 작을 때 요구보다 ${long(low)} 작습니다`] : []), ...(high ? [`가장 클 때 요구보다 ${long(high)} 큽니다`] : []), ...(!low && !high && lo.n < 0n ? [`가장 작을 때 ${long({ n: -lo.n, s: lo.s })} 겹칩니다`] : [])];
    lines.push({ label, lo, hi, text: cmp(lo, hi) ? `${long(lo)} ~ ${long(hi)}` : long(lo), bad, fine: !bad.length && (need.min || need.max) ? ['요구하는 틈을 지킵니다'] : [], ...(hint ? { hint } : {}) });
  };
  line('가장 나쁠 때', s.worst.lo, s.worst.hi);
  if (soft) line('제곱합', num(s.rss.lo), num(s.rss.hi), '제곱합은 치수들이 서로 상관없이, 저마다 한계의 가운데에 가장 많이 몰려 나온다고 볼 때의 범위입니다. 치수마다 한계가 ±3σ이면 1000개 가운데 997개쯤이 이 안에 듭니다. 떠 있는 끼움은 끝까지 밀린 것으로 봅니다.');
  const got = gotOf(told, sets);
  if (got) {
    const m = stackOf(c, got);
    const rest = sets.filter((x) => !x.got).length;
    line('잰 값으로', m.worst.lo, m.worst.hi, rest ? `재지 않은 치수 ${fmtCount(rest)}개는 공차의 범위로 셈했습니다.` : undefined);
  }
  const notes: Report['notes'] = [];
  if (way === 'auto' && s.nominal.n < 0n) notes.push({ text: '끝 면이 첫 면의 뒤쪽에 있습니다. 등진 두 면 사이의 길이를 재려면 방향에서 「바깥 길이」를 고르십시오.' });
  const open = told.filter((t) => t.from === null || t.from === 'half').length;
  if (open) notes.push({ text: `공차가 없는 치수 ${fmtCount(open)}개는 흔들리지 않는 것으로 셈했습니다. 실제 틈은 이 범위보다 더 흔들립니다.` });
  if (c.loose.length) notes.push({ text: `구멍에 끼운 ${fmtCount(c.loose.length)}곳은 두 지름의 차의 반만큼 어느 쪽으로든 밀릴 수 있는 것으로 셈했습니다.` });
  const pair = (faces: readonly number[]): string => faces.map((i) => i + 1).join(' ↔ ');
  for (const a of c.apart) notes.push({ faces: pair(a.faces), text: a.off > 0 ? `형상에서는 ${long(num(a.off))} 떨어져 있습니다. 맞닿은 것으로 셈했습니다.` : `형상에서는 ${long(num(-a.off))} 겹쳐 있습니다. 맞닿은 것으로 셈했습니다.` });
  for (const a of c.loose) if (Math.abs(a.off) > 2 * 10 ** -places) notes.push({ faces: pair(a.faces), text: `형상에서는 축이 구멍의 가운데에서 ${long(num(Math.abs(a.off)))} 벗어나 있습니다. 가운데 있는 것으로 셈했습니다.` });
  const straight = num(c.measured);
  if (Math.abs(Number(show(minus(s.nominal, straight)))) > (told.length + 1) * 10 ** -places) notes.push({ text: `형상에서 바로 잰 틈은 ${long(straight)}입니다.` });
  const all = Number(show(minus(s.worst.hi, s.worst.lo)));
  const shares = all > 0 ? [...s.spread.map((w, link) => ({ link, w })), ...s.floats.map((w, loose) => ({ loose, w }))].filter((x) => x.w.n !== 0n).sort((a, b) => cmp(b.w, a.w)).map((x) => ({ ...x, part: Number(show(x.w)) / all })) : [];
  return { lines, notes, shares };
}
/** 공칭 뒤에 적을 공차: 한계 치수(49.9 ~ 50.2)는 괄호에. 공칭과 헷갈리지 않게 */
export const sizeTol = (tol: string): string => (tol && !/^(?:[±+-]|0\/)/.test(tol) ? ` (${tol})` : tol && ` ${tol}`);
