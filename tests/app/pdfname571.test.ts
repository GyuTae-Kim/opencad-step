/**
 * 571차: 투영도 PDF의 표제란에 적은 파일 이름을 글로 찾고 베낄 수 있다. 되읽은 글이 화면의 이름과 같고(자모를 나눠 적은 이름은 모아 쓴 글자로), 종이에 놓인 윤곽선은 한 줄을 통째로 딴 것과 같은 자리다.
 * 브라우저의 글꼴 대신 글자마다 꼴이 다른 작은 캔버스를 쓴다: 속이 빈 글자 · 앞 글자와 닿는 글자 · 글자 사이를 좁히는 짝
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { inker, nameInk } from '../../src/app/nameink';
import { load } from '../centercheck';
import { drilled } from '../holeText';
import { savePdf } from '../pdfcheck';
import { isText, type P2, type PdfText } from '../pdfread';
import { pts } from '../solids';
import { StepText } from '../stepText';

const plate = ((): ReturnType<typeof load> => {
  const w = new StepText();
  w.product('판', [drilled(w, [60, 40, 10], [[20, 20, pts([4, 10], [4, 0])]])], w.context());
  return load(w);
})();
/** 앞 글자에 붙는 기호 */
const MARK = /^[\u0300-\u036f\u1160-\u11ff\u200b-\u200f]$/;
const HOLLOW = /[ᄋ오아品回]/u;
const TOUCH = /[f도]/u;
/** 글자마다 상자를 칠하는 캔버스: 폭은 글자 번호에서, 「AV」는 12 화소 좁힌다 */
const canvas = (): void => {
  let ink: [number, number, number, number, boolean][] = [];
  const c = { width: 1, height: 1 } as Record<string, unknown> & { width: number; height: number };
  const lay = (s: string): { at: number; w: number; c: string }[] => {
    let x = 0;
    const out: { at: number; w: number; c: string }[] = [];
    for (const q of s) {
      if (MARK.test(q)) continue;
      if (q === 'V' && out.at(-1)?.c === 'A') x -= 12;
      const w = q === ' ' ? 20 : 34 + (q.codePointAt(0)! % 5) * 4;
      out.push({ at: x, w, c: q });
      x += w;
    }
    return out;
  };
  const ctx = {
    measureText: (s: string) => ({ width: lay(s).reduce((m, l) => Math.max(m, l.at + l.w), 0), actualBoundingBoxAscent: 45 }),
    fillText: (s: string, x: number, y: number) => void (ink = lay(s).filter((l) => l.c !== ' ').map((l) => [x + l.at + (TOUCH.test(l.c) ? -2 : 3), y - 45, x + l.at + l.w - 3, y, HOLLOW.test(l.c)])),
    getImageData: () => {
      const data = new Uint8ClampedArray(c.width * c.height * 4);
      for (const [x0, y0, x1, y1, hollow] of ink) for (let j = y0; j < y1; j++) for (let i = Math.round(x0); i < x1; i++) if (!hollow || j < y0 + 10 || j >= y1 - 10 || i < x0 + 8 || i >= x1 - 8) data[(j * c.width + i) * 4 + 3] = 255;
      return { data, width: c.width, height: c.height };
    },
  };
  vi.stubGlobal('document', { createElement: () => Object.assign(c, { getContext: () => ctx }) });
};
const words = (name: string): PdfText[] => {
  const ask = nameInk(name);
  const { pdf } = savePdf(plate, { how: 'view' }, ask);
  return pdf.pages[0]!.marks.filter(isText);
};
/** 이름 칸의 글(「File」 바로 다음) */
const file = (name: string): PdfText => {
  const all = words(name);
  return all[all.findIndex((w) => w.text === 'File') + 1]!;
};
const key = (ring: readonly P2[]): number[] => [0, 1].flatMap((k) => [ring.reduce((m, p) => Math.min(m, p[k]!), Infinity), ring.reduce((m, p) => Math.max(m, p[k]!), -Infinity)]);

describe('571차 투영도 PDF의 이름', () => {
  afterEach(() => void vi.unstubAllGlobals());
  const NAMES = ['브래킷.stp', '회전축 A-12 (오른쪽).step', '品回도면 v2.stp', 'フランジ_左.stp', 'Gehäuse AVA.stp', 'e\u0301tau.stp', '도도도 판.stp'];

  it('되읽은 글이 이름과 같고, 글자마다 따로 고를 수 있다', () => {
    canvas();
    for (const name of NAMES) {
      const w = file(name);
      expect.soft([w.text, w.drawn], name).toEqual([name.normalize('NFC'), [...name.normalize('NFC')].length]);
    }
    // 자모를 나눠 적은 이름(macOS)
    expect(file('오아.stp'.normalize('NFD')).text).toBe('오아.stp');
    // 아스키만이면 전처럼 뷰어의 글꼴로
    expect([file('plate-1.step').text, file('plate-1.step').drawn]).toEqual(['plate-1.step', 0]);
  });

  it('윤곽선은 통째로 딴 줄과 같은 자리 · 같은 고리고(0.003 mm 안), 속의 고리는 바깥 고리와 한 글자에 있다', () => {
    canvas();
    const off: string[] = [];
    let holes = 0;
    for (const name of NAMES) {
      const whole = inker().ink(name)!;
      const { ink, at, h } = file(name);
      const want = whole.lines.map((l) => l.map(([x, y]): P2 => [at[0] + x * h, at[1] + y * h]));
      const got = ink!.flatMap((x) => x.at);
      if (got.length !== want.length) off.push(`${name}: 고리 ${got.length} ≠ ${want.length}`);
      for (const l of want) if (!got.some((g) => g.length === l.length && g.every((p, i) => Math.hypot(p[0] - l[i]![0], p[1] - l[i]![1]) < 0.003))) off.push(`${name}: ${key(l).join()}`);
      for (const { s, at: rings, x, wide } of ink!) {
        if (rings.length > 1) holes++;
        if (!HOLLOW.test(s) && rings.length > 1) off.push(`${name}: ${s}에 고리 ${rings.length}`);
        // 고른 자리가 그림을 덮는다
        for (const r of rings) if (Math.min(key(r)[1]!, x + wide) - Math.max(key(r)[0]!, x) <= 0) off.push(`${name}: ${s}의 자리`);
      }
    }
    expect(off).toEqual([]);
    // 오 · 品 · 回
    expect(holes).toBe(3);
  });

  it('이어 쓰거나 오른쪽에서 쓰는 이름은 한 줄을 한 글자로: 글은 적은 차례 그대로다', () => {
    canvas();
    const w = file('غطاء 3.stp');
    expect([w.text, w.drawn]).toEqual(['غطاء 3.stp', 1]);
  });

  it('여러 쪽이면 쪽마다 같은 글자를 다시 쓰고, 표제란의 선 굵기는 그대로다', () => {
    canvas();
    const { pdf } = savePdf(plate, { how: 'view' }, nameInk('판.stp'));
    const old = savePdf(plate, { how: 'view' }, nameInk('plate.stp')).pdf;
    const pens = (p: typeof pdf): string[] => p.pages[0]!.marks.flatMap((m) => (isText(m) ? [] : [`${m.width} ${m.dash.join()} ${m.at[0]!.length}`]));
    expect(pens(pdf)).toEqual(pens(old));
    expect(pdf.text.match(/\/Subtype \/Type3/g)).toHaveLength(1);
    expect(old.text.includes('/Type3')).toBe(false);
  });
});
