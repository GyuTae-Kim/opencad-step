/**
 * 570차: 견준 결과의 종이(src/app/comparepdf.ts · pdftext.ts)를 시험용 읽개(pdfread.ts)로 다시 읽어 — 줄이 빠지거나 두 번 나오지 않음, 여백 · 쪽 번호 · 번호 풍선, 앞 판과 지금이 색 없이도 갈리는지,
 * 여러 언어의 글(글자마다 한 번만 담고 글로 찾는다). 화면과 같은 글인지는 tests/app/comparepaper570.test.ts
 */
import { describe, expect, it } from 'vitest';
import type { DrawnMark, DrawnSide, RowPicture } from '../src/app/comparedraw';
import { type Figure, figure, type Key, paperPdf, type PaperRow, type PaperText } from '../src/app/comparepdf';
import type { Inker } from '../src/app/nameink';
import type { P2 } from '../src/app/outline';
import { Page, pdfFile, textWide } from '../src/app/pdf';
import { Type } from '../src/app/pdftext';
import { rng } from './projectcheck';
import { isText, type Pdf, type PdfPath, type PdfText, readPdf } from './pdfread';

/** 글자마다 네모 하나를 그리는 붓: 전각은 1.39(대문자 높이의 배수), 그 밖은 0.8 */
const inker = (seen: string[] = []): Inker => ({
  wide: (s) => [...s].reduce((n, c) => n + (c.codePointAt(0)! > 0x2e80 ? 1.39 : 0.8), 0),
  ink: (s) => {
    seen.push(s);
    const wide = [...s].reduce((n, c) => n + (c.codePointAt(0)! > 0x2e80 ? 1.39 : 0.8), 0);
    return { wide, lines: /^[\s\p{Cf}]*$/u.test(s) ? [] : [[[0.1, 0], [wide - 0.1, 0], [wide - 0.1, 1], [0.1, 1], [0.1, 0]]] };
  },
});
const key: Key = (k) => ({ tint: k === 'renamed' || k === 'unknown' ? 0.45 : k === 'removed' ? [0.93, 0.44, 0.05] : [0.56, 0.22, 0.82], dash: k === 'removed' });
const row = (no: number, over: Partial<PaperRow> = {}): PaperRow => ({ no, kind: 'changed', kinds: '모양 바뀜', name: `부품 ${no}`, brief: [`세부 ${no}`], details: [`세부 ${no}`], groups: [], ...over });
const paper = (rows: PaperRow[], over: Partial<PaperText> = {}): PaperText => ({
  title: '앞 판과 견준 결과', names: 'a.stp → b.stp', facts: [['앞 판', 'a.stp'], ['지금 문서', 'b.stp'], ['견준 때', '2026-12-24 09:05']], summary: `차이 ${rows.length}건을 찾았습니다.`,
  kinds: [{ kind: 'changed', label: '모양 바뀜', count: String(rows.length) }], notes: [], guide: [['견주는 방법', ['부품을 이름, 모양, 자리로 짝지어 견줍니다.']]], list: '차이 목록', empty: '달라진 것이 없습니다.', each: '달라진 부품마다',
  old: '앞 판', now: '지금 문서', noOld: '앞 판에는 없습니다.', noNow: '지금 문서에는 없습니다.', missed: '그림에 적지 못한 번호:', apart: '따로 놓았습니다.', more: '(이어서)', rows, ...over,
});
const print = (t: PaperText, figures: (Figure | string | undefined)[] = [], type = new Type(inker())): Pdf => {
  const { text, pages } = paperPdf(t, figures, type, key);
  const pdf = readPdf(text);
  expect(pdf.pages.length).toBe(pages);
  return pdf;
};
const texts = (p: Pdf['pages'][number]): PdfText[] => p.marks.filter(isText);
const paths = (p: Pdf['pages'][number]): PdfPath[] => p.marks.filter((m): m is PdfPath => !isText(m));
/** 전각 글자는 전각의 너비로, 나머지는 Helvetica로 잰 글의 너비(mm) */
const width = (t: PdfText): number => [...t.text].reduce((n, c) => n + (c.charCodeAt(0) < 127 ? textWide(c) : c.codePointAt(0)! > 0x2e80 ? 1.39 : 0.8), 0) * t.h * t.wide;
/** 여백 밖으로 나간 글과 서로 겹친 글 */
function spills(pdf: Pdf): string[] {
  const out: string[] = [];
  pdf.pages.forEach((p, i) => {
    const boxes = texts(p).map((t) => ({ t, x: [t.at[0], t.at[0] + width(t)], y: [t.at[1], t.at[1] + t.h] }));
    for (const { t, x, y } of boxes) if (x[0]! < 14.9 || x[1]! > 195.2 || y[0]! < 18 || y[1]! > 285) out.push(`${i + 1}쪽 밖 ${t.text}`);
    boxes.sort((a, b) => a.y[0]! - b.y[0]!);
    boxes.forEach((a, k) => {
      for (const b of boxes.slice(k + 1)) {
        if (b.y[0]! >= a.y[1]!) break;
        if (a.x[0]! < b.x[1]! - 0.05 && b.x[0]! < a.x[1]! - 0.05) out.push(`${i + 1}쪽 겹침 ${a.t.text} | ${b.t.text}`);
      }
    });
  });
  return out;
}
const joined = (l: readonly string[]): string => l.join('').replace(/\s/g, '');

