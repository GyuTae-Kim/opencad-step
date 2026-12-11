// @vitest-environment jsdom
/**
 * 495차(README 295차 「판단으로 둔 것」·313차·305차 결정 거리 — 근거 찾아 풀기):
 * ① 앱이 코어에 넘기는 강조·안내 색(고른 면 경계·모서리 선 — hipaint.ts, 분해 붙은 면 안내 선 — explodetool.ts, 측정 부품 사이 거리 덧그림 — entpick.ts)은
 *    두 테마 같은 한 값이다. WCAG 2.2 SC 1.4.11 Non-text Contrast 「at least 3:1 against adjacent color(s)」(Graphical Objects — 내용을 알아보는 데 필요한
 *    그림 부분)로 두 테마 3D 보기 바탕(코어 LIGHT_THEME·DARK_THEME background = styles.css --bg-view)과 견준다. 코어 덧그림의 `color`는 선·점·글상자 테두리
 *    색이고 글은 늘 코어 글 색(th.text on th.textBg — viewer.ts 덧그림 그리기)이라 글 대비(1.4.3 4.5:1)가 아니라 그래픽 3:1이다.
 *    고치기 전: 청록 [0.05, 0.8, 0.95]은 밝은 바탕에서 약 1.76:1, 흐린 회색 #8a94a6은 약 2.81:1 — 밝은 테마에서 3:1 밑이었다(어두운 테마는 넘음).
 *    495차: 두 테마 모두 3:1을 넘는 한 값으로 바꿈(색 값만 — 테마마다 나누면 테마가 바뀔 때 다시 넘겨야 해 295차 「옛 테마 색이 남음」 꼴이 생김).
 * ② 같은 이름 줄(이름 없는 표현 PMI 여럿·같은 이름 간섭 쌍·이름도 자리 이름도 없는 같은 부품 여럿): 세 목록 모두 차례를 프로그램으로 준다
 *    (MDN aria-posinset 「If all the items in a list are present in the DOM, the browser can calculate the total and the position of each」 — 가상 목록은
 *    aria-rowindex·aria-posinset로). 이름에 차례를 덧붙이지 않는다 — 소스 글 가드(동작은 names313·biglist349·pmiview·treeview 시험이 지킴).
 * 가짜 시계·기다림 0.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DARK_THEME, LIGHT_THEME, type Viewer3dTheme } from 'opencad-viewer3d';
import { describe, expect, it } from 'vitest';
import { Fmt } from '../../src/app/display';
import { pickedAnnotations } from '../../src/app/entpick';
import { paintHi, type Hi } from '../../src/app/hipaint';

type Rgb = [number, number, number];

const SRC = (file: string): string => readFileSync(join(__dirname, '../../src/app', file), 'utf8');

/** '#rrggbb' → 0~255 */
function hex(s: string): Rgb {
  const m = /^#([0-9a-f]{6})$/i.exec(s.trim());
  if (!m) throw new Error(`색 못 읽음: ${s}`);
  return [0, 2, 4].map((i) => parseInt(m[1]!.slice(i, i + 2), 16)) as Rgb;
}
/** 'rgba(r,g,b,a)' 를 바탕 위에 섞은 색 */
function over(s: string, bg: Rgb): Rgb {
  const m = /^rgba\(([^)]+)\)$/.exec(s.replace(/\s+/g, ''));
  if (!m) throw new Error(`색 못 읽음: ${s}`);
  const p = m[1]!.split(',').map(Number);
  const a = p[3] ?? 1;
  return [0, 1, 2].map((i) => p[i]! * a + bg[i]! * (1 - a)) as Rgb;
}
/** 코어 색 배열(0~1) → 0~255 */
const unit = (c: readonly number[]): Rgb => [0, 1, 2].map((i) => c[i]! * 255) as Rgb;
/** WCAG 상대 휘도 */
function lum(c: Rgb): number {
  const f = (v: number): number => {
    const x = v / 255;
    return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
}
function contrast(a: Rgb, b: Rgb): number {
  const x = lum(a);
  const y = lum(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/** hipaint.paintHi가 코어 선분 강조에 넘기는 색(면·모서리) */
function hiColor(which: 'face' | 'edge'): readonly number[] {
  const got: (readonly number[] | undefined)[] = [];
  const v = {
    highlight: () => undefined,
    highlightRanges: () => undefined,
    setHighlightSegments: (_s: unknown, o?: { color?: readonly number[] }) => {
      got.push(o?.color);
    },
  };
  const segs = new Float32Array([0, 0, 0, 1, 0, 0]);
  const h = (which === 'face'
    ? { face: { meshId: 'm', triStart: 0, triangles: 1, boundary: segs } }
    : { edge: { meshId: 'm', segStart: 0, segCount: 1, segs, segOrigin: [0, 0, 0] } }) as unknown as Hi;
  paintHi(v as unknown as Parameters<typeof paintHi>[0], h);
  expect(got).toHaveLength(1);
  return got[0]!;
}
/** explodetool 붙은 면 안내 선 색(그 줄의 글 — 안내 선을 그리려면 분해 끌기 틀이 필요해 소스 글로) */
function guideColor(): number[] {
  const m = /setHighlightSegments\(gd\.segs, \{[^}]*?color: \[([^\]]+)\]/.exec(SRC('explodetool.ts'));
  if (!m) throw new Error('안내 선 색 줄 없음');
  return m[1]!.split(',').map(Number);
}
/** entpick 측정 덧그림의 부품 사이 최소 거리 색 */
function partsColor(): string {
  const m = {
    lines: [{ label: '부품 사이 최소 거리', unit: 'length', value: 3, approx: true }],
    annotations: [{ kind: 'distance', a: [0, 0, 0], b: [3, 0, 0], line: 0 }],
    approx: true,
  } as unknown as Parameters<typeof pickedAnnotations>[1];
  const a = pickedAnnotations([], m, new Fmt('mm'));
  expect(a).toHaveLength(1);
  const c = (a[0] as { color?: string }).color;
  if (typeof c !== 'string') throw new Error('부품 색 없음');
  return c;
}

const THEMES: [string, Viewer3dTheme][] = [
  ['밝게', LIGHT_THEME],
  ['어둡게', DARK_THEME],
];
const GRAPHICS: { what: string; color: () => Rgb; plate: boolean }[] = [
  { what: '고른 면 경계(hipaint)', color: () => unit(hiColor('face')), plate: false },
  { what: '고른 모서리 선(hipaint)', color: () => unit(hiColor('edge')), plate: false },
  { what: '분해 붙은 면 안내 선(explodetool)', color: () => unit(guideColor()), plate: false },
  { what: '측정 부품 사이 거리 선·점·글상자 테두리(entpick)', color: () => hex(partsColor()), plate: true },
];
const CASES = THEMES.flatMap(([theme, T]) => GRAPHICS.map((g) => ({ theme, T, ...g })));

describe('495차 ①: 앱이 코어에 넘기는 강조·안내 색은 두 테마 3D 보기 바탕과 3:1 넘음(WCAG 1.4.11)', () => {
  it.each(CASES)('$theme: $what', ({ T, color, plate }) => {
    const c = color();
    const bg = hex(T.background);
    const out: string[] = [];
    const r = contrast(c, bg);
    if (r < 3) out.push(`바탕 ${T.background} ${r.toFixed(2)}`);
    if (plate) {
      const p = contrast(c, over(T.textBg, bg));
      if (p < 3) out.push(`글상자 바탕 ${p.toFixed(2)}`);
    }
    expect(out).toEqual([]);
  });

  it('분해 안내 선은 고른 면 경계와 같은 한 색(테마와 상관없는 값 — 테마가 바뀌어도 다시 넘길 일 없음)', () => {
    expect(guideColor()).toEqual([...hiColor('face')]);
    expect([...hiColor('edge')]).toEqual([...hiColor('face')]);
  });

  it.each(THEMES)('대조 %s: 덧그림 글은 코어 글 색(th.text on th.textBg)이라 4.5:1 넘음 — 앱 색은 글이 아님', (_n, T) => {
    const bg = hex(T.background);
    expect(contrast(hex(T.text), over(T.textBg, bg))).toBeGreaterThanOrEqual(4.5);
  });

  it('3D 보기 바탕은 앱 스타일시트 --bg-view와 코어 테마 background가 같다(견준 바탕이 실제 바탕)', () => {
    const css = SRC('styles.css');
    const views = [...css.matchAll(/--bg-view:\s*(#[0-9a-f]{6});/gi)].map((m) => m[1]!.toLowerCase());
    expect(views).toEqual([LIGHT_THEME.background.toLowerCase(), DARK_THEME.background.toLowerCase()]);
  });
});

const POSITION: { what: string; file: string; need: RegExp[] }[] = [
  { what: '이름 없는 표현 PMI 여럿 — 가상 표 줄 차례(aria-rowcount·aria-rowindex)', file: 'pmiview.ts', need: [/'aria-rowcount'/, /'aria-rowindex'/] },
  { what: '같은 이름 간섭 쌍 — 목록 항목(자른 목록이면 setsize·posinset)', file: 'panelview.ts', need: [/role: 'list'/, /'listitem'/, /'aria-setsize'/, /'aria-posinset'/] },
  { what: '이름도 자리 이름도 없는 같은 부품 여럿 — 나무 줄 차례', file: 'treeview.ts', need: [/'aria-setsize'/, /'aria-posinset'/] },
];

describe('495차 ②: 같은 이름 줄은 차례가 프로그램으로 나옴 — 이름에 차례를 덧붙이지 않음(MDN aria-posinset · WCAG 1.3.1)', () => {
  it.each(POSITION)('$what', ({ file, need }) => {
    const s = SRC(file);
    expect(need.filter((r) => !r.test(s)).map(String)).toEqual([]);
  });
});
