/**
 * 앞 판과 견주기의 치수 · 공차 · 데이텀 · 색 · 재질 · 속성 줄(568차): SpecLine(attrdiff.ts) → 화면 줄과 CSV 줄. 견주기 탭(compareview.ts)이 쓴다.
 *
 * 값은 파일이 적은 단위와 자릿수 그대로다(PMI 탭과 같은 글). 낱말은 PMI 탭 · 속성 탭의 것이다
 */
import type { SpecLine, SpecRole, SpecWhat } from '../attrdiff';
import type { Fmt } from './display';
import { h } from './dom';
import { fmtCount } from './format';
import { clipText, fileSpan } from './ftext';
import type { Bit } from './pdftext';
import { densityText, semanticLabel } from './viewerkit';

const PMI = '치수·공차 바뀜';
const GROUP: Partial<Record<SpecWhat, string>> = { dimension: PMI, tolerance: PMI, datum: PMI, drawn: PMI, color: '색 바뀜', material: '재질 바뀜', density: '재질 바뀜' };
const groupOf = (l: SpecLine): string => GROUP[l.what] ?? '속성 바뀜';
/** 줄에 든 갈래들(앱 글) */
export const specKinds = (l: readonly SpecLine[] = []): string[] => [PMI, '색 바뀜', '재질 바뀜', '속성 바뀜'].filter((k) => l.some((x) => groupOf(x) === k));

const NAMES: Record<Exclude<SpecWhat, 'dimension' | 'tolerance'>, string> = {
  datum: '데이텀', drawn: '표현 PMI', color: '색', material: '재질', density: '밀도', number: '제품 번호', description: '설명', version: '버전', definition: '정의', prop: '사용자 속성',
};
const ROLES: Partial<Record<SpecRole, string>> = { tol: '공차', datums: '데이텀', faces: '붙은 면의 수' };

/** 한 줄의 말: 무엇인지(앱 글 · 파일이 적은 이름 · 덧붙일 앱 글)와, 바뀐 몫마다 앞뒤 글(빈 글이면 적히지 않은 것) */
interface Said {
  ko: string;
  name: string;
  more: string[];
  was: { ko?: string; a?: string; b?: string }[];
}
function said(l: SpecLine, f: Fmt): Said {
  const ko = l.what === 'dimension' || l.what === 'tolerance' ? semanticLabel(l.type!) : NAMES[l.what];
  const was = l.was.map(({ role, a, b }): Said['was'][number] => ({ ...(ROLES[role] ? { ko: ROLES[role]! } : {}), a, b }));
  if (l.rho) {
    // 화면의 자릿수로는 같아 보이면 갈릴 때까지 늘린다
    const both = (text: (v: number) => string): [string, string] => l.rho!.map((v) => (v ? text(v) : '')) as [string, string];
    let [a, b] = both((v) => densityText(v, f));
    for (let p = Math.max(2, f.decimals) + 1; p <= 9 && a === b; p++) [a, b] = both((v) => `${f.num(v / 1000, p)} g/cm³`);
    was.push({ a, b });
  }
  // 표현 PMI의 앞뒤 글은 빠지고 더해진 이름들이다
  if (l.what === 'drawn') was.splice(0, was.length, ...l.was.flatMap(({ a, b }) => [...(a ? [{ ko: '빠짐', a }] : []), ...(b ? [{ ko: '더해짐', b }] : [])]));
  if (l.op === 'new') was.push({ ko: '더해짐', b: l.text ?? '' });
  if (l.op === 'gone') was.push({ ko: '빠짐', a: l.text ?? '' });
  if (l.op === 'place') was.push({ ko: '다른 면에 붙었습니다.' });
  return {
    ko,
    // 기하 공차의 이름은 내보낼 때마다 매기는 번호인 것이 많아 적지 않는다
    name: l.op === 'place' ? l.text! : l.what === 'tolerance' ? '' : (l.name ?? ''),
    more: [
      ...(l.what === 'color' ? [l.n ? `면 ${fmtCount(l.n)}개` : '부품 전체'] : l.n > 1 ? [`×${fmtCount(l.n)}`] : []),
      ...(l.count && l.count.some((n) => n !== 1) ? [`×${fmtCount(l.count[0])} → ×${fmtCount(l.count[1])}`] : []),
    ],
    was,
  };
}

