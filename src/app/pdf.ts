/**
 * 벡터 PDF 쓰기(565차 — 순수, DOM 없음. 투영도 워커 조각). PDF 1.4의 기본만 쓴다: 압축하지 않은 쪽 내용, 선 · 채움, 뷰어가 늘 가진 글꼴 Helvetica(넣지 않음). 라이브러리를 쓰지 않는다.
 * - 좌표는 종이의 mm(왼쪽 아래가 원점)로 받아 그대로 적고, 쪽마다 처음에 1 mm = 72/25.4 pt로 한 번 늘린다. 소수 넷째 자리(0.0001 mm)까지 적는다
 * - 원 · 타원 · B-스플라인은 3차 베지에로: 3차 이하 다항식은 그대로, 그 밖은 종이에서 TOL보다 벗어나지 않게 나눈다
 * - 기본 글꼴에 없는 글자와 색은 견준 결과의 종이(570차 — pdftext.ts · comparepdf.ts)만 쓴다
 */
import { clipSpline, onConic, type P2, type Seg, type Spline } from './outline';

const PT = 72 / 25.4;
/** 곡선과의 어긋남(종이 mm) — 0.01 mm의 5분의 1 */
const TOL = 2e-3;
/** 글꼴 크기 1000에서 대문자 · 숫자의 높이(Helvetica의 CapHeight) */
export const CAP = 718;
/** 소수 넷째 자리까지, 끝 0은 지운 수 */
export const num = (v: number): string => String(Number(v.toFixed(4)) + 0);
/** 내용이 든 개체 */
export const stream = (body: string): string => `<< /Length ${body.length} >>\nstream\n${body}\nendstream`;

/** Helvetica의 글자 너비(크기 1000 — 아스키 32 ~ 126 차례) */
const WIDE = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500,
  667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556,
  500, 722, 500, 500, 500, 334, 260, 334, 584,
];
/** 도면의 글에 쓰는 아스키 밖 글자: WinAnsi 번호와 너비 */
const MORE: Readonly<Record<string, readonly [number, number]>> = /* @__PURE__ */ Object.assign(/* @__PURE__ */ Object.create(null), { Ø: [0xd8, 778], '°': [0xb0, 400] });
/** 글의 너비(대문자 높이의 배수) */
export const textWide = (s: string): number => [...s].reduce((n, c) => n + (MORE[c]?.[1] ?? WIDE[c.charCodeAt(0) - 32] ?? 0), 0) / CAP;

/** 회색(0 검정 ~ 1 흰색)이나 빨강 · 초록 · 파랑(0 ~ 1) */
export type Tint = number | readonly [number, number, number];

