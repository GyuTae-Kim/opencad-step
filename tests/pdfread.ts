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
  /** 회색이 아니면(570차) */
  rgb?: number[];
  curves: number;
}
/** 글 하나. at은 기준선의 왼쪽, h는 대문자 높이, wide는 글자를 좁힌 비율(1 = 그대로), up이면 세로 */
export interface PdfText {
  text: string;
  at: P2;
  h: number;
  wide: number;
  up: boolean;
  /** 576차: 가로도 세로도 아니면 누운 각(라디안) */
  turn?: number;
  /** 딴 윤곽선의 글꼴로 적은 글자의 수(570차)와 종이에 놓인 그 윤곽선 · 글자마다의 왼쪽과 너비(571차 — 모두 딴 글자로 적은 글만) */
  drawn: number;
  ink?: { s: string; x: number; wide: number; at: P2[][] }[];
  gray: number;
}
/** Type 3 글꼴: 글자 번호 → 유니코드 · 너비 · 윤곽선(크기 1000) */
type Glyph = { s: string; w: number; rings: P2[][] };
type Fonts = Map<string, Glyph[] | null>;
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
  const stream = (n: number): string => {
    const o = object(n);
    const [head, size] = /^<< \/Length (\d+) >>\nstream\n/.exec(o)!;
    const body = o.slice(head.length, -'\nendstream'.length);
    must(o.endsWith('\nendstream') && body.length === Number(size), '내용의 길이');
    return body;
  };
  const known = new Map<number, Glyph[] | null>();
  /** 글꼴 하나. Helvetica면 null, Type 3면 글자마다 너비 · 그림 · 유니코드가 맞는지 보고 표를 낸다 */
  const read = (n: number): Glyph[] | null => {
    if (known.has(n)) return known.get(n)!;
    const o = object(n);
    let out: Glyph[] | null = null;
    if (o.includes('/BaseFont /Helvetica')) must(o.includes('/WinAnsiEncoding'), '글꼴');
    else {
      must(o.includes('/Subtype /Type3') && o.includes('/FontMatrix [0.001 0 0 0.001 0 0]') && o.includes('/FirstChar 1 '), '딴 글꼴');
      const widths = /\/Widths \[([^\]]*)\]/.exec(o)![1]!.split(' ').map(Number);
      const names = /\/Differences \[1 ([^\]]*)\]/.exec(o)![1]!.split(' ');
      const procs = new Map([.../\/CharProcs << (.*?) >>/.exec(o)![1]!.matchAll(/(\/g\d+) (\d+) 0 R/g)].map((m) => [m[1]!, Number(m[2])]));
      const table = new Map([...stream(ref(o, 'ToUnicode')).matchAll(/^<([\da-f]{2})> <((?:[\da-f]{4})+)>$/gm)].map((m) => [parseInt(m[1]!, 16), m[2]!.match(/.{4}/g)!.map((x) => String.fromCharCode(parseInt(x, 16))).join('')]));
      must(widths.length < 256 && names.length === widths.length && procs.size === widths.length && table.size === widths.length && Number(/\/LastChar (\d+)/.exec(o)![1]) === widths.length, '딴 글꼴의 글자 수');
      out = [{ s: '', w: 0, rings: [] }, ...widths.map((w, i) => {
        const [first, ...rest] = stream(procs.get(names[i]!)!).split('\n');
        must(first!.startsWith(`${w} 0 `) && first!.endsWith(' d1') && (!rest.length || rest.at(-1) === 'f*'), `글자 ${i + 1}의 그림`);
        return { s: table.get(i + 1)!, w, rings: rest.slice(0, -1).map((l) => [...l.matchAll(/(\S+) (\S+) [ml]/g)].map((m): P2 => [Number(m[1]), Number(m[2])])) };
      })];
    }
    known.set(n, out);
    return out;
  };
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
      const fonts: Fonts = new Map();
      for (const [, name, at] of page.matchAll(/\/(F\d+) (\d+) 0 R/g)) fonts.set(`/${name}`, read(Number(at)));
      must(fonts.has('/F1') && fonts.get('/F1') === null, '글꼴');
      return { w: Number(w) * MM, h: Number(h) * MM, marks: marks(stream(ref(page, 'Contents')), fonts) };
    }),
  };
}

