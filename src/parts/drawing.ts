/**
 * 규격 부품의 2D 도면(정면도 + 측면도 또는 평면도, 제3각법): DXF(dxf.ts)와 쪽 미리보기 SVG(svg.ts)가 같은 도형 목록을 쓴다. 단위 mm, y는 위로.
 * 레이어: OUTLINE(외형선) · HIDDEN(숨은선) · CENTER(중심선) · THIN(가는 실선 — 나사 골지름·베어링 간략 기호) · DIM(치수 — 선과 글로).
 * 나사는 제도 관례대로: 수나사는 골지름 d3(가는 실선)과 나사 끝 선, 암나사(너트 측면도)는 안지름 D1 굵은 원과 바깥지름 3/4 가는 원(오른쪽 위를 연다).
 * 볼트·너트는 축을 가로로(머리 왼쪽), 측면도는 머리 쪽에서 본 것을 왼쪽에 둔다. 육각은 정면도에 맞모서리(면 셋)가 보이게 둔다.
 * 베어링 정면도는 축을 지나는 단면 — 링 단면마다 간략 기호(세운 십자, ISO 8826-1).
 */
import { hexRadius, minorExternal, minorInternal, num, type PartChoice, rowOf, threadLength } from './catalog';

export type Layer = 'OUTLINE' | 'HIDDEN' | 'CENTER' | 'THIN' | 'DIM';
export type XY = readonly [number, number];

export type Entity =
  | { type: 'line'; layer: Layer; a: XY; b: XY }
  | { type: 'circle'; layer: Layer; c: XY; r: number }
  /** 호: start에서 end까지 반시계(도) */
  | { type: 'arc'; layer: Layer; c: XY; r: number; start: number; end: number }
  /** 글: at이 글 가운데, angle은 도(0 또는 90) */
  | { type: 'text'; layer: Layer; at: XY; h: number; text: string; angle: number };

export interface Drawing {
  entities: Entity[];
  min: XY;
  max: XY;
  /** 치수 글 높이 */
  textHeight: number;
}

/** 글 너비 어림(글 높이의 0.62배 × 글자 수) */
const textWidth = (text: string, h: number): number => text.length * h * 0.62;

