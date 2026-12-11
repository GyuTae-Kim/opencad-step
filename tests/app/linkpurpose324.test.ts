// @vitest-environment jsdom
/**
 * 324차(WCAG 2.4.4 링크 목적(맥락 안)·3.2.4 일관된 식별·3.2.5 요청에 따른 바뀜 — 재발 막기, NC 313·SKP 327차와 같은 주제): 화면 낭독기 사용자는 링크 목록으로
 * 쪽을 훑는다. 「여기」·「자세히」처럼 글만으로 어디로 가는지 모르는 링크는 쓸모가 없고, 말없이 새 창·바깥 사이트로 가면 길을 잃는다.
 * - (가) 실제 앱 상태(첫 화면·문서 연 화면 — 나무·정보·레이어·PMI 탭·키 도움말)의 a[href]마다 접근 이름이 비지 않고 목적 없는 낱말만이 아니며 표(LINKS)에 있다
 *   (새 링크는 가는 곳·새 창을 판정해 표에). 보이는 글이 이름 안에(2.5.3 — labelname241과 같은 규칙).
 * - (나) 같은 이름 · 다른 곳 0(상태를 가로질러), (다) target=_blank면 rel에 noopener(빠짐은 보안), 새 창 예고는 3.2.5(AAA) — 494차 풀림(G201: 접근 이름 끝
 *   「(새 창)」 — newwindow494) — 표 NEW_WINDOW에 적어 둔 링크만 새 창, (라) 링크처럼 쓰는 단추·단추처럼 쓰는 링크: href="#"·javascript:·role=link·href 없는 a 0,
 *   건너뛰기(320차)·링크 꼴 단추(.link-btn — 쪽 안 강조)는 button.
 * - 소스 글: src/app의 `h('a'` 자리 표·`target: '_blank'`마다 `rel: 'noopener'`·role link 0·window.open은 표(BUTTON_OPENS — 알림 동작 단추, IFC 뷰어 단추 PR #502)뿐,
 *   index.html 정적 소개 링크(같은 창·목적 글·같은 글 같은 곳).
 * - (마) 다섯 언어: 링크 이름·말풍선·정적 링크 글의 번역이 사전 넷에 한글 없이, 목적 없는 낱말이 아니고, 보이는 글(GitHub)이 옮긴 이름 앞에.
 * 324차 판정: 어긴 것 0(고침 없음 — 시험만). 셈 밖: site-kit 안(.language-control·방문 통계 상자), 모형 안 글, 내려받기 임시 링크(app.ts — 붙였다 곧 click·remove).
 * ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저. 13번: 기다림은 마감 안 DOM 조용함뿐. 18·19번: 파일 끝에 전역·가짜를 되돌리고
 * 앱 시계는 setupFiles(tests/file-end-timers.ts)가 비운다. 12·17번: src/app·index.html·사전 넷을 소스 글로 읽는다.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { StepApp } from '../../src/app/app';
import { closeDialog } from '../../src/app/dialog';
import { parseStepFile } from '../../src/app/job';
import { packSceneNormals } from '../../src/app/normals';
import type { PanelTab } from '../../src/app/doc';
import { ifcViewerUrl, type ParseOptions } from '../../src/app/protocol';
import { fake2d, fakeGL } from './fakeview';

const ROOT = join(__dirname, '../..');
const LANGS = ['en', 'ja', 'zh-CN', 'de'] as const;

/** 앱 안 링크 표: 접근 이름 → [가는 곳(앞부분 — 언어 쪽 주소로 바뀔 수 있음), 새 창, 말풍선, 판정] */
const LINKS: Record<string, [href: string, newWindow: boolean, title: string, why: string]> = {
  'OpenCAD 도구 (새 창)': ['https://gyutae-kim.github.io/opencad', true, 'OpenCAD 도구 모음', '제목 막대 — 보이는 글이 가는 곳(도구 모음 쪽)'],
  'GitHub 소스 코드 (새 창)': ['https://github.com/GyuTae-Kim/opencad-step', true, 'GitHub 소스 코드', '제목 막대 — 이 앱 소스 저장소(보이는 글 「GitHub」가 이름 앞)'],
};
/** (다) 새 창으로 가는 링크 — 494차 풀림(3.2.5 AAA · 기법 G201 보기 1 — NC 497·SKP 483과 같은 꼴): 접근 이름 끝에 「(새 창)」(통째 원문 둘 — newwindow494) */
const NEW_WINDOW = ['OpenCAD 도구 (새 창)', 'GitHub 소스 코드 (새 창)'];
/**
 * 링크가 아닌 단추가 새 탭으로 여는 바깥 앱(window.open — 새 탭+noopener): 단추 이름 → [가는 곳(앞부분 — 화면 언어 쪽 주소로 바뀔 수 있음), 판정].
 * IFC 뷰어 단추(PR #502): 알림의 동작은 단추 하나 꼴(toast action — 「다시 시도」·「새로 고침」과 같은 자리)이라 a가 아니다. 단추 이름이 동작과 가는 곳(IFC 뷰어)을,
 * 알림 글이 「OpenCAD IFC 뷰어로 여십시오」를 말하고, 새 탭+noopener(쪽을 떠나지 않음 — standalone309 OPENS), 새 창 예고 없음은 (다)와 같은 3.2.5(AAA) 판단 거리
 */
