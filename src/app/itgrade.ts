/**
 * 끼움 기호와 IT 등급의 표(624차 — 순수, DOM 없음. 공차 쌓기 조각): 「H7」 · 「h9」 · 「js10」을 공칭에서 위아래 허용차로 푼다.
 *
 * - 값은 ISO 286의 표를 옮긴 것이다(mm, 500 mm까지). 등급의 폭은 IT5 ~ IT14. 직접 읽은 쪽: engspreadsheets.com의 ISO 286 표(2027-01-02)
 * - 기호는 그 표에서 본 것만 푼다: H · h · JS · js는 모든 등급, f · g(구멍은 F · G — 0에서 뒤집은 것)는 IT5 ~ IT11, d9 · e8 · k6 · m6 · n6 · p6. 나머지는 까닭을 말하고 한계를 넣게 한다
 * - 지름의 구간은 「초과 ~ 이하」다: 30은 18 ~ 30이다. 인치 치수는 다른 표(ANSI)라 풀지 않는다
 */
import { cmp, type Dec, dec, plus, show } from './inspect';

/** 구간의 위 끝(mm — 그 값까지 든다) */
const UPTO = [3, 6, 10, 18, 30, 50, 80, 120, 180, 250, 315, 400, 500] as const;
/** 등급마다 폭(µm) */
const WIDE: Readonly<Record<number, readonly number[]>> = {
  5: [4, 5, 6, 8, 9, 11, 13, 15, 18, 20, 23, 25, 27],
  6: [6, 8, 9, 11, 13, 16, 19, 22, 25, 29, 32, 36, 40],
  7: [10, 12, 15, 18, 21, 25, 30, 35, 40, 46, 52, 57, 63],
  8: [14, 18, 22, 27, 33, 39, 46, 54, 63, 72, 81, 89, 97],
  9: [25, 30, 36, 43, 52, 62, 74, 87, 100, 115, 130, 140, 155],
  10: [40, 48, 58, 70, 84, 100, 120, 140, 160, 185, 210, 230, 250],
  11: [60, 75, 90, 110, 130, 160, 190, 220, 250, 290, 320, 360, 400],
  12: [100, 120, 150, 180, 210, 250, 300, 350, 400, 460, 520, 570, 630],
  13: [140, 180, 220, 270, 330, 390, 460, 540, 630, 720, 810, 890, 970],
  14: [250, 300, 360, 430, 520, 620, 740, 870, 1000, 1150, 1300, 1400, 1550],
};
/** 공칭에 가까운 쪽 허용차(µm). d ~ g는 그만큼 아래, k ~ p는 그만큼 위 */
const NEAR: ReadonlyMap<string, readonly number[]> = new Map([
  ['d', [20, 30, 40, 50, 65, 80, 100, 120, 145, 170, 190, 210, 230]],
  ['e', [14, 20, 25, 32, 40, 50, 60, 72, 85, 100, 110, 125, 135]],
  ['f', [6, 10, 13, 16, 20, 25, 30, 36, 43, 50, 56, 62, 68]],
  ['g', [2, 4, 5, 6, 7, 9, 10, 12, 14, 15, 17, 18, 20]],
  ['k', [0, 1, 1, 1, 2, 2, 2, 3, 3, 4, 4, 4, 5]],
  ['m', [2, 4, 6, 7, 8, 9, 11, 13, 15, 17, 20, 21, 23]],
  ['n', [4, 8, 10, 12, 15, 17, 20, 23, 27, 31, 34, 37, 40]],
  ['p', [6, 12, 15, 18, 22, 26, 32, 37, 43, 50, 56, 62, 68]],
]);
/** 글자마다 푸는 등급 */
const GRADES: ReadonlyMap<string, readonly [number, number]> = new Map([['h', [5, 14]], ['js', [5, 14]], ['f', [5, 11]], ['g', [5, 11]], ['d', [9, 9]], ['e', [8, 8]], ...['k', 'm', 'n', 'p'].map((v): [string, [number, number]] => [v, [6, 6]])]);
/** 구멍의 기호로도 푸는 글자 */
const HOLES = ['h', 'js', 'f', 'g'];

/** 기호를 풀지 못하는 까닭: 기호가 표에 없음 · mm가 아님 · 500 mm를 넘음 · 지름에 구멍과 축의 기호가 바뀜 */
export type CodeFault = 'code' | 'unit' | 'size' | 'side';
/** 기호 → 허용차(mm). inner는 구멍인지(지름이 아니면 없다) */
export function codeLimits(code: string, nominal: Dec, unit: string, inner?: boolean): { low: string; high: string } | { fault: CodeFault } {
  const m = /^([a-z]{1,2})(\d{1,2})$/i.exec(code.trim());
  const letter = m?.[1]!.toLowerCase() ?? '';
  const grade = Number(m?.[2]);
  const hole = !!m && m[1] !== letter;
  const span = GRADES.get(letter);
  if (!span || grade < span[0] || grade > span[1] || (hole && !HOLES.includes(letter)) || (hole && m[1] !== letter.toUpperCase())) return { fault: 'code' };
  if (unit !== 'mm') return { fault: 'unit' };
  if (inner !== undefined && inner !== hole) return { fault: 'side' };
  const at = nominal.n > 0n ? UPTO.findIndex((v) => cmp(nominal, { n: BigInt(v), s: 0 }) <= 0) : -1;
  if (at < 0) return { fault: 'size' };
  const wide = WIDE[grade]![at]!;
  const mm = (um: number): Dec => dec((um / 1000).toFixed(4))!;
  if (letter === 'js') return { low: show(mm(-wide / 2)), high: show(mm(wide / 2)) };
  const near = mm(letter === 'h' ? 0 : NEAR.get(letter)![at]!);
  const width = mm(wide);
  // d ~ h는 공칭 아래(구멍은 위로 뒤집은 것), k ~ p는 공칭 위
  const above = hole || !(letter <= 'h');
  const far = plus(near, width);
  const flip = (d: Dec): string => show({ n: 0n - d.n, s: d.s });
  return above ? { low: show(near), high: show(far) } : { low: flip(far), high: flip(near) };
}
