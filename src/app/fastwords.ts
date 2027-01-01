/**
 * 체결 부품 표의 말(593차 — 순수, DOM 없음): 종류 이름과 규격의 글, 읽은 법, 살펴볼 것과 모르는 까닭. 제품 탭(fastview.ts)과 CSV · PDF(fastpaper.ts)가 같은 글을 쓴다
 */
import type { Fmt } from './display';
import type { NameKind } from './fastname';
import { fmtCount } from './format';
import type { Doubt, FastFault, Flag, Item } from './fasttable';

const HEAD = { hex: '육각 볼트', socket: '육각 구멍붙이 볼트', cheese: '기둥머리 볼트', sunk: '접시머리 볼트', pan: '둥근머리 볼트' } as const;
const KIND = { bolt: '볼트', set: '멈춤 나사', stud: '스터드 볼트', nut: '육각 너트', washer: '와셔', pin: '핀', rivet: '리벳' } as const;
/** 종류의 이름 */
export const kindName = (x: Item): string => (x.kind === 'bolt' && x.head ? HEAD[x.head] : x.kind === 'nut' && x.named ? '너트' : KIND[x.kind!]);
/** 규격과 크기: M8 × 25 · Ø6 × 20 · M8 · Ø8.4 / Ø16 × 1.6. 길이의 단위는 끝에 */
export function specText(x: Item, f: Pick<Fmt, 'lenNum' | 'len'>): string {
  const d = `Ø${f.lenNum(x.d)}`;
  if (x.kind === 'nut') return x.size?.label ?? `Ø${f.len(x.d)}`;
  if (x.kind === 'washer' && x.named) return `${x.size?.label ?? d} × ${f.len(x.long)}`;
  if (x.kind === 'washer') return `${x.size ? `${x.size.label} · ` : ''}${d} / Ø${f.lenNum(x.wide)} × ${f.len(x.long)}`;
  return `${x.size?.label ?? d} × ${f.len(x.long)}`;
}
export const itemName = (x: Item, f: Pick<Fmt, 'lenNum' | 'len'>): string => `${kindName(x)} ${specText(x, f)}`;
/** 줄 밑의 조각들: 잰 것과 읽은 법 */
export function itemBits(x: Item, f: Pick<Fmt, 'lenNum' | 'len'>): string[] {
  const screw = x.kind === 'bolt' || x.kind === 'set' || x.kind === 'stud';
  return [
    ...(x.kind === 'nut' ? [...(x.named ? [] : [`맞변 ${f.len(x.wide)}`]), `높이 ${f.len(x.long)}`] : []),
    ...(x.named ? ['이름으로 봄'] : []),
    ...(screw && x.wide > 0 ? [x.head === 'hex' ? `맞변 ${f.len(x.wide)}` : `머리 지름 ${f.len(x.wide)}`, `머리 높이 ${f.len(x.high)}`] : []),
    ...(x.shoulder ? [`어깨 Ø${f.len(x.shoulder)}`] : []),
    ...(x.thread ? ['나사산까지 그림'] : x.size?.minor ? [`골지름으로 그림(Ø${f.len(x.d)})`] : []),
    ...((screw || x.kind === 'nut') && !x.size ? ['호칭을 모름'] : []),
    ...(x.plain ? ['공구 홈을 그리지 않음'] : []),
  ];
}
/** 이름이 말하는 종류가 형상과 다를 때 */
export const CLASH_KIND: Record<NameKind, string> = { bolt: '이름은 볼트', nut: '이름은 너트', washer: '이름은 와셔', pin: '이름은 핀', rivet: '이름은 리벳', stud: '이름은 스터드 볼트' };
export const DOUBT: Record<Doubt, string> = {
  head: '머리가 둥글고 공구 홈이 없어 볼트 · 핀 · 리벳을 가리지 못함',
  slot: '끝에 공구 홈이 있는 둥근 봉인데 나사 구멍에 들어 있지 않음',
  rod: '두 부품의 구멍에 끼운 둥근 봉이라 핀인지 축인지 모름',
  step: '턱이 진 둥근 봉의 가는 데가 나사의 골지름과 같아 스터드 볼트인지 축인지 모름',
  hex: '구멍 난 육각 기둥인데 나사의 규격과 맞지 않음',
  name: '이름은 체결 부품인데 형상을 그 꼴로 읽지 못함',
};
export const FAULT: Record<FastFault, string> = { held: '물린 길이가 최소보다 짧음', least: '나온 길이가 최소보다 짧음', most: '나온 길이가 최대보다 긺' };
/** 살펴볼 것의 글: 두 값을 적는다 */
export function flagText({ what, a, b }: Flag, f: Pick<Fmt, 'len' | 'lenNum'>): string {
  const [p, q] = [a, b].map((v) => (typeof v === 'number' ? f.len(v) : v)) as [string, string];
  switch (what) {
    case 'loose':
      return '너트도 나사 구멍도 없음';
    case 'buried':
      return '너트도 나사 구멍도 찾지 못했지만 끝 둘레에 살이 있음';
    case 'short':
      return `물린 길이 ${p} < 지름 ${q}`;
    case 'hidden':
      return `끝이 너트 안에 숨음: ${p} 모자람(너트 높이 ${q})`;
    case 'floor':
      return `끝이 구멍 바닥을 ${p} 지남(구멍 깊이 ${q})`;
    case 'side':
      return `와셔가 한쪽에만: 볼트 머리 쪽 ${fmtCount(Number(a))}개 · 너트 쪽 ${fmtCount(Number(b))}개`;
    case 'gap':
      return `살이 없는 틈 ${p}(조이는 두께 ${q})`;
    default:
      return `너트 ${a} ≠ 볼트 ${b}`;
  }
}