/** 쪽 하나에 그린다 */
export class Page {
  private readonly out: string[] = [];
  /** w · h는 종이의 mm */
  constructor(
    readonly w: number,
    readonly h: number,
  ) {}
  /** 선의 굵기(mm) · 끊긴 꼴([] = 이어진 선)과 그 시작 · 색. 이어진 선은 끝을 둥글게 — 따로 적은 두 선이 만나는 귀가 비지 않는다 */
  pen(width: number, dash: readonly number[] = [], phase = 0, tint: Tint = 0): void {
    const c = typeof tint === 'number' ? num(tint) : tint.map(num).join(' ');
    const [stroke, fill] = typeof tint === 'number' ? ['G', 'g'] : ['RG', 'rg'];
    this.out.push(`${num(width)} w ${dash.length ? 0 : 1} J 1 j [${dash.map(num).join(' ')}] ${num(phase)} d ${c} ${stroke} ${c} ${fill}`);
  }
  /** 다른 데서 만든 명령을 그대로(글꼴을 섞은 글 — pdftext.ts) */
  put(op: string): void {
    this.out.push(op);
  }
  /** 이어지는 토막들을 한 선으로. close면 닫는다 */
  stroke(segs: readonly Seg[], close = false): void {
    if (segs.length) this.out.push(`${path(segs, close)}\n${close ? 'h S' : 'S'}`);
  }
  line(a: P2, b: P2): void {
    this.stroke([{ kind: 'line', a, b }]);
  }
  /** 닫힌 꺾은선들을 채운다(겹친 데는 빈다 — 글자의 속) */
  fill(rings: readonly (readonly P2[])[]): void {
    if (rings.length) this.out.push(`${rings.map((r) => r.map(([x, y], i) => `${num(x)} ${num(y)} ${i ? 'l' : 'm'}`).join('\n')).join('\n')}\nf*`);
  }
  /** 글: at은 기준선의 왼쪽(mid면 글자의 가운데), h는 대문자 높이, most는 넘지 않을 너비(넘으면 글자를 좁힌다), up이면 왼쪽으로 눕히고 turn이면 그 각(라디안)만큼 돌린다 */
  text(s: string, at: P2, h: number, { mid = false, up = false, most = Infinity, turn }: { mid?: boolean; up?: boolean; most?: number; turn?: number } = {}): void {
    if (!s) return;
    const full = textWide(s) * h;
    const wide = Math.min(full, most);
    const [dx, dy] = mid ? [-wide / 2, -h / 2] : [0, 0];
    const [cos, sin] = turn === undefined ? (up ? [0, 1] : [1, 0]) : [Math.cos(turn), Math.sin(turn)];
    const [x, y] = [at[0] + dx * cos! - dy * sin!, at[1] + dx * sin! + dy * cos!];
    const code = [...s].map((c) => (MORE[c] ? `\\${MORE[c]![0].toString(8)}` : '()\\'.includes(c) ? `\\${c}` : c)).join('');
    this.out.push(`BT /F1 ${num((h * 1000) / CAP)} Tf ${num(full > wide ? (100 * wide) / full : 100)} Tz ${[cos!, sin!, -sin!, cos!].map(num).join(' ')} ${num(x)} ${num(y)} Tm (${code}) Tj ET`);
  }
  /** 다른 쪽에 그려 둔 것(ops)을 왼쪽 아래 귀가 at에 오게 */
  place(ops: string, [x, y]: P2): void {
    this.put(`q 1 0 0 1 ${num(x)} ${num(y)} cm\n${ops}\nQ`);
  }
  /** 파일에 담은 그림(pdfFile의 pictures — nth는 0부터)을 왼쪽 아래가 at, 크기가 w × h인 네모에 */
  picture(nth: number, [x, y]: P2, w: number, h: number): void {
    this.put(`q ${num(w)} 0 0 ${num(h)} ${num(x)} ${num(y)} cm /Im${nth} Do Q`);
  }
  /** 그린 것(mm 좌표의 명령들) */
  ops(): string {
    return this.out.join('\n');
  }
  /** 쪽 내용 */
  body(): string {
    return `${PT.toFixed(9)} 0 0 ${PT.toFixed(9)} 0 0 cm\n${this.ops()}`;
  }
}

/** 글 → 16진수로 적은 UTF-16(제목 · 글로 찾을 글자) */
export const hex16 = (s: string): string => Array.from({ length: s.length }, (_, i) => s.charCodeAt(i).toString(16).padStart(4, '0')).join('');

/** 더 쓰는 글꼴: 첫 개체의 번호를 받아 쪽마다 적을 이름표와 개체들을 돌려준다 */
export type MoreFonts = (first: number) => { names: string; objects: string[] };

/** 쪽 사이의 길(590차 — 부품 도면 한 벌): 누르면 그 쪽으로 가는 네모(box는 왼쪽 · 아래 · 오른쪽 · 위, 종이 mm)와 책갈피. page · to는 몇째 쪽인지(0부터) */
export interface Nav {
  links: { page: number; box: readonly number[]; to: number }[];
  marks: { title: string; to: number }[];
}

/** 쪽에 놓을 그림(598차): JPEG의 바이트와 화소 수 */
export interface Picture {
  jpeg: Uint8Array;
  w: number;
  h: number;
}
/** 바이트 → 아스키 글(PDF의 ASCII85Decode): 4바이트마다 다섯 글자 */
export function ascii85(b: Uint8Array): string {
  const out: string[] = [];
  for (let i = 0; i < b.length; i += 4) {
    const n = Math.min(4, b.length - i);
    let v = 0;
    for (let k = 0; k < 4; k++) v = v * 256 + (b[i + k] ?? 0);
    if (!v && n === 4) out.push('z');
    else {
      let s = '';
      for (let k = 0; k < 5; k++) [s, v] = [String.fromCharCode(33 + (v % 85)) + s, Math.floor(v / 85)];
      out.push(s.slice(0, n + 1));
    }
    // 아주 긴 줄을 읽지 못하는 뷰어가 있다
    if (i % 80 === 76) out.push('\n');
  }
  return `${out.join('')}~>`;
}
const pictureObject = ({ jpeg, w, h }: Picture): string => stream(ascii85(jpeg)).replace('<<', `<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter [/ASCII85Decode /DCTDecode]`);

