// @vitest-environment jsdom
/**
 * 494차(README 결정 거리 — 다른 앱과 판단 맞춤, 리드 결정 12-11):
 * ① 새 창 예고(WCAG 3.2.5 AAA — 316·324차가 「새 창」 원문이 사전에 없어 사용자 결정 거리로 둔 것): 기법 G201 보기 1(NC 497·SKP 483과 같은 꼴) — 새 창으로
 *    가는 링크(제목 막대 둘)만 접근 이름 끝에 「(새 창)」. 보이는 글이 이름 앞머리(2.5.3), 새 창이 아닌 링크엔 붙지 않음, 다섯 언어 번역(사전 넷 — 통째 원문:
 *    번역층(src/app/i18n.ts)은 aria-label을 통째 열쇠로 옮기고, 틀(`{0}`)이 잡은 값은 앱 글 칸 밖이면 그대로 끼워 「{0} (새 창)」 틀 하나로는 이름 앞이 한국어로 남는다).
 * ② 3D 보기 contextmenu(W3C Pointer Events Level 4 §3.3.12 「click, auxclick, and contextmenu」: contextmenu는 PointerEvent이고 가리키는 장치가 낸 것은
 *    pointerId·pointerType이 그 누름의 것, 가리키는 장치가 아닌 것(글쇠)은 pointerId -1·pointerType ''; MDN contextmenu — 사용자가 문맥 메뉴를 열려 할 때):
 *    오른쪽 누름 없이 온 마우스·펜 contextmenu(맥 Ctrl+누르기 — 누를 때, Windows 펜 누르고 있기)도 누른 자리 메뉴(전에는 1초 안이면 버리고 넘으면 글쇠로 읽어 가운데).
 *    글쇠('')·pointerType 없는 MouseEvent(MDN — Firefox·Safari)·오른쪽 누름·끌어 옮김은 옛 길 그대로(53·264차).
 * ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저. 13번: 기다림은 마감 안 DOM 조용함뿐. 18·19번: 파일 끝에 전역·가짜를 되돌리고
 * 앱 시계는 setupFiles(tests/file-end-timers.ts)가 비운다. 가짜 시계 0 — 사건 시각은 timeStamp를 정해 벌린다(clockjump264 꼴).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { registerCatalog, translate } from '../../site/i18n-core.mjs';
import { touchPointerEvent } from '../../src/app/aim';
import { StepApp } from '../../src/app/app';
import { closeDialog } from '../../src/app/dialog';
import { parseStepFile } from '../../src/app/job';
import { closeMenu } from '../../src/app/menu';
import { packSceneNormals } from '../../src/app/normals';
import type { ParseOptions } from '../../src/app/protocol';
import { fake2d, fakeGL } from './fakeview';

const ROOT = join(__dirname, '../..');

/** ① 새 창 링크: 보이는 글 → [접근 이름, 가는 곳 앞부분] */
const NEW_WINDOW: [visible: string, name: string, href: string][] = [
  ['OpenCAD 도구', 'OpenCAD 도구 (새 창)', 'https://gyutae-kim.github.io/opencad'],
  ['GitHub', 'GitHub 소스 코드 (새 창)', 'https://github.com/GyuTae-Kim/opencad-step'],
];
/** 언어마다 새 창 예고 꼴(두 링크가 같은 꼴 — 3.2.4)·보이는 글 번역 열쇠 */
const CUE: [lang: string, cue: string][] = [
  ['en', ' (new window)'],
  ['de', ' (neues Fenster)'],
  ['ja', '（新しいウィンドウ）'],
  ['zh-CN', '（新窗口）'],
];
const CATALOG_ROWS = CUE.flatMap(([lang, cue]) => NEW_WINDOW.map(([visible, name]) => [lang, cue, visible, name] as const));

