// @vitest-environment jsdom
/**
 * 331차(WCAG 2.4.8 위치 — AAA라 어김이 아닌 판단 거리, NC 320차와 같은 주제 — 재발 막기): 인지 장애·화면 낭독기·확대 사용자는 화면 한 부분만 보며 지금 자리를 잃기 쉽다 —
 * 「지금 어느 문서·어느 탭·어느 마디(조립 깊이)·어느 모드인가」가 화면 어딘가에 드러나고 보조 기술에 닿아야 한다.
 * - 위치 자리 표(LOC — 19곳, README 개발 331차 표): 닿음 15 · 넓은 화면만 2 · 닿지 않음 2. 넷은 판단 거리(J1~J4 — 화면에 다른 알 길이 있거나 상태가 아님)라
 *   지금 꼴을 소스 글로 고정한다(바꾸면 표도). 위치를 알 길이 화면 어디에도 없는 자리 0 → 331차 앱 고침 0·새 원문 0.
 *   결정 거리: 깊이 빵 부스러기 줄(고른 부품 카드·상태 줄에 「조립 › 하위 조립 › 부품」 — 새 칸).
 * - 실제 앱(StepApp — jsdom, 실제 코어·가짜 WebGL2, 해석은 가짜 Worker가 같은 해석 함수로 — navorder329 꼴): 예제(조립 › 하위 조립 › 부품 — 깊이 3)를 열고
 *   3D에서 가장 깊은 부품을 골랐을 때·격리했을 때 지금 마디(aria-selected·aria-level·posinset·setsize·조상 펼침)·깊이(속성 탭 「경로」 = 트리 조상 줄 이름)·
 *   탭(aria-selected·본문 aria-labelledby)·모드(격리 띠 role=status·단면/측정 aria-pressed·그리기 모드 이름)·문서 제목이 닿는지(어긴 것 목록 전체를 메시지로).
 * - (마) 위치 낱말이 사전 넷에 있는지.
 * - (B) Node 판 한곳에서 정하기(NC 320차 꼴): `.nvmrc`(22) 하나 — 워크플로 setup-node 여섯 곳이 모두 같은 작업의 checkout 뒤에서 `node-version-file: .nvmrc`를 읽는다
 *   (sparse·path 없음, 조건이 있으면 checkout과 같은 조건). package.json engines는 두지 않는다(잠금 파일 뿌리 항목과 어긋나고 `>=22`는 24도 받음).
 *   로컬(24)·CI(22) 틈: Node 23·24에만 있는 API를 src·tools·tests·scripts·.github에서 쓰지 않는다(331차 0).
 * 셈 밖: 코어(.viewer-host — 뷰 큐브), site-kit(언어 메뉴), 사용자 문서 글(부품 이름 자체).
 * ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저. 13번: 기다림은 마감 안 조건·DOM 조용함뿐. 18·19번: 파일 끝에 전역·가짜를 되돌리고
 * 앱 시계는 setupFiles(tests/file-end-timers.ts)가 비운다. 12·17번: styles.css·treeview.ts·pmiview.ts·toolbar.ts·.github/workflows를 소스 글로 읽는다.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { Pick3d } from 'opencad-viewer3d';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { StepApp } from '../../src/app/app';
import { closeDialog } from '../../src/app/dialog';
import { productAt, type PanelTab, type ProductNode } from '../../src/app/doc';
import { SAMPLE_NAME } from '../../src/app/files';
import { isolateText } from '../../src/app/ftext';
import { parseStepFile } from '../../src/app/job';
import { closeMenu } from '../../src/app/menu';
import { packSceneNormals } from '../../src/app/normals';
import type { ParseOptions } from '../../src/app/protocol';
import { fake2d, fakeGL } from './fakeview';

const ROOT = join(__dirname, '../..');
const read = (f: string): string => readFileSync(join(ROOT, f), 'utf8');
/** 견줄 글: 방향 가둠(FSI…PDI)을 빼고 빈칸을 하나로 */
const tidy = (s: string | null | undefined): string => (s ?? '').replace(/[\u2066-\u2069]/g, '').replace(/\s+/g, ' ').trim();

// ───────────────────────── 위치 자리 표(README 개발 331차) ─────────────────────────

