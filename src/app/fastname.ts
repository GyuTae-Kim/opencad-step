/**
 * 체결 부품의 규격과 이름(593차 — 순수, DOM 없음): 잰 지름에서 호칭을 고르고, 부품 이름에서 종류 · 호칭 · 길이를 읽는다. 둘을 견주는 것은 fasttable.ts.
 *
 * - 미터 나사의 호칭과 보통 나사의 피치는 ISO 261 · 262의 표(읽은 것: 위키백과 「ISO metric screw thread」의 표와 식), 골지름은 D − 1.082532 P(암나사)와 D − 1.226869 P(수나사)다
 * - 자루가 호칭 지름이면 그 호칭, 골지름이면 「골지름으로 그림」이라고 적는다. 어느 쪽도 아니면 호칭 없이 잰 지름만 적는다
 * - 인치는 1/16씩의 분수(1½까지)와 번호(0.060 + 0.013 × 번호)뿐이고, 잰 값이 그 수와 꼭 같을 때만이다
 * - 이름에서 읽은 것은 견줄 거리일 뿐이다. 길이는 「M8x25」처럼 곱셈표로 이은 것만 읽는다(「M8-8.8」의 8.8은 강도 등급이다)
 */

/** 호칭 지름과 보통 나사의 피치(mm) */
export const COARSE: readonly (readonly [d: number, pitch: number])[] = [
  [1, 0.25], [1.2, 0.25], [1.4, 0.3], [1.6, 0.35], [1.8, 0.35], [2, 0.4], [2.5, 0.45], [3, 0.5], [3.5, 0.6], [4, 0.7], [5, 0.8], [6, 1], [7, 1], [8, 1.25], [10, 1.5], [12, 1.75], [14, 2], [16, 2], [18, 2.5], [20, 2.5], [22, 2.5],
  [24, 3], [27, 3], [30, 3.5], [33, 3.5], [36, 4], [39, 4], [42, 4.5], [45, 4.5], [48, 5], [52, 5], [56, 5.5], [60, 5.5], [64, 6],
];
/** 맞변 거리(mm — 같은 문서의 표에서 값이 하나뿐인 호칭과, 규격 부품 자료 site/parts/iso4017.json의 M10 · M12. 옛 DIN의 17 · 19도 9% 안이라 같은 호칭으로 읽힌다) */
const ACROSS: Readonly<Record<number, number>> = { 1.6: 3.2, 2: 4, 2.5: 5, 3: 5.5, 3.5: 6, 4: 7, 5: 8, 6: 10, 7: 11, 8: 13, 10: 16, 12: 18, 16: 24, 18: 27, 20: 30, 24: 36, 27: 41, 30: 46, 33: 50, 36: 55, 39: 60, 42: 65, 45: 70, 48: 75, 52: 80, 56: 85, 60: 90, 64: 95 };

export interface Size {
  /** M8 · 1/4″ · #10 */
  label: string;
  /** 호칭 지름(mm) */
  d: number;
  /** 골지름으로 그렸다 */
  minor?: true;
}
const FRACTION = Array.from({ length: 24 }, (_, i): Size => {
  const [whole, rest] = [Math.floor((i + 1) / 16), (i + 1) % 16];
  // 분자와 분모를 함께 나누는 가장 큰 2의 거듭제곱
  const by = rest & -rest;
  return { label: `${[whole || '', rest ? `${rest / by}/${16 / by}` : ''].filter(Boolean).join('-')}″`, d: ((i + 1) / 16) * 25.4 };
});
const NUMBER = Array.from({ length: 13 }, (_, i): Size => ({ label: `#${i}`, d: (0.06 + 0.013 * i) * 25.4 }));

