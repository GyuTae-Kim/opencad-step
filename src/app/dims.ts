/**
 * 투영도 한 그림의 전체 치수(563차 — 순수, DOM 없음. 투영도 워커 조각): 가로 · 세로 전체 크기를 DXF 회전 치수(DIMENSION)로 적을 자리와, 다른 CAD에 그대로 보일 그림(보조선 · 치수선 ·
 * 화살촉 · 글자 자리)을 정한다. 그림의 꼴은 AutoCAD의 ISO-25 치수 스타일 값(글자 높이 · 화살촉 2.5, 치수선 위 글자)이고, 용지에 뽑았을 때 그 크기가 되게 배율 하나를 곱한다
 */
import type { P2 } from './outline';

/** 용지 mm로 적은 치수 스타일(dxf.ts의 DIMSTYLE과 같은 값) */
export const STYLE = { text: 2.5, arrow: 2.5, exo: 0.625, exe: 1.25, gap: 0.625 } as const;
/** 그림 바깥 선에서 치수선까지 */
const AWAY = 10;

export interface Dim {
  /** 보조선이 시작하는 두 점과, 치수선 위의 둘째 끝점 */
  a: P2;
  b: P2;
  at: P2;
  upright: boolean;
  /** 글자 가운데 */
  mid: P2;
  value: number;
  text: string;
  lines: [P2, P2][];
  tips: [P2, P2, P2][];
  /** 576차: 있으면 지름 치수(pitchdims.ts)이고 글자가 누운 각(라디안, -90° ~ 90°)이다. a와 at은 글에서 먼 쪽 화살촉의 끝, b는 가까운 쪽 끝. 화살촉은 둘이거나, 밖에서 가리키기만 하면 b의 것 하나 */
  turn?: number;
  /** 594차: 단면의 치수(cutdims.ts) — 두 점을 잇는 방향의 곧은 치수이고 이것이 그 각(라디안, 글이 누운 각)이다. 지름이면 text가 Ø로 시작한다. zoom은 상세 그림이면 그 배율(그려진 길이 ÷ 실물) */
  tilt?: number;
  zoom?: number;
  /** 595차: text에 든 앞 판의 값(「 (was 118)」). 잰 값 뒤에 붙는 글이라 DXF에는 따로 적는다 */
  was?: string;
}
/** 치수를 놓을 쪽: h 가로 치수가 그림 위(1) · 아래(-1), v 세로 치수가 그림 오른쪽(1) · 왼쪽(-1). 보조선 사이에 글자가 들지 않을 때 글자가 나갈 쪽 hOut · vOut(1이면 큰 쪽) */
export interface Sides {
  h: 1 | -1;
  v: 1 | -1;
  hOut: 1 | -1;
  vOut: 1 | -1;
}

/** 치수 글: 소수 dec자리까지, 끝 0은 지운다(DIMDEC · DIMZIN 8과 같은 꼴) */
export const dimText = (v: number, dec: number): string => String(Number(v.toFixed(dec)));
/** 앞 판의 값: 도면의 글이라 화면 언어와 상관없이 영어다(구멍 표와 같다) */
export const wasText = (sign: string, v: number, dec: number): string => ` (was ${sign}${dimText(v, dec)})`;
/** 글자 폭(txt.shx 숫자의 폭 — 높이의 배수. 소수점은 반) */
export const wide = (text: string): number => (text.length - (text.includes('.') ? 0.5 : 0)) * STYLE.text;
/** 보조선 사이에 글자가 들지 않으면 밖으로 나가는 길이(보조선에서 글자 끝까지, 용지 mm), 들면 0 */
export const outside = (value: number, dec: number, scale: number, was = ''): number => (value >= (wide(dimText(value, dec) + was) + 2 * STYLE.gap) * scale ? 0 : 2 * STYLE.arrow + STYLE.gap + wide(dimText(value, dec) + was));