type At = '닿음' | '넓은 화면만' | '닿지 않음';
/** [표 번호, 자리, 보조 기술에 닿는지, 판단 거리 번호(없으면 지킴)] */
const LOC: [string, string, At, string?][] = [
  ['L1', '문서 제목 document.title(249차)', '닿음'],
  ['L2', '제목 막대 파일 이름(.doc-name)', '넓은 화면만', 'J1'],
  ['L3', '정보 탭 「파일」 줄', '닿음'],
  ['L4', '패널 탭(aria-selected)', '닿음'],
  ['L5', '모델 트리 고른 마디(aria-selected·aria-level)', '닿음'],
  ['L6', '모델 트리 「일부 고름」 줄(.part-sel)', '닿지 않음', 'J2'],
  ['L7', '속성 탭 「경로」 줄', '닿음'],
  ['L8', '고른 부품 카드(이름·속성 단추)', '닿음'],
  ['L9', '패널 아래 띠(고른 것)', '닿음'],
  ['L10', '상태 줄 고른 것', '닿음'],
  ['L11', '격리 띠(role=status)', '닿음'],
  ['L12', '단면(aria-pressed·축 radio)', '닿음'],
  ['L13', '분해 막대(role=group)', '닿음'],
  ['L14', '그리기 모드(넓은 화면 단추 글)', '넓은 화면만', 'J3'],
  ['L15', '측정(aria-pressed·측정 띠)', '닿음'],
  ['L16', '고르기 단위·여러 개 고르기(단추 글)', '닿음'],
  ['L17', '간섭 쌍 aria-current·PMI/레이어 aria-pressed', '닿음'],
  ['L18', '저장된 보기(적용 뒤 이름 없음)', '닿지 않음', 'J4'],
  ['L19', '3D 보기 영역 이름', '닿음'],
];

/** 판단 거리의 지금 꼴(소스 글) — 바꾸면 LOC 표·README도 */
const KNOWN: [string, string, () => boolean][] = [
  ['J1', '좁은 화면(759.98px 밑)은 제목 막대 파일 이름을 숨긴다 — 문서 제목·정보 탭이 대신', () => /\.doc-name \{\s*display: none;\s*\}/.test(read('src/app/styles.css'))],
  [
    'J2',
    '「일부 고름」 줄은 시각(왼쪽 막대)만 — aria-selected는 온전히 고른 줄만(펼치면 몸체 줄이 aria-selected)',
    () => read('src/app/treeview.ts').includes("el.classList.toggle('part-sel', part);\n  el.setAttribute('aria-selected', String(sel));"),
  ],
  ['J3', '그리기 모드 단추는 넓은 화면만 — 휴대폰은 보기 설정 → 그리기 모드… 메뉴 checked', () => /this\.add\('shade', '음영 \+ 모서리'[^\n]*\n[^\n]*'wide-only'\);/.test(read('src/app/toolbar.ts'))],
  [
    'J4',
    '저장된 보기 단추는 누름 상태가 없다(카메라를 옮기는 동작 — 돌리면 벗어남)',
    () => {
      const ln = read('src/app/pmiview.ts')
        .split('\n')
        .find((l) => l.includes("class: 'btn small view-btn'"));
      return !!ln && !/aria-(?:pressed|current|selected)/.test(ln);
    },
  ],
];

/** (마) 위치를 알리는 앱 낱말(원문) — 사전 넷에 있어야 한다 */
const WORDS = ['경로', '이것만 보기', '나머지 흐리게', '고른 것: {0}', '모델 트리', '패널 탭', '3D 보기', '격리 풀기', '분해 보기'];

