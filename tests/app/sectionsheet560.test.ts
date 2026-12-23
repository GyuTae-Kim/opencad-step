// @vitest-environment jsdom
/**
 * 560차: 실제 앱(jsdom)에서 — 켜 둔 단면의 성질을 셈해 속성 탭과 3D 단면 위에 보이기, 단면 · 보이기 · 분해가 바뀌면 낡은 값 지우기, 부품 고르기, 단위 · 복사 · CSV, 셈하지 않는 까닭.
 * ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저. 13번: 기다림은 마감 안 DOM 조용함뿐. 18번: 파일 끝에 전역 · 가짜를 되돌린다.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { translate } from '../../site/i18n.mjs';
import { StepApp } from '../../src/app/app';
import { installLocalization } from '../../src/app/i18n';
import { parseStepFile } from '../../src/app/job';
import { packSceneNormals } from '../../src/app/normals';
import { packFaceSurfaces } from '../../src/facesurf';
import type { FaceSurfaceSet } from '../../src/scene';
import type { Annotation3d } from 'opencad-viewer3d';
import { drilled } from '../holeText';
import { arched, pts, revolve } from '../solids';
import { StepText } from '../stepText';
import { fake2d, fakeGL } from './fakeview';

/** 곡면 정의를 보내는 때(null이면 바로) */
let hold: Promise<void> | null = null;
/** 해석 워커 대신(같은 함수) */
class FakeWorker {
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onerror = null;
  onmessageerror = null;
  private gone = false;
  private set: FaceSurfaceSet | null = null;
  postMessage(m: { id: number; type: string; name?: string; bytes?: ArrayBuffer; options?: object }): void {
    const say = (data: unknown): void => void (!this.gone && this.onmessage?.({ data }));
    if (m.type === 'parse')
      setTimeout(
        () =>
          void parseStepFile(m.name!, m.bytes!, () => {}, m.options, () => {}, (set) => void (this.set = set)).then((result) => {
            packSceneNormals(result.scene);
            say({ id: m.id, type: 'done', result });
          }),
        0,
      );
    else if (m.type === 'surfaces') void (hold ?? Promise.resolve()).then(() => say({ id: m.id, type: 'surfaces', data: this.set && packFaceSurfaces(this.set) }));
    else if (m.type === 'props') setTimeout(() => say({ id: m.id, type: 'props', results: [], done: 0, total: 0, finished: true, timedOut: 0, ms: 0 }), 0);
  }
  terminate(): void {
    this.gone = true;
  }
}

type G = Record<string, unknown>;
const g = globalThis as unknown as G;
const frame = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
/** 그림 두 번 뒤 DOM이 40 ms 잇달아 조용할 때까지(마감 15 s — ci-guard 13번, statuslive476과 같음) */
async function settle(): Promise<void> {
  await frame();
  await frame();
  let last = Date.now();
  const end = last + 15_000;
  const mo = new MutationObserver(() => (last = Date.now()));
  mo.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
  try {
    while (Date.now() - last < 40 && Date.now() < end) await new Promise((r) => setTimeout(r, 10));
  } finally {
    mo.disconnect();
  }
  if (Date.now() - last < 40) throw new Error('기다림 끝: DOM이 조용해지지 않음');
}
const saves: string[] = [];
const blobs: Blob[] = [];
const plain = (s: string | null | undefined): string => (s ?? '').replace(/[\u2068\u2069]/g, '');

/** 판(40 × 30 × 5, Ø8 관통 구멍) · 관(Ø20 · 안 Ø14 · 높이 30) · 포물선 지붕(20 × 20 · 높이 30) */
function doc(): Uint8Array {
  const w = new StepText();
  const c = w.context();
  const at = [0, 80, 120].map((x) => w.ax2([x, 0, 0]));
  const root = w.product('조립', at, c, 'SHAPE_REPRESENTATION');
  const plate = w.product('판', [drilled(w, [40, 30, 5], [[20, 15, pts([4, 5], [4, 0])]])], c);
  const tube = w.product('관', [revolve(w, pts([7, 0], [10, 0], [10, 30], [7, 30]))], c);
  const roof = w.product('지붕', [arched(w, 30)], c);
  [plate, tube, roof].forEach((p, i) => w.place(root, p, at[i]!, `자리-${i + 1}`));
  return w.bytes();
}

