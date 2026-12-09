/**
 * 쪽 안 도면 미리보기: 도면(drawing.ts — DXF와 같은 도형)을 SVG 요소로 그린다(뷰어 코어·three.js 없이). y를 뒤집어 위가 위.
 * 선 굵기·무늬는 화면 크기와 관계없이(vector-effect: non-scaling-stroke — 쪽 CSS), 레이어마다 칸 이름 sp-OUTLINE 등.
 */
import { num } from './catalog';
import type { Drawing } from './drawing';

const NS = 'http://www.w3.org/2000/svg';

/** 도면 → svg 요소(role=img, 이름은 labelledBy 칸) */
export function drawingSvg(d: Drawing, doc: Document, labelledBy: string): SVGSVGElement {
  const pad = d.textHeight * 1.5;
  const svg = doc.createElementNS(NS, 'svg');
  const w = d.max[0] - d.min[0] + 2 * pad;
  const h = d.max[1] - d.min[1] + 2 * pad;
  svg.setAttribute('viewBox', [d.min[0] - pad, -d.max[1] - pad, w, h].map(num).join(' '));
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-labelledby', labelledBy);
  svg.setAttribute('class', 'sp-svg');
  const el = (tag: string, attrs: Record<string, string | number>, layer: string): SVGElement => {
    const e = doc.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, typeof v === 'number' ? num4(v) : v);
    e.setAttribute('class', `sp-${layer}`);
    svg.append(e);
    return e;
  };
  for (const e of d.entities) {
    if (e.type === 'line') el('line', { x1: e.a[0], y1: -e.a[1], x2: e.b[0], y2: -e.b[1] }, e.layer);
    else if (e.type === 'circle') el('circle', { cx: e.c[0], cy: -e.c[1], r: e.r }, e.layer);
    else if (e.type === 'arc') {
      const p = (deg: number) => [e.c[0] + e.r * Math.cos((deg * Math.PI) / 180), -(e.c[1] + e.r * Math.sin((deg * Math.PI) / 180))].map(num4).join(' ');
      const span = (((e.end - e.start) % 360) + 360) % 360 || 360;
      // y를 뒤집어 반시계 호는 SVG에서 시계 방향(sweep 0)
      el('path', { d: `M ${p(e.start)} A ${num4(e.r)} ${num4(e.r)} 0 ${span > 180 ? 1 : 0} 0 ${p(e.end)}` }, e.layer);
    } else {
      const t = el('text', { x: e.at[0], y: -e.at[1], 'font-size': e.h, 'text-anchor': 'middle', 'dominant-baseline': 'central' }, e.layer);
      if (e.angle) t.setAttribute('transform', `rotate(${-e.angle} ${num4(e.at[0])} ${num4(-e.at[1])})`);
      t.textContent = e.text;
    }
  }
  return svg;
}

/** SVG 좌표 글(소수 넷째 자리) */
const num4 = (x: number): string => String(Math.round(x * 1e4) / 1e4);