const BUTTON_OPENS: Record<string, [href: string, why: string]> = {
  'IFC 뷰어 열기': ['https://gyutae-kim.github.io/opencad-ifc/', 'IFC 안내 오류 알림의 동작 단추(app.ts load catch) — 화면 언어 쪽(protocol.ts ifcViewerUrl)'],
  // 파일 주소로 열기(openurl): 다른 사이트에서 받지 못한 오류 알림의 동작 단추 — 가는 곳은 받은 링크에 적힌 파일 주소(그 사이트에서 내려받아 직접 연다)
  '원래 주소 열기': ['(받은 링크의 파일 주소)', '다른 사이트 받기 실패 알림의 동작 단추(app.ts load catch — SiteFetchFailed page)'],
};
/** 글만으로 가는 곳을 모르는 낱말(다섯 언어) */
const VAGUE = /^(?:여기|이곳|이리|자세히(?: 보기)?|더 ?보기|링크|클릭|바로 ?가기|이동|보기|열기|click(?: here)?|here|more|read more|learn more|details|link|this|go|hier|mehr|weiter|ここ|詳細|リンク|もっと見る|这里|更多|链接|详情)$/i;

/** 해석 워커 대신(같은 해석 함수 — nontext323 꼴) */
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
/** 그림 두 번 뒤 DOM이 40 ms 잇달아 조용할 때까지(마감 15 s — ci-guard 13번, nontext323과 같음) */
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
/** 보이는 글(그림·aria-hidden 칸 뺌 — 좁은 화면 1화소 자름 칸은 이름에 남으니 셈) */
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
/** 목적 없는 낱말만(문장 부호·괄호 뺌) */
const vague = (s: string): boolean => VAGUE.test(s.replace(/[\s.…:·()[\]「」"'>»›→]+/g, ' ').trim());

interface Seen {
  /** 이름 → 본 가는 곳들(3.2.4 — 상태를 가로질러) */
  hrefs: Map<string, Set<string>>;
  states: string[];
  linkBtns: number;
}

/** 한 화면 상태의 링크·링크 꼴 칸을 모두 본다(site-kit 칸 뺌) */
function audit(where: string, bad: Set<string>, seen: Seen): void {
  const anchors = [...document.querySelectorAll<HTMLAnchorElement>('a')].filter((a) => !a.closest('.language-control'));
  let n = 0;
  for (const a of anchors) {
    const href = a.getAttribute('href');
    const name = nameOf(a);
    // (라) 단추처럼 쓰는 링크: href 없음·# ·javascript:
    if (href === null) {
      bad.add(`(라) ${where}: href 없는 a 「${name}」 — 단추로`);
      continue;
    }
    if (href === '#' || /^javascript:/i.test(href)) bad.add(`(라) ${where}: 가짜 링크 「${name}」 href=${href} — 단추로`);
    n++;
    const visible = norm(textOf(a));
    const target = a.getAttribute('target');
    const rel = (a.getAttribute('rel') ?? '').split(/\s+/);
    if (!name) bad.add(`(가) ${where}: 이름 없는 링크 ${href}`);
    else if (vague(name)) bad.add(`(가) ${where}: 목적 없는 이름 「${name}」 ${href}`);
    if (visible && !name.toLowerCase().includes(visible.toLowerCase())) bad.add(`(가) ${where}: 보이는 글 「${visible}」이 이름 「${name}」 안에 없음(2.5.3)`);
    if (target === '_blank' && !rel.includes('noopener') && !rel.includes('noreferrer')) bad.add(`(다) ${where}: 「${name}」 새 창인데 rel에 noopener 없음`);
    const row = LINKS[name];
    if (!row) bad.add(`(가) ${where}: 표 밖 링크 「${name}」 ${href} — 가는 곳·새 창을 판정해 LINKS에`);
    else {
      if (!href.startsWith(row[0])) bad.add(`(가) ${where}: 「${name}」 가는 곳 ${href} ≠ 표 ${row[0]}`);
      if ((target === '_blank') !== row[1]) bad.add(`(다) ${where}: 「${name}」 새 창 ${target} ≠ 표 ${row[1]}`);
      if (norm(a.getAttribute('title')) !== row[2]) bad.add(`(가) ${where}: 「${name}」 말풍선 「${a.getAttribute('title')}」 ≠ 표 「${row[2]}」`);
    }
    if (target === '_blank' && !NEW_WINDOW.includes(name)) bad.add(`(다) ${where}: 표 밖 새 창 링크 「${name}」 — 3.2.5 판단을 NEW_WINDOW에`);
    let set = seen.hrefs.get(name);
    if (!set) seen.hrefs.set(name, (set = new Set()));
    set.add(href);
  }
  // (라) 링크처럼 쓰는 단추·단추처럼 쓰는 링크
  for (const el of document.querySelectorAll('[role="link"]')) if (!el.closest('.language-control')) bad.add(`(라) ${where}: role=link ${el.localName} 「${nameOf(el)}」`);
  for (const el of document.querySelectorAll('.link-btn, .skip-link')) {
    seen.linkBtns++;
    if (el.localName !== 'button') bad.add(`(라) ${where}: ${el.className} 「${nameOf(el)}」이 ${el.localName} — 쪽 안 일은 button`);
  }
  seen.states.push(`${where} 링크 ${n}`);
}

// ───────────────────────── 실제 앱 ─────────────────────────

describe('324차 실제 앱: 링크마다 목적 있는 이름(가)·같은 이름 같은 곳(나)·새 창 rel(다)·역할(라)', () => {
  let root: HTMLElement;
  let app: StepApp;
  const saved = { worker: g.Worker, getContext: HTMLCanvasElement.prototype.getContext, rect: Element.prototype.getBoundingClientRect, ro: g.ResizeObserver, mm: g.matchMedia };
  const bad = new Set<string>();
  const seen: Seen = { hrefs: new Map(), states: [], linkBtns: 0 };
  const panel = (): { setTab(t: PanelTab): void } => (app as unknown as { panel: { setTab(t: PanelTab): void } }).panel;

  beforeAll(async () => {
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(nontext323과 같은 목록)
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
    // ① 첫 화면(제목 막대·시작 화면·예제 단추)
    audit('첫 화면', bad, seen);
    // ② 문서 연 화면 — 나무·정보·레이어·PMI 탭(예제: 레이어 하나·PMI 있음 — 링크 꼴 단추)
    if (!(await app.openSample())) throw new Error('예제가 열리지 않음');
    await settle();
    for (const tab of ['tree', 'info', 'layers', 'pmi'] as PanelTab[]) {
      panel().setTab(tab);
      await settle();
      audit(`문서 · ${tab} 탭`, bad, seen);
    }
    // ③ 키 도움말 창
    app.showKeyHelp();
    await settle();
    audit('키 도움말', bad, seen);
    closeDialog();
  });

  afterAll(() => {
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

  it('(가)(다)(라) 상태 여섯의 링크마다 이름·목적·표·rel, 가짜 링크·role=link 0, 링크 꼴 단추·건너뛰기는 button', () => {
    expect(
      [[...bad], seen.states.length, [...seen.hrefs.keys()].sort(), seen.linkBtns > 6],
      `${[...bad].join('\n')}\n— 상태 — ${seen.states.join(' / ')} · 링크 꼴 단추 ${seen.linkBtns}`,
    ).toEqual([[], 6, Object.keys(LINKS).sort(), true]);
  });

  it('(나) 같은 이름 · 다른 곳 0 — 상태를 가로질러 이름마다 가는 곳 하나', () => {
    const many = [...seen.hrefs].filter(([, s]) => s.size > 1).map(([n, s]) => `「${n}」 → ${[...s].join(' · ')}`);
    expect(many, many.join('\n')).toEqual([]);
  });
});

// ───────────────────────── 소스 글·사전 ─────────────────────────

describe('324차 소스 글·사전: 링크 자리 표·새 창 rel·정적 소개 링크·다섯 언어(마)', () => {
  const files = readdirSync(join(ROOT, 'src/app'))
    .filter((f) => f.endsWith('.ts'))
    .sort();
  const src = files.map((f) => [f, readFileSync(join(ROOT, 'src/app', f), 'utf8')] as const);
  const html = readFileSync(join(ROOT, 'index.html'), 'utf8').replace(/\s+/g, ' ');
  const boot = [...html.matchAll(/<a\b([^>]*)>([^<]*)<\/a>/g)].map((m) => [m[1]!, norm(m[2])] as const);
  const cats = LANGS.map((l) => [l, JSON.parse(readFileSync(join(ROOT, 'site/locales', `${l}.json`), 'utf8')) as Record<string, string>] as const);

  // IFC 뷰어 단추(PR #502): window.open 0 → 표(BUTTON_OPENS)의 알림 동작 단추 자리만 — 새 탭+noopener, 단추 이름이 표에, 언어 쪽 모두 표의 가는 곳 아래
  it("src/app의 h('a' 자리 = 표(제목 막대 둘·내려받기 임시 하나), target '_blank'마다 rel 'noopener', role link 0, window.open은 표(알림 동작 단추 — IFC 뷰어 하나)·새 탭+noopener", () => {
    const calls = src.flatMap(([f, s]) => [...s.matchAll(/h\('a', \{[^}]*\}/g)].map((m) => [f, m[0]] as const));
    const kinds = calls.map(([f, c]) => `${f}:${/download:/.test(c) ? '내려받기' : /target: '_blank'/.test(c) ? (/rel: 'noopener'/.test(c) ? '새 창+noopener' : '새 창 rel 없음') : '같은 창'}`);
    const blank = src.reduce((n, [, s]) => n + (s.match(/target: '_blank'/g) ?? []).length, 0);
    const other = src.filter(([, s]) => /role: 'link'|createElement\('a'\)/.test(s)).map(([f]) => f);
    const opens = src.flatMap(([f, s]) =>
      s
        .split('\n')
        .filter((l) => l.includes('window.open('))
        .map((l) => `${f}:${/label: '([^']*)'/.exec(l)?.[1]}:${/window\.open\([^\n]*?, '_blank', 'noopener'\)/.test(l) ? '새 탭+noopener' : '그 밖'}`),
    );
    const far = ['ko', ...LANGS].map((l) => ifcViewerUrl(l)).filter((u) => !u.startsWith(BUTTON_OPENS['IFC 뷰어 열기']![0]));
    expect([kinds.sort(), blank, other, opens, far]).toEqual([
      ['app.ts:내려받기', 'app.ts:새 창+noopener', 'app.ts:새 창+noopener'],
      2,
      [],
      Object.keys(BUTTON_OPENS).map((n) => `app.ts:${n}:새 탭+noopener`),
      [],
    ]);
  });

  it('index.html 정적 소개 링크: 같은 창(target 없음)·목적 글·같은 글 같은 곳, 글마다 사전 넷 번역', () => {
    const bad: string[] = [];
    const byText = new Map<string, string>();
    for (const [attrs, text] of boot) {
      const href = /href="([^"]*)"/.exec(attrs)?.[1] ?? '';
      if (/target=/.test(attrs)) bad.push(`「${text}」 target — 같은 창이어야(앱이 서기 전 소개)`);
      if (!text || vague(text)) bad.push(`「${text}」 목적 없는 글`);
      if (byText.has(text) && byText.get(text) !== href) bad.push(`「${text}」 같은 글 · 다른 곳`);
      byText.set(text, href);
      for (const [l, cat] of cats) if (typeof cat[text] !== 'string' || /[가-힣]/.test(cat[text]!) || vague(cat[text]!)) bad.push(`${l}: 「${text}」 번역 없음·한글·목적 없음`);
    }
    // STEP STL 변환 쪽: 앱 안 도구 쪽 링크 줄 「도구: STEP STL 변환」을 더해 6 → 7(같은 창 — 같은 앱 안 쪽). 규격 부품 CAD 쪽 링크를 같은 줄에 7 → 8
    expect([bad, boot.length], bad.join('\n')).toEqual([[], 8]);
  });

  // IFC 뷰어 단추(PR #502): 새 탭으로 여는 단추 이름(BUTTON_OPENS)도 같은 셈
  it('(마) 앱 링크 이름·말풍선·새 탭 단추 이름의 번역이 사전 넷에 한글 없이·목적 있게, 보이는 글 「GitHub」가 옮긴 이름 앞(2.5.3)', () => {
    const bad: string[] = [];
    for (const key of Object.keys(BUTTON_OPENS))
      for (const [l, cat] of cats) {
        const v = cat[key];
        if (typeof v !== 'string' || /[가-힣]/.test(v) || vague(v)) bad.push(`${l}: 「${key}」 → ${v}`);
      }
    for (const [name, [, , title]] of Object.entries(LINKS))
      for (const key of new Set([name, title]))
        for (const [l, cat] of cats) {
          const v = cat[key];
          if (typeof v !== 'string' || /[가-힣]/.test(v) || vague(v)) bad.push(`${l}: 「${key}」 → ${v}`);
          if (key.startsWith('GitHub 소스 코드') && !v?.startsWith('GitHub')) bad.push(`${l}: 「${key}」 → ${v} — 보이는 글 GitHub가 이름 앞이 아님`);
        }
    expect(bad, bad.join('\n')).toEqual([]);
  });
});