/** 잰 지름(mm)의 호칭. hole이면 너트의 구멍이고, hex는 맞변 거리(mm). want는 이름에서 읽은 호칭 지름 — 둘 다 맞으면 그쪽 */
export function sizeOf(d: number, { hole = false, hex, want }: { hole?: boolean; hex?: number | undefined; want?: number | undefined } = {}): Size | null {
  const inch = [...FRACTION, ...NUMBER].find((x) => Math.abs(d - x.d) <= 0.012);
  const whole = COARSE.filter(([m]) => d >= m * 0.9905 && d <= m * (hole ? 1.008 : 1.003)).map(([m]): Size => ({ label: `M${m}`, d: m }));
  // 골지름: 암나사의 것에서 드릴 지름까지(수나사는 더 가늘다)
  const core = COARSE.filter(([m, p]) => d >= (m - (hole ? 1.082532 : 1.226869) * p) * 0.994 && d <= (m - 1.082532 * p) * (hole ? 1.035 : 1.006)).map(([m]): Size => ({ label: `M${m}`, d: m, minor: true }));
  const list = [...whole, ...core];
  const named = want === undefined ? undefined : [...list, ...(inch ? [inch] : [])].find((x) => Math.abs(x.d - want) < 0.01);
  if (named) return named;
  if (inch && !list.some((x) => Math.abs(x.d - d) <= 0.012)) return inch;
  if (hex === undefined) return list[0] ?? null;
  // 맞변 거리가 맞는 것부터. 표의 맞변과 크게 다르면(인치 너트의 골지름이 우연히 미터 호칭과 같다) 그 호칭이 아니다
  const off = (x: Size): number => (ACROSS[x.d] === undefined ? 0.05 : Math.abs(ACROSS[x.d]! - hex) / hex);
  return list.filter((x) => off(x) <= 0.09).sort((a, b) => Math.round(off(a) * 50) - Math.round(off(b) * 50))[0] ?? null;
}
/** 호칭 지름(mm)으로 그린 수나사 · 암나사의 지름이 놓일 수 있는 범위: 골지름부터 호칭까지 */
export function threadRange(d: number): [number, number] {
  const p = COARSE.find(([m]) => Math.abs(m - d) < 1e-6)?.[1] ?? d * 0.2;
  return [(d - 1.226869 * p) * 0.985, d * 1.01];
}