/** 상자와 그 끝에 닿은 점들(pts)에서 가로 · 세로 전체 치수. 점이나 다름없는 쪽은 뺀다. away는 가로 · 세로 치수선까지의 거리(용지 mm — 자르는 선의 표시가 나온 쪽은 더 멀다, 574차). was는 앞 판의 가로 · 세로(적힌 글이 다르면 함께 적는다 — 595차), broad는 그때 쓸 글의 너비(글자 높이의 배수 — PDF. 없으면 DXF의 어림) */
export function overall(pts: readonly P2[], box: readonly number[], s: Sides, scale: number, dec: number, away: readonly [number, number] = [AWAY, AWAY], was?: readonly number[] | null, broad?: (text: string) => number): Dim[] {
  const near = Math.max(box[2]! - box[0]!, box[3]! - box[1]!) * 1e-6;
  const out: Dim[] = [];
  for (const k of [0, 1] as const) {
    const [side, way] = k ? [s.v, s.vOut] : [s.h, s.hOut];
    const value = box[k + 2]! - box[k]!;
    if (!(value > near)) continue;
    /** 치수선 방향으로 t, 그 직각으로 q */
    const at = (t: number, q: number): P2 => (k ? [q, t] : [t, q]);
    const [ta, tb] = way > 0 ? [box[k]!, box[k + 2]!] : [box[k + 2]!, box[k]!];
    const level = (side > 0 ? box[3 - k]! : box[1 - k]!) + side * away[k] * scale;
    // 보조선은 그 끝에 닿은 점 가운데 치수선에 가장 가까운 데서
    const foot = (t: number): number => pts.reduce((q, p) => (Math.abs(p[k] - t) <= near ? (side > 0 ? Math.max(q, p[1 - k]!) : Math.min(q, p[1 - k]!)) : q), side > 0 ? -Infinity : Infinity);
    const [qa, qb] = [foot(ta), foot(tb)];
    const before = was && dimText(was[k]!, dec) !== dimText(value, dec) ? wasText('', was[k]!, dec) : '';
    const text = `${dimText(value, dec)}${before}`;
    const [w, h, asz, gap] = [(before && broad ? broad(text) * STYLE.text : wide(text)) * scale, STYLE.text * scale, STYLE.arrow * scale, STYLE.gap * scale];
    // 맞춤(DIMATFIT 3): 둘 다 들면 안에, 아니면 글자를 먼저 안에, 글자도 들지 않으면 화살촉이라도
    const fits = value >= w + 2 * gap;
    const arrows = value >= 2 * asz + 2 * gap;
    const reach = fits ? 0 : (arrows ? asz : 2 * asz) + gap + w;
    const lines: [P2, P2][] = [];
    for (const [t, q] of [[ta, qa], [tb, qb]] as const) lines.push([at(t, q + side * STYLE.exo * scale), at(t, level + side * STYLE.exe * scale)]);
    if (arrows) lines.push([at(ta + way * asz, level), at(tb + way * (fits ? -asz : reach), level)]);
    else lines.push([at(ta, level), at(tb, level)], [at(ta - way * asz, level), at(ta - way * 2 * asz, level)], [at(tb + way * asz, level), at(tb + way * Math.max(2 * asz, reach), level)]);
    const tips = ([[ta, arrows ? way : -way], [tb, arrows ? -way : way]] as const).map(([t, d]): Dim['tips'][number] => [at(t, level), at(t + d * asz, level + asz / 6), at(t + d * asz, level - asz / 6)]);
    // 글자는 읽는 쪽에서 치수선 위: 세로 치수는 왼쪽으로 눕혀 왼쪽이 위다
    out.push({ a: at(ta, qa), b: at(tb, qb), at: at(tb, level), upright: k === 1, mid: at(fits ? (ta + tb) / 2 : tb + way * (reach - w / 2), level + (k ? -1 : 1) * (gap + h / 2)), value, text, ...(before ? { was: before } : {}), lines, tips });
  }
  return out;
}
/** 치수가 차지하는 상자의 두 귀. broad는 글의 너비(글자 높이의 배수 — PDF는 제 글꼴의 너비, 없으면 DXF의 어림) */
export function dimBox(d: Dim, scale: number, broad?: (text: string) => number): P2[] {
  const [w, h] = [((broad ? broad(d.text) * STYLE.text : wide(d.text)) * scale) / 2, (STYLE.text * scale) / 2];
  const lean = d.turn ?? d.tilt;
  if (lean !== undefined) {
    const [c, s] = [Math.cos(lean), Math.sin(lean)];
    return [...d.lines.flat(), ...d.tips.flat(), ...[[w, h], [-w, h], [-w, -h], [w, -h]].map(([x, y]): P2 => [d.mid[0] + x! * c - y! * s, d.mid[1] + x! * s + y! * c])];
  }
  const [x, y] = d.upright ? [h, w] : [w, h];
  return [...d.lines.flat(), ...d.tips.flat(), [d.mid[0] - x, d.mid[1] - y], [d.mid[0] + x, d.mid[1] + y]];
}