/** ② 3D 보기 contextmenu 꼴: 이름 → [누름(종류·단추·자리) 또는 없음, contextmenu(종류 — null이면 pointerType 없는 MouseEvent·pointerId·자리), 누른 뒤 ms, 바라는 셈] */
type Press = { kind: string; button: number; x: number; y: number } | null;
type Menu = { kind: string | null; id: number; x: number; y: number };
const CTX: [name: string, press: Press, menu: Menu, after: number, want: string[]][] = [
  // 고침(494차)
  ['맥 Ctrl+누르기 — 왼쪽 누름 + 마우스 contextmenu(누를 때)', { kind: 'mouse', button: 0, x: 300, y: 200 }, { kind: 'mouse', id: 1, x: 300, y: 200 }, 5, ['자리 300,200']],
  ['Windows 펜 누르고 있기 — 펜 끝 누름 + 펜 contextmenu(1초 안)', { kind: 'pen', button: 0, x: 250, y: 150 }, { kind: 'pen', id: 2, x: 250, y: 150 }, 800, ['자리 250,150']],
  ['Windows 펜 누르고 있기 — 1초 넘게(캔버스 초점)', { kind: 'pen', button: 0, x: 260, y: 160 }, { kind: 'pen', id: 2, x: 260, y: 160 }, 1500, ['자리 260,160']],
  // 대조(그대로)
  ['오른쪽 누름 — 누른 자리', { kind: 'mouse', button: 2, x: 320, y: 210 }, { kind: 'mouse', id: 1, x: 320, y: 210 }, 90, ['자리 320,210']],
  ['오른쪽으로 끌어 옮긴 뒤 — 열지 않음', { kind: 'mouse', button: 2, x: 300, y: 200 }, { kind: 'mouse', id: 1, x: 380, y: 200 }, 1500, []],
  ['메뉴 키(pointerType ""·pointerId -1) — 누른 지 1초 넘게, 캔버스 초점: 가운데', { kind: 'mouse', button: 0, x: 300, y: 200 }, { kind: '', id: -1, x: 0, y: 0 }, 3000, ['가운데']],
  ['메뉴 키 — 누른 지 1초 안: 열지 않음(264차)', { kind: 'mouse', button: 0, x: 300, y: 200 }, { kind: '', id: -1, x: 0, y: 0 }, 300, []],
  ['pointerType 없는 MouseEvent(Firefox·Safari) — 왼쪽 누름 뒤 1초 안: 열지 않음', { kind: 'mouse', button: 0, x: 300, y: 200 }, { kind: null, id: 0, x: 300, y: 200 }, 5, []],
  ['pointerType 없는 MouseEvent — 누른 지 1초 넘게, 캔버스 초점: 가운데(글쇠로 읽음)', { kind: 'mouse', button: 0, x: 300, y: 200 }, { kind: null, id: 0, x: 300, y: 200 }, 3000, ['가운데']],
];

/** 해석 워커 대신(같은 해석 함수 — linkpurpose324 꼴) */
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
/** 그림 두 번 뒤 DOM이 40 ms 잇달아 조용할 때까지(마감 15 s — ci-guard 13번, linkpurpose324와 같음) */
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
const norm = (s: string | null | undefined): string => (s ?? '').replace(/\s+/g, ' ').trim();
/** 보이는 글(그림·aria-hidden 칸 뺌) */
function textOf(el: Element): string {
  let s = '';
  for (const n of el.childNodes) {
    if (n.nodeType === 3) s += n.textContent;
    else if (n instanceof Element && !n.matches('svg, [aria-hidden="true"]')) s += textOf(n);
  }
  return s;
}
/** 접근 이름(aria-labelledby → aria-label → 글 → title) */
function nameOf(el: Element): string {
  const by = el.getAttribute('aria-labelledby');
  if (by?.trim()) return norm(by.split(/\s+/).map((id) => document.getElementById(id)?.textContent ?? '').join(' '));
  return norm(el.getAttribute('aria-label')) || norm(textOf(el)) || norm(el.getAttribute('title'));
}
/** 사건의 timeStamp를 정한다(jsdom은 만든 때 시각 — 누름 사이를 벌린다; clockjump264 꼴) */
const at = <E extends Event>(e: E, t: number): E => (Object.defineProperty(e, 'timeStamp', { value: t }), e);

