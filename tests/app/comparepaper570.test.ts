// @vitest-environment jsdom
/**
 * 570차: 실제 앱(jsdom)에서 — 견준 결과를 PDF로(견주기 탭 「차이 보고서 PDF로 저장」, src/app/comparepaper.ts). 갈래가 모두 든 조립을 견줘
 * 저장한 PDF를 앱 코드가 아닌 읽개로 다시 읽어 화면의 목록 · CSV와 견주고, 그림을 기다리는 동안 바뀔 수 있는 것(취소 · 다른 탭 · 다른 문서 · 언어 · 단위 · 「보일 것」 · CSV)을 하나씩 본다.
 * 그림의 셈은 tests/comparedraw570.test.ts, 종이의 배치는 tests/comparepaper570.test.ts
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { StepApp } from '../../src/app/app';
import type { RowPicture } from '../../src/app/comparedraw';
import { compareFiles, type CompareRequest, type RowDetail } from '../../src/app/comparejob';
import { installLocalization } from '../../src/app/i18n';
import { parseStepFile } from '../../src/app/job';
import { packSceneNormals } from '../../src/app/normals';
import type { Panel } from '../../src/app/panel';
import { plate, write } from '../comparecheck';
import { bothTexts } from '../papercheck';
import { isText, type Pdf, type PdfText, readPdf } from '../pdfread';
import { fake2d, fakeGL } from './fakeview';
import { fastApp } from './idle';

/** 브라우저 글꼴 대신: 글자마다 네모 하나. blocked면 그림을 읽지 못하게 막는 브라우저 */
const pen = vi.hoisted(() => ({ blocked: false }));
vi.mock('../../src/app/nameink', async (real) => ({
  ...(await real<typeof import('../../src/app/nameink')>()),
  inker: () => ({
    wide: (s: string) => s.length,
    ink: (s: string) => (pen.blocked ? null : { wide: s.length, lines: s.trim() ? [[[0.1, 0], [0.9, 0], [0.9, 1], [0.1, 0]]] : [] }),
  }),
}));

/** 그림을 묻는 말에: 답하기 · 붙잡기(held에 쌓는다) · 못 그림 · 워커가 죽음 */
let how: 'answer' | 'hold' | 'fail' | 'die' = 'answer';
const held: (() => void)[] = [];
const made: FakeWorker[] = [];
class FakeWorker {
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  onmessageerror: ((ev: unknown) => void) | null = null;
  terminated = false;
  drawn: number[] = [];
  detail!: (row: number) => RowDetail;
  picture!: (row: number) => RowPicture | null;
  constructor(_: unknown, readonly opts?: { name?: string }) {
    made.push(this);
  }
  postMessage(m: { id: number; type?: string; name?: string; bytes?: ArrayBuffer; options?: object; row?: number; draw?: true }): void {
    const say = (data: unknown): void => void (!this.terminated && this.onmessage?.({ data }));
    const later = (run: () => void): void => void setTimeout(run, 0);
    if (this.opts?.name === 'opencad-step-compare') {
      const { id, row } = m;
      if (row === undefined)
        void compareFiles(m as unknown as CompareRequest, () => {}, (d, p) => ([this.detail, this.picture] = [d, p])).then((result) => say({ id, type: 'done', result }));
      else if (!m.draw) later(() => say({ id, type: 'detail', row, detail: this.detail(row) }));
      else {
        this.drawn.push(row);
        const answer = (): void => say(how === 'fail' ? { id, type: 'picture', row, fail: 'Array buffer allocation failed' } : { id, type: 'picture', row, picture: this.picture(row) });
        if (how === 'hold') held.push(answer);
        else if (how === 'die') later(() => this.onerror?.(new Event('error', { cancelable: true })));
        else later(answer);
      }
    } else if (m.type === 'parse')
      later(
        () =>
          void parseStepFile(m.name!, m.bytes!, () => {}, m.options).then((result) => {
            packSceneNormals(result.scene);
            say({ id: m.id, type: 'done', result });
          }),
      );
    else if (m.type === 'surfaces') later(() => say({ id: m.id, type: 'surfaces', data: null }));
    else if (m.type === 'props') later(() => say({ id: m.id, type: 'props', results: [], done: 0, total: 0, finished: true, timedOut: 0, ms: 0 }));
  }
  terminate(): void {
    this.terminated = true;
  }
}