/** 색 글(#RRGGBB)이면 견본을 앞에 둔다. 빈 글은 「없음」 */
function valueNodes(s: string, color: boolean): Node[] {
  if (!s) return [ui('span', '없음')];
  return [...(color ? [h('span', { class: 'cmp-swatch', 'aria-hidden': 'true', style: `border-color: ${s.slice(0, 7)}` })] : []), fileSpan(s)];
}
const ui = (tag: 'span' | 'p', t: string, cls?: string): HTMLElement => h(tag, { 'data-i18n-ui': '', class: cls }, t);

/** 줄의 조각들: 첫 조각은 무엇인지, 나머지는 어떻게 다른지. dot이면 한 문장으로 이어 적게 사이에 가운뎃점을 둔다 */
export function specNodes(l: SpecLine, f: Fmt, dot = false): (Node | string)[] {
  const s = said(l, f);
  const bits: (Node | string)[][] = [
    ...s.more.map((t) => [ui('span', t)]),
    ...s.was.map(({ ko, a, b }) => [
      ...(ko ? [ui('span', ko)] : []),
      ...(ko && (a !== undefined || b !== undefined) ? [' '] : []),
      ...(a === undefined ? [] : valueNodes(a, l.what === 'color')),
      ...(a !== undefined && b !== undefined ? [' → '] : []),
      ...(b === undefined ? [] : valueNodes(b, l.what === 'color')),
    ]),
  ];
  return [h('b', {}, ui('span', s.ko), ...(s.name ? [' ', fileSpan(s.name)] : [])), ...bits.flatMap((b, i) => [i && dot ? ' · ' : ' ', h('small', {}, ...b)])];
}

/** 종이에 적을 조각들(570차 — comparepdf.ts): 화면의 줄과 같은 말을 한 문장으로. label은 화면 언어로 옮기는 함수 */
export function specBits(l: SpecLine, f: Fmt, label: (ko: string) => string): Bit[] {
  const s = said(l, f);
  const value = (v: string): Bit[] => {
    const rgb = l.what === 'color' && /^#[\da-f]{6}/i.test(v) ? [1, 3, 5].map((i) => parseInt(v.slice(i, i + 2), 16) / 255) : null;
    return [...(rgb ? [{ rgb: rgb as [number, number, number] }] : []), v ? clipText(v) : label('없음')];
  };
  const bits: Bit[][] = [
    [`${label(s.ko)}${s.name ? ` ${clipText(s.name)}` : ''}`],
    ...s.more.map((t) => [label(t)]),
    ...s.was.map(({ ko, a, b }): Bit[] => [
      ...(ko ? [`${label(ko)}${a === undefined && b === undefined ? '' : ' '}`] : []),
      ...(a === undefined ? [] : value(a)),
      ...(a !== undefined && b !== undefined ? [' → '] : []),
      ...(b === undefined ? [] : value(b)),
    ]),
  ];
  return bits.flatMap((x, i) => (i ? [' · ', ...x] : x));
}

/** 목록 아래의 설명 */
export const specNotes = (list: readonly SpecLine[]): string[] => [
  ...(list.some((l) => l.count && (l.what === 'dimension' || l.what === 'tolerance' || l.what === 'datum')) ? ['같은 면에 같은 종류가 여럿이거나 붙은 면을 알 수 없으면, 짝을 정하지 않고 앞 판과 지금의 값을 모두 적습니다.'] : []),
];

/** CSV의 [달라진 것, 개수, 앞 값, 지금 값, 비고] 줄들: 바뀐 몫마다 한 줄 */
export function specCells(list: readonly SpecLine[], f: Fmt, label: (ko: string) => string): [string, number, string, string, string][] {
  return list.flatMap((l) => {
    const s = said(l, f);
    const what = [`${label(s.ko)}${s.name ? ` ${clipText(s.name)}` : ''}`, ...(l.what === 'color' || l.count ? s.more.map(label) : [])];
    const rows = s.was.length ? s.was : [{}];
    return rows.map(({ ko, a, b }: Said['was'][number]): [string, number, string, string, string] => [label(groupOf(l)), Math.max(1, l.n), a ?? '', b ?? '', [...what, ...(ko ? [label(ko)] : [])].join(' · ')]);
  });
}