class Pen {
  readonly out: Entity[] = [];
  /** 글 높이·화살 길이·치수 띄움 */
  constructor(readonly th: number) {}
  get arrow(): number {
    return this.th * 0.9;
  }
  /** 형체에서 치수선까지 */
  get off(): number {
    return this.th * 2.6;
  }
  line(layer: Layer, a: XY, b: XY): void {
    this.out.push({ type: 'line', layer, a, b });
  }
  poly(layer: Layer, pts: readonly XY[], closed = true): void {
    for (let i = 0; i < pts.length - (closed ? 0 : 1); i++) this.line(layer, pts[i]!, pts[(i + 1) % pts.length]!);
  }
  circle(layer: Layer, c: XY, r: number): void {
    this.out.push({ type: 'circle', layer, c, r });
  }
  arc(layer: Layer, c: XY, r: number, start: number, end: number): void {
    this.out.push({ type: 'arc', layer, c, r, start, end });
  }
  text(at: XY, text: string, angle = 0): void {
    this.out.push({ type: 'text', layer: 'DIM', at, h: this.th, text, angle });
  }
  /** 가로·세로 중심선(형체 밖으로 글 높이만큼) */
  centerH(y: number, x0: number, x1: number): void {
    this.line('CENTER', [x0 - this.th, y], [x1 + this.th, y]);
  }
  centerV(x: number, y0: number, y1: number): void {
    this.line('CENTER', [x, y0 - this.th], [x, y1 + this.th]);
  }
  /** 화살(끝 tip, 방향 dir 쪽으로 벌어짐 — 단위 벡터) */
  private head(tip: XY, dir: XY): void {
    const a = this.arrow;
    const s = Math.tan((15 * Math.PI) / 180) * a;
    const bx = tip[0] + dir[0] * a;
    const by = tip[1] + dir[1] * a;
    this.line('DIM', tip, [bx - dir[1] * s, by + dir[0] * s]);
    this.line('DIM', tip, [bx + dir[1] * s, by - dir[0] * s]);
  }
  /**
   * 가로 치수: 형체 점 p1·p2(x가 재는 끝)에서 높이 y의 치수선까지 보조선, 화살 둘, 글(치수선 위 — 사이가 좁으면 왼쪽 밖으로:
   * 볼트 머리 높이처럼 오른쪽에 길이 치수가 이어지는 자리에서 글이 그 치수선 위에 앉지 않게)
   */
  dimH(p1: XY, p2: XY, y: number, text: string): void {
    const [x1, x2] = p1[0] < p2[0] ? [p1[0], p2[0]] : [p2[0], p1[0]];
    const gap = this.th * 0.3;
    const over = this.th * 0.6;
    for (const p of [p1, p2]) this.line('DIM', [p[0], p[1] + Math.sign(y - p[1]) * gap], [p[0], y + Math.sign(y - p[1]) * over]);
    this.line('DIM', [x1, y], [x2, y]);
    this.head([x1, y], [1, 0]);
    this.head([x2, y], [-1, 0]);
    const w = textWidth(text, this.th);
    const tx = w + this.arrow * 2 < x2 - x1 ? (x1 + x2) / 2 : x1 - this.arrow - w / 2;
    if (tx !== (x1 + x2) / 2) this.line('DIM', [x1 - this.arrow - w, y], [x1, y]);
    this.text([tx, y + this.th * 0.85], text);
  }
  /** 세로 치수: 형체 점 p1·p2(y가 재는 끝)에서 x 자리의 치수선까지, 글은 치수선 왼쪽에 세워(90°) — 좁으면 위 밖으로 */
  dimV(p1: XY, p2: XY, x: number, text: string): void {
    const [y1, y2] = p1[1] < p2[1] ? [p1[1], p2[1]] : [p2[1], p1[1]];
    const gap = this.th * 0.3;
    const over = this.th * 0.6;
    for (const p of [p1, p2]) this.line('DIM', [p[0] + Math.sign(x - p[0]) * gap, p[1]], [x + Math.sign(x - p[0]) * over, p[1]]);
    this.line('DIM', [x, y1], [x, y2]);
    this.head([x, y1], [0, 1]);
    this.head([x, y2], [0, -1]);
    const w = textWidth(text, this.th);
    const ty = w + this.arrow * 2 < y2 - y1 ? (y1 + y2) / 2 : y2 + this.arrow + w / 2;
    if (ty !== (y1 + y2) / 2) this.line('DIM', [x, y2], [x, y2 + this.arrow + w]);
    this.text([x - this.th * 0.85, ty], text, 90);
  }
  /** 지름 치수: 원 가운데를 지나는 45° 선(양끝 화살이 원 위), 글은 오른쪽 위 끝 밖 */
  dimDia(c: XY, r: number, text: string): void {
    const u: XY = [Math.SQRT1_2, Math.SQRT1_2];
    const a: XY = [c[0] - u[0] * r, c[1] - u[1] * r];
    const b: XY = [c[0] + u[0] * r, c[1] + u[1] * r];
    const tail = this.th * 1.2;
    this.line('DIM', a, [b[0] + u[0] * tail, b[1] + u[1] * tail]);
    this.head(a, u);
    this.head(b, [-u[0], -u[1]]);
    const w = textWidth(text, this.th);
    const end: XY = [b[0] + u[0] * tail, b[1] + u[1] * tail];
    this.line('DIM', end, [end[0] + w + this.th * 0.3, end[1]]);
    this.text([end[0] + w / 2 + this.th * 0.15, end[1] + this.th * 0.85], text);
  }
  /** 지시선 글(점 at에서 꺾어 글) */
  leader(at: XY, to: XY, text: string): void {
    const w = textWidth(text, this.th);
    this.line('DIM', at, to);
    this.line('DIM', to, [to[0] - w - this.th * 0.3, to[1]]);
    this.text([to[0] - w / 2 - this.th * 0.15, to[1] + this.th * 0.85], text);
  }
}

/** 육각(가운데 c, 외접원 반지름 R) — 꼭짓점이 위·아래(측면도: 정면도에 맞모서리가 보이는 둠과 같은 육각) */
const hexPoints = (c: XY, R: number): XY[] => Array.from({ length: 6 }, (_, i) => [c[0] + R * Math.cos(Math.PI / 2 + (i * Math.PI) / 3), c[1] + R * Math.sin(Math.PI / 2 + (i * Math.PI) / 3)] as const);

