/**
 * 투영도 PDF의 용지와 축척(565차 — 순수, DOM 없음. 고르는 상자와 투영도 워커가 함께 쓴다): 용지는 ISO 216의 A4 ~ A0와 북미의 Letter · Tabloid(566차), 축척은 1 · 2 · 5와 그 10의 거듭제곱
 * (도면에서 흔히 쓰는 1:2 · 1:5 · 1:10 …). 길이는 모두 종이의 mm
 */
import type { P2 } from './outline';

/** 고른 것: 용지('' = 저절로, 'A4' 가로 · 'A4P' 세로 — Paper.key)와 축척(종이 ÷ 실물, 0 = 저절로), 표제란에 적을 것 */
export interface SheetAsk {
  paper: string;
  scale: number;
  /** 파일 이름. 기본 글꼴에 없는 글자가 들었으면 그 윤곽선(nameink.ts), 그리지 못해 유니코드 번호로 적었으면 coded */
  name: string;
  ink?: Letter[];
  coded?: boolean;
  /** YYYY-MM-DD */
  date: string;
}
/** 글 한 줄의 윤곽선: 대문자 높이를 1로 한 닫힌 꺾은선들(기준선이 y 0)과 너비 */
export interface Ink {
  lines: P2[][];
  wide: number;
}
/** 글자 하나(이어 쓰는 글이면 한 줄)의 윤곽선과, 글로 찾을 글자. 글자의 왼쪽이 x 0 */
export interface Letter extends Ink {
  s: string;
}
export interface Paper {
  key: string;
  /** 상자 · 알림 · 표제란에 적는 이름. Letter · Tabloid는 인쇄 창에 나오는 이름 그대로 모든 언어에서 같다 */
  name: string;
  w: number;
  h: number;
}
/** 쓴 용지와 축척. asked는 고른 축척으로 들지 않아 바꿨으면 그 축척, small은 꼬리표의 글자 높이(종이 mm), pages는 쪽수, coded는 이름의 글자를 유니코드 번호로 적었는지. later는 다음 쪽에 적은 표들, digit는 작게 한 부품 번호의 글자 높이(종이 mm — 579차) */
export interface SheetUsed {
  paper: string;
  scale: number;
  asked?: number;
  small?: number;
  coded?: boolean;
  later?: ('parts' | 'holes')[];
  digit?: number;
  pages: number;
}
/** 이름과 짧은 변 · 긴 변. 끝의 둘은 8.5 × 11 in와 11 × 17 in */
const SIZES = [['A4', 210, 297], ['A3', 297, 420], ['A2', 420, 594], ['A1', 594, 841], ['A0', 841, 1189], ['Letter', 215.9, 279.4], ['Tabloid', 279.4, 431.8]] as const;
/** A 계열을 작은 것부터, 가로 먼저. 북미 용지는 고를 때만 쓴다. (이 파일과 pdf.ts의 표에 붙인 순수 표시: 내보내기 모듈의 메시 저장만 쓰는 해석 워커에서 빠지게) */
export const PAPERS: readonly Paper[] = /* @__PURE__ */ SIZES.flatMap(([name, a, b]) => [{ key: name, name, w: b, h: a }, { key: `${name}P`, name, w: a, h: b }]);
const ISO = /* @__PURE__ */ PAPERS.slice(0, 10);
/** 저절로 고르는 용지: 사무실 프린터로 뽑는 A4 · A3(더 큰 것은 가진 사람이 고른다) */
const HANDY = /* @__PURE__ */ ISO.slice(0, 4);
const LARGEST = /* @__PURE__ */ ISO.slice(-2);
/** 상자에 보일 축척 */
export const SCALES: readonly number[] = [50, 20, 10, 5, 2, 1, 0.5, 0.2, 0.1, 0.05, 0.02, 0.01, 0.005, 0.002, 0.001];

/** 용지 끝에서 테두리까지, 테두리 안쪽의 여백, 표제란의 높이와 가장 넓은 너비 */
export const EDGE = 10;
const INSET = 5;
export const TITLE = 12;
export const TITLE_WIDE = 190;
/** 그림을 놓을 자리의 왼쪽 아래와 크기 */
export const areaOf = (p: Paper): { x: number; y: number; w: number; h: number } => ({ x: EDGE + INSET, y: EDGE + TITLE + INSET, w: p.w - 2 * (EDGE + INSET), h: p.h - 2 * (EDGE + INSET) - TITLE });

