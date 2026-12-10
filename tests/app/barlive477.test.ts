// @vitest-environment jsdom
/**
 * 477차(476차가 범위 밖으로 둔 막대 둘 — 단면 막대 sectionbar.ts·분해 막대 explodebar.ts의 보이는 상태 글이 화면 읽기 프로그램에 읽히는지): 두 막대에서 보이는 글을
 * 바꾸는 자리 일곱(textContent)을 읽히는 길(알림 영역·값 칸 속성·초점 칸 이름)과 견주니 코드 읽기로 길이 없는 것은 분해 단계 글 「단계 a/b」 하나였다 — 463차가 판단으로
 * 뺀 것(README 「분해 막대 단계 글 「단계 {0}/{1}」은 알리지 않습니다(밀대 값이 초점 칸으로 알려짐)」). 나머지 셋 — 단면 축 이름표 「Y =」(누른 radio 켜짐 + 밀대 aria-valuetext),
 * 분해 거리 칸 이름표 「옮길 거리」(칸으로 초점 + 칸 이름), 거리 칸 오류 글(toast 알림 영역 하나 + 칸 aria-describedby) — 을 실제 앱(jsdom)으로 세어 굳히고, 단계 글은
 * README 판단 문장이 사실인지(보이는데 알림 영역 0 · 밀대 값 글은 「N%」)만 적는다(WCAG 2.2 SC 4.1.3 Status Messages · 4.1.2 Name, Role, Value).
 * 셈(statuslive476 꼴): 동작 뒤 새 글이 든 보이는 알림 영역(숨은 조상·aria-hidden·inert 없음 — 안에 든 영역은 바깥 하나로) 가운데 바란 글을 품은 것.
 * ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저. 13번: 기다림은 마감 안 DOM 조용함뿐.
 * 18·19번: 파일 끝에 전역·가짜를 되돌리고 앱 시계는 setupFiles(tests/file-end-timers.ts)가 비운다.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { StepApp } from '../../src/app/app';
import type { StepDoc } from '../../src/app/doc';
import { installLocalization } from '../../src/app/i18n';
import { parseStepFile } from '../../src/app/job';
import { closeMenu } from '../../src/app/menu';
import { packSceneNormals } from '../../src/app/normals';
import type { ParseOptions } from '../../src/app/protocol';
import { fake2d, fakeGL } from './fakeview';

/** 해석 워커 대신(같은 해석 함수 — statuslive476 꼴) */
class FakeWorker {
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  onmessageerror: ((ev: unknown) => void) | null = null;
  terminated = false;
  postMessage(m: { id: number; type: string; name?: string; bytes?: ArrayBuffer; options?: ParseOptions }): void {
    const say = (data: unknown): void => void (!this.terminated && this.onmessage?.({ data }));
    if (m.type === 'parse')
      setTimeout(
        () =>
          void parseStepFile(m.name!, m.bytes!, () => {}, m.options).then(
            (result) => {
              packSceneNormals(result.scene);
              say({ id: m.id, type: 'done', result });
            },
            (e: unknown) => say({ id: m.id, type: 'error', message: String(e) }),
          ),
        0,
      );
    else if (m.type === 'surfaces') setTimeout(() => say({ id: m.id, type: 'surfaces', data: null }), 0);
    else if (m.type === 'props') setTimeout(() => say({ id: m.id, type: 'props', results: [], done: 0, total: 0, finished: true, timedOut: 0, ms: 0 }), 0);
  }
  terminate(): void {
    this.terminated = true;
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

/** 파일 글을 가두는 방향 표시(FSI…PDI — 59차)는 견줄 때 뺀다(날 글자 대신 수로 — ci-guard 15번) */
const ISOLATES = new RegExp(`[${String.fromCharCode(0x2066)}-${String.fromCharCode(0x2069)}]`, 'g');
const plain = (s: string | null | undefined): string => (s ?? '').replace(ISOLATES, '').trim();

/** 알림 영역(aria-live가 off가 아닌 것·role status/alert/log) */
const LIVE = '[aria-live], [role="status"], [role="alert"], [role="log"]';
const live = (el: Element): boolean => (el.getAttribute('aria-live') ?? 'polite') !== 'off';

/** 보이는지: 숨은 조상(hidden)·aria-hidden·inert가 없고, 3D 보기 위 띠는 넓은 화면·마우스에서 측정·여러 개 고르기일 때만(statuslive476과 같은 styles.css 규칙) */
function shown(el: Element): boolean {
  for (let e: Element | null = el; e; e = e.parentElement) {
    if ((e as HTMLElement).hidden || e.getAttribute('aria-hidden') === 'true' || (e as HTMLElement).inert) return false;
    if (e.classList.contains('measure-bar') && !e.classList.contains('measuring') && !e.classList.contains('multi')) return false;
  }
  return true;
}

type Act = 'secAxis' | 'distOpen' | 'distBad' | 'expSlider' | 'expMode' | 'expAxis';
/** 셈 셋(읽히는 길이 있다고 코드로 본 것)과 463차 판단 그대로 셋(단계 글) */
const CASES: [string, Act][] = [
  ['단면 막대 · 축 단추 Y → 이름표 「Y =」: 누른 radio 켜짐 · 밀대 값 글 · 숫자 칸 이름', 'secAxis'],
  ['분해 막대 · 거리 칸 열기(Enter·「거리로 옮기기…」) → 이름표 「옮길 거리」: 칸으로 초점 · 칸 이름', 'distOpen'],
  ['분해 막대 · 거리 칸에 못 읽는 글 Enter → 오류 글: 보이는 알림 영역 하나 · 칸 설명', 'distBad'],
  ['분해 막대 · 밀대를 키로 80% → 단계 글: 463차 판단 그대로(알림 영역 0 · 밀대 값 글 「80%」)', 'expSlider'],
  ['분해 막대 · 방식 단추 한꺼번에 → 단계별 → 단계 글: 463차 판단 그대로', 'expMode'],
  ['분해 막대 · 방향 단추 X → 단계 글: 463차 판단 그대로', 'expAxis'],
];

describe('477차 실제 앱: 단면·분해 막대의 보이는 상태 글이 읽히는 길(알림 영역·값 칸 속성·초점 칸 이름)', () => {
  let root: HTMLElement;
  let app: StepApp;
  let unlocalize: (() => void) | null = null;
  const saved = { worker: g.Worker, getContext: HTMLCanvasElement.prototype.getContext, rect: Element.prototype.getBoundingClientRect, ro: g.ResizeObserver, mm: g.matchMedia };

  beforeAll(async () => {
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저
    await import('opencad-viewer3d/mergegl');
    await import('opencad-viewer3d/pickpreview');
    await import('../../src/app/viewerkit');
    await import('../../src/app/tangent');
    await import('../../src/app/export');
    await import('../../src/app/selink');
    await import('../../src/app/explodebar');
    await import('../../src/app/sample');
    await import('../../src/facesurf');
    g.ResizeObserver = class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    };
    // 넓은 화면·마우스(폭·손가락 조건 모두 아님)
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
    history.replaceState(null, '', '/');
    root = document.createElement('div');
    root.id = 'app';
    document.body.append(root);
    app = new StepApp(root);
    unlocalize = await installLocalization(root);
    await app.start();
    await settle();
    if (!(await app.openSample())) throw new Error('예제가 열리지 않음');
    await settle();
  }, 30_000);

  afterAll(() => {
    closeMenu();
    unlocalize?.();
    root?.remove();
    document.body.replaceChildren();
    history.replaceState(null, '', '/');
    (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = saved.getContext;
    Element.prototype.getBoundingClientRect = saved.rect;
    g.ResizeObserver = saved.ro;
    g.matchMedia = saved.mm;
    g.Worker = saved.worker;
  });

  const q = <T extends Element = HTMLElement>(sel: string): T => {
    const el = root.querySelector<T>(sel);
    if (!el) throw new Error(`없음: ${sel}`);
    return el;
  };
  const radio = (box: string, text: string): HTMLButtonElement => {
    const b = [...root.querySelectorAll<HTMLButtonElement>(`${box} [role="radio"]`)].find((x) => plain(x.textContent) === text);
    if (!b) throw new Error(`단추 없음: ${box} ${text}`);
    return b;
  };
  /** 동작 앞 알림 영역 글·자식 */
  const snap = (): Map<Element, { text: string | null; nodes: Set<Node> }> => new Map([...root.querySelectorAll(LIVE)].map((el) => [el, { text: el.textContent, nodes: new Set(el.childNodes) }]));
  /** 동작 뒤 새 글이 든 보이는 알림 영역(바깥 하나로) 가운데 w를 품은 것 */
  const heard = (before: ReturnType<typeof snap>, w: string): string[] => {
    const fresh = [...root.querySelectorAll(LIVE)].filter((el) => {
      const b = before.get(el);
      return (!b || b.text !== el.textContent || [...el.childNodes].some((n) => !b.nodes.has(n))) && live(el) && shown(el);
    });
    const outer = fresh.filter((el) => !fresh.some((o) => o !== el && o.contains(el)));
    return outer.filter((el) => plain(el.textContent).includes(w)).map((el) => `${el.className || el.tagName}: ${plain(el.textContent)}`);
  };
  const tool = (): { enterDistance(): boolean } => (app as unknown as { tweakTool: { enterDistance(): boolean } }).tweakTool;
  /** 단면을 끄고 분해 막대를 연 채 첫 부품을 고름 */
  async function openExplode(): Promise<void> {
    app.setSectionAxis(null);
    if (!app.explodeOpen) app.toggleExplode(true);
    await settle();
    app.selectKey(null);
    const d: StepDoc = app.doc!;
    app.onPick({ kind: 'mesh', id: d.scene.meshes[0]!.id, index: 0, point: [0, 0, 0] } as unknown as Parameters<StepApp['onPick']>[0]);
    await settle();
    expect(app.explodeOpen, '분해 막대 열림').toBe(true);
  }
  /** 단계 글 셈: 보이는 「단계 a/b」 · 그 글을 품은 새 알림 영역 · 밀대 값 글 */
  const stageFacts = (before: ReturnType<typeof snap>): { stage: string; hidden: boolean; heard: string[]; valuetext: string | null; value: string } => {
    const stage = q('.explode-stage');
    const text = plain(stage.textContent);
    return { stage: text, hidden: stage.hidden === true, heard: text ? heard(before, text) : [], valuetext: q('.explode-slider').getAttribute('aria-valuetext'), value: plain(q('.explode-val').textContent) };
  };

  it.each(CASES)('%s', async (_, act) => {
    if (act === 'secAxis') {
      if (app.explodeOpen) app.toggleExplode(false);
      app.setSectionAxis('x');
      await settle();
      const y = radio('.section-bar', 'Y');
      const before = snap();
      y.click();
      await settle();
      const label = plain(q('.section-lbl').textContent);
      const labelledby = q('#section-pos').getAttribute('aria-labelledby') ?? '';
      expect({
        label,
        radio: { name: plain(y.textContent), checked: y.getAttribute('aria-checked') },
        valuetext: q('.section-slider').getAttribute('aria-valuetext'),
        name: labelledby
          .split(' ')
          .map((id) => (id === 'section-pos' ? q('#section-pos').getAttribute('aria-label') : plain(document.getElementById(id)?.textContent)))
          .join(' '),
        live: heard(before, label),
      }).toEqual({ label: 'Y =', radio: { name: 'Y', checked: 'true' }, valuetext: expect.stringMatching(/^Y = /), name: 'Y = 단면 위치(숫자)', live: [] });
      return;
    }
    await openExplode();
    if (act === 'distOpen' || act === 'distBad') {
      const before = snap();
      expect(tool().enterDistance(), '거리 칸 열기').toBe(true);
      await settle();
      const input = q<HTMLInputElement>('.explode-num');
      const key = plain(q('.explode-distance-key').textContent);
      if (act === 'distOpen') {
        expect({ shown: !q('.explode-distance').hidden, focused: document.activeElement === input, key, name: input.getAttribute('aria-label') ?? '' }).toEqual({
          shown: true,
          focused: true,
          key: '옮길 거리',
          name: expect.stringMatching(/^옮길 거리/),
        });
        expect(heard(before, key), '알림 영역(초점 칸 이름이 읽힘 — 알림은 없어도 됨)').toEqual([]);
        return;
      }
      const typed = snap();
      input.value = 'abc';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
      await settle();
      const msg = plain(q('.explode-error').textContent);
      expect(msg, '오류 글').not.toBe('');
      expect({
        heard: heard(typed, msg).length,
        invalid: input.getAttribute('aria-invalid'),
        described: plain(document.getElementById(input.getAttribute('aria-describedby') ?? '')?.textContent),
      }).toEqual({ heard: 1, invalid: 'true', described: msg });
      return;
    }
    // 단계 글(463차 판단 — 셈 밖): README 문장 그대로인지
    let before = snap();
    if (act === 'expSlider') {
      const slider = q<HTMLInputElement>('.explode-slider');
      slider.focus();
      before = snap();
      slider.value = '80';
      slider.dispatchEvent(new Event('input', { bubbles: true }));
    } else if (act === 'expMode') {
      radio('.explode-modes', '한꺼번에').click();
      await settle();
      expect(q('.explode-stage').hidden, '한꺼번에는 단계 글 없음').toBe(true);
      before = snap();
      radio('.explode-modes', '단계별').click();
    } else radio('.explode-axes', 'X').click();
    await settle();
    const f = stageFacts(before);
    expect({ ...f, stage: /^단계 \d+\/\d+$/.test(f.stage) ? '단계 a/b' : f.stage }).toEqual({
      stage: '단계 a/b',
      hidden: false,
      heard: [],
      valuetext: f.value,
      value: act === 'expSlider' ? '80%' : expect.stringMatching(/^\d+%$/),
    });
  });
});