/** 육각 기둥 정면도(x0~x1, 외접원 반지름 R): 맞모서리 높이와 면 사이 모서리 둘 */
function hexFront(p: Pen, x0: number, x1: number, R: number, gapHalf: number | null): void {
  p.line('OUTLINE', [x0, -R], [x0, R]);
  p.line('OUTLINE', [x0, R], [x1, R]);
  p.line('OUTLINE', [x0, -R], [x1, -R]);
  for (const y of [R / 2, -R / 2]) p.line('OUTLINE', [x0, y], [x1, y]);
  // 오른쪽 면: 몸통이 이어지면(gapHalf — 몸통 반지름) 그 사이는 비운다
  if (gapHalf === null) p.line('OUTLINE', [x1, -R], [x1, R]);
  else {
    p.line('OUTLINE', [x1, R], [x1, gapHalf]);
    p.line('OUTLINE', [x1, -gapHalf], [x1, -R]);
  }
}

/** 볼트 몸통(x = 0에서 l까지, 지름 d, 피치 P): 끝 모따기·나사 골지름(가는 실선)·나사 끝 선 */
function boltShank(p: Pen, c: PartChoice, d: number, P: number): void {
  const l = c.length!;
  const d3 = minorExternal(d, P);
  const ch = (d - d3) / 2;
  p.line('OUTLINE', [0, d / 2], [l - ch, d / 2]);
  p.line('OUTLINE', [0, -d / 2], [l - ch, -d / 2]);
  p.line('OUTLINE', [l - ch, d / 2], [l, d3 / 2]);
  p.line('OUTLINE', [l - ch, -d / 2], [l, -d3 / 2]);
  p.line('OUTLINE', [l, d3 / 2], [l, -d3 / 2]);
  p.line('OUTLINE', [l - ch, d / 2], [l - ch, -d / 2]);
  const x0 = l - threadLength(c);
  for (const y of [d3 / 2, -d3 / 2]) p.line('THIN', [x0, y], [l - ch, y]);
  if (x0 > 0) p.line('OUTLINE', [x0, d / 2], [x0, -d / 2]);
}

/** 치수 글 높이: 도면 크기(정면도의 큰 쪽)에 맞춰 0.7~5 mm */
const textHeightFor = (extent: number): number => Math.min(5, Math.max(0.7, extent / 25));

function capScrew(c: PartChoice): Pen {
  const { d, P, dk, k, s, t, b } = rowOf('iso4762', c.size);
  const l = c.length!;
  const p = new Pen(textHeightFor(Math.max(l + k, dk)));
  const Rs = hexRadius(s);
  // 머리(x = −k ~ 0)
  p.line('OUTLINE', [-k, -dk / 2], [-k, dk / 2]);
  p.line('OUTLINE', [-k, dk / 2], [0, dk / 2]);
  p.line('OUTLINE', [-k, -dk / 2], [0, -dk / 2]);
  p.line('OUTLINE', [0, dk / 2], [0, d / 2]);
  p.line('OUTLINE', [0, -d / 2], [0, -dk / 2]);
  // 육각 구멍(숨은선): 모서리 넷과 바닥
  for (const y of [Rs, Rs / 2, -Rs / 2, -Rs]) p.line('HIDDEN', [-k, y], [-k + t, y]);
  p.line('HIDDEN', [-k + t, Rs], [-k + t, -Rs]);
  boltShank(p, c, d, P);
  p.centerH(0, -k, l);
  // 치수: 아래 k·l, 왼쪽 머리 지름, 오른쪽 나사 호칭, 위 나사 길이(참고 — 부분 나사일 때)
  const yb = -dk / 2 - p.off;
  p.dimH([-k, -dk / 2], [0, -dk / 2], yb, num(k));
  p.dimH([0, -dk / 2], [l, -minorExternal(d, P) / 2], yb, num(l));
  p.dimV([-k, -dk / 2], [-k, dk / 2], -k - p.off, `Ø${num(dk)}`);
  p.dimV([l - (d - minorExternal(d, P)) / 2, -d / 2], [l - (d - minorExternal(d, P)) / 2, d / 2], l + p.off, c.size);
  if (threadLength(c) < l) p.dimH([l - b, d / 2], [l, minorExternal(d, P) / 2], d / 2 + p.off, `(${num(b)})`);
  // 측면도(머리 쪽): 머리 원·육각 구멍·맞변 치수
  const cx = -k - p.off - p.th * 3.5 - dk / 2;
  p.circle('OUTLINE', [cx, 0], dk / 2);
  p.poly('OUTLINE', hexPoints([cx, 0], Rs));
  p.centerH(0, cx - dk / 2, cx + dk / 2);
  p.centerV(cx, -dk / 2, dk / 2);
  p.dimH([cx - s / 2, -Rs / 2], [cx + s / 2, -Rs / 2], -dk / 2 - p.off, num(s));
  return p;
}