/** 몇째 표준 축척인지 → 값: … −2 → 1:5, −1 → 1:2, 0 → 1:1, 1 → 2:1, 2 → 5:1 … */
const standard = (i: number): number => {
  const n = [1, 2, 5][((i % 3) + 3) % 3]!;
  const e = Math.floor(i / 3);
  return e < 0 ? n / 10 ** -e : n * 10 ** e;
};
/** 표제란 · 알림에 적는 꼴(1:2 · 5:1). 표준 축척이 아니면 유효 숫자 셋 */
export const scaleText = (s: number): string => (s >= 1 ? `${Number(s.toPrecision(3))}:1` : `1:${Number((1 / s).toPrecision(3))}`);

/**
 * 용지와 축척을 정한다. bare는 그림만의 크기(실물 mm), measure는 그 축척에서 치수 · 꼬리표까지 놓은 크기(종이 mm — 글자는 축척을 따라 줄지 않아 그 축척에서 다시 놓아 잰다).
 * 저절로는 용지에 드는 가장 큰 표준 축척이고, 용지까지 저절로면 A4(같으면 가로), 거기서 실물보다 줄어들 때만 A3로 더 크게. 축척만 골랐으면 그 축척으로 드는 가장 작은 용지.
 * 고른 축척으로 들지 않으면 용지를 지키고(용지가 저절로면 A0) 드는 축척으로 바꾼다. shrink는 어느 표준 축척으로도 꼬리표까지 들지 않을 때만 1보다 작다(그만큼 통째로 줄인다).
 * 574차: 단면도를 여럿 놓으면 용지의 꼴에 따라 놓는 자리가 달라, bare는 용지마다의 크기로도 받고 measure는 용지도 받는다
 */
export function choosePaper(ask: Pick<SheetAsk, 'paper' | 'scale'>, bare: P2 | ((paper: Paper) => P2), measure: (scale: number, paper: Paper) => P2): { paper: Paper; scale: number; shrink: number } {
  const own = PAPERS.find((p) => p.key === ask.paper);
  const alone = (p: Paper): P2 => (typeof bare === 'function' ? bare(p) : bare);
  const holds = (p: Paper, [w, h]: P2, slack = 1e-6): boolean => w <= areaOf(p).w + slack && h <= areaOf(p).h + slack;
  const fits = (p: Paper, s: number): boolean => holds(p, alone(p).map((v) => v * s) as P2) && holds(p, measure(s, p));
  if (ask.scale) {
    const paper = (own ? [own] : ISO).find((p) => fits(p, ask.scale));
    if (paper) return { paper, scale: ask.scale, shrink: 1 };
  }
  /** 그림만이라도 드는 가장 큰 표준 축척의 차례 */
  const top = (p: Paper): number => {
    const { w, h } = areaOf(p);
    const size = alone(p);
    let i = Math.ceil(3 * Math.log10(Math.min(w / Math.max(size[0], 1e-9), h / Math.max(size[1], 1e-9)))) + 1;
    while (!holds(p, [size[0] * standard(i), size[1] * standard(i)])) i--;
    return i;
  };
  // 한 단 줄일 때마다 치수 · 꼬리표가 쓸 자리가 넓어진다: 몇 단 안에 들지 않으면 글이 자리를 다 쓰는 것이라 더 줄여도 들지 않는다
  const best = (list: readonly Paper[]): { paper: Paper; scale: number; shrink: number } | null => {
    let got: { paper: Paper; scale: number; shrink: number } | null = null;
    for (const paper of list) {
      // 실물보다 크게 그리려고 용지를 키우지는 않는다
      if (got && got.scale >= 1 && paper.w * paper.h > got.paper.w * got.paper.h) break;
      for (let i = top(paper), n = 0; n < 5 && !(got && standard(i) <= got.scale); i--, n++)
        if (fits(paper, standard(i))) {
          got = { paper, scale: standard(i), shrink: 1 };
          break;
        }
    }
    return got;
  };
  const got = best(own ? [own] : ask.scale ? LARGEST : HANDY) ?? best(LARGEST);
  if (got) return got;
  const [paper] = LARGEST as [Paper];
  const scale = standard(top(paper));
  const [w, h] = measure(scale, paper);
  const a = areaOf(paper);
  return { paper, scale, shrink: Math.min(1, a.w / w, a.h / h) };
}