export type NameKind = 'bolt' | 'nut' | 'washer' | 'pin' | 'rivet' | 'stud';
export interface Named {
  kind?: NameKind;
  /** 종류를 말하는 낱말로 이름이 끝난다(수와 규격 번호는 빼고 — 「볼트 M8」은 그렇고 「볼트 브래킷」은 아니다) */
  sure?: true;
  /** 호칭 지름과 글, 길이(mm — 인치 규격이면 25.4를 곱한 것) */
  d?: number;
  label?: string;
  long?: number;
  /** 적힌 피치(mm)나 1인치의 산 수(618차) */
  pitch?: number;
  tpi?: number;
  /** 단위 없는 수로 적은 것(핀의 「6x20」): 문서의 길이 단위로 본다 */
  bare?: true;
}
/** 종류를 말하는 낱말들. 여럿이면 이름에서 맨 뒤의 것이 그 부품이다(「볼트 와셔」는 와셔) */
const WORDS: readonly (readonly [NameKind, RegExp])[] = [
  ['bolt', /\b(?:bolts?|screws?|capscrews?|setscrews?|shcs|hhcs|fhcs|bhcs|\w*schrauben?|iso 4014|iso 4017|iso 4762|iso 10642|iso 7380|din 912)\b|볼트|나사|스크류|스크루|ボルト|ねじ|ネジ|螺栓|螺钉|螺丝/g],
  ['nut', /\b(?:nuts?|locknuts?|\w*muttern?|iso 4032)\b|너트|ナット|螺母/g],
  ['washer', /\b(?:washers?|\w*scheiben?|federringe?|iso 7089)\b|와셔|왓셔|워셔|ワッシャ|座金|垫圈|垫片/g],
  ['pin', /\b(?:pins?|dowels?|\w*stifte?)\b|(?:^|[^스])핀(?![가-힣])|(?:^|[^ス])ピン|圆柱销|定位销|销钉/g],
  ['rivet', /\b(?:rivets?|\w*niete?)\b|리벳|リベット|铆钉/g],
  ['stud', /\b(?:studs?|studbolts?|threaded rod|gewindestangen?)\b|스터드|전산|スタッド|双头螺/g],
];
const num = (v: string): number => {
  const [, whole, a, b] = /^(?:(\d+)[ -])?(\d+)\/(\d+)$/.exec(v) ?? [];
  return b ? Number(whole ?? 0) + Number(a) / Number(b) : Number(v.replace(',', '.'));
};
export function readName(text: string): Named {
  const t = text.normalize('NFKC');
  const words = t.toLowerCase().replace(/[_\-./\\,()[\]:]+/g, ' ').replace(/(\d)([a-z])/g, '$1 $2').replace(/\b(iso|din)(\d)/g, '$1 $2').replace(/\s+/g, ' ');
  let kind: NameKind | undefined;
  let last = -1;
  let end = 0;
  for (const [k, re] of WORDS)
    for (const m of words.matchAll(re)) {
      const at = m.index + m[0].length;
      // 규격 번호보다 말로 적은 것이 앞선다
      const rank = at + (/^(?:iso|din)/.test(m[0]) ? 0 : 1000);
      if (rank > last) [kind, last, end] = [k, rank, at];
    }
  const sure = kind && !/\p{L}{2,}/u.test(words.slice(end).replace(/\b(?:iso|din|jis|ansi|asme|unc|unf)\b/g, ''));
  const out: Named = kind ? { kind, ...(sure ? { sure: true as const } : {}) } : {};
  // 핀은 지름과 길이뿐이다: 「Pin 6x20」 「8 m6 x 30」(m6은 공차)
  if (kind === 'pin') {
    const pin = /(?:^|[^\d.,])(\d+(?:[.,]\d+)?)\s*(?:[mhk]\d{1,2})?\s*[x×*X]\s*(\d+(?:[.,]\d+)?)/.exec(t);
    return pin ? { ...out, d: num(pin[1]!), label: `Ø${num(pin[1]!)}`, long: num(pin[2]!), bare: true } : out;
  }
  const metric = /(?:^|[^A-Za-z0-9.])[Mm] ?(\d+(?:[.,]\d+)?)(?![\d.,]*\d)(?:\s*[x×*X]\s*(\d+(?:[.,]\d+)?))?(?:\s*[x×*X]\s*(\d+(?:[.,]\d+)?))?/.exec(t);
  if (metric) {
    const [d, b, c] = metric.slice(1).map((v) => (v === undefined ? undefined : num(v))) as [number, number?, number?];
    if (d >= 1 && d <= 100) {
      Object.assign(out, { d, label: `M${d}` });
      // 둘째 수는 피치이거나 길이다: 어떤 호칭도 피치는 지름의 0.26배를 넘지 않는다
      const fine = b !== undefined && b <= 0.26 * d;
      const long = fine ? c : b;
      if (fine) out.pitch = b;
      if (long) out.long = long;
    }
    return out;
  }
  const inch = /(?:^|[^\d./])(#\d{1,2}|(?:\d+[ -])?\d+\/\d+|0?\.\d+)["″]?\s*-\s*(\d{1,2})(?:\s*UN[A-Z]*)?(?:\s*[xX×*]\s*((?:\d+[ -])?\d+\/\d+|\d*\.?\d+))?/.exec(t);
  if (inch) {
    const d = inch[1]!.startsWith('#') ? 0.06 + 0.013 * Number(inch[1]!.slice(1)) : num(inch[1]!);
    if (d > 0 && d <= 4) Object.assign(out, { d: d * 25.4, label: inch[1]!.startsWith('#') ? inch[1]! : (FRACTION.find((x) => Math.abs(x.d - d * 25.4) < 0.01)?.label ?? `${d}″`), tpi: Number(inch[2]), ...(inch[3] ? { long: num(inch[3]) * 25.4 } : {}) });
  }
  return out;
}