function hexBolt(c: PartChoice): Pen {
  const { d, P, s, k } = rowOf('iso4017', c.size);
  const l = c.length!;
  const R = hexRadius(s);
  const p = new Pen(textHeightFor(Math.max(l + k, 2 * R)));
  hexFront(p, -k, 0, R, d / 2);
  boltShank(p, c, d, P);
  p.centerH(0, -k, l);
  const yb = -R - p.off;
  p.dimH([-k, -R], [0, -R], yb, num(k));
  p.dimH([0, -R], [l, -minorExternal(d, P) / 2], yb, num(l));
  const xe = l - (d - minorExternal(d, P)) / 2;
  p.dimV([xe, -d / 2], [xe, d / 2], l + p.off, c.size);
  const cx = -k - p.th * 4 - R;
  p.poly('OUTLINE', hexPoints([cx, 0], R));
  p.centerH(0, cx - R, cx + R);
  p.centerV(cx, -R, R);
  p.dimH([cx - s / 2, -R / 2], [cx + s / 2, -R / 2], -R - p.off, num(s));
  return p;
}

function nut(c: PartChoice): Pen {
  const { d, P, s, m } = rowOf('iso4032', c.size);
  const R = hexRadius(s);
  const p = new Pen(textHeightFor(Math.max(m * 2.5, 2 * R)));
  hexFront(p, 0, m, R, null);
  p.centerH(0, 0, m);
  p.dimH([0, -R], [m, -R], -R - p.off, num(m));
  const cx = -p.th * 4 - R;
  p.poly('OUTLINE', hexPoints([cx, 0], R));
  p.circle('OUTLINE', [cx, 0], minorInternal(d, P) / 2);
  // 암나사 바깥지름: 가는 3/4 원(오른쪽 위 사분면을 연다)
  p.arc('THIN', [cx, 0], d / 2, 90, 360);
  p.centerH(0, cx - R, cx + R);
  p.centerV(cx, -R, R);
  p.dimH([cx - s / 2, -R / 2], [cx + s / 2, -R / 2], -R - p.off, num(s));
  const at: XY = [cx + (d / 2) * Math.cos((3 * Math.PI) / 4), (d / 2) * Math.sin((3 * Math.PI) / 4)];
  p.leader(at, [cx - R * 0.55, R + p.th * 1.2], c.size);
  return p;
}

function washer(c: PartChoice): Pen {
  const { d1, d2, h } = rowOf('iso7089', c.size);
  const p = new Pen(textHeightFor(d2));
  p.poly('OUTLINE', [
    [0, -d2 / 2],
    [h, -d2 / 2],
    [h, d2 / 2],
    [0, d2 / 2],
  ]);
  for (const y of [d1 / 2, -d1 / 2]) p.line('HIDDEN', [0, y], [h, y]);
  p.centerH(0, 0, h);
  p.dimH([0, -d2 / 2], [h, -d2 / 2], -d2 / 2 - p.off, num(h));
  p.dimV([h, -d2 / 2], [h, d2 / 2], h + p.off, `Ø${num(d2)}`);
  const cx = -p.th * 4 - d2 / 2;
  p.circle('OUTLINE', [cx, 0], d2 / 2);
  p.circle('OUTLINE', [cx, 0], d1 / 2);
  p.centerH(0, cx - d2 / 2, cx + d2 / 2);
  p.centerV(cx, -d2 / 2, d2 / 2);
  p.dimDia([cx, 0], d1 / 2, `Ø${num(d1)}`);
  return p;
}

