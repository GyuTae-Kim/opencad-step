// @vitest-environment jsdom
/**
 * 323차(WCAG 1.1.1 글 아닌 내용 — 재발 막기, NC 312·SKP 326차와 같은 주제): 화면 낭독기 사용자는 그림을 볼 수 없다. 뜻 있는 그림에 글이 없으면 무엇인지 모르고,
 * 꾸밈 그림(단추 안 아이콘)이 숨지 않으면 「그림, 그림…」을 들으며 헤맨다.
 * - (가) 꾸밈: 이름 있는 단추·링크·메뉴 항목·탭·나무 줄 안 그림(svg·img·canvas·[role=img])은 숨김(스스로나 조상 aria-hidden="true", img는 alt="").
 * - (나)(라) 그 밖 그림은 숨김 또는 이름(aria-labelledby·aria-label·alt·title) — 실제 앱 상태 여럿(첫 화면·문서 연 화면·나무·제품·정보·레이어·PMI 탭·
 *   나무 거르기·고른 부품 카드·작업 메뉴·앱 설정 메뉴·알림·키 도움말·그림 저장 대화 상자).
 * - (다) 3D 보기: 앱 영역 이름 「3D 보기」·코어 캔버스 이름(코어 몫 — 덧그림 캔버스는 KNOWN 코어 몫, 181차 남은 일과 같음).
 * - (마) styles.css의 생성 글(content) 규칙 표(CONTENT — 새 규칙은 판정을 표에), 배경 그림 0. 뜻 있는 것(나무 거르기 점)은 같은 뜻의 글이 줄 이름에.
 * - (바) 새 원문의 번역이 사전 넷에.
 * 323차에 고친 것: 모델 트리 이름 거르기에서 맞은 줄의 강조색 점(styles.css ::before — 빈 생성 글)이 맞은 줄과 맥락으로 펼친 조상 줄을 가르는데 화면 읽기에는
 *   그 구분이 없었다(181차 남은 일) → 맞은 줄 이름 끝에 숨긴 칸 「거르기에 맞음」(aria-labelledby — 보이는 글이 이름 앞 그대로, 점·화면 그대로).
 * 셈 밖: 코어 안(캔버스 그리기·뷰 큐브 그림·덧그림 — 앱이 주는 이름만 앱 몫), site-kit 안(.language-control).
 * ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저. 13번: 기다림은 vi.waitFor(조건·상한)·마감 안 DOM 조용함뿐. 18·19번: 파일 끝에 전역·가짜를 되돌리고
 * 앱 시계는 setupFiles(tests/file-end-timers.ts)가 비운다. 12·17번: styles.css·사전 넷을 소스 글로 읽는다.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Viewer3d } from 'opencad-viewer3d';
import { StepApp } from '../../src/app/app';
import { closeDialog, openDialog } from '../../src/app/dialog';
import { imageDialogBody } from '../../src/app/imagedlg';
import { parseStepFile } from '../../src/app/job';
import { closeMenu } from '../../src/app/menu';
import { packSceneNormals } from '../../src/app/normals';
import type { PanelTab } from '../../src/app/doc';
import type { ParseOptions } from '../../src/app/protocol';
import { fake2d, fakeGL } from './fakeview';

const ROOT = join(__dirname, '../..');
const LANGS = ['en', 'ja', 'zh-CN', 'de'] as const;
/** 323차 새 원문: 나무 거르기에 맞은 줄 이름 끝(점과 같은 뜻) */
const MATCH = '거르기에 맞음';

/** 해석 워커 대신(같은 해석 함수 — consistent321 꼴) */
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
/** 그림 두 번 뒤 DOM이 40 ms 잇달아 조용할 때까지(마감 15 s — ci-guard 13번, consistent321과 같음) */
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
const until = (what: string, ok: () => boolean): Promise<void> =>
  vi.waitFor(
    () => {
      if (!ok()) throw new Error(what);
    },
    { timeout: 10_000, interval: 5 },
  );

/** 방향 가둠(FSI·LRI·RLI·PDI — 파일 글)을 빼고 빈칸을 하나로 */
const ISO = new RegExp(`[${String.fromCharCode(0x2066)}-${String.fromCharCode(0x2069)}]`, 'g');
const norm = (s: string | null | undefined): string => (s ?? '').replace(ISO, '').replace(/\s+/g, ' ').trim();

// ───────────────────────── 셈 도우미 ─────────────────────────