describe('줄이 많은 목록', () => {
  it('300줄: 목록과 칸에 줄마다 꼭 한 번씩 차례대로 있고, 목록의 쪽 번호가 그 칸이 있는 쪽이다. 글은 여백 안에 있고 겹치지 않는다', () => {
    const R = rng(570);
    const word = (n: number): string => Array.from({ length: n }, () => '가나다라마바사abcdefg 0123- '[Math.floor(R() * 28)]).join('');
    const rows = Array.from({ length: 300 }, (_, i) =>
      row(i + 1, {
        name: `<${i + 1}>${word(Math.floor(R() * R() * 160))}`,
        details: [`세부 ${i + 1} ${word(30)}`],
        groups: i % 3 ? [] : [{ items: Array.from({ length: Math.floor(R() * 5) }, (_, k) => [`줄 ${i + 1}-${k + 1} ${word(40)}`]), notes: [word(120)] }],
      }),
    );
    const pdf = print(paper(rows));
    expect(spills(pdf)).toEqual([]);
    const at = pdf.pages.findIndex((p) => texts(p).some((t) => t.text === '달라진 부품마다'));
    const heads = (from: number, to?: number): [number, number][] => pdf.pages.slice(from, to).flatMap((p, i) => texts(p).flatMap((t) => { const m = /^<(\d+)>/.exec(t.text); return m ? [[Number(m[1]), from + i + 1] as [number, number]] : []; }));
    const all = Array.from({ length: 300 }, (_, i) => i + 1);
    expect([heads(0, at).map(([n]) => n), heads(at).map(([n]) => n)]).toEqual([all, all]);
    // 목록의 오른쪽 끝에 적은 쪽(목록의 쪽 안에서 위에서 아래로)
    const listed = pdf.pages.slice(0, at).flatMap((p) => texts(p).filter((t) => t.at[0] > 180 && t.at[1] < 280 && /^\d+$/.test(t.text)).sort((a, b) => b.at[1] - a.at[1]).map((t) => Number(t.text)));
    expect(listed).toEqual(heads(at).map(([, page]) => page));
    // 글도 빠짐없이
    const got = joined(pdf.pages.slice(at).flatMap((p) => texts(p).map((t) => t.text)));
    expect(rows.flatMap((r) => [...r.details, ...r.groups.flatMap((g) => [...g.items.map((x) => x[0] as string), ...g.notes])]).filter((s) => !got.includes(joined([s])) && !s.split(' ').every((w) => got.includes(w)))).toEqual([]);
    expect(pdf.pages.map((p, i) => texts(p).some((t) => t.text === `${i + 1} / ${pdf.pages.length}`)).every(Boolean)).toBe(true);
  });

  it('한 쪽보다 긴 칸은 이어서 흐르고, 이어진 쪽마다 어느 부품인지 다시 적는다', () => {
    const long = row(1, { name: '긴 부품', groups: [{ items: Array.from({ length: 180 }, (_, i) => [`면 ${i + 1}`]), notes: ['끝'] }] });
    const pdf = print(paper([long, row(2)]));
    const items = pdf.pages.flatMap((p) => texts(p).filter((t) => /^면 \d+$/.test(t.text)).map((t) => Number(t.text.slice(2))));
    expect(items).toEqual(Array.from({ length: 180 }, (_, i) => i + 1));
    const with1 = pdf.pages.filter((p) => texts(p).some((t) => /^면 \d+$/.test(t.text)));
    expect([with1.length, with1.slice(1).every((p) => texts(p).some((t) => t.text === '1. 긴 부품 (이어서)'))]).toEqual([4, true]);
    expect(spills(pdf)).toEqual([]);
  });

  it('차이가 없으면 그렇다고 적은 한 쪽이다', () => {
    const pdf = print(paper([]));
    expect(pdf.pages.length).toBe(1);
    const all = texts(pdf.pages[0]!).map((t) => t.text);
    expect([all.includes('달라진 것이 없습니다.'), all.includes('달라진 부품마다'), all.includes('a.stp'), pdf.title]).toEqual([true, false, true, '앞 판과 견준 결과: a.stp → b.stp']);
  });
});