function bearing(c: PartChoice): Pen {
  const { d, D, B, r: ch } = rowOf('bearing', c.size);
  const p = new Pen(textHeightFor(D));
  // 정면도(축을 지나는 단면): 위·아래 링 단면(모서리 모따기), 안쪽 구멍의 먼 쪽 모따기 모서리
  for (const sgn of [1, -1]) {
    const y = (v: number) => sgn * v;
    p.poly('OUTLINE', [
      [ch, y(D / 2)],
      [B - ch, y(D / 2)],
      [B, y(D / 2 - ch)],
      [B, y(d / 2 + ch)],
      [B - ch, y(d / 2)],
      [ch, y(d / 2)],
      [0, y(d / 2 + ch)],
      [0, y(D / 2 - ch)],
    ]);
    // 간략 기호: 단면 가운데 세운 십자(ISO 8826-1)
    const yc = y((D / 2 + d / 2) / 2);
    const arm = Math.min(B, (D - d) / 2) * 0.3;
    p.line('THIN', [B / 2 - arm, yc], [B / 2 + arm, yc]);
    p.line('THIN', [B / 2, yc - arm], [B / 2, yc + arm]);
  }
  for (const x of [ch, B - ch]) p.line('OUTLINE', [x, d / 2], [x, -d / 2]);
  p.centerH(0, 0, B);
  p.dimH([0, -D / 2 + ch], [B, -D / 2 + ch], -D / 2 - p.off, num(B));
  p.dimV([B - ch, -d / 2], [B - ch, d / 2], B + p.off, `Ø${num(d)}`);
  p.dimV([B - ch, -D / 2], [B - ch, D / 2], B + p.off * 2, `Ø${num(D)}`);
  const cx = -p.th * 4 - D / 2;
  for (const rad of [D / 2, D / 2 - ch, d / 2 + ch, d / 2]) p.circle('OUTLINE', [cx, 0], rad);
  p.centerH(0, cx - D / 2, cx + D / 2);
  p.centerV(cx, -D / 2, D / 2);
  return p;
}

function key(c: PartChoice): Pen {
  const { b, h } = rowOf('key', c.size);
  const l = c.length!;
  const p = new Pen(textHeightFor(l));
  // 정면도(옆에서): l × h
  p.poly('OUTLINE', [
    [-l / 2, 0],
    [l / 2, 0],
    [l / 2, h],
    [-l / 2, h],
  ]);
  p.dimH([-l / 2, 0], [l / 2, 0], -p.off, num(l));
  p.dimV([l / 2, 0], [l / 2, h], l / 2 + p.off, num(h));
  // 평면도(위 — 제3각법): 양끝 둥근 꼴
  const yc = h + p.th * 4 + b / 2;
  const a = l / 2 - b / 2;
  p.line('OUTLINE', [-a, yc - b / 2], [a, yc - b / 2]);
  p.line('OUTLINE', [-a, yc + b / 2], [a, yc + b / 2]);
  p.arc('OUTLINE', [a, yc], b / 2, -90, 90);
  p.arc('OUTLINE', [-a, yc], b / 2, 90, 270);
  p.centerH(yc, -l / 2, l / 2);
  p.dimV([a, yc - b / 2], [a, yc + b / 2], l / 2 + p.off, num(b));
  return p;
}

function pen(c: PartChoice): Pen {
  switch (c.kind) {
    case 'iso4762':
      return capScrew(c);
    case 'iso4017':
      return hexBolt(c);
    case 'iso4032':
      return nut(c);
    case 'iso7089':
      return washer(c);
    case 'bearing':
      return bearing(c);
    case 'key':
      return key(c);
  }
}

/** 도형 범위(호는 원 범위로 넉넉히, 글은 어림 너비로) */
function bounds(list: readonly Entity[]): { min: XY; max: XY } {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  const add = (x: number, y: number) => {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  };
  for (const e of list) {
    if (e.type === 'line') {
      add(...e.a);
      add(...e.b);
    } else if (e.type === 'circle' || e.type === 'arc') {
      add(e.c[0] - e.r, e.c[1] - e.r);
      add(e.c[0] + e.r, e.c[1] + e.r);
    } else {
      const w = textWidth(e.text, e.h) / 2;
      const hh = e.h / 2;
      const [dx, dy] = e.angle ? [hh, w] : [w, hh];
      add(e.at[0] - dx, e.at[1] - dy);
      add(e.at[0] + dx, e.at[1] + dy);
    }
  }
  return { min: [x0, y0], max: [x1, y1] };
}

/** 고른 부품의 도면 */
export function partDrawing(c: PartChoice): Drawing {
  const p = pen(c);
  return { entities: p.out, ...bounds(p.out), textHeight: p.th };
}