describe('560차 실제 앱: 단면 성질', () => {
  let root: HTMLElement;
  let app: StepApp;
  let unlocalize: (() => void) | null = null;
  const saved = { worker: g.Worker, getContext: HTMLCanvasElement.prototype.getContext, rect: Element.prototype.getBoundingClientRect, ro: g.ResizeObserver, mm: g.matchMedia, buf: Blob.prototype.arrayBuffer, click: HTMLAnchorElement.prototype.click, url: URL.createObjectURL, revoke: URL.revokeObjectURL };

  beforeAll(async () => {
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저
    await import('opencad-viewer3d/mergegl');
    await import('opencad-viewer3d/pickpreview');
    await import('../../src/app/viewerkit');
    await import('../../src/app/tangent');
    await import('../../src/app/export');
    await import('../../src/facesurf');
    g.ResizeObserver = class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    };
    g.matchMedia = (q: string) => ({ media: q, matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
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
    // jsdom에 없는 것: 파일 읽기 · 내려받기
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
    await open(doc());
  }, 30_000);

  afterAll(() => {
    unlocalize?.();
    root?.remove();
    document.body.replaceChildren();
    history.replaceState(null, '', '/');
    (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = saved.getContext;
    Element.prototype.getBoundingClientRect = saved.rect;
    Object.assign(g, { ResizeObserver: saved.ro, matchMedia: saved.mm, Worker: saved.worker });
    Object.assign(Blob.prototype, { arrayBuffer: saved.buf });
    HTMLAnchorElement.prototype.click = saved.click;
    Object.assign(URL, { createObjectURL: saved.url, revokeObjectURL: saved.revoke });
  });

  const open = async (b: Uint8Array): Promise<void> => {
    expect(await app.openFile(new File([b as BlobPart], 'a.stp'))).toBe(true);
    app.togglePanel(true);
    await settle();
  };
  const toasts = (): string[] => [...document.querySelectorAll('.toast')].map((x) => plain(x.textContent));
  const bar = (): HTMLButtonElement => document.querySelector<HTMLButtonElement>('.section-props')!;
  const group = (): HTMLElement | null => document.querySelector<HTMLElement>('.cut-props')?.closest<HTMLElement>('.prop-group') ?? [...document.querySelectorAll<HTMLElement>('.prop-group')].find((x) => x.querySelector('h2')?.textContent === '단면 성질') ?? null;
  const value = (name: string): string => plain([...group()!.querySelectorAll('.prop-row')].find((x) => plain(x.querySelector('dt')!.textContent) === name)?.querySelector('dd')!.textContent);
  const pick = (): HTMLSelectElement => group()!.querySelector('select')!;
  const press = (text: string): void => [...group()!.querySelectorAll('button')].find((x) => x.textContent === text)!.click();
  const id = (i: number): string => app.doc!.scene.meshes[i]!.id;
  const compute = async (go: () => void = () => bar().click()): Promise<void> => {
    go();
    await vi.waitFor(() => expect(group()?.querySelector('.cut-props')).toBeTruthy(), { timeout: 10_000 });
    await settle();
  };
  const cutZ = (z: number): void => {
    app.setSectionAxis('z');
    app.viewerRef!.setSectionPosition(z, { world: true });
  };
  /** 3D 덧그림(코어에 건넨 것) */
  let marks: Annotation3d[] = [];
  const watch = (): void => {
    const v = app.viewerRef!;
    const set = v.setAnnotations.bind(v);
    v.setAnnotations = (x) => {
      marks = [...(x ?? [])];
      set(x);
    };
  };
  const labels = (): string[] => marks.flatMap((m) => (m.label ? [String(m.label)] : []));

  it('단면을 켜기 전에는 단면 메뉴의 항목이 꺼져 있다. 켜고 누르면 속성 탭에 값이, 3D 단면 위에 도심과 두 축이 나온다', async () => {
    watch();
    await app.sectionProps();
    expect(group()).toBeNull();
    cutZ(3);
    await settle();
    expect([bar().getAttribute('aria-label'), bar().type]).toEqual(['단면 성질', 'button']);
    await compute();
    expect(app.doc!.panelTab).toBe('props');
    // 판 1200 − 16π · 관 51π · 지붕 200 + 400/3
    expect([...pick().options].map((o) => plain(o.textContent))).toEqual([expect.stringMatching(/^부품 3개의 합계 · ≈ 1,643\.\d+ mm²$/), '판 · 1,149.735 mm²', '관 · 160.221 mm²', expect.stringMatching(/^지붕 · ≈ 333\.\d+ mm²$/)]);
    expect(pick().getAttribute('aria-label')).toBe('부품');
    expect(value('단면의 축')).toBe('x = X · y = Y');
    expect(value('도심(모형 좌표)')).toMatch(/^≈ .*, 3$/);
    expect(labels()).toEqual(['1', '2', 'x', 'y']);
    expect(plain(group()!.textContent)).toContain('합계는 모양만 더한 값입니다.');
    expect(plain(group()!.textContent)).toMatch(/곡선 1개는 원이나 타원이 아니어서 맞춘 선으로 셈한 어림값입니다\(곡선과의 차이 0\.00\d+ mm 이하\)/);
  });

  it('부품을 고르면 그 부품의 값과 축으로 바뀌고, 고르기 칸의 초점이 남는다', async () => {
    pick().focus();
    pick().value = id(1);
    pick().dispatchEvent(new Event('change'));
    await settle();
    expect(document.activeElement).toBe(pick());
    // 관: π/4 (10⁴ − 7⁴), 어느 방향이나 주축이라 주축은 그리지 않는다
    expect(value('단면 2차 모멘트 Ix')).toBe('5,968.241 mm⁴');
    expect(value('주축 1의 각 θ')).toBe('모든 방향');
    expect(value('도심(모형 좌표)')).toBe('80, 0, 3');
    expect(value('회전 반지름(x축)')).toBe('6.103 mm');
    expect(value('단면 계수(x축)')).toBe('596.824 mm³');
    expect(value('구멍 둘레')).toBe('43.982 mm');
    expect(labels()).toEqual(['x', 'y']);
    const at = marks.at(-1)!;
    expect(at.kind === 'point' && at.a.map((x) => Math.round(x * 1e6) / 1e6 + 0)).toEqual([80, 0, 3]);
    expect(plain(group()!.textContent)).not.toContain('합계는 모양만');
  });

  it('단면을 옮기거나 부품을 숨기거나 벌리면 값과 축을 지우고, 다시 셈하면 고르던 부품을 잇는다', async () => {
    const stale = (): void => {
      expect(group()!.querySelector('.cut-props')).toBeNull();
      expect(plain(group()!.textContent)).toContain('앞의 값을 지웠습니다');
      expect(marks).toEqual([]);
    };
    app.viewerRef!.setSectionPosition(4, { world: true });
    await settle();
    stale();
    await compute(() => press('다시 셈하기'));
    expect(pick().value).toBe(id(1));
    expect(value('도심(모형 좌표)')).toBe('80, 0, 4');
    app.viewerRef!.flipSection();
    await settle();
    stale();
    await compute(() => press('다시 셈하기'));
    // 아래에서 올려다본 쪽: 오른쪽은 +X, 위는 −Y
    expect(value('단면의 축')).toBe('x = X · y = −Y');
    app.setItemsVisible([id(2)], false);
    await settle();
    stale();
    await compute(() => press('다시 셈하기'));
    expect([...pick().options].map((o) => o.value)).toEqual(['', id(0), id(1)]);
    app.setExplode(0.5);
    await settle();
    stale();
    // 벌린 채로 누르면 접고 제자리에서 셈한다
    await compute();
    expect(app.doc!.explode).toBe(0);
    expect(value('도심(모형 좌표)')).toBe('80, 0, 4');
    app.setItemsVisible([id(2)], true);
    app.setSectionAxis(null);
    await settle();
    expect(group()).toBeNull();
    expect(marks).toEqual([]);
  });

  it('복사와 CSV는 화면과 같은 값, 단위를 바꾸면 넓이는 제곱 · 2차 모멘트는 네제곱으로 바뀐다', async () => {
    cutZ(3);
    await compute();
    pick().value = id(1);
    pick().dispatchEvent(new Event('change'));
    await settle();
    const wrote: string[] = [];
    const had = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: (t: string) => (wrote.push(t), Promise.resolve()) } });
    try {
      press('값 복사');
      await vi.waitFor(() => expect(wrote).toHaveLength(1), { timeout: 10_000 });
    } finally {
      if (had) Object.defineProperty(navigator, 'clipboard', had);
      else delete (navigator as unknown as G).clipboard;
    }
    const cells = wrote[0]!.split('\n').map((l) => l.split('\t'));
    expect(cells.every((c) => c.length === 3)).toBe(true);
    expect(cells[0]).toEqual(['넓이 A', expect.stringMatching(/^160\.2212/), 'mm²']);
    expect(cells.find((c) => c[0] === '도심(모형 좌표)')![1]!.split(' ').map(Number)).toEqual([80, 0, 3].map((v) => expect.closeTo(v, 8)));
    const n = saves.length;
    press('단면 성질 CSV로 저장');
    await vi.waitFor(() => expect(saves).toHaveLength(n + 1), { timeout: 10_000 });
    expect(saves.at(-1)).toBe('a-section.csv');
    const rows = (await blobs.at(-1)!.arrayBuffer().then((b) => new TextDecoder().decode(b))).replace(/^\ufeff/, '').trim().split('\r\n').map((l) => l.split(','));
    expect(rows.map((r) => r[0])).toEqual(['이름', '판', '관', '지붕', '합계']);
    expect(new Set(rows.map((r) => r.length)).size).toBe(1);
    expect(Number(rows[2]![1])).toBeCloseTo(51 * Math.PI, 5);
    expect(Number(rows[4]![1])).toBeCloseTo([1, 2, 3].reduce((a, i) => a + Number(rows[i]![1]), 0), 4);
    expect(rows.map((r) => r.at(-1))).toEqual(['비고', '', '', '근삿값', '근삿값']);
    app.setDisplay({ unit: 'in' });
    await settle();
    expect(value('넓이 A')).toBe('0.248 in²');
    expect(value('단면 2차 모멘트 Ix')).toBe('0.0143 in⁴');
    expect(value('단면 계수(x축)')).toBe('0.0364 in³');
    app.setDisplay({ unit: 'file' });
    await settle();
    expect(value('넓이 A')).toBe('160.221 mm²');
  });

  it('지우면 묶음과 축이 없어진다. 지나는 보이는 부품이 없으면 까닭을 말하고 앞 값을 남기지 않는다', async () => {
    press('결과 지우기');
    await settle();
    expect(group()).toBeNull();
    expect(marks).toEqual([]);
    app.viewerRef!.setSectionPosition(200, { world: true });
    await settle();
    const before = toasts().length;
    bar().click();
    await vi.waitFor(() => expect(toasts().slice(before).join() || toasts().at(-1)).toContain('단면이 지나는 보이는 부품이 없습니다.'), { timeout: 10_000 });
    expect(group()).toBeNull();
  });

  it('새 화면 글은 네 언어로 모두 옮겨진다', () => {
    const texts = [
      '단면 성질', '바깥 둘레', '구멍 둘레', '도심(모형 좌표)', '도심(단면 왼쪽 아래에서)', '단면의 축', '단면 2차 모멘트', '단면 상승 모멘트', '주 단면 2차 모멘트', '주축 1의 각', '모든 방향', '극관성 모멘트', '회전 반지름(x축)', '회전 반지름(y축)', '단면 계수(x축)', '단면 계수(y축)', '소성 단면 계수(x축)', '소성 단면 계수(y축)', '비틀림 상수',
      '값 복사', '단면 성질 CSV로 저장', '결과 지우기', '다시 셈하기', '부품 3개의 합계', '윤곽이 닫히지 않음', '단면 성질을 CSV로 저장했습니다.', '닫힌 입체가 아님', '근삿값',
      '단면이나 부품의 보이기·자리가 바뀌어 앞의 값을 지웠습니다.',
      '곡선 2개는 원이나 타원이 아니어서 맞춘 선으로 셈한 어림값입니다(곡선과의 차이 0.0046 mm 이하).',
      '닫힌 입체가 아닌 부품은 윤곽 안을 채운 것으로 셈했습니다.',
      '합계는 모양만 더한 값입니다. 재질의 차이는 넣지 않았고 겹친 부품은 두 번 셉니다.',
      '윤곽이 닫히지 않은 부품 2개는 합계에서 뺐습니다.',
      '보이는 부품만 셈합니다. x축은 단면에서 오른쪽, y축은 위쪽이고 둘 다 도심을 지납니다(3D 보기에 그린 축, 단면 윤곽 DXF와 같은 방향).',
      '상승 모멘트는 ∫xy dA이고 주축의 각은 x축에서 반시계 방향입니다. 단면 계수는 도심에서 가장 먼 점까지로 나눈 값이고, 소성 단면 계수는 넓이를 반으로 나누는 축에서 잰 1차 모멘트의 합입니다.',
      '비틀림 상수는 식이 있는 단면(원 · 동심 고리 · 타원 · 네모 · 정삼각형)에만 적습니다. 그 밖의 단면에서 극관성 모멘트는 비틀림 상수가 아닙니다.',
      '이 부품은 윤곽이 닫히지 않아 셈하지 않았습니다. 파일의 면이 그 자리에서 이어져 있지 않습니다.',
      '단면이 지나는 보이는 부품이 없습니다. 단면 위치나 보이는 부품을 바꾼 뒤 다시 누르십시오.',
      '단면 성질을 셈했습니다: 넓이 160.221 mm²',
    ];
    for (const lang of ['en', 'de', 'ja', 'zh-CN']) for (const t of texts) expect.soft(translate(t, lang), `${lang}: ${t}`).not.toMatch(/[가-힣]/);
  });
});