describe('331차 위치 자리 표·판단 거리·사전(소스 글)', () => {
  it('위치 자리 19 — 닿음 15 · 넓은 화면만 2 · 닿지 않음 2, 판단 거리 넷(J1~J4)은 닿음이 아닌 자리와 같고 지금 꼴 그대로', () => {
    const count = (a: At): number => LOC.filter(([, , x]) => x === a).length;
    expect([LOC.length, count('닿음'), count('넓은 화면만'), count('닿지 않음')]).toEqual([19, 15, 2, 2]);
    expect(LOC.filter(([, , a]) => a !== '닿음').map(([, , , j]) => j)).toEqual(['J1', 'J2', 'J3', 'J4']);
    const bad = KNOWN.filter(([, , ok]) => !ok()).map(([j, why]) => `${j} 지금 꼴이 아님: ${why}`);
    expect(bad, bad.join('\n')).toEqual([]);
  });

  it('(마) 위치 낱말이 사전 넷(en·ja·zh-CN·de)에 모두 있다', () => {
    const bad: string[] = [];
    for (const l of ['en', 'ja', 'zh-CN', 'de']) {
      const cat = JSON.parse(read(`site/locales/${l}.json`)) as Record<string, string>;
      for (const w of WORDS) if (!cat[w]) bad.push(`${l}: 「${w}」 없음`);
    }
    expect(bad, bad.join('\n')).toEqual([]);
  });
});

// ───────────────────────── (B) Node 판 한곳에서 ─────────────────────────

/** Node 23·24에만 있는 것(이터레이터 도우미·type stripping·require(esm)은 22에도 있음 — NC 320차 확인) */
const NODE24: [string, RegExp][] = [
  ['RegExp.escape', /\bRegExp\.escape\b/],
  ['Float16Array', /\bFloat16Array\b|\b(?:get|set)Float16\b/],
  ['Error.isError', /\bError\.isError\b/],
  ['Promise.try', /\bPromise\.try\b/],
  ['Math.sumPrecise', /\bMath\.sumPrecise\b/],
  ['process.features.typescript', /\bprocess\.features\.typescript\b/],
  ['URLPattern', /\bURLPattern\b/],
  ['Atomics.pause', /\bAtomics\.pause\b/],
  ['Uint8Array base64·hex', /\b(?:fromBase64|toBase64|setFromBase64|fromHex|setFromHex)\b/],
  ['Intl.DurationFormat', /\bIntl\.DurationFormat\b/],
  ['using 선언', /^\s*(?:await\s+)?using\s+[A-Za-z_$][\w$]*\s*=/m],
];
const SELF = 'tests/app/location331.test.ts';

describe('331차 (B) Node 판: .nvmrc 하나를 워크플로 setup-node 여섯이 읽고, 23·24 전용 API를 쓰지 않는다', () => {
  it('.nvmrc는 22 — setup-node 여섯 곳 모두 같은 작업의 checkout(sparse·path 없음·같은 조건) 뒤에서 node-version-file: .nvmrc, node-version 0, engines 없음', () => {
    const bad: string[] = [];
    expect(read('.nvmrc')).toBe('22\n');
    const dir = join(ROOT, '.github/workflows');
    let setups = 0;
    for (const f of readdirSync(dir).filter((x) => x.endsWith('.yml')).sort()) {
      const jobs = read(`.github/workflows/${f}`).split(/\njobs:\n/)[1] ?? '';
      for (const m of jobs.matchAll(/^ {2}([a-z][a-z0-9_-]*):\n([\s\S]*?)(?=^ {2}[a-z][a-z0-9_-]*:\n|(?![\s\S]))/gm)) {
        const steps = m[2]!.split(/\n(?= {6}- )/);
        const ifOf = (s: string): string => /^ {8}if: (.+)$/m.exec(s)?.[1] ?? '';
        steps.forEach((s, i) => {
          if (!/uses: actions\/setup-node@/.test(s)) return;
          setups++;
          const at = `${f} ${m[1]}`;
          if (!/^ {10}node-version-file: \.nvmrc$/m.test(s)) bad.push(`${at}: setup-node가 .nvmrc를 읽지 않음`);
          if (/^\s*node-version:/m.test(s)) bad.push(`${at}: node-version 글자 판이 남음`);
          const co = steps.slice(0, i).findLast((x) => /uses: actions\/checkout@/.test(x));
          if (!co) bad.push(`${at}: setup-node 앞에 checkout 없음`);
          else {
            if (/^\s*(?:path|sparse-checkout):/m.test(co)) bad.push(`${at}: checkout에 path·sparse — .nvmrc가 뿌리에 없을 수 있음`);
            if (ifOf(co) !== ifOf(s)) bad.push(`${at}: checkout 조건(${ifOf(co) || '없음'}) ≠ setup-node 조건(${ifOf(s) || '없음'})`);
          }
        });
      }
    }
    if (setups !== 6) bad.push(`setup-node ${setups}곳(여섯이어야)`);
    if ((JSON.parse(read('package.json')) as { engines?: unknown }).engines !== undefined) bad.push('package.json engines — 두지 않기로(잠금 파일 뿌리 항목과 어긋나고 >=22는 24도 받음)');
    expect(bad, bad.join('\n')).toEqual([]);
  });

  it('src·tools·tests·scripts·.github·vite.config.ts에 Node 23·24에만 있는 API 쓰임 0(로컬 24에서만 되고 CI 22에서 깨지는 꼴)', () => {
    const walk = (d: string): string[] =>
      readdirSync(join(ROOT, d)).flatMap((n) => (n === 'node_modules' ? [] : statSync(join(ROOT, d, n)).isDirectory() ? walk(`${d}/${n}`) : [`${d}/${n}`]));
    const files = [...['src', 'tools', 'tests', 'scripts', '.github'].flatMap(walk), 'vite.config.ts'].filter((f) => /\.(?:ts|mts|mjs|js|cjs|yml|sh)$/.test(f) && f !== SELF);
    const bad = files.flatMap((f) => {
      const t = read(f);
      return NODE24.filter(([, re]) => re.test(t)).map(([name]) => `${f}: ${name}`);
    });
    expect(files.length).toBeGreaterThan(300);
    expect(bad, bad.join('\n')).toEqual([]);
  });
});