describe('494차 실제 앱: 새 창 링크 이름 끝 「(새 창)」(G201)·3D 보기 contextmenu 장치 꼴(Pointer Events 4 §3.3.12)', () => {
  let root: HTMLElement;
  let app: StepApp;
  const saved = { worker: g.Worker, getContext: HTMLCanvasElement.prototype.getContext, rect: Element.prototype.getBoundingClientRect, ro: g.ResizeObserver, mm: g.matchMedia };
  const links: [name: string, visible: string, href: string, blank: boolean][] = [];

  beforeAll(async () => {
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(linkpurpose324와 같은 목록)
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
    g.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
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
    await app.start();
    await settle();
    for (const a of document.querySelectorAll<HTMLAnchorElement>('a[href]'))
      if (!a.closest('.language-control')) links.push([nameOf(a), norm(textOf(a)), a.getAttribute('href') ?? '', a.getAttribute('target') === '_blank']);
    if (!(await app.openSample())) throw new Error('예제가 열리지 않음');
    await settle();
  });

  afterAll(() => {
    closeMenu();
    closeDialog();
    root?.remove();
    document.body.replaceChildren();
    history.replaceState(null, '', '/');
    (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = saved.getContext;
    Element.prototype.getBoundingClientRect = saved.rect;
    g.ResizeObserver = saved.ro;
    g.matchMedia = saved.mm;
    g.Worker = saved.worker;
  });

  it.each(NEW_WINDOW)('① 새 창 링크 「%s」: 접근 이름 %s — 보이는 글이 앞머리(2.5.3)·끝 「(새 창)」·가는 곳', (visible, name, href) => {
    const row = links.find(([, v]) => v === visible);
    expect([row?.[0], row?.[0].startsWith(visible), row?.[0].endsWith('(새 창)'), row?.[2].startsWith(href), row?.[3]]).toEqual([name, true, true, true, true]);
  });

  it('① 새 창이 아닌 링크엔 「새 창」이 없고, 같은 이름·다른 곳 0', () => {
    const plain = links.filter(([n, , , blank]) => !blank && n.includes('새 창')).map(([n]) => n);
    const names = new Map<string, Set<string>>();
    for (const [n, , h] of links) names.set(n, (names.get(n) ?? new Set()).add(h));
    expect([plain, [...names.values()].filter((s) => s.size > 1).length, links.filter(([, , , b]) => b).length]).toEqual([[], 0, NEW_WINDOW.length]);
  });

  it.each(CTX)('② 3D 보기 contextmenu: %s', (_name, press, menu, after, want) => {
    const v = app.viewer!;
    const own = app as unknown as G;
    const got: string[] = [];
    own.openContextMenu = (): void => void got.push('가운데');
    own.contextMenuAt = (x: number, y: number): boolean => (got.push(`자리 ${x},${y}`), true);
    // 앞 꼴의 누름과 1분씩 벌린다(264차 1초 판정이 앞 꼴 누름에 걸리지 않게)
    const T = 1e9 + CTX.findIndex(([n]) => n === _name) * 60_000;
    try {
      v.canvas.focus();
      if (press) {
        const down = touchPointerEvent('pointerdown', 5, press.x, press.y, press.kind);
        Object.defineProperty(down, 'button', { value: press.button });
        v.canvas.dispatchEvent(at(down, T));
      }
      const ev =
        menu.kind === null
          ? new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: menu.x, clientY: menu.y, button: 2 })
          : touchPointerEvent('contextmenu', menu.id, menu.x, menu.y, menu.kind);
      if (menu.kind !== null) Object.defineProperty(ev, 'button', { value: press?.button === 2 ? 2 : 0 });
      const shown = v.canvas.dispatchEvent(at(ev, T + after));
      if (press) {
        const up = touchPointerEvent('pointerup', 5, menu.x || press.x, menu.y || press.y, press.kind);
        Object.defineProperty(up, 'button', { value: press.button });
        v.canvas.dispatchEvent(at(up, T + after + 10));
      }
      // 브라우저 메뉴는 늘 막는다(앱 메뉴를 열든 열지 않든 — 264차 그대로)
      expect([got, shown]).toEqual([want, false]);
    } finally {
      Reflect.deleteProperty(own, 'openContextMenu');
      Reflect.deleteProperty(own, 'contextMenuAt');
    }
  });
});

describe('494차 사전: 새 창 링크 이름의 다섯 언어 — 번역 있음·한글 없음·보이는 글 번역이 앞머리·두 링크 같은 예고 꼴', () => {
  beforeAll(() => {
    for (const [lang] of CUE) registerCatalog(lang, JSON.parse(readFileSync(join(ROOT, 'site/locales', `${lang}.json`), 'utf8')) as Record<string, string>);
  });

  it.each(CATALOG_ROWS)('%s: 「%s」 꼴 — 보이는 글 「%s」·이름 「%s」', (lang, cue, visible, name) => {
    const shown = translate(visible, lang);
    const out = translate(name, lang);
    expect([/[가-힣]/.test(out), out.startsWith(shown), out.endsWith(cue), out.slice(0, -cue.length) === translate(name.replace(' (새 창)', ''), lang)]).toEqual([false, true, true, true]);
  });
});
