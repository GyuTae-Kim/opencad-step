/** 565차: 저장한 투영도 PDF를 다시 읽는 작은 읽개(시험 도우미) — 앱의 쓰기 코드(src/app/pdf.ts)를 쓰지 않는다. 자리 표 · 길이 · 글자까지 어긋나면 던진다. 좌표와 길이는 모두 종이의 mm */
export type P2 = [number, number];
/** 그은 선이나 채운 꼴 하나. at은 길 위의 점들(곡선은 토막마다 고르게 STEPS로 나눈 것) */
export interface PdfPath {
  at: P2[][];
  fill: boolean;
  width: number;
  dash: number[];
  phase: number;
  gray: number;
  curves: number;
}
/** 글 하나. at은 기준선의 왼쪽, h는 대문자 높이, wide는 글자를 좁힌 비율(1 = 그대로), up이면 세로 */
export interface PdfText {
  text: string;
  at: P2;
  h: number;
  wide: number;
  up: boolean;
}
export interface PdfPage {
  w: number;
  h: number;
  /** 그린 차례대로 */
  marks: (PdfPath | PdfText)[];
}
export interface Pdf {
  pages: PdfPage[];
  title: string;
  catalog: string;
  text: string;
}
export const isText = (m: PdfPath | PdfText): m is PdfText => 'text' in m;
const STEPS = 24;
const MM = 25.4 / 72;
/** 대문자의 높이(Helvetica — 글꼴 크기의 배수) */
const CAP = 0.718;

export function readPdf(text: string): Pdf {
  const must = (ok: unknown, why: string): void => {
    if (!ok) throw new Error(`PDF: ${why}`);
  };
  must(/^%PDF-1\.4\n/.test(text), '머리');
  must(!/[^\n -~]/.test(text), '아스키가 아닌 글자');
  const [, from] = /startxref\n(\d+)\n%%EOF\n$/.exec(text) ?? [];
  must(from && text.startsWith('xref\n0 ', Number(from)), '자리 표의 자리');
  const table = text.slice(Number(from));
  const count = Number(/^xref\n0 (\d+)\n/.exec(table)![1]);
  const rows = table.slice(table.indexOf('\n', 5) + 1).slice(0, count * 20);
  must(rows.startsWith('0000000000 65535 f \n'), '첫 줄');
  const object = (n: number): string => {
    const row = rows.slice(n * 20, n * 20 + 20);
    must(/^\d{10} 00000 n \n$/.test(row), `자리 표 ${n}`);
    const at = Number(row.slice(0, 10));
    must(text.startsWith(`${n} 0 obj\n`, at), `${n}번의 자리`);
    return text.slice(at + `${n} 0 obj\n`.length, text.indexOf('\nendobj\n', at));
  };
  for (let n = 1; n < count; n++) object(n);
  const ref = (o: string, key: string): number => Number(new RegExp(`/${key} (\\d+) 0 R`).exec(o)?.[1]);
  const trailer = table.slice(table.indexOf('trailer'));
  must(Number(/\/Size (\d+)/.exec(trailer)![1]) === count, '개수');
  const catalog = object(ref(trailer, 'Root'));
  const tree = object(ref(catalog, 'Pages'));
  const kids = /\/Kids \[([^\]]*)\]/.exec(tree)![1]!.split(' 0 R').map((s) => s.trim()).filter(Boolean).map(Number);
  must(Number(/\/Count (\d+)/.exec(tree)![1]) === kids.length, '쪽수');
  const hex = /\/Title <feff([0-9a-f]*)>/.exec(object(ref(trailer, 'Info')))![1]!;
  return {
    text,
    catalog,
    title: String.fromCharCode(...(hex.match(/.{4}/g) ?? []).map((x) => parseInt(x, 16))),
    pages: kids.map((n) => {
      const page = object(n);
      const [, w, h] = /\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/.exec(page)!;
      const font = object(Number(/\/F1 (\d+) 0 R/.exec(page)![1]));
      must(font.includes('/BaseFont /Helvetica') && font.includes('/WinAnsiEncoding'), '글꼴');
      const stream = object(ref(page, 'Contents'));
      const [head, size] = /^<< \/Length (\d+) >>\nstream\n/.exec(stream)!;
      const body = stream.slice(head.length, -'\nendstream'.length);
      must(stream.endsWith('\nendstream') && body.length === Number(size), '내용의 길이');
      return { w: Number(w) * MM, h: Number(h) * MM, marks: marks(body) };
    }),
  };
}