// ───────────────────────── 실제 앱 ─────────────────────────

/** 해석 워커 대신(같은 해석 함수 — navorder329 꼴) */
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
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const frame = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
/** 그림 두 번 뒤 DOM이 30 ms 잇달아 조용할 때까지(마감 15 s — ci-guard 13번) */
async function settle(): Promise<void> {
  await frame();
  await frame();
  let last = Date.now();
  const end = last + 15_000;
  const mo = new MutationObserver(() => (last = Date.now()));
  mo.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
  try {
    while (Date.now() - last < 30 && Date.now() < end) await sleep(5);
  } finally {
    mo.disconnect();
  }
  if (Date.now() - last < 30) throw new Error('기다림 끝: DOM이 조용해지지 않음');
}
/** 넓은 화면 마우스(앱이 듣는 질의 — 모두 아님) */
function fakeMatchMedia(media: string): unknown {
  return { media, matches: false, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {} };
}

describe('331차 실제 앱: 깊은 부품을 고르고 격리했을 때 지금 마디·깊이·탭·모드·문서가 화면과 보조 기술에 닿는다', () => {
  let root: HTMLElement;
  let app: StepApp;
  const saved = { worker: g.Worker, getContext: HTMLCanvasElement.prototype.getContext, rect: Element.prototype.getBoundingClientRect, ro: g.ResizeObserver, mm: g.matchMedia };
  const inner = (): { panel: { setTab(t: PanelTab): void }; selProps: HTMLButtonElement } => app as unknown as { panel: { setTab(t: PanelTab): void }; selProps: HTMLButtonElement };
  const tool = (t: string): HTMLButtonElement => root.querySelector<HTMLButtonElement>(`.toolbar [data-tool="${t}"]`)!;

  beforeAll(async () => {
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(navorder329와 같은 목록)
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
    g.matchMedia = fakeMatchMedia;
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

  it('3D에서 가장 깊은 부품(깊이 3)을 고르면 트리·탭·속성 경로·카드·상태 줄·격리 띠·모드 단추·문서 제목이 지금 자리를 알린다', async () => {
    const bad: string[] = [];
    const d = app.doc!;
    // 가장 깊은 형상 마디(예제: 조립 › 핀 묶음 › 핀)
    const deep: { key: string; depth: number }[] = [];
    const walk = (ns: readonly ProductNode[], pre: string, dep: number): void =>
      ns.forEach((n, i) => {
        const k = pre ? `${pre}/${i}` : String(i);
        if (n.meshIds.length) deep.push({ key: k, depth: dep });
        walk(n.children, k, dep + 1);
      });
    walk(d.products, '', 1);
    const target = deep.sort((a, b) => b.depth - a.depth)[0]!;
    expect(target.depth, '예제 조립 깊이(조립 › 하위 조립 › 부품)').toBe(3);
    const keys = target.key.split('/').map((_, i, a) => a.slice(0, i + 1).join('/'));
    app.onPick({ kind: 'mesh', id: productAt(d.products, target.key)!.meshIds[0]!, point: [0, 0, 0] } as unknown as Pick3d);
    await settle();

    // ── 트리: 지금 마디 하나가 aria-selected, 조상 줄은 펼침, 줄마다 깊이·차례 ──
    const tree = root.querySelector<HTMLElement>('[role=tree]');
    if (tree?.getAttribute('aria-label') !== '모델 트리') bad.push(`트리 이름: ${tree?.getAttribute('aria-label')}`);
    const rows = [...root.querySelectorAll<HTMLElement>('[role=tree] [role=treeitem]')];
    const sel = rows.filter((r) => r.getAttribute('aria-selected') === 'true').map((r) => r.dataset.key);
    if (JSON.stringify(sel) !== JSON.stringify([target.key])) bad.push(`aria-selected 줄 ${JSON.stringify(sel)}(고른 ${target.key} 하나여야)`);
    const names: string[] = [];
    keys.forEach((k, i) => {
      const r = rows.find((x) => x.dataset.key === k);
      if (!r) return void bad.push(`트리에 ${k} 줄이 없음(3D 고르기가 조상을 펼쳐야)`);
      const lid = r.getAttribute('aria-labelledby')?.split(' ')[0] ?? '';
      names.push(tidy(document.getElementById(lid)?.textContent));
      if (r.getAttribute('aria-level') !== String(i + 1)) bad.push(`${k} aria-level ${r.getAttribute('aria-level')}(${i + 1}이어야)`);
      const [pos, size] = [Number(r.getAttribute('aria-posinset')), Number(r.getAttribute('aria-setsize'))];
      if (!(pos >= 1 && size >= pos)) bad.push(`${k} aria-posinset ${pos} / aria-setsize ${size}`);
      if (i < keys.length - 1 && r.getAttribute('aria-expanded') !== 'true') bad.push(`조상 ${k}가 펼쳐지지 않음`);
    });
    const here = names.at(-1) ?? '';

    // ── 탭: 지금 탭 하나가 aria-selected, 본문은 그 탭 이름 ──
    const tabs = (): string[] => [...root.querySelectorAll<HTMLElement>('[role=tablist] [role=tab]')].filter((t) => t.getAttribute('aria-selected') === 'true').map((t) => t.id);
    const body = (): string | null => root.querySelector('#panel-body[role=tabpanel]')?.getAttribute('aria-labelledby') ?? null;
    if (root.querySelector('[role=tablist]')?.getAttribute('aria-label') !== '패널 탭') bad.push('탭 목록 이름이 「패널 탭」이 아님');
    if (JSON.stringify([tabs(), body()]) !== JSON.stringify([['tab-tree'], 'tab-tree'])) bad.push(`제품 탭: 고른 탭 ${tabs()} · 본문 ${body()}`);

    // ── 상태 줄·패널 아래 띠: 지금 고른 것 이름 ──
    if (!tidy(root.querySelector('.status-sel')?.textContent).startsWith(`고른 것: ${here}`)) bad.push(`상태 줄: ${tidy(root.querySelector('.status-sel')?.textContent)}`);
    if (!tidy(root.querySelector('.foot-sel')?.textContent).includes(here)) bad.push(`패널 아래 띠: ${tidy(root.querySelector('.foot-sel')?.textContent)}`);

    // ── 깊이: 속성 탭 「경로」 = 트리 조상 줄 이름들 ──
    const path = (): string => {
      const dt = [...root.querySelectorAll('#panel-body dt')].find((x) => tidy(x.textContent) === '경로');
      return tidy(dt?.nextElementSibling?.textContent);
    };
    inner().panel.setTab('props');
    await settle();
    if (JSON.stringify([tabs(), body()]) !== JSON.stringify([['tab-props'], 'tab-props'])) bad.push(`속성 탭: 고른 탭 ${tabs()} · 본문 ${body()}`);
    if (path() !== names.join(' › ')) bad.push(`속성 탭 경로 「${path()}」 ≠ 트리 조상 「${names.join(' › ')}」`);
    inner().panel.setTab('tree');

    // ── 고른 부품 카드(패널 닫힘): 이름, 「속성」 한 번에 경로 ──
    app.togglePanel(false);
    await settle();
    const bar = root.querySelector<HTMLElement>('.measure-bar');
    if (!bar || bar.hidden || tidy(bar.querySelector('.mb-name')?.textContent) !== here) bad.push(`고른 부품 카드 이름: ${tidy(bar?.querySelector('.mb-name')?.textContent)}(${here}이어야)`);
    if (inner().selProps.hidden || inner().selProps.disabled) bad.push('고른 부품 카드 「속성」 단추가 숨었거나 꺼짐');
    inner().selProps.click();
    await settle();
    if (path() !== names.join(' › ')) bad.push(`카드 「속성」 뒤 경로 「${path()}」`);
    inner().panel.setTab('tree');
    await settle();

    // ── 격리: 격리 중임과 무엇을(role=status 두 칸), 트리의 지금 마디 그대로 ──
    app.isolateSelection('hide');
    await settle();
    const iso = root.querySelector<HTMLElement>('.iso-bar');
    const isoLabel = iso?.querySelector('.iso-label');
    const isoText = iso?.querySelector('.iso-text');
    if (!iso || iso.hidden) bad.push('격리 띠가 보이지 않음');
    if (isoLabel?.getAttribute('role') !== 'status' || tidy(isoLabel.textContent) !== '이것만 보기') bad.push(`격리 이름표: ${isoLabel?.getAttribute('role')} 「${tidy(isoLabel?.textContent)}」`);
    if (isoText?.getAttribute('role') !== 'status' || tidy(isoText.textContent) !== here) bad.push(`격리한 것: ${isoText?.getAttribute('role')} 「${tidy(isoText?.textContent)}」(${here}이어야)`);
    const selIso = [...root.querySelectorAll<HTMLElement>('[role=treeitem][aria-selected=true]')].map((r) => r.dataset.key);
    if (JSON.stringify(selIso) !== JSON.stringify([target.key])) bad.push(`격리 중 aria-selected 줄 ${JSON.stringify(selIso)}`);
    app.unisolate();
    await settle();
    if (!iso?.hidden) bad.push('격리를 풀어도 격리 띠가 남음');

    // ── 모드: 단면·측정은 aria-pressed, 그리기 모드는 단추 글(이름) ──
    app.setSectionAxis('x');
    await settle();
    if (tool('section').getAttribute('aria-pressed') !== 'true' || tidy(tool('section').querySelector('.btn-label')?.textContent) !== '단면 X') bad.push(`단면 켬: ${tool('section').getAttribute('aria-pressed')} 「${tidy(tool('section').textContent)}」`);
    app.setSectionAxis(null);
    await settle();
    if (tool('section').getAttribute('aria-pressed') !== 'false') bad.push('단면 끔: aria-pressed가 false가 아님');
    const was = app.renderMode;
    app.setRenderMode('xray');
    await settle();
    if (tidy(tool('shade').querySelector('.btn-label')?.textContent) !== 'X-ray' || tool('shade').hasAttribute('aria-label')) bad.push(`그리기 모드 단추 이름: 「${tidy(tool('shade').textContent)}」·aria-label ${tool('shade').getAttribute('aria-label')}`);
    app.setRenderMode(was);
    app.toggleMeasure(true);
    await settle();
    if (tool('measure').getAttribute('aria-pressed') !== 'true') bad.push('측정 켬: aria-pressed가 true가 아님');
    app.toggleMeasure(false);
    await settle();

    // ── 문서: 문서 제목·제목 막대 파일 이름 ──
    if (document.title !== `${isolateText(SAMPLE_NAME)} - OpenCAD STEP 뷰어`) bad.push(`문서 제목: ${document.title}`);
    if (root.querySelector('.doc-name')?.textContent !== SAMPLE_NAME) bad.push(`제목 막대 파일 이름: ${root.querySelector('.doc-name')?.textContent}`);
    if (root.querySelector('.view')?.getAttribute('aria-label') !== '3D 보기') bad.push('3D 보기 영역 이름');

    expect(bad, `${bad.join('\n')}\n— 경로 — ${names.join(' › ')}`).toEqual([]);
  }, 30_000);
});