/** 쪽들 → PDF 글(아스키만이라 글자 수가 곧 바이트 수). title은 뷰어의 제목에 보일 글 — 어느 글자든 된다 */
export function pdfFile(pages: readonly Page[], title: string, more?: MoreFonts, nav?: Nav, pictures: readonly Picture[] = []): string {
  const objects: string[] = [];
  // 책갈피의 묶음 하나와 그 줄들은 쪽들 바로 뒤에
  const first = 5 + 2 * pages.length;
  const marks = nav?.marks ?? [];
  const count = marks.length;
  const last = first + count;
  const own = more?.(count ? last + 1 : first);
  // 그림은 글꼴까지 모두 적은 뒤에
  const art = (count ? last + 1 : first) + (own?.objects.length ?? 0);
  const drawn = pictures.length ? ` /XObject << ${pictures.map((_, i) => `/Im${i} ${art + i} 0 R`).join(' ')} >>` : '';
  const goto = (to: number): string => `/Dest [${5 + 2 * to} 0 R /Fit]`;
  const links = pages.map((): string[] => []);
  for (const { page, box, to } of nav?.links ?? []) links[page]!.push(`<< /Type /Annot /Subtype /Link /Rect [${box.map((v) => num(v * PT)).join(' ')}] /Border [0 0 0] ${goto(to)} >>`);
  // 1 목록 · 2 쪽 묶음 · 3 글꼴 · 4 문서 정보, 그 뒤로 쪽과 그 내용이 번갈아
  // 인쇄 창의 처음 배율을 100%로(PrintScaling — 따르지 않는 뷰어도 있다)
  objects.push(`<< /Type /Catalog /Pages 2 0 R /ViewerPreferences << /PrintScaling /None >>${count ? ` /Outlines ${first} 0 R /PageMode /UseOutlines` : ''} >>`);
  objects.push(`<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${5 + 2 * i} 0 R`).join(' ')}] >>`);
  objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  objects.push(`<< /Title <feff${hex16(title)}> /Producer (OpenCAD STEP) >>`);
  pages.forEach((p, i) => {
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${num(p.w * PT)} ${num(p.h * PT)}] /Resources << /Font << /F1 3 0 R${own ? ` ${own.names}` : ''} >>${drawn} >> /Contents ${6 + 2 * i} 0 R${links[i]!.length ? ` /Annots [${links[i]!.join(' ')}]` : ''} >>`);
    objects.push(stream(p.body()));
  });
  if (count) {
    objects.push(`<< /Type /Outlines /First ${first + 1} 0 R /Last ${last} 0 R /Count ${count} >>`);
    marks.forEach(({ title: t, to }, i) => objects.push(`<< /Title <feff${hex16(t)}> /Parent ${first} 0 R${i ? ` /Prev ${first + i} 0 R` : ''}${i + 1 < count ? ` /Next ${first + i + 2} 0 R` : ''} ${goto(to)} >>`));
  }
  if (own) for (const o of own.objects) objects.push(o);
  for (const x of pictures) objects.push(pictureObject(x));
  let at = 0;
  const parts: string[] = [];
  const put = (s: string): void => {
    parts.push(s);
    at += s.length;
  };
  put('%PDF-1.4\n');
  const seats = objects.map((o, i) => {
    const from = at;
    put(`${i + 1} 0 obj\n${o}\nendobj\n`);
    return from;
  });
  const table = at;
  put(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${seats.map((n) => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}`);
  put(`trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info 4 0 R >>\nstartxref\n${table}\n%%EOF\n`);
  return parts.join('');
}

/** 토막들 → 길의 글. 앞 토막의 끝에서 이어지면 옮기지 않고 잇는다. one이면 끝점이 파일 좌표의 반올림만큼 벌어졌어도 한 길로 잇는다 — 끊기면 닫기(h)가 끊긴 자리로 돌아가는 선을 긋는다 */
function path(segs: readonly Seg[], one: boolean): string {
  const out: string[] = [];
  let last = '';
  const to = (p: readonly number[]): string => `${num(p[0]!)} ${num(p[1]!)}`;
  const start = (p: P2): void => {
    const s = to(p);
    if (s !== last) out.push(`${s} ${one && last ? 'l' : 'm'}`);
    last = s;
  };
  const line = (p: P2): void => {
    out.push(`${(last = to(p))} l`);
  };
  const curve = (a: P2, b: P2, c: P2): void => {
    out.push(`${to(a)} ${to(b)} ${(last = to(c))} c`);
  };
  for (const s of segs) {
    if (s.kind === 'line') {
      start(s.a);
      line(s.b);
    } else if (s.kind === 'poly') {
      start(s.pts[0]!);
      for (const p of s.pts.slice(1)) line(p);
    } else if (s.kind === 'conic') {
      const turn = s.t1 - s.t0;
      // 반의 반 바퀴를 하나로 적으면 반지름의 2.73e-4배 벗어나고, 나눈 각의 여섯제곱으로 준다
      const r = Math.max(Math.hypot(...s.u), Math.hypot(...s.v));
      const n = Math.max(1, Math.ceil((Math.abs(turn) / (Math.PI / 2) - 1e-9) * Math.max(1, ((r * 2.73e-4) / TOL) ** (1 / 6))));
      const step = turn / n;
      const k = (4 / 3) * Math.tan(step / 4);
      const slope = (t: number): P2 => [k * (Math.cos(t) * s.v[0] - Math.sin(t) * s.u[0]), k * (Math.cos(t) * s.v[1] - Math.sin(t) * s.u[1])];
      start(onConic(s, s.t0));
      for (let i = 0; i < n; i++) {
        const [t, e] = [s.t0 + step * i, i + 1 < n ? s.t0 + step * (i + 1) : s.t1];
        const [p, q, dp, dq] = [onConic(s, t), onConic(s, e), slope(t), slope(e)];
        curve([p[0] + dp[0], p[1] + dp[1]], [q[0] - dq[0], q[1] - dq[1]], q);
      }
    } else
      for (const b of beziers(s)) {
        start(flat(b[0]!));
        cubic(b, curve, line, 0);
      }
  }
  return out.join('\n');
}

/** 동차 조절점(wx, wy, w) */
type H3 = readonly [number, number, number];
const flat = ([x, y, w]: H3): P2 => [x / w, y / w];
const mix = (a: H3, b: H3, t: number): H3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
/** 매듭 구간마다의 베지에. 구간에 닿는 조절점과 매듭만 떼어 자르므로 긴 곡선에서도 걸리는 시간이 길이에 비례한다 */
function beziers({ degree: p, knots: U, ctrl }: Spline): H3[][] {
  const out: H3[][] = [];
  for (let k = p; k < ctrl.length; k++) {
    if (!(U[k + 1]! > U[k]!)) continue;
    const own = clipSpline(p, U.slice(k - p, k + p + 2), ctrl.slice(k - p, k + 1).map(([x, y, w]): [number, number, number] => [x * w, y * w, w]), U[k]!, U[k + 1]!);
    out.push(own.ctrl.map(([x, y, w]): H3 => [x * w, y * w, w]));
  }
  return out;
}
/** 베지에 하나를 3차로: 3차 이하 다항식은 차수만 올리고, 그 밖은 두 끝의 접선을 맞춘 3차가 TOL 안에 들 때까지 반씩 나눈다 */
function cubic(b: readonly H3[], curve: (a: P2, b: P2, c: P2) => void, line: (p: P2) => void, deep: number): void {
  const n = b.length - 1;
  const [a, z] = [flat(b[0]!), flat(b[n]!)];
  if (n === 1) return line(z);
  const [d0, d1] = [b[1]!, b[n - 1]!].map((q, i) => {
    const e = i ? z : a;
    const k = (n * q[2]) / (3 * b[i ? n : 0]![2]);
    const f = flat(q);
    return [e[0] + (f[0] - e[0]) * k, e[1] + (f[1] - e[1]) * k] as P2;
  }) as [P2, P2];
  const plain = n <= 3 && b.every((q) => Math.abs(q[2] / b[0]![2] - 1) < 1e-12);
  const at = (t: number): readonly [H3[], H3, H3[]] => {
    const [left, right]: [H3[], H3[]] = [[b[0]!], [b[n]!]];
    let row = b;
    while (row.length > 1) {
      row = row.slice(1).map((q, i) => mix(row[i]!, q, t));
      left.push(row[0]!);
      right.unshift(row[row.length - 1]!);
    }
    return [left, row[0]!, right];
  };
  const off = (t: number): number => {
    const s = 1 - t;
    const p = flat(at(t)[1]);
    const w = [s * s * s, 3 * s * s * t, 3 * s * t * t, t * t * t] as const;
    return Math.hypot(p[0] - w[0] * a[0] - w[1] * d0[0] - w[2] * d1[0] - w[3] * z[0], p[1] - w[0] * a[1] - w[1] * d0[1] - w[2] * d1[1] - w[3] * z[1]);
  };
  if (plain || deep > 11 || [0.12, 0.3, 0.5, 0.7, 0.88].every((t) => off(t) <= TOL)) return curve(d0, d1, z);
  const [left, , right] = at(0.5);
  cubic(left, curve, line, deep + 1);
  cubic(right, curve, line, deep + 1);
}
