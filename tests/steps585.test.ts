/**
 * 585차: 조립 차례의 쪽들이 앞 쪽의 셈을 이어 쓴다(project.ts projector) — 쪽마다의 선 · 번호를 묻는 길의 답이 그 쪽을 처음부터 셈한 것(projectView)과 끝자리까지 같다.
 * 그리고 조립 차례 PDF의 말은 화면 언어이고, 다른 투영도의 글은 영어 그대로다. 합성 STEP이다(실제 CAD 파일 아님)
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { translate } from '../site/i18n.mjs';
import { setScreenLanguage } from '../src/app/display';
import { nameInk } from '../src/app/nameink';
import { Boxes, type Front, projectView, projector, type Projection, type ViewFrame } from '../src/app/project';
import { viewFrame } from '../src/app/projectrun';
import { ENGLISH, FRAME, SAID, TABLE } from '../src/app/stepwords';
import { stepWords } from '../src/app/stepsay';
import { camera, type Loaded } from './centercheck';
import { assemble, type Item } from './partcheck';
import { savePdf } from './pdfcheck';
import { isText, type PdfPage } from './pdfread';
import { saveSteps } from './stepcheck';
import type { V } from './projectcheck';

type Part = Parameters<typeof projectView>[0][number];
const box = (name: string, b: [number, number, number, number], z: [number, number], at: V, holes?: [number, number, number][]): Item => ({ name, lumps: [{ box: b, z, ...(holes ? { holes } : {}) }], at: [[at]] });
const pin = (name: string, r: number, z: [number, number], at: V): Item => ({ name, lumps: [{ r, z }], at: [[at]] });

/** 앞에서부터 하나씩 끼우는 쪽들: 앞의 것은 제자리에, 이번 것은 by만큼 떨어뜨려 */
function pagesOf(d: Loaded, by: V): Part[][] {
  const parts = d.scene.meshes.map((mesh): Part => ({ mesh, faces: d.faces!.tables[d.faces!.tableOf.get(mesh.id)!]!, edges: d.edges!.tables[d.edges!.tableOf.get(mesh.id)!]! }));
  return parts.slice(1).map((x, i) => {
    const matrix = Array.from(x.mesh.matrix ?? [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
    by.forEach((v, k) => (matrix[12 + k]! += v));
    return [...parts.slice(0, i + 1), { ...x, mesh: { ...x.mesh, matrix: matrix as never } }];
  });
}
/** 그림 하나의 답: 선 · 상자, 칸마다 맨 앞의 부품과 깊이, 창 하나만 물은 것, 세계의 두 점을 잇는 선의 토막 */
const told = (p: Projection | null, f: Front): unknown => {
  const b = p!.box;
  const whole = f.scan(b, 40, 30);
  const part = f.scan(b, 40, 30, [7, 5, 31, 22]);
  return { list: p!.list, box: b, fair: p!.fair, own: [...whole.own], z: [...whole.z], part: [...part.own, ...part.z], cut: Array.from({ length: 17 * 24 }, (_, k) => whole.z[(5 + Math.floor(k / 24)) * 40 + 7 + (k % 24)]).join() === [...part.z].join(), open: f.open([5, 5, 60], [30, 20, 0]), sure: [...whole.own].flatMap((id, c) => (c % 97 || id < 0 ? [] : [f.sure(b[0] + ((c % 40) + 0.5) * ((b[2] - b[0]) / 40), b[1] + (Math.floor(c / 40) + 0.5) * ((b[3] - b[1]) / 30), id, whole.z[c]!)])) };
};
const run = (d: Loaded, frame: ViewFrame, by: V) => {
  const names = { faces: d.faces!.kinds, edges: d.edges!.kinds };
  const shapes = new Map();
  const next = projector(frame, names, 1, shapes, true);
  const real = Boxes.prototype.query;
  /** 나무가 건넨 삼각형과 현의 수 */
  let seen = 0;
  const spy = vi.spyOn(Boxes.prototype, 'query').mockImplementation(function (this: Boxes, x0, y0, x1, y1, z, visit) {
    return real.call(this, x0, y0, x1, y1, z, (i) => {
      seen++;
      return visit(i);
    });
  });
  const out = pagesOf(d, by).map((parts, i) => {
    const still = (k: number): boolean => k <= i;
    let [a, b] = [null, null] as (Front | null)[];
    seen = 0;
    const got = next(parts, undefined, undefined, undefined, (f) => void (a = f), still);
    const mine = seen;
    const want = projectView(parts, frame, names, 1, undefined, undefined, undefined, shapes, (f) => void (b = f), still);
    const all = seen - mine;
    return { got: told(got, a!), want: told(want, b!), mine, all };
  });
  spy.mockRestore();
  return out;
};

describe('585차 앞 쪽의 셈을 이어 쓰기', () => {
  /**
   * 큰 조립(좌표의 여유가 쪽마다 같다) · 작은 조립(크기를 따라 여유도 달라진다) · 윗면이 밑판의 윗면과 꼭 같은 높이로 박힌 것들(맨 앞의 깊이가 두 부품에서 같다) ·
   * 앞에서 본 것(떨어뜨린 F가 H를 가리고, G 뒤에 숨은 T의 모서리에 꼭 겹친다. F가 제자리로 내려가면 H가 드러나고 T의 숨은 선이 남는다)
   */
  const DOCS: Record<string, [Item[], V, V]> = {
    큰: [[box('Base', [0, 0, 120, 80], [0, 20], [0, 0, 0], [[60, 40, 9]]), pin('Pin', 9, [-20, 12], [60, 40, 20]), box('Wall', [-15, -4, 15, 4], [0, 45], [30, 60, 20]), pin('Post', 6, [0, 30], [30, 20, 20]), box('Cap', [-10, -10, 10, 10], [0, 6], [30, 20, 50], [[0, 0, 4]]), box('Lid', [0, 0, 120, 80], [0, 5], [0, 0, 65])], [1, -1.3, 0.9], [0, 0, 40]],
    작은: [[box('Base', [0, 0, 30, 20], [0, 4], [0, 0, 0]), pin('A', 4, [0, 9], [8, 8, 4]), box('B', [-4, -3, 4, 5], [0, 3], [20, 9, 4], [[0, 0, 1.5]]), pin('C', 2, [0, 12], [20, 9, 7])], [0.4, -0.8, 0.5], [0, 0, 11]],
    박힌: [[box('Base', [0, 0, 120, 90], [0, 20], [0, 0, 0]), pin('A', 9, [-8, 0], [30, 30, 20]), box('B', [-9, -8, 12, 8], [-5, 0], [70, 30, 20]), box('C', [-12, -9, 6, 9], [-3, 0], [30, 65, 20]), pin('D', 7, [-6, 0], [80, 65, 20])], [0, 0, 1], [0, 0, 30]],
    겹친: [[box('Base', [0, 0, 120, 90], [0, 20], [0, 0, 0]), box('T', [30, 60, 50, 70], [60, 70], [0, 0, 0]), box('G', [10, 40, 100, 45], [20, 80], [0, 0, 0]), box('H', [35, 30, 45, 38], [62, 66], [0, 0, 0]), box('F', [30, 10, 50, 20], [20, 34], [0, 0, 0]), box('Last', [80, 10, 90, 20], [20, 25], [0, 0, 0])], [0, -1, 0], [0, 0, 40]],
  };
  it.each(Object.keys(DOCS))('%s 조립: 쪽마다 처음부터 셈한 것과 끝자리까지 같다', (key) => {
    const [items, n, by] = DOCS[key]!;
    const pages = run(assemble(items), viewFrame(camera(n)), by);
    expect(pages.length).toBe(items.length - 1);
    for (const { got, want } of pages) expect(got).toEqual(want);
    // 창 하나만 물은 답은 온 그림에서 떼어 낸 것이다
    expect(pages.every((p) => (p.got as { cut: boolean }).cut)).toBe(true);
  });

  it('쪽이 늘어도 견주는 삼각형과 선은 새로 놓은 부품의 몫만 는다', () => {
    const items = [box('Base', [0, 0, 200, 60], [0, 20], [0, 0, 0]), ...Array.from({ length: 9 }, (_, i) => (i % 2 ? pin(`P${i}`, 7, [0, 10 + i], [15 + i * 20, 30, 20]) : box(`P${i}`, [-7, -9, 7, 9], [0, 10 + i], [15 + i * 20, 30, 20])))];
    const pages = run(assemble(items), viewFrame(camera([1, -1, 1])), [0, 0, 30]);
    const last = pages.at(-1)!;
    expect(last.got).toEqual(last.want);
    // 처음부터 셈하면 부품 수를 따라 는다
    const second = pages[1]!;
    expect([last.all > 3 * second.all, last.mine < 2 * second.mine]).toEqual([true, true]);
  });
});

describe('585차 조립 차례 PDF의 말', () => {
  /** 글자마다 네모를 그리는 캔버스. fog면 읽을 때 온통 칠해져 있다(그림 읽기를 막는 브라우저) */
  const canvas = (fog = false): void => {
    let boxes: [number, number][] = [];
    const c = { width: 1, height: 1 } as Record<string, unknown> & { width: number; height: number };
    const ctx = {
      measureText: (s: string) => ({ width: [...s].length * 60, actualBoundingBoxAscent: 45 }),
      fillText: (s: string, x: number, y: number) => void (boxes = [...s].map((_, i) => [x + i * 60, y])),
      getImageData: () => {
        const data = new Uint8ClampedArray(c.width * c.height * 4).fill(fog ? 255 : 0);
        for (const [x, y] of boxes) for (let j = y - 45; j < y; j++) for (let i = Math.round(x) + 5; i < x + 50; i++) data[(j * c.width + i) * 4 + 3] = 255;
        return { data, width: c.width, height: c.height };
      },
    };
    vi.stubGlobal('document', { createElement: () => Object.assign(c, { getContext: () => ctx }) });
  };
  afterEach(() => {
    vi.unstubAllGlobals();
    setScreenLanguage('');
  });
  const HOLES: [number, number, number][] = [[10, 10, 3.3], [90, 10, 3.3]];
  const doc = assemble([box('Base', [0, 0, 100, 40], [0, 20], [0, 0, 0], HOLES), box('Cover', [0, 0, 100, 40], [0, 5], [0, 0, 20], HOLES), box('Far', [0, 0, 9, 9], [0, 4], [200, 0, 0])]);
  const texts = (p: PdfPage): string[] => p.marks.filter(isText).map((t) => t.text);

  it('제목 · 표 · 설명 · 표제란이 모두 고른 언어이고, 영어 화면의 글은 전과 같다', () => {
    canvas();
    setScreenLanguage('en');
    const plain = saveSteps(doc);
    expect(plain.req.order!.say).toBeUndefined();
    const english = plain.pages.flatMap(texts);
    expect(english.slice(0, 1).concat(english.filter((t) => /^(Step|Order|Exploded|Assembled)/.test(t)))).toEqual(['Sheet', 'Exploded', 'Step 1 of 1', 'Order not known: 3 touch no other part.', 'Assembled']);
    for (const [lang, page, table, file] of [['ko', '조립 1단계(모두 1단계)', '이번 단계의 부품', '파일'], ['de', 'Schritt 1 von 1', 'Teile für diesen Schritt', 'Datei'], ['ja', '手順 1（全 1 手順）', 'この手順の部品', 'ファイル'], ['zh-CN', '步骤 1（共 1 步）', '本步骤的零件', '文件']] as const) {
      setScreenLanguage(lang);
      const r = saveSteps(doc);
      const all = r.pages.flatMap(texts);
      expect.soft([page, table, file].map((t) => all.includes(t)), lang).toEqual([true, true, true]);
      // 부품의 이름 · 수 · 단위만 그대로다
      const same = all.filter((t) => english.includes(t) && !/^(\d[\d/:-]*|[AB]|A4|mm|50 mm|Name|a\.step|Base|Cover|Far)$/.test(t));
      expect.soft(same, lang).toEqual([]);
      if (lang !== 'ko') expect.soft(all.filter((t) => /[가-힣]/.test(t)), lang).toEqual([]);
      // 글자를 유니코드 번호로 적은 것이 없다
      expect.soft(all.filter((t) => /<[\dA-F]{4}>/.test(t)), lang).toEqual([]);
      // 다른 투영도의 글은 언어와 상관없이 영어다
      expect.soft(texts(savePdf(doc, { how: 'view' }, nameInk('a.step')).pdf.pages[0]!).filter((t) => /^[A-Z][a-z]+$/.test(t)), lang).toEqual(['Date', 'Paper', 'Unit', 'Scale', 'File']);
    }
  });

  it('글자를 그리지 못하게 막는 브라우저에서는 유니코드 번호를 늘어놓지 않고 영어로 적는다. 독일어는 기본 글꼴에 있어 그대로다', () => {
    canvas(true);
    const first = (lang: string): string => {
      setScreenLanguage(lang);
      return texts(saveSteps(doc).pages[0]!).find((t) => / 1\b.*1/.test(t))!;
    };
    expect(['ko', 'ja', 'de'].map(first)).toEqual(['Step 1 of 1', 'Step 1 of 1', 'Schritt 1 von 1']);
  });

  it('네 언어의 말이 빠짐없이 있고, 영어 사전의 것은 워커가 가진 영어와 같다', () => {
    const keys = [...FRAME, ...TABLE, ...SAID];
    const ko = stepWords('ko')!;
    expect(Object.keys(ko)).toEqual(keys);
    for (const lang of ['de', 'ja', 'zh-CN']) {
      const say = stepWords(lang)!;
      expect.soft(Object.keys(say), lang).toEqual(keys);
      const slots = (t: string): string => (t.match(/\{\d\}/g) ?? []).join();
      expect.soft(keys.filter((k) => !say[k] || /[가-힣]/.test(say[k]) || slots(say[k]) !== slots(ENGLISH[k])), lang).toEqual([]);
    }
    expect([stepWords('en'), SAID.map((k) => translate(ko[k], 'en'))]).toEqual([null, SAID.map((k) => ENGLISH[k])]);
    expect([FRAME, TABLE].map((l) => translate(l.map((k) => ko[k]).join(' | '), 'en'))).toEqual([FRAME, TABLE].map((l) => l.map((k) => ENGLISH[k]).join(' | ')));
  });
});
