/** 그림(foldpic.ts Pic)을 화면의 SVG로(630차 — O링 자리의 조각에서 떼어 기어와 나눠 쓴다) */
import type { Pic } from './foldpic';

const NS = 'http://www.w3.org/2000/svg';
export function picSvg({ items, box: [x0, y0, x1, y1] }: Pic, name: string): SVGSVGElement {
  const k = 400 / Math.max(x1 - x0, y1 - y0, 1e-6);
  const at = ([x, y]: readonly [number, number]): string => `${((x - x0) * k).toFixed(1)} ${((y1 - y) * k).toFixed(1)}`;
  const el = (tag: string, attrs: Record<string, string>): SVGElement => {
    const e = document.createElementNS(NS, tag);
    for (const [n, v] of Object.entries(attrs)) e.setAttribute(n, v);
    return e;
  };
  const out = el('svg', { viewBox: `0 0 ${((x1 - x0) * k).toFixed(1)} ${((y1 - y0) * k).toFixed(1)}`, role: 'img', 'aria-label': name, class: 'fold-pic' }) as SVGSVGElement;
  for (const { pts, tone } of items) out.append(el('path', { class: `fold-${tone}`, d: `M${pts.map(at).join('L')}${pts.length > 2 ? 'Z' : ''}` }));
  return out;
}