describe('그림', () => {
  const ring = (c: P2, r: number): P2[] => Array.from({ length: 25 }, (_, i): P2 => [c[0] + r * Math.cos((i * Math.PI) / 12), c[1] + r * Math.sin((i * Math.PI) / 12)]);
  const square = (x: number, y: number, s: number): DrawnSide['lines'] => [[[x, y], [x + s, y]], [[x + s, y], [x + s, y + s]], [[x + s, y + s], [x, y + s]], [[x, y + s], [x, y]]].map(([a, b]) => ({ kind: 'line', a: a as P2, b: b as P2 }));
  const side = (x: number, y: number, marks: DrawnMark[] = []): DrawnSide => ({ lines: square(x, y, 100), soft: [], marks, box: [x, y, x + 100, y + 100], mid: [x + 50, y + 50] });
  const axes: RowPicture['axes'] = [[0.8, -0.3], [0.5, 0.5], [0, 0.8]];
  /** 칸 안에 그린 길만(칸의 테두리 · 가름줄 · 견본은 빼고) */
  const inside = (pdf: Pdf): PdfPath[] => paths(pdf.pages.at(-1)!).filter((m) => m.width < 0.8 && (m.rgb || ![0.6, 0.75].includes(m.gray)));
  const cell = (m: PdfPath): 'old' | 'now' | '' => { const x = m.at.flat().map((p) => p[0]); return Math.max(...x) <= 97.01 ? 'old' : Math.min(...x) >= 112.99 ? 'now' : ''; };

  it('앞 판의 달라진 면은 굵은 점선, 지금은 굵은 실선, 가려진 곳은 가는 점선이다. 두 그림의 배율이 같고 번호는 목록의 번호다', () => {
    const marks = (r: number): DrawnMark[] => [{ no: 1, on: [ring([30, 30], r)], off: [ring([30, 20], r)] }];
    const pic: RowPicture = { old: side(0, 0, marks(8)), now: side(0, 0, marks(12)), axes };
    const pdf = print(paper([row(1, { groups: [{ items: [['구멍 · 지름 16 → 24 mm']], notes: [] }] })]), [figure(pic, 'changed', key)]);
    const thick = inside(pdf).filter((m) => m.width > 0.5);
    expect(thick.map((m) => [cell(m), m.dash.length > 0, !!m.rgb])).toEqual([['old', true, true], ['now', false, true]]);
    const hidden = inside(pdf).filter((m) => m.rgb && m.width < 0.3 && m.dash.length);
    expect(hidden.map(cell)).toEqual(['old', 'now']);
    const wide = (m: PdfPath): number => { const x = m.at.flat().map((p) => p[0]); return Math.max(...x) - Math.min(...x); };
    // 60 mm 높이의 칸에 100이 54로: 지름 16과 24
    expect(thick.map(wide)).toEqual([expect.closeTo(16 * 0.54, 3), expect.closeTo(24 * 0.54, 3)]);
    // 색을 지워도(밝기만 보아도) 흰 종이에서 보인다
    expect(thick.every((m) => m.gray < 0.75)).toBe(true);
    // 번호 풍선: 그림마다 하나, 목록에도 1
    const balls = texts(pdf.pages.at(-1)!).filter((t) => t.text === '1');
    expect(balls.length).toBe(4);
    expect(spills(pdf)).toEqual([]);
  });

  it('옮긴 부품은 지금 그림에 앞 자리를 점선으로 겹치고 화살표를 긋는다. 부품보다 훨씬 멀면 저마다 가운데에 놓고 그렇다고 적는다', () => {
    const near = print(paper([row(1, { kind: 'moved' })]), [figure({ old: side(0, 0), now: side(60, 20), axes }, 'moved', key)]);
    const now = inside(near).filter((m) => cell(m) === 'now' && !m.fill);
    expect([now.filter((m) => m.dash.length && !m.rgb).length, now.filter((m) => m.rgb && !m.dash.length).length]).toEqual([4, 5]);
    expect(inside(near).filter((m) => m.fill && cell(m) === 'now').length).toBe(1);
    const far = print(paper([row(1, { kind: 'moved' })]), [figure({ old: side(0, 0), now: side(5000, 0), axes }, 'moved', key)]);
    const box = (c: 'old' | 'now'): number[] => { const x = inside(far).filter((m) => cell(m) === c).flatMap((m) => m.at.flat()); return [Math.min(...x.map((p) => p[0])), Math.max(...x.map((p) => p[0]))]; };
    // 두 네모가 저마다 칸의 가운데에 같은 크기로
    expect([box('old').map((v) => v - 15), box('now').map((v) => v - 113)]).toEqual([[14, 68].map((v) => expect.closeTo(v, 2)), [14, 68].map((v) => expect.closeTo(v, 2))]);
    expect([near, far].map((p) => texts(p.pages.at(-1)!).some((t) => t.text === '따로 놓았습니다.'))).toEqual([false, true]);
  });

  it('한쪽에만 있는 부품은 다른 쪽이 비었다고 적고, 모양과 자리가 같은 줄은 그림이 하나다. 그리지 못하면 까닭을 적는다', () => {
    const one = (kind: PaperRow['kind'], pic: RowPicture | string): string[] => texts(print(paper([row(1, { kind })]), [typeof pic === 'string' ? pic : figure(pic, kind, key)]).pages.at(-1)!).map((t) => t.text).filter((s) => /^앞 판|^지금 문서|못했/.test(s));
    expect(one('added', { now: side(0, 0), axes })).toEqual(['앞 판', '앞 판에는 없습니다.', '지금 문서']);
    expect(one('removed', { old: side(0, 0), axes })).toEqual(['앞 판', '지금 문서', '지금 문서에는 없습니다.']);
    expect(one('spec', { now: side(0, 0), axes })).toEqual(['지금 문서']);
    expect(one('changed', '그림을 그리지 못했습니다: 워커')).toEqual(['그림을 그리지 못했습니다: 워커']);
  });

  it('번호가 많으면 두 띠에 겹치지 않게 놓고, 자리가 없는 번호는 따로 적는다. 떨어진 곳이 둘이면 같은 번호를 둘 적는다', () => {
    const at = (n: number): DrawnMark[] => Array.from({ length: n }, (_, i) => ({ no: i + 1, on: [ring([8 + ((i * 37) % 84), 8 + ((i * 53) % 84)], 3)], off: [] }));
    const shown = (n: number, marks = at(n)): { balls: number[]; pdf: Pdf } => {
      const pdf = print(paper([row(1)]), [figure({ now: side(0, 0, marks), axes }, 'changed', key)]);
      return { pdf, balls: texts(pdf.pages.at(-1)!).filter((t) => t.h < 1.85).map((t) => Number(t.text)).filter((v) => v > 0).sort((a, b) => a - b) };
    };
    const few = shown(20);
    expect([few.balls, spills(few.pdf)]).toEqual([Array.from({ length: 20 }, (_, i) => i + 1), []]);
    const many = shown(40);
    const missed = texts(many.pdf.pages.at(-1)!).find((t) => t.text.startsWith('그림에 적지 못한'))!.text.split(': ')[1]!.split(', ').map(Number);
    expect([...many.balls, ...missed].sort((a, b) => a - b)).toEqual(Array.from({ length: 40 }, (_, i) => i + 1));
    expect([missed.length > 0, spills(many.pdf)]).toEqual([true, []]);
    expect(shown(0, [{ no: 1, on: [ring([10, 50], 4), ring([90, 50], 4)], off: [] }, { no: 2, on: [ring([50, 80], 4)], off: [] }]).balls).toEqual([1, 1, 2]);
    // 온 공이나 고리의 면에는 테두리가 없다: 그 번호도 못 적은 것으로 적고, 나머지는 그대로 놓는다
    const bare = shown(0, [{ no: 1, on: [ring([10, 50], 4), ring([90, 50], 4)], off: [] }, { no: 2, on: [], off: [] }]);
    expect([bare.balls, texts(bare.pdf.pages.at(-1)!).some((t) => t.text === '그림에 적지 못한 번호: 2')]).toEqual([[1, 1], true]);
  });
});