function marks(body: string): PdfPage['marks'] {
  const out: PdfPage['marks'] = [];
  const pen = { width: 1, dash: [] as number[], phase: 0, gray: 0 };
  let ink = 0;
  let k = 1;
  let args: (number | number[] | string)[] = [];
  let at: P2[][] = [];
  let curves = 0;
  let word = { h: 0, wide: 1, up: false, at: [0, 0] as P2, text: '' };
  const n = (i: number): number => {
    if (typeof args[i] !== 'number' || !Number.isFinite(args[i])) throw new Error(`PDF: 수가 아님 ${args.join(' ')}`);
    return args[i];
  };
  const last = (): P2 => at[at.length - 1]!.at(-1)!;
  const done = (fill: boolean): void => {
    if (!at.length || (fill ? ink : pen.gray) === 1) throw new Error('PDF: 빈 길');
    out.push({ at, fill, curves, ...pen, gray: fill ? ink : pen.gray });
    [at, curves] = [[], 0];
  };
  for (const [token] of body.matchAll(/\((?:\\.|[^\\()])*\)|\[[^\]]*\]|\/?[^\s[\]()]+/g)) {
    if (/^[-+\d.]/.test(token)) {
      if (!/^-?\d+(\.\d+)?$/.test(token)) throw new Error(`PDF: 수의 꼴 ${token}`);
      args.push(Number(token));
      continue;
    }
    if (token[0] === '[') args.push(token.slice(1, -1).split(' ').filter(Boolean).map(Number));
    else if (token[0] === '(') args.push(token.slice(1, -1).replace(/\\(\d{3}|.)/g, (_, c: string) => (c.length > 1 ? String.fromCharCode(parseInt(c, 8)) : c)));
    else if (token[0] === '/') args.push(token);
    else {
      if (token === 'cm') {
        k = n(0) * MM;
        if (n(3) !== n(0) || [1, 2, 4, 5].some((i) => n(i))) throw new Error('PDF: 늘리기');
      } else if (token === 'w') pen.width = n(0) * k;
      else if (token === 'd') [pen.dash, pen.phase] = [args[0] as number[], n(1)];
      else if (token === 'G') pen.gray = n(0);
      else if (token === 'g') ink = n(0);
      else if (token === 'm') at.push([[n(0) * k, n(1) * k]]);
      else if (token === 'l') at[at.length - 1]!.push([n(0) * k, n(1) * k]);
      else if (token === 'c') {
        const [a, b, c, d] = [last(), [n(0) * k, n(1) * k], [n(2) * k, n(3) * k], [n(4) * k, n(5) * k]] as P2[];
        for (let i = 1; i <= STEPS; i++) {
          const t = i / STEPS;
          const s = 1 - t;
          at[at.length - 1]!.push([0, 1].map((q) => s * s * s * a![q]! + 3 * s * s * t * b![q]! + 3 * s * t * t * c![q]! + t * t * t * d![q]!) as P2);
        }
        curves++;
      } else if (token === 'h') at[at.length - 1]!.push(at[at.length - 1]![0]!);
      else if (token === 'S') done(false);
      else if (token === 'f*') done(true);
      else if (token === 'BT') word = { h: 0, wide: 1, up: false, at: [0, 0], text: '' };
      else if (token === 'Tf') word.h = n(1) * CAP * k;
      else if (token === 'Tz') word.wide = n(0) / 100;
      else if (token === 'Tm') {
        const m = [0, 1, 2, 3].map(n).join(' ');
        if (m !== '1 0 0 1' && m !== '0 1 -1 0') throw new Error(`PDF: 글의 방향 ${m}`);
        word.up = m !== '1 0 0 1';
        word.at = [n(4) * k, n(5) * k];
      } else if (token === 'Tj') word.text = args[0] as string;
      else if (token === 'ET') out.push(word);
      else if (token !== 'J' && token !== 'j') throw new Error(`PDF: 모르는 명령 ${token}`);
      args = [];
    }
  }
  return out;
}