type G = Record<string, unknown>;
const g = globalThis as unknown as G;
let fast: ReturnType<typeof fastApp>;
const settle = (): Promise<void> => fast.settle();
const saves: string[] = [];
const blobs: Blob[] = [];
const plain = (s: string | null | undefined): string => (s ?? '').replace(/[\u2066-\u2069]/g, '').replace(/\s+/g, ' ').trim();
/** 빈칸과 가운뎃점을 뺀 글: 줄 바꿈이 다르고, 화면이 굵기로 가른 것을 종이는 가운뎃점으로 가른다 */
const joined = (l: readonly string[]): string => l.join('').replace(/[\s·\u2066-\u2069]/g, '');
const [WAS, NOW] = bothTexts();

describe('570차 실제 앱: 견준 결과를 PDF로', () => {
  let root: HTMLElement;
  let app: StepApp;
  let unlocalize: (() => void) | null = null;
  const saved = { worker: g.Worker, getContext: HTMLCanvasElement.prototype.getContext, rect: Element.prototype.getBoundingClientRect, ro: g.ResizeObserver, mm: g.matchMedia, buf: Blob.prototype.arrayBuffer, click: HTMLAnchorElement.prototype.click, url: URL.createObjectURL, revoke: URL.revokeObjectURL, lang: document.documentElement.lang };

  const panel = (): Panel => (app as unknown as { panel: Panel }).panel;
  const open = async (text: string, name: string): Promise<void> => {
    expect(await app.openFile(new File([text], name))).toBe(true);
    app.togglePanel(true);
    await settle();
  };
  const buttons = (): string[] => [...document.querySelectorAll('.panel-body .tree-tools button')].map((b) => b.textContent!);
  const button = (text: string): HTMLButtonElement => [...document.querySelectorAll<HTMLButtonElement>('.panel-body button')].find((b) => b.textContent === text)!;
  const compare = async (text = WAS, name = 'v1.stp'): Promise<void> => {
    panel().setTab('info');
    button('앞 판과 견주기…').click();
    const input = document.querySelector<HTMLInputElement>('.panel-body input[type=file]')!;
    Object.defineProperty(input, 'files', { value: [new File([text], name)] });
    input.dispatchEvent(new Event('change'));
    await settle();
  };
  const toasts = (): string => [...document.querySelectorAll('.toast')].map((x) => plain(x.textContent)).join(' | ');
  /** 마지막에 저장한 PDF. 저장한 것이 n개인지 본다 */
  const paper = async (n = 1): Promise<Pdf> => {
    expect(saves).toEqual(Array.from({ length: n }, () => 'v2-compare.pdf'));
    expect(blobs.at(-1)!.type).toBe('application/pdf');
    return readPdf(new TextDecoder().decode(await blobs.at(-1)!.arrayBuffer()));
  };
  const save = async (): Promise<Pdf> => {
    button('차이 보고서 PDF로 저장').click();
    await settle();
    return paper();
  };
  const texts = (pdf: Pdf): PdfText[] => pdf.pages.flatMap((p) => p.marks.filter(isText));
  const all = (pdf: Pdf): string => joined(texts(pdf).map((t) => t.text));
  /** 화면의 목록: 갈래 · 이름 · 짧은 세부 */
  const list = (): string[][] => [...document.querySelectorAll('.cmp-row')].map((b) => [...b.children].slice(1).map((c) => plain(c.textContent)));
  const progress = (): (string | null | undefined)[] => [document.querySelector('.cmp-made')?.textContent, document.querySelector('.cmp-making')?.firstChild?.textContent];
  const off = (label: string): HTMLInputElement => [...document.querySelectorAll('.cmp-opt')].find((x) => x.textContent!.startsWith(label))!.querySelector('input')!;

  beforeAll(async () => {
    fast = fastApp();
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저
    await import('opencad-viewer3d/mergegl');
    await import('opencad-viewer3d/pickpreview');
    await import('../../src/app/viewerkit');
    await import('../../src/app/tangent');
    await import('../../src/app/export');
    await import('../../src/app/compareview');
    await import('../../src/app/comparepaper');
    g.ResizeObserver = class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    };
    g.matchMedia = (q: string) => ({ media: q, matches: q.includes('reduced-motion'), addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
    g.Worker = FakeWorker;
    const gls = new WeakMap<object, unknown>();
    (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = function (this: HTMLCanvasElement, type: string): unknown {
      if (type === '2d') return fake2d();
      if (type !== 'webgl2') return null;
      let gl = gls.get(this);
      if (!gl) gls.set(this, (gl = fakeGL(this)));
      return gl;
    };
    Element.prototype.getBoundingClientRect = function (): DOMRect {
      return { left: 0, top: 0, right: 800, bottom: 600, width: 800, height: 600, x: 0, y: 0, toJSON: () => ({}) } as DOMRect;
    };
    Blob.prototype.arrayBuffer ??= function (this: Blob): Promise<ArrayBuffer> {
      return new Promise((resolve, reject) => {
        const fr = new FileReader();
        fr.onload = () => resolve(fr.result as ArrayBuffer);
        fr.onerror = () => reject(fr.error);
        fr.readAsArrayBuffer(this);
      });
    };
    HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement): void {
      saves.push(this.download);
    };
    URL.createObjectURL = (b) => (blobs.push(b as Blob), 'blob:fake');
    URL.revokeObjectURL = () => {};
    history.replaceState(null, '', '/');
    root = document.createElement('div');
    root.id = 'app';
    document.body.append(root);
    app = new StepApp(root);
    unlocalize = await installLocalization(root);
    await app.start();
    await settle();
    await open(NOW, 'v2.stp');
    await compare();
  }, 30_000);
  beforeEach(() => {
    [saves.length, held.length, how, pen.blocked] = [0, 0, 'answer', false];
  });
  afterAll(() => {
    unlocalize?.();
    root?.remove();
    document.body.replaceChildren();
    document.documentElement.lang = saved.lang;
    history.replaceState(null, '', '/');
    (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = saved.getContext;
    Element.prototype.getBoundingClientRect = saved.rect;
    Object.assign(g, { ResizeObserver: saved.ro, matchMedia: saved.mm, Worker: saved.worker });
    Object.assign(Blob.prototype, { arrayBuffer: saved.buf });
    HTMLAnchorElement.prototype.click = saved.click;
    Object.assign(URL, { createObjectURL: saved.url, revokeObjectURL: saved.revoke });
    fast.restore();
  });

  it('화면의 목록 · 누르면 나오는 세부 · CSV와 같은 줄이 같은 차례 · 같은 말 · 같은 값으로 종이에 있다', async () => {
    const rows = list();
    expect(rows.map((x) => x[1])).toEqual(['브래킷 (앞)', 'Side plate', 'Welded sheet', '덮개', '축', '핀 M6', '새 손잡이', '손잡이', '새 이름', '얇은 판']);
    const pdf = await save();
    expect(toasts()).toContain(`차이 보고서를 PDF로 저장했습니다: ${pdf.pages.length}쪽.`);
    const words = texts(pdf).map((t) => t.text);
    const cut = words.lastIndexOf('달라진 부품마다');
    // 목록: 이름, 그 아래에 갈래와 세부
    const listed = joined(words.slice(words.indexOf('차이 목록'), cut));
    // 끝에는 목록의 오른쪽에 적은 쪽 번호들과 그 쪽의 번호가 온다
    expect(listed.replace(/\d+\/\d+$/, '').replace(/\d+$/, '')).toBe(joined(['차이 목록', ...rows.flatMap(([kinds, name, more], i) => [String(i + 1), name!, kinds!, more ?? ''])]));
    // 칸: 부품을 누르면 화면에 나오는 줄과 설명(3D의 강조를 말하는 줄은 빼고)
    const cards = joined(words.slice(cut));
    let from = 0;
    const missing: string[] = [];
    const seek = (s: string): void => {
      const at = cards.indexOf(joined([s]), from);
      if (at < 0) missing.push(s);
      else from = at + joined([s]).length;
    };
    for (let i = 0; i < rows.length; i++) {
      document.querySelectorAll<HTMLButtonElement>('.cmp-row')[i]!.click();
      await settle();
      seek(`${i + 1}${rows[i]![1]}${rows[i]![0]}`);
      const said = [...document.querySelectorAll('.cmp-here li, .cmp-face, .cmp-faces .hint')].map((x) => plain(x.textContent)).filter((s) => !/^강조한/.test(s));
      expect(said.length > 0 || /더해짐|빠짐/.test(rows[i]![0]!), rows[i]![1]).toBe(true);
      for (const s of said) seek(s);
    }
    expect(missing).toEqual([]);
    // CSV: 줄 차례와 이름
    button('차이 목록 CSV로 저장').click();
    await settle();
    const csv = new TextDecoder().decode(await blobs.at(-1)!.arrayBuffer()).trimEnd().split('\r\n').slice(1).map((l) => l.split(','));
    const heads = csv.filter((c) => !/^(달라진|치수|색$|재질$|사용자|크기|속성)/.test(c[0]!)).map((c) => c[1] || c[2]);
    expect(heads).toEqual(expect.arrayContaining(rows.filter(([k]) => !/^색/.test(k!)).map((x) => x[1])));
    // 첫 쪽: 두 파일 · 때 · 요약 · 갈래마다의 수
    const first = joined(pdf.pages[0]!.marks.filter(isText).map((t) => t.text));
    const legend = [...document.querySelectorAll('.cmp-opt')].map((x) => plain(x.textContent));
    expect(['앞 판v1.stp', '지금 문서v2.stp', plain(document.querySelector('.cmp-status')!.textContent), ...legend].filter((s) => !first.includes(joined([s])))).toEqual([]);
    expect(first).toMatch(/견준때20\d\d-\d\d-\d\d\d\d:\d\d/);
    // 견주는 방법: 화면을 쓰는 법을 말하는 하나만 뺀다
    const how6 = [...document.querySelectorAll('.panel-body .hint')].map((x) => plain(x.textContent)).filter((s) => /^(부품을 이름|삼각형으로만|0\.003|모양이 바뀐 부품을 누르면|치수·공차·데이텀|표현 PMI)/.test(s));
    expect([how6.length, how6.filter((s) => !first.includes(joined([s])))]).toEqual([6, [expect.stringMatching(/^모양이 바뀐 부품을 누르면/)]]);
    expect(pdf.title).toBe('앞 판과 견준 결과: v1.stp → v2.stp');
  });

  it('「보일 것」에서 끈 갈래는 종이에 넣지 않고 그렇다고 적는다. 번호는 화면의 차례를 따른다', async () => {
    for (const k of ['옮김', '모양 바뀜']) off(k).click();
    await settle();
    const pdf = await save();
    for (const k of ['옮김', '모양 바뀜']) off(k).click();
    const got = all(pdf);
    expect(['1덮개', '2새손잡이', '3손잡이', '모양바뀜3화면에서꺼두어넣지않음', '옮김2화면에서꺼두어넣지않음', '화면의「보일것」에서끈갈래의5건은넣지않았습니다.'].filter((s) => !got.includes(s))).toEqual([]);
    expect(['브래킷', '핀M6'].filter((s) => got.includes(s))).toEqual([]);
    for (const x of ['더해짐', '빠짐', '치수·색·속성 바뀜', '이름 바뀜', '견주지 못함']) off(x).click();
    for (const k of ['옮김', '모양 바뀜']) off(k).click();
    saves.length = 0;
    const none = await save();
    expect([none.pages.length, all(none).includes('적을차이가없습니다.'), all(none).includes('10건은넣지않았습니다.')]).toEqual([1, true, true]);
    for (const x of ['옮김', '모양 바뀜', '더해짐', '빠짐', '치수·색·속성 바뀜', '이름 바뀜', '견주지 못함']) off(x).click();
    await settle();
  });

  it('그림을 기다리는 동안: 나아간 수를 보이고, 탭을 옮겨도 남는다. 취소하면 파일을 만들지 않고 다시 할 수 있다', async () => {
    how = 'hold';
    button('차이 보고서 PDF로 저장').focus();
    button('차이 보고서 PDF로 저장').click();
    await settle();
    expect([progress(), buttons()]).toEqual([['0 / 10', '차이 보고서를 만드는 중'], ['그림은 여기까지만 넣기', '보고서 만들기 취소', '다른 파일 고르기…', '차이 목록 CSV로 저장', '견주기 끄기']]);
    expect(document.activeElement?.textContent).toBe('보고서 만들기 취소');
    held.shift()!();
    await settle();
    expect(progress()[0]).toBe('1 / 10');
    // 진행 막대만 고쳐 그려 초점이 남는다
    expect(document.activeElement?.textContent).toBe('보고서 만들기 취소');
    const tab = app.doc!.panelTab;
    panel().setTab('info');
    held.shift()!();
    await settle();
    panel().setTab(tab);
    await settle();
    expect([progress()[0], document.querySelector<HTMLProgressElement>('.panel-body progress')!.value]).toEqual(['2 / 10', 2]);
    // CSV는 그대로 저장된다
    button('차이 목록 CSV로 저장').click();
    await settle();
    expect(saves).toEqual(['v2-compare.csv']);
    button('보고서 만들기 취소').focus();
    button('보고서 만들기 취소').click();
    await settle();
    expect([progress(), document.activeElement?.textContent]).toEqual([[undefined, undefined], '차이 보고서 PDF로 저장']);
    // 뒤늦게 온 그림은 버린다
    held.splice(0).forEach((f) => f());
    await settle();
    expect(saves).toEqual(['v2-compare.csv']);
    [saves.length, how] = [0, 'answer'];
    expect((await save()).pages.length).toBeGreaterThan(3);
  });

  it('「그림은 여기까지만 넣기」: 그때까지의 그림만 넣고 글은 모두 적으며, 몇 건에 넣었는지 적는다', async () => {
    how = 'hold';
    button('차이 보고서 PDF로 저장').click();
    await settle();
    held.shift()!();
    await settle();
    held.shift()!();
    await settle();
    button('그림은 여기까지만 넣기').click();
    await settle();
    const got = all(await paper());
    expect(['그림은10건가운데앞의2건에만넣었습니다.', '10얇은판', '달라진자리가장크게어긋난곳'].filter((s) => !got.includes(s))).toEqual([]);
    expect(texts(await paper()).filter((t) => t.text === '앞 판').length).toBe(3);
  });

  it('언어와 단위는 다 그린 때의 것이다. 네 언어에서 앱 글에 한국어가 남지 않는다', async () => {
    const files = /브래킷\(앞\)|덮개|축|핀M6|새손잡이|손잡이|새이름|옛이름|얇은판|도번|비고|도장/g;
    how = 'hold';
    button('차이 보고서 PDF로 저장').click();
    await settle();
    const speak = async (code: string): Promise<void> => {
      document.querySelector<HTMLButtonElement>(`.language-list [data-language="${code}"]`)!.click();
      await settle();
    };
    const left: string[] = [];
    for (const lang of ['en', 'de', 'ja', 'zh-CN']) {
      await speak(lang);
      app.setDisplay({ unit: lang === 'en' ? 'in' : 'file' });
      how = 'answer';
      if (lang === 'en') held.splice(0).forEach((f) => f());
      else [...document.querySelectorAll<HTMLButtonElement>('.panel-body .tree-tools button')].find((b) => /PDF/.test(b.textContent!))!.click();
      await settle();
      const got = all(await paper(saves.length)).replace(files, '');
      left.push(...(got.match(/.{0,12}[가-힣]+.{0,12}/g) ?? []).map((s) => `${lang}: ${s}`));
      // 단추를 누를 때는 한국어 · mm였다
      if (lang === 'en') expect(['Comparisonreport', '2.298in³→2.285in³'].filter((s) => !got.includes(s))).toEqual([]);
      if (lang === 'de') expect(got).toContain('37.659,602mm³');
    }
    await speak('ko');
    expect([left, saves.length]).toEqual([[], 4]);
  });

  it('그리지 못한 그림은 그 칸에 까닭을 적고 이어 간다. 워커가 죽어도 글은 모두 적는다', async () => {
    how = 'fail';
    const one = all(await save());
    expect([one.split('그림을그리지못했습니다:').length - 1, one.includes('10얇은판'), /건에만넣었습니다/.test(one)]).toEqual([10, true, false]);
    [saves.length, how] = [0, 'die'];
    const two = all(await save());
    expect([two.split('그림을그리지못했습니다:견주기워커가멈췄습니다').length - 1, two.includes('10얇은판')]).toEqual([10, true]);
    button('견주기 끄기').click();
    await settle();
    await compare();
  });

  it('글자를 그리지 못하게 막는 브라우저면 까닭과 CSV를 알린다', async () => {
    pen.blocked = true;
    button('차이 보고서 PDF로 저장').click();
    await settle();
    expect([saves, toasts().includes('이 브라우저가 글자를 그리지 못하게 막아 PDF를 만들 수 없습니다. 차이 목록은 CSV로 저장할 수 있습니다.'), !!button('차이 보고서 PDF로 저장')]).toEqual([[], true, true]);
  });

  it('만드는 중에 견주기를 끄거나 다른 문서를 열면 그만두고, 파일도 알림도 없다', async () => {
    how = 'hold';
    button('차이 보고서 PDF로 저장').click();
    await settle();
    const before = toasts();
    button('견주기 끄기').click();
    await settle();
    expect([saves, toasts(), made.at(-1)!.terminated]).toEqual([[], before, true]);
    await compare();
    button('차이 보고서 PDF로 저장').click();
    await settle();
    await open(NOW, 'v3.stp');
    held.splice(0).forEach((f) => f());
    await settle();
    expect([saves, !app.doc!.compare]).toEqual([[], true]);
  });

  it('달라진 것이 없으면 그렇다고 적은 한 쪽이다', async () => {
    const same = write({ name: '조립', kids: [{ name: '판', solid: plate() }] });
    await open(same, 'v3.stp');
    await compare(same);
    button('차이 보고서 PDF로 저장').click();
    await settle();
    expect(saves).toEqual(['v3-compare.pdf']);
    const pdf = readPdf(new TextDecoder().decode(await blobs.at(-1)!.arrayBuffer()));
    expect([pdf.pages.length, all(pdf).includes('차이목록달라진것이없습니다.'), all(pdf).includes('그림보는법')]).toEqual([1, true, false]);
  });
});