describe('여러 언어의 글', () => {
  const save = (list: string[], pen: Inker | null = inker(), room = 60): { pdf: Pdf; lines: string[]; type: Type } => {
    const type = new Type(pen);
    const page = new Page(210, 297);
    let y = 280;
    const lines: string[] = [];
    for (const s of list) for (const l of type.fold(s, 3, room)) type.draw(page, l, [15, (y -= 6)], 3);
    const pdf = readPdf(pdfFile([page], 'x', type.fonts));
    for (const t of texts(pdf.pages[0]!)) lines.push(t.text);
    return { pdf, lines, type };
  };

  it('같은 글자는 한 번만 그려 담고, 글로 찾을 수 있다. 자모를 나눠 적은 이름은 모아 쓴 글자로 찾는다', () => {
    const seen: string[] = [];
    const { lines, pdf } = save(['가나 가나 abc', '가'.normalize('NFD') + '나', '구멍 Ø8 ±0.1°'], inker(seen));
    expect(lines).toEqual(['가나 가나 abc', '가나', '구멍 \xd88 \xb10.1\xb0']);
    expect(seen.map((s) => s.normalize('NFC')).sort()).toEqual(['가', '가', '구', '나', '멍']);
    expect([...pdf.text.matchAll(/\/Subtype \/Type3/g)].length).toBe(1);
  });

  it('글자 종류가 200을 넘으면 글꼴을 나눈다', () => {
    const all = Array.from({ length: 450 }, (_, i) => String.fromCharCode(0xac00 + i * 7)).join('');
    const { lines, pdf } = save([all]);
    expect([lines.join(''), [...pdf.text.matchAll(/\/Subtype \/Type3/g)].length]).toEqual([all, 3]);
  });

  it('줄 바꿈: 한글과 라틴은 낱말 사이에서, 한자와 가나는 글자 사이에서(문장 부호로 시작하지 않게). 낱말 하나가 줄보다 길면 이음표 뒤에서', () => {
    const { lines } = save(['달라진 면이 다른 쪽에서 더 잘 보이는 부품은 그쪽에서 봅니다.', '部品を前・右・上から斜めに見た図です。変更された面が別の側からの方がよく見える部品は、', 'VERY-LONG-PART-NAME-WITHOUT-ANY-SPACE-0001']);
    expect(lines.every((l) => !/^[、。・ ]/.test(l) && !/ $/.test(l))).toBe(true);
    expect(lines.filter((l) => /[가-힣]/.test(l)).join(' ')).toBe('달라진 면이 다른 쪽에서 더 잘 보이는 부품은 그쪽에서 봅니다.');
    expect(lines.filter((l) => /[ぁ-ん]/.test(l)).join('')).toBe('部品を前・右・上から斜めに見た図です。変更された面が別の側からの方がよく見える部品は、');
    const latin = lines.filter((l) => /[A-Z]/.test(l));
    expect([latin.length > 1, latin.slice(0, -1).every((l) => l.endsWith('-')), latin.join('')]).toEqual([true, true, 'VERY-LONG-PART-NAME-WITHOUT-ANY-SPACE-0001']);
  });

  it('이어 쓰는 글자가 든 줄은 통째로 그리고, 그림을 막는 브라우저에서는 유니코드 번호로 적는다', () => {
    expect(save(['لوحة 12 mm']).lines).toEqual(['لوحة 12 mm']);
    const { lines, type } = save(['볼트 M6'], null);
    expect([lines, type.knows('볼트'), type.knows('Bolt <M6> Ø ( )')]).toEqual([['<BCFC><D2B8> M6'], false, true]);
  });
});