const PIC = 'svg, img, canvas, [role="img"]';
/** 이름이 그림 밖(제 이름·글)에서 오는 누를 칸 */
const CTL = 'button, a[href], [role="button"], [role="link"], [role^="menuitem"], [role="tab"], [role="treeitem"], [role="option"], [role="checkbox"], [role="switch"]';
/** KNOWN: 코어 몫(181차 남은 일 — 앱은 코어 안 칸을 고치지 않는다) */
const KNOWN: [sel: string, why: string][] = [['canvas.v3d-overlay', '코어 덧그림 캔버스(거리 글상자·스냅 표식·안내선) — 같은 글이 측정 띠·상태 막대·PMI 탭에, 감추기는 코어 몫']];

/** 보이는 글(그림·aria-hidden 칸 뺌) */
function textOf(el: Element): string {
  let s = '';
  for (const n of el.childNodes) {
    if (n.nodeType === 3) s += n.textContent;
    else if (n instanceof Element && !n.matches('svg, [aria-hidden="true"]')) s += textOf(n);
  }
  return s;
}
const byIds = (ids: string): string => norm(ids.split(/\s+/).map((id) => document.getElementById(id)?.textContent ?? '').join(' '));
/** 누를 칸 이름(aria-labelledby → aria-label → 글 → title) */
function ctlName(el: Element): string {
  const by = el.getAttribute('aria-labelledby');
  if (by?.trim()) return byIds(by);
  const label = el.getAttribute('aria-label');
  if (label?.trim()) return norm(label);
  return norm(textOf(el)) || norm(el.getAttribute('title'));
}
/** 그림 이름(aria-labelledby → aria-label → img alt → title → svg 제목) */
function picName(el: Element): string {
  const by = el.getAttribute('aria-labelledby');
  if (by?.trim()) return byIds(by);
  return norm(el.getAttribute('aria-label') || (el.localName === 'img' ? el.getAttribute('alt') : '') || el.getAttribute('title') || el.querySelector(':scope > title')?.textContent);
}
/** 숨김: 스스로나 조상 aria-hidden="true", 꾸밈 img(alt=""), 역할 없음 */
const hidden = (el: Element): boolean => !!el.closest('[aria-hidden="true"]') || (el.localName === 'img' && el.getAttribute('alt') === '') || /^(presentation|none)$/.test(el.getAttribute('role') ?? '');
const desc = (el: Element | null): string => (el ? `${el.localName}${el.id ? `#${el.id}` : ''}${[...el.classList].map((c) => `.${c}`).join('')}` : '-');

interface Seen {
  els: Set<Element>;
  kinds: Record<string, number>;
  inCtl: number;
  known: Set<string>;
  states: string[];
}

/** 한 화면 상태의 그림을 모두 본다(숨은 칸도 — 보일 때 같은 마디라서) */
function audit(where: string, scope: ParentNode, bad: Set<string>, seen: Seen): void {
  let n = 0;
  for (const el of scope.querySelectorAll(PIC)) {
    if (el.parentElement?.closest('svg')) continue;
    if (el.closest('.language-control')) continue;
    n++;
    const known = KNOWN.find(([s]) => el.matches(s));
    if (known) {
      seen.known.add(known[0]);
      continue;
    }
    if (!seen.els.has(el)) {
      seen.els.add(el);
      const kind = el.getAttribute('role') === 'img' ? 'role=img' : el.localName;
      seen.kinds[kind] = (seen.kinds[kind] ?? 0) + 1;
    }
    const ctl = el.parentElement?.closest(CTL);
    if (ctl) {
      seen.inCtl++;
      // 칸 이름은 지금 드러난 칸만(숨은 띠의 ✕는 띠를 보이기 전에 모드마다 이름 — 고른 부품 카드 상태에서 셈, 숨긴 나무 펼침 단추는 aria-hidden)
      const name = ctl.closest('[hidden], [aria-hidden="true"], [inert]') ? '(숨은 칸)' : ctlName(ctl);
      if (!name) bad.add(`${where}: ${desc(el)} — 칸 ${desc(ctl)}에 이름이 없음(그림만)`);
      else if (!hidden(el)) bad.add(`(가) ${where}: ${desc(el)} — 이름 있는 칸 ${desc(ctl)} 「${name}」 안 그림이 숨지 않음`);
    } else if (!hidden(el) && !picName(el)) bad.add(`(나) ${where}: ${desc(el)} in ${desc(el.parentElement)} — 숨김도 이름도 없음`);
  }
  seen.states.push(`${where} ${n}`);
}

// ───────────────────────── 실제 앱 ─────────────────────────

describe('323차 실제 앱: 그림마다 숨김 또는 이름(가)(나)(라), 3D 보기 이름(다), 나무 거르기 점의 글(마)', () => {
  let root: HTMLElement;
  let app: StepApp;
  const saved = { worker: g.Worker, getContext: HTMLCanvasElement.prototype.getContext, rect: Element.prototype.getBoundingClientRect, ro: g.ResizeObserver, mm: g.matchMedia };
  const bad = new Set<string>();
  const seen: Seen = { els: new Set(), kinds: {}, inCtl: 0, known: new Set(), states: [] };
  /** 나무 거르기 줄: [맞음, 이름, 숨긴 표시 칸] */
  let filtered: [match: boolean, name: string, marker: string][] = [];
  const panel = (): { setTab(t: PanelTab): void } => (app as unknown as { panel: { setTab(t: PanelTab): void } }).panel;

  beforeAll(async () => {
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(consistent321과 같은 목록)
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
    // ① 첫 화면(제목 막대 앱 아이콘·도구 막대·시작 화면·숨은 띠들)
    audit('첫 화면', document, bad, seen);
    // ② 문서 연 화면 — 패널 탭 다섯(예제: 레이어 하나·PMI 표현·의미·저장된 보기)
    if (!(await app.openSample())) throw new Error('예제가 열리지 않음');
    await settle();
    app.selectKey('0');
    await settle();
    for (const tab of ['tree', 'props', 'info', 'layers', 'pmi'] as PanelTab[]) {
      panel().setTab(tab);
      await settle();
      audit(`문서 · ${tab} 탭`, document, bad, seen);
    }
    // ③ 나무 이름 거르기(맞은 줄과 맥락 조상 줄)
    panel().setTab('tree');
    await settle();
    const input = root.querySelector<HTMLInputElement>('.tree-filter')!;
    input.value = '고리';
    input.dispatchEvent(new Event('input'));
    await until('거른 나무', () => !!root.querySelector('.tree-row.match'));
    await settle();
    audit('나무 거르기', document, bad, seen);
    filtered = [...root.querySelectorAll<HTMLElement>('.tree-row')].map((r) => {
      const by = r.getAttribute('aria-labelledby') ?? '';
      const marker = by
        .split(/\s+/)
        .map((id) => document.getElementById(id))
        .filter((e): e is HTMLElement => !!e && e.hidden === true)
        .map((e) => norm(e.textContent))
        .join(' ');
      return [r.classList.contains('match'), byIds(by), marker];
    });
    input.value = '';
    input.dispatchEvent(new Event('input'));
    await until('거르기 풂', () => !root.querySelector('.tree-row.match'));
    // ④ 작업 메뉴(✓·● 칸)·앱 설정 메뉴
    app.openContextMenu(10, 10);
    audit('작업 메뉴', document, bad, seen);
    closeMenu();
    root.querySelector<HTMLButtonElement>('.title-actions button[aria-haspopup="menu"]')!.click();
    audit('앱 설정 메뉴', document, bad, seen);
    closeMenu();
    // ⑤ 패널 닫힘·고른 것 있음 → 고른 부품 카드(아이콘 단추)
    app.togglePanel(false);
    await settle();
    audit('고른 부품 카드', document, bad, seen);
    app.togglePanel(true);
    // ⑥ 알림(안내 아이콘·✕ — 사전 안 원문)·키 도움말·그림 저장(미리보기 그림 없음)
    app.toast('열기를 취소했습니다.', 'warn');
    app.showKeyHelp();
    await settle();
    audit('알림 · 키 도움말', document, bad, seen);
    closeDialog();
    const snap = { snapshotSize: ({ scale = 1 }: { scale?: number } = {}) => ({ width: 800 * scale, height: 600 * scale, scale }) } as unknown as Pick<Viewer3d, 'snapshotSize'>;
    openDialog('그림 저장', imageDialogBody(snap, { scale: 1, transparent: false, overlays: true }, () => {}));
    audit('그림 저장', document, bad, seen);
    closeDialog();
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

  it('(가)(나)(라) 이름 있는 칸 안 그림은 숨고, 그 밖 그림은 숨거나 이름이 있다(상태 열넷 — 코어 덧그림 캔버스만 KNOWN)', () => {
    const kinds = seen.kinds;
    expect(
      [[...bad], (kinds.svg ?? 0) >= 40, (kinds.img ?? 0) >= 1, (kinds.canvas ?? 0) >= 2, seen.inCtl >= 100, [...seen.known]],
      `${[...bad].join('\n')}\n— 본 그림 — ${JSON.stringify(kinds)} · 칸 안 ${seen.inCtl}\n${seen.states.join('\n')}`,
    ).toEqual([[], true, true, true, true, KNOWN.map(([s]) => s)]);
  });

  it('(다) 3D 보기: 앱 영역 이름 「3D 보기」, 코어 캔버스 이름 「3D 보기」·뷰 큐브 말풍선 이름(코어 몫 — 앱은 이름만 본다)', () => {
    const view = root.querySelector('section.view')!;
    const gl = root.querySelector('canvas.v3d-gl');
    const cube = root.querySelector('canvas.v3d-cube');
    expect([view.getAttribute('aria-label'), gl?.getAttribute('aria-label'), !!cube && !!picName(cube), !!gl && view.contains(gl)]).toEqual(['3D 보기', '3D 보기', true, true]);
  });

  it('(마) 나무 거르기에 맞은 줄은 이름 끝에 「거르기에 맞음」(숨긴 칸 — 보이는 이름이 앞), 맥락으로 펼친 조상 줄은 없음', () => {
    const bad: string[] = [];
    const match = filtered.filter(([m]) => m);
    if (!match.length || match.length === filtered.length) bad.push(`맞은 줄 ${match.length} / 줄 ${filtered.length}(맞은 줄과 조상 줄이 함께여야 셈이 선다)`);
    for (const [m, name, marker] of filtered) {
      if (m && (!name.endsWith(` ${MATCH}`) || marker !== MATCH)) bad.push(`맞은 줄 「${name}」 — 이름 끝 「${MATCH}」(숨긴 칸) 없음`);
      if (!m && (name.includes(MATCH) || marker)) bad.push(`조상 줄 「${name}」에 맞음 글`);
    }
    expect(bad, `${bad.join('\n')}\n— 줄 — ${filtered.map(([m, n]) => `${m ? '●' : '○'} ${n}`).join(' / ')}`).toEqual([]);
  });
});

// ───────────────────────── 스타일시트·사전 ─────────────────────────

/** styles.css 생성 글(content) 규칙의 선택자마다 판정: 꾸밈(읽혀도 뜻 없음·빈 글) · 뜻(같은 뜻 글이 어디에) · site-kit */
const CONTENT: Record<string, [kind: '꾸밈' | '뜻' | 'site-kit', why: string]> = {
  '.doc-name:not(:empty)::before': ['꾸밈', '「— 」 이음표 — 제목 막대 앱 이름과 문서 이름 사이(뒤 글이 문서 이름)'],
  '.toolbar .btn.has-menu::after': ['꾸밈', '아래 삼각(빈 글) — 메뉴가 있음은 aria-haspopup="menu"'],
  '.panel-resizer::after': ['꾸밈', '손잡이 막대(빈 글) — 손잡이는 role=separator와 이름'],
  '.tree-row.match .tree-name::before': ['뜻', `맞은 줄 점(빈 글) — 줄 이름 끝 숨긴 칸 「${MATCH}」(323차)`],
  '.tree-row.match .tree-name-gen::before': ['뜻', `맞은 줄 점(빈 글) — 줄 이름 끝 숨긴 칸 「${MATCH}」(323차)`],
  '.status-doc > span + span::before': ['꾸밈', '「·」 상태 칸 사이 가운뎃점'],
  '.language-list button[aria-checked="true"]::after': ['site-kit', '언어 목록 고른 항목 ✓ — 이름은 보이는 언어 이름(181차)·고름은 aria-checked'],
};

describe('323차 스타일시트·사전: 생성 글 규칙 표(마)·새 원문 번역(바)', () => {
  const css = readFileSync(join(ROOT, 'src/app/styles.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

  it('(마) content 규칙 = 표(새 규칙은 꾸밈·뜻을 판정해 표에), 배경 그림·가리개 그림 0', () => {
    const got = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
      .filter((m) => /(?:^|[\s;{])content:/.test(m[2]!))
      .flatMap((m) => m[1]!.split(','))
      .map((s) => s.trim())
      .sort();
    expect([got, (css.match(/background-image|url\(|mask(?:-image)?:/g) ?? []).length]).toEqual([Object.keys(CONTENT).sort(), 0]);
  });

  it('(바) 새 원문 「거르기에 맞음」이 사전 넷에 한글 없이', () => {
    const out = LANGS.map((l) => {
      const cat = JSON.parse(readFileSync(join(ROOT, 'site/locales', `${l}.json`), 'utf8')) as Record<string, string>;
      return [l, typeof cat[MATCH] === 'string' && !/[가-힣]/.test(cat[MATCH]!)];
    });
    expect(out).toEqual(LANGS.map((l) => [l, true]));
  });
});