function marks(body: string, fonts: Fonts): PdfPage['marks'] {
  const out: PdfPage['marks'] = [];
  const pen: { width: number; dash: number[]; phase: number; gray: number | number[] } = { width: 1, dash: [], phase: 0, gray: 0 };
  let ink: number | number[] = 0;
  let k = 1;
  /** 옮긴 만큼과 갈무리한 것들 */
  let [ox, oy] = [0, 0];
  const kept: [number, number, number][] = [];
  let picture = false;
  let args: (number | number[] | string)[] = [];
  let at: P2[][] = [];
  let curves = 0;
  let word: PdfText = { h: 0, wide: 1, up: false, at: [0, 0], text: '', drawn: 0, gray: 0 };
  let font: Glyph[] | null = null;
  let go = 0;
  const n = (i: number): number => {
    if (typeof args[i] !== 'number' || !Number.isFinite(args[i])) throw new Error(`PDF: 수가 아님 ${args.join(' ')}`);
    return args[i];
  };
  const p = (i: number): P2 => [ox + n(i) * k, oy + n(i + 1) * k];
  const last = (): P2 => at[at.length - 1]!.at(-1)!;
  const done = (fill: boolean): void => {
    const tint = fill ? ink : pen.gray;
    // 598차: 흰 칠은 동그라미 번호가 밑의 선을 비울 때만 쓴다(balloon.ts) — 처음 그리는 것이 희면 보이지 않는 그림이다
    if (!at.length || (tint === 1 && !out.length)) throw new Error('PDF: 빈 길');
    out.push({ at, fill, curves, ...pen, gray: typeof tint === 'number' ? tint : tint[0]! * 0.299 + tint[1]! * 0.587 + tint[2]! * 0.114, ...(typeof tint === 'number' ? {} : { rgb: tint }) });
    [at, curves] = [[], 0];
  };
  for (const [token] of body.matchAll(/\((?:\\.|[^\\()])*\)|\[[^\]]*\]|<[\da-f]*>|\/?[^\s[\]()<>]+/g)) {
    if (/^[-+\d.]/.test(token)) {
      if (!/^-?\d+(\.\d+)?$/.test(token)) throw new Error(`PDF: 수의 꼴 ${token}`);
      args.push(Number(token));
      continue;
    }
    if (token[0] === '[') args.push(token.slice(1, -1).split(' ').filter(Boolean).map(Number));
    else if (token[0] === '(') args.push(token.slice(1, -1).replace(/\\(\d{3}|.)/g, (_, c: string) => (c.length > 1 ? String.fromCharCode(parseInt(c, 8)) : c)));
    else if (token[0] === '<') args.push(token.slice(1, -1));
    else if (token[0] === '/') args.push(token);
    else {
      if (token === 'q') kept.push([k, ox, oy]);
      else if (token === 'Q') [k, ox, oy] = kept.pop()!;
      else if (token === 'cm' && kept.length) {
        // 598차: 담은 그림(/Im… Do)의 네모는 크기까지 늘린다. 다른 것을 그 안에 그리면 안 된다
        if ((n(0) !== 1 || n(3) !== 1) && !n(1) && !n(2) && n(0) > 0 && n(3) > 0) [picture, args] = [true, []];
        else if (n(0) !== 1 || n(1) || n(2) || n(3) !== 1) throw new Error('PDF: 그림의 자리');
        else [ox, oy] = [ox + n(4) * k, oy + n(5) * k];
      } else if (token === 'Do') {
        if (!picture || !/^\/Im\d+$/.test(String(args[0]))) throw new Error('PDF: 담은 그림');
        picture = false;
      } else if (picture) throw new Error('PDF: 그림의 자리');
      else if (token === 'cm') {
        k = n(0) * MM;
        if (n(3) !== n(0) || [1, 2, 4, 5].some((i) => n(i))) throw new Error('PDF: 늘리기');
      } else if (token === 'w') pen.width = n(0) * k;
      else if (token === 'd') [pen.dash, pen.phase] = [args[0] as number[], n(1)];
      else if (token === 'G') pen.gray = n(0);
      else if (token === 'g') ink = n(0);
      else if (token === 'RG') pen.gray = [n(0), n(1), n(2)];
      else if (token === 'rg') ink = [n(0), n(1), n(2)];
      else if (token === 'm') at.push([p(0)]);
      else if (token === 'l') at[at.length - 1]!.push(p(0));
      else if (token === 'c') {
        const [a, b, c, d] = [last(), p(0), p(2), p(4)];
        for (let i = 1; i <= STEPS; i++) {
          const t = i / STEPS;
          const s = 1 - t;
          at[at.length - 1]!.push([0, 1].map((q) => s * s * s * a![q]! + 3 * s * s * t * b![q]! + 3 * s * t * t * c![q]! + t * t * t * d![q]!) as P2);
        }
        curves++;
      } else if (token === 'h') at[at.length - 1]!.push(at[at.length - 1]![0]!);
      else if (token === 'S') done(false);
      else if (token === 'f*') done(true);
      else if (token === 'BT') word = { h: ((go = 0), 0), wide: 1, up: false, at: [0, 0], text: '', drawn: 0, ink: [], gray: typeof ink === 'number' ? ink : 0.5 };
      else if (token === 'Tf') {
        if (!fonts.has(args[0] as string)) throw new Error(`PDF: 없는 글꼴 ${args[0]}`);
        font = fonts.get(args[0] as string)!;
        if (word.h && word.h !== n(1) * CAP * k) throw new Error('PDF: 한 글의 크기가 갈림');
        word.h = n(1) * CAP * k;
      }
      else if (token === 'Tz') word.wide = n(0) / 100;
      else if (token === 'Tm') {
        const m = [0, 1, 2, 3].map(n).join(' ');
        if (n(0) !== n(3) || n(1) !== -n(2) || Math.abs(Math.hypot(n(0), n(1)) - 1) > 1e-4) throw new Error(`PDF: 글의 방향 ${m}`);
        word.up = m === '0 1 -1 0';
        if (!word.up && m !== '1 0 0 1') word.turn = Math.atan2(n(1), n(0));
        word.at = p(4);
      } else if (token === 'Tj') {
        const s = args[0] as string;
        if (!font) [word.text, word.ink] = [word.text + s, undefined];
        for (const x of font ? s.match(/../g)! : []) {
          const g = font![parseInt(x, 16)];
          if (!g) throw new Error(`PDF: 없는 글자 ${x}`);
          word.text += g.s;
          word.drawn++;
          const size = word.h / CAP / 1000;
          word.ink?.push({ s: g.s, x: word.at[0] + go * size * word.wide, wide: g.w * size * word.wide, at: g.rings.map((l) => l.map(([u, v]): P2 => [word.at[0] + (go + u) * size * word.wide, word.at[1] + v * size])) });
          go += g.w;
        }
      } else if (token === 'TJ') {
        if ((args[0] as number[]).length !== 1) throw new Error('PDF: 글자 사이');
        go -= (args[0] as number[])[0]!;
      }
      else if (token === 'ET') out.push(word);
      else if (token !== 'J' && token !== 'j') throw new Error(`PDF: 모르는 명령 ${token}`);
      args = [];
    }
  }
  return out;
}
