// @vitest-environment jsdom
/**
 * 333차(WCAG 3.3.5 도움말 — AAA라 어김이 아닌 판단 거리, NC 322차와 같은 주제 — 재발 막기): 인지 장애·CAD를 처음 쓰는 사람은 칸에 무엇을 넣을지 모르면
 * 기본값을 그대로 두거나 잘못 넣는다 — 설정·입력 칸마다 단위·받는 범위·예시·바꾸면 달라지는 것이 그 자리(이름·aria-describedby·title·둘레 글·항목 글)에서 닿는지.
 * - 칸 표(FIELDS — 20줄, README 개발 333차 표): 지킴 12 · 판단 거리 8줄(J1~J4). 도움이 화면 어디에도 없어 칸 이름만으로는 넣을 값을 알 수 없는 칸 0
 *   (도움 자리 없음은 F2 「소수 자리」 하나 — 고르기 칸이라 받는 값 0~6이 항목으로 보인다) → 333차 앱 고침 0·새 원문 0.
 *   넘는 값을 오류 없이 끝 값으로 바꾸는 칸(NC 322차가 찾은 꼴)은 F4 그림 크기 하나 — 항목 글(실제 화소)과 안내 글(4096 × 4096 한도)로 넣기 전에 보인다.
 *   단면 숫자 칸(F11)은 받는 범위가 없고(모형 밖 위치도 그대로), 밀도(F8)·분해 거리(F15)는 넘는 값을 거절 알림으로(끝 값으로 바꾸지 않음).
 *   → 496차: 단면 숫자 칸도 받는 끝(장면 범위 — 칸 min·max)이 생겨 모형 밖 위치는 거절 알림(끝 값으로 바꾸지 않음은 그대로).
 * - 판단 거리의 지금 꼴(KNOWN — 소스 글): J1 소수 자리 안내 없음 · J2 분해 거리 칸의 여러 성분 꼴·한도는 title·이름·거절 알림뿐 · J3 거르기 칸은 placeholder만 보이는 도움 ·
 *   J4 라디오·누름 단추 풀이는 title뿐(손가락 기기 안내 줄은 시작 화면·PMI 표만).
 * - (마) 칸 도움 글(원문)이 사전 넷(en·ja·zh-CN·de)에 있다.
 * - 실제 앱(StepApp — jsdom, 실제 코어·가짜 WebGL2, 해석은 가짜 Worker가 같은 해석 함수로 — location331 꼴): 예제를 열고 표시 설정·그림 저장 대화 상자,
 *   속성 탭(재질·밀도), 모델 트리 거르기, 단면·분해·측정 막대의 칸마다 이름·설명·단위·항목·title이 표대로 닿는지, 넘는 값(밀도 0·단면 99999)을 끝 값으로 바꾸지 않는지
 *   (어긴 것 목록 전체를 메시지로).
 * 셈 밖: 코어(.viewer-host), site-kit(언어 메뉴·방문 통계 설정), 사용자 문서 글, 숨은 파일 고르기 칸.
 * ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저. 13번: 기다림은 마감 안 DOM 조용함뿐. 18·19번: 파일 끝에 전역·가짜를 되돌리고
 * 앱 시계는 setupFiles(tests/file-end-timers.ts)가 비운다. 12·17번: app.ts·panel.ts·explodebar.ts·explodetool.ts·sectionbar.ts·pmiview.ts·사전 넷을 소스 글로 읽는다.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { StepApp } from '../../src/app/app';
import { closeDialog } from '../../src/app/dialog';
import type { PanelTab } from '../../src/app/doc';
import { parseStepFile } from '../../src/app/job';
import { closeMenu } from '../../src/app/menu';
import { packSceneNormals } from '../../src/app/normals';
import type { ParseOptions } from '../../src/app/protocol';
import { fake2d, fakeGL } from './fakeview';

const ROOT = join(__dirname, '../..');
const read = (f: string): string => readFileSync(join(ROOT, f), 'utf8');
/** 견줄 글: 방향 가둠(FSI…PDI)을 빼고 빈칸을 하나로 */
const tidy = (s: string | null | undefined): string => (s ?? '').replace(/[\u2066-\u2069]/g, '').replace(/\s+/g, ' ').trim();
/** 어긴 것 목록을 한 번에(비어야 통과) */
const none = (bad: string[]): void => expect(bad, `어긴 것 ${bad.length}:\n${bad.join('\n')}`).toEqual([]);

// ───────────────────────── 칸 표(README 개발 333차) ─────────────────────────

/** [번호, 칸, 꼴, 단위가 보이는 곳, 받는 범위가 넣기 전에 보이는 곳, 도움 자리, 판단 거리 번호(없으면 지킴)] */
const FIELDS: [string, string, string, string, string, string, string?][] = [
  ['F1', '표시 설정 「길이 단위」', 'select 3', '항목(파일 단위·mm·in)', '항목', '밑 안내 글(aria-describedby) — 쓰는 곳·단위 모르는 파일'],
  ['F2', '표시 설정 「소수 자리」', 'select 0~6', '—', '항목 0~6', '없음 — 이름·항목뿐(바꾸면 달라지는 곳 안내 없음)', 'J1'],
  ['F3', '표시 설정 「곡면 품질」', 'select 3', '항목(각 10°·5°)', '항목', '밑 안내 글(aria-describedby) — 매끈함·정확도·다시 삼각화·메모리'],
  ['F4', '그림 저장 「크기」', 'select 1~4배', '항목(실제 화소)', '항목·안내 글(4096 × 4096 한도 — 끝 값으로 줄임)', '밑 안내 글(aria-describedby)'],
  ['F5', '그림 저장 「바탕」', 'select 2', '—', '항목', '항목 글(화면 바탕·투명(PNG 알파))'],
  ['F6', '그림 저장 「덧그림」', 'select 2', '—', '항목', '항목 글(측정·좌표축·단면 표시 담기·형상만)'],
  ['F7', '속성 「재질(밀도가 없는 부품)」', 'select 재질 + 고르지 않음', '항목(g/cm³)', '항목', '항목 글(재질마다 밀도 — 예시)·밀도 없음 안내 문단'],
  ['F8', '속성 「밀도 직접 입력(g/cm³)」', 'number min 0.01', '이름·보이는 이름표', '0보다 큰 수 — 0·음수는 거절 알림(끝 값으로 바꾸지 않음)', '이름표·위 재질 항목(예시)·placeholder(단위 되풀이)'],
  ['F9', '단면 축 X·Y·Z', 'radio 3', '—', '—', 'title(축에 수직인 평면)', 'J4'],
  ['F10', '단면 위치 밀대', 'range 0~1000', 'aria-valuetext(X = … mm)', '밀대 끝 = 모형 범위', '옆 숫자 칸·aria-valuetext'],
  ['F11', '단면 위치(숫자)', 'number step 소수 자리', '옆 단위 글(aria-describedby)', '받는 범위 = 장면 범위(496차 — 모형 밖은 거절 알림, 끝 값으로 바꾸지 않음)', '이름표 「X =」·단위·못 읽은 글 알림'],
  ['F12', '분해 정도 밀대', 'range 0~100', '옆 % 글·aria-valuetext', '0~100%', '옆 값 글'],
  ['F13', '분해 방식', 'radio 2', '—', '—', 'title', 'J4'],
  ['F14', '분해 방향', 'radio 7', '—', '—', 'title', 'J4'],
  ['F15', '분해 옮긴·옮길 거리', 'text(수·단위 글·성분)', '옆 단위 글', '조립 대각선의 20배 — 넘을 때만 알림', 'title·이름(성분 꼴)·거절 알림·aria-invalid 설명', 'J2'],
  ['F16', '측정 종류', 'radio 2', '—', '—', 'title', 'J4'],
  ['F17', '모델 트리 이름 거르기', 'search', '—', '—', 'placeholder = aria-label(보이는 도움은 치면 사라짐)', 'J3'],
  ['F18', '누름 단추(단면 뒤집기·분해 옮기기·스냅·측정 방향 잠금)', 'toggle 4', '—', '—', 'title(켬·끔 풀이)', 'J4'],
  ['F19', 'PMI·레이어·트리 보이기 상자', 'checkbox', '—', '—', '이름(「… 보이기」)·PMI 표 손가락 기기 안내 줄'],
  ['F20', '앱 설정 「한 글자 단축키」·보기 설정 메뉴 켜고 끄기', 'menu checkbox·radio', '—', '—', '항목 이름(키 목록 포함)'],
];

/** 판단 거리의 지금 꼴(소스 글) — 바꾸면 FIELDS 표·README도 */
const KNOWN: [string, string, () => boolean][] = [
  [
    'J1',
    '표시 설정 「소수 자리」 고르기 칸에 안내 글(hint)이 없다 — 받는 값 0~6은 항목, 쓰는 곳은 바로 위 「길이 단위」 안내 글',
    () => {
      const call = /selectRow\(\s*'소수 자리',([\s\S]*?)\n\s*\);/.exec(read('src/app/app.ts'))?.[1];
      return !!call && call.includes('setDisplay({ decimals: Number(v) })') && !/^\s*'[^']*',?\s*$/m.test(call);
    },
  ],
  [
    'J2',
    '분해 거리 칸의 보이는 이름표는 「옮긴 거리」·「옮길 거리」뿐 — 성분 꼴(가로; 세로·ΔX; ΔY; ΔZ)은 title·이름·거절 알림, 한도(조립 대각선의 20배)는 넘을 때 알림',
    () =>
      read('src/app/explodebar.ts').includes("const DIST_LABELS = { drag: '옮긴 거리', fresh: '옮길 거리' } as const;") &&
      read('src/app/explodetool.ts').includes("'너무 멀어 옮기지 않았습니다 — 조립 대각선의 20배까지 옮깁니다.'"),
  ],
  [
    'J3',
    '모델 트리 거르기 칸의 보이는 도움은 placeholder(= aria-label) — 글을 치면 사라진다',
    () => /const tip = '이름·자리 이름·제품 번호로 거르기';[\s\S]{0,400}placeholder: tip,\s*'aria-label': tip,/.test(read('src/app/panel.ts')),
  ],
  [
    'J4',
    // 390차: 레이어 표 이름 단추에도 PMI 표와 같은 안내 줄(같은 글 — 이름 단추 표는 PMI 표와 같은 꼴, 막대의 라디오·누름 단추는 그대로 title뿐)
    '라디오·누름 단추 풀이는 title뿐 — 손가락 기기 안내 줄(.coarse-only)은 시작 화면 둘·PMI 표·레이어 표(390차)만',
    () =>
      !read('src/app/sectionbar.ts').includes('coarse-only') &&
      !read('src/app/explodebar.ts').includes('coarse-only') &&
      (read('src/app/app.ts').match(/coarse-only/g) ?? []).length === 2 &&
      (read('src/app/panelview.ts').match(/coarse-only/g) ?? []).length === 1 &&
      read('src/app/pmiview.ts').includes("const tapHint = (text: string): HTMLElement => h('p', { class: 'hint coarse-only' }, text);"),
  ],
];

/** (마) 칸 도움 글(원문) — 사전 넷에 있어야 한다 */
const HELP = [
  '측정(3D 보기 위 글자 포함)·면 정보·속성·단면 값에 씁니다.',
  '이 파일은 길이 단위를 모릅니다 — 값을 바꾸지 않고 그대로 보입니다.',
  '곡면을 나누는 삼각형을 촘촘히 해 둥근 면이 매끈해지고 부피·측정 점이 정확해집니다. 바꾸면 연 파일을 다시 삼각화합니다(큰 파일은 오래 걸리고 메모리를 더 씁니다).',
  '화면 화소의 몇 배로 다시 그립니다. 선 굵기·글자도 같은 비율로 커지고, 아주 크면 전체 화소 수(가로 × 세로)가 4096 × 4096을 넘지 않게 줄입니다.',
  '이름·자리 이름·제품 번호로 거르기',
  '밀도를 바꾸지 않았습니다 — 0보다 큰 수를 쳐 넣으십시오(g/cm³).',
  '단면 위치를 읽지 못했습니다 — 수 하나를 쳐 넣으십시오.',
  '너무 멀어 옮기지 않았습니다 — 조립 대각선의 20배까지 옮깁니다.',
  '옮긴 거리 — 수를 쳐 넣고 Enter를 누르면 이번 끌기를 그 거리로 맞춥니다(ΔX; ΔY; ΔZ 세 수도 됩니다)',
  '두 점 사이 거리와 dx·dy·dz',
  '{0}축에 수직인 평면',
  '조립 단계별: 바깥 조립부터 벌립니다 — 하위 조립을 통째로 먼저 떼고, 더 밀면 그 안의 부품을 벌립니다',
];

describe('333차 칸 표·판단 거리·사전(소스 글)', () => {
  it('칸 20 — 지킴 12 · 판단 거리 8줄(J1~J4), 도움 자리 없음 1(F2 — J1)·placeholder만 1(F17 — J3)·끝 값으로 줄이는 칸 1(F4 — 넣기 전에 보임), 판단 거리는 지금 꼴 그대로', () => {
    const judged = FIELDS.filter(([, , , , , , j]) => j);
    expect([FIELDS.length, FIELDS.length - judged.length, judged.length]).toEqual([20, 12, 8]);
    expect([...new Set(judged.map(([, , , , , , j]) => j))].sort()).toEqual(['J1', 'J2', 'J3', 'J4']);
    expect(FIELDS.filter(([, , , , , help]) => help.startsWith('없음')).map(([n]) => n)).toEqual(['F2']);
    expect(FIELDS.filter(([, , , , , help]) => help.startsWith('placeholder')).map(([n]) => n)).toEqual(['F17']);
    expect(FIELDS.filter(([, , , , range]) => range.includes('끝 값으로 줄임')).map(([n]) => n)).toEqual(['F4']);
    expect(FIELDS.filter(([, , , unit]) => unit !== '—').length).toBe(9);
    none(KNOWN.filter(([, , ok]) => !ok()).map(([j, why]) => `${j} 지금 꼴이 아님: ${why}`));
  });

  it('(마) 칸 도움 글이 사전 넷(en·ja·zh-CN·de)에 모두 있다', () => {
    const bad: string[] = [];
    for (const l of ['en', 'ja', 'zh-CN', 'de']) {
      const cat = JSON.parse(read(`site/locales/${l}.json`)) as Record<string, string>;
      for (const w of HELP) if (!cat[w]) bad.push(`${l}: 「${w}」 없음`);
    }
    none(bad);
  });
});

// ───────────────────────── 실제 앱 ─────────────────────────

/** 해석 워커 대신(같은 해석 함수 — location331 꼴) */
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
/** 칸의 설명(aria-describedby가 가리키는 글들) */
const described = (el: Element | null | undefined): string =>
  tidy(
    (el?.getAttribute('aria-describedby') ?? '')
      .split(/\s+/)
      .filter(Boolean)
      .map((id) => document.getElementById(id)?.textContent ?? '')
      .join(' '),
  );
const optionTexts = (s: HTMLSelectElement | undefined): string[] => [...(s?.options ?? [])].map((o) => tidy(o.textContent));

describe('333차 실제 앱: 설정·입력 칸마다 이름·설명·단위·항목·title이 그 자리에서 닿고, 넘는 값을 끝 값으로 바꾸지 않는다', () => {
  let root: HTMLElement;
  let app: StepApp;
  const saved = { worker: g.Worker, getContext: HTMLCanvasElement.prototype.getContext, rect: Element.prototype.getBoundingClientRect, ro: g.ResizeObserver, mm: g.matchMedia };
  const inner = (): { panel: { setTab(t: PanelTab): void } } => app as unknown as { panel: { setTab(t: PanelTab): void } };

  beforeAll(async () => {
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(location331과 같은 목록)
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

  it('대화 상자(표시 설정·그림 저장)·속성 탭·모델 트리 거르기·단면·분해·측정 막대의 칸이 표대로 도움을 나른다', async () => {
    const bad: string[] = [];
    const dlgSelects = (): HTMLSelectElement[] => [...document.querySelectorAll<HTMLSelectElement>('dialog.dlg select.dlg-select')];

    // ── F1~F3 표시 설정: 길이 단위·곡면 품질은 밑 안내 글을 설명으로, 소수 자리는 항목 0~6뿐(J1) ──
    app.showDisplaySettings();
    await settle();
    const [unit, dec, quality] = dlgSelects();
    if (JSON.stringify(dlgSelects().map((s) => s.getAttribute('aria-label'))) !== JSON.stringify(['길이 단위', '소수 자리', '곡면 품질'])) bad.push(`표시 설정 칸 이름: ${dlgSelects().map((s) => s.getAttribute('aria-label'))}`);
    if (described(unit) !== '측정(3D 보기 위 글자 포함)·면 정보·속성·단면 값에 씁니다.') bad.push(`F1 길이 단위 설명: 「${described(unit)}」`);
    if (!optionTexts(unit).includes('밀리미터 (mm)') || !optionTexts(unit).includes('인치 (in)')) bad.push(`F1 길이 단위 항목: ${optionTexts(unit)}`);
    if (dec?.hasAttribute('aria-describedby') || JSON.stringify(optionTexts(dec)) !== JSON.stringify(['0', '1', '2', '3', '4', '5', '6'])) bad.push(`F2 소수 자리(J1 — 설명 없음·항목 0~6): ${dec?.getAttribute('aria-describedby')} · ${optionTexts(dec)}`);
    if (!described(quality).includes('다시 삼각화') || !optionTexts(quality).some((t) => t.includes('10°'))) bad.push(`F3 곡면 품질: 「${described(quality)}」 · ${optionTexts(quality)}`);
    closeDialog();

    // ── F4~F6 그림 저장: 크기는 실제 화소 항목·한도 안내(끝 값으로 줄임이 넣기 전에 보임), 바탕·덧그림은 항목 글 ──
    app.showImageDialog();
    await settle();
    const [scale, bg, ov] = dlgSelects();
    if (JSON.stringify(dlgSelects().map((s) => s.getAttribute('aria-label'))) !== JSON.stringify(['크기', '바탕', '덧그림'])) bad.push(`그림 저장 칸 이름: ${dlgSelects().map((s) => s.getAttribute('aria-label'))}`);
    if (!described(scale).includes('4096 × 4096') || optionTexts(scale).length !== 4 || !optionTexts(scale).every((t) => t.includes('×'))) bad.push(`F4 크기: 「${described(scale)}」 · ${optionTexts(scale)}`);
    if (JSON.stringify(optionTexts(bg)) !== JSON.stringify(['화면 바탕', '투명(PNG 알파)'])) bad.push(`F5 바탕 항목: ${optionTexts(bg)}`);
    if (JSON.stringify(optionTexts(ov)) !== JSON.stringify(['측정·좌표축·단면 표시 담기', '형상만'])) bad.push(`F6 덧그림 항목: ${optionTexts(ov)}`);
    closeDialog();

    // ── F7·F8 속성 탭: 재질 항목은 밀도(예시)를, 밀도 칸은 이름·이름표에 단위 — 0은 거절 알림(0.01로 바꾸지 않음) ──
    inner().panel.setTab('props');
    await settle();
    const body = root.querySelector('#panel-body');
    const mat = body?.querySelector<HTMLSelectElement>('select.dlg-select[aria-label="재질(밀도가 없는 부품)"]') ?? undefined;
    const mats = optionTexts(mat).slice(1);
    if (!mats.length || !mats.every((t) => t.endsWith('g/cm³'))) bad.push(`F7 재질 항목: ${optionTexts(mat)}`);
    const rho = body?.querySelector<HTMLInputElement>('input.dlg-input[type=number]');
    if (rho?.getAttribute('aria-label') !== '밀도 직접 입력(g/cm³)' || rho.min !== '0.01' || !tidy(rho.closest('label')?.textContent).includes('g/cm³')) bad.push(`F8 밀도 칸: ${rho?.getAttribute('aria-label')} · min ${rho?.min} · 이름표 「${tidy(rho?.closest('label')?.textContent)}」`);
    const before = app.doc!.density;
    if (rho) {
      rho.value = '0';
      rho.dispatchEvent(new Event('change'));
      await settle();
      if (app.doc!.density !== before || rho.value !== '') bad.push(`F8 밀도 0: 밀도 ${app.doc!.density}(그대로 ${before}이어야) · 칸 「${rho.value}」(되돌려야)`);
      if (!tidy(document.querySelector('.toasts')?.textContent).includes('0보다 큰 수를 쳐 넣으십시오(g/cm³)')) bad.push(`F8 밀도 0 거절 알림: 「${tidy(document.querySelector('.toasts')?.textContent)}」`);
    }

    // ── F17 모델 트리 거르기: 보이는 도움은 placeholder(= 이름 — J3) ──
    inner().panel.setTab('tree');
    await settle();
    const filter = root.querySelector<HTMLInputElement>('input.tree-filter');
    if (!filter || filter.placeholder !== '이름·자리 이름·제품 번호로 거르기' || filter.getAttribute('aria-label') !== filter.placeholder) bad.push(`F17 거르기 칸: placeholder 「${filter?.placeholder}」 · 이름 「${filter?.getAttribute('aria-label')}」`);

    // ── F9~F11 단면: 축 title, 밀대 값 글에 단위, 숫자 칸 설명 = 옆 단위 글, 모형 밖 위치도 그대로(끝 값으로 바꾸지 않음) ──
    app.setSectionAxis('x');
    await settle();
    const sec = root.querySelector<HTMLElement>('.section-bar');
    const axes = [...(sec?.querySelectorAll<HTMLElement>('[role=radio]') ?? [])];
    if (axes.length !== 3 || axes.some((b) => !b.title.endsWith('축에 수직인 평면'))) bad.push(`F9 단면 축 title: ${axes.map((b) => b.title)}`);
    const slider = sec?.querySelector<HTMLInputElement>('input.section-slider');
    if (slider?.getAttribute('aria-label') !== '단면 위치' || !/^X = \S+ mm$/.test(slider.getAttribute('aria-valuetext') ?? '')) bad.push(`F10 단면 밀대: ${slider?.getAttribute('aria-label')} · 「${slider?.getAttribute('aria-valuetext')}」`);
    const num = sec?.querySelector<HTMLInputElement>('#section-pos');
    if (described(num) !== 'mm' || num?.getAttribute('aria-labelledby') !== 'section-lbl section-pos') bad.push(`F11 단면 숫자 칸: 설명 「${described(num)}」 · 이름 ${num?.getAttribute('aria-labelledby')}`);
    if (num) {
      num.focus();
      num.value = '99999';
      num.dispatchEvent(new Event('change'));
      await settle();
      // 496차(결정(12-11 — 원칙: 물리적으로 뜻 있는 넉넉한 끝)): 모형 밖 위치는 걸지 않고 앞 위치를 지킨다 — 여전히 끝 값으로 바꾸지 않음
      const pos = app.viewer?.section?.position;
      if (pos !== 10 || num.min === '' || Number(num.max) >= 99999) bad.push(`F11 단면 99999: 위치 ${pos} · 칸 ${num.min}~${num.max}(앞 위치 10 그대로 — 끝 값으로 바꾸지 않고 칸 min·max가 받는 끝)`);
      num.blur();
    }
    const flip = sec?.querySelector<HTMLElement>('[aria-pressed]');
    if (!flip?.title) bad.push('F18 단면 뒤집기 title 없음');
    app.setSectionAxis(null);
    await settle();

    // ── F12~F15 분해: 밀대 값 글 %, 방식·방향 title, 거리 칸 title·이름·옆 단위 칸 ──
    app.toggleExplode(true);
    await settle();
    const ex = root.querySelector<HTMLElement>('.explode-bar');
    const exSlider = ex?.querySelector<HTMLInputElement>('input.explode-slider');
    // 켜면 앱이 정한 정도(50%)에서 시작한다 — 값 글은 보이는 % 글과 같은 글
    const exVal = tidy(ex?.querySelector('.explode-val')?.textContent);
    if (exSlider?.getAttribute('aria-label') !== '분해 정도' || !/^\d+%$/.test(exVal) || exSlider.getAttribute('aria-valuetext') !== exVal) bad.push(`F12 분해 밀대: ${exSlider?.getAttribute('aria-label')} · 「${exSlider?.getAttribute('aria-valuetext')}」 · 「${tidy(ex?.querySelector('.explode-val')?.textContent)}」`);
    const modes = [...(ex?.querySelectorAll<HTMLElement>('.explode-modes [role=radio]') ?? [])];
    const dirs = [...(ex?.querySelectorAll<HTMLElement>('.explode-axes [role=radio]') ?? [])];
    if (modes.length !== 2 || modes.some((b) => !b.title)) bad.push(`F13 분해 방식 title: ${modes.map((b) => b.title)}`);
    if (dirs.length !== 7 || dirs.some((b) => !b.title)) bad.push(`F14 분해 방향 title: ${dirs.length}개 · 빈 것 ${dirs.filter((b) => !b.title).length}`);
    const dist = ex?.querySelector<HTMLInputElement>('input.explode-num');
    if (!dist?.title.startsWith('옮긴 거리 — 수를 쳐 넣고 Enter') || dist.getAttribute('aria-label') !== '옮긴 거리(숫자)' || !dist.parentElement?.querySelector('.explode-unit')) bad.push(`F15 분해 거리 칸: title 「${dist?.title}」 · 이름 ${dist?.getAttribute('aria-label')}`);
    const presses = [...(ex?.querySelectorAll<HTMLElement>('.explode-move, .explode-snap') ?? [])];
    if (presses.length !== 2 || presses.some((b) => !b.title)) bad.push(`F18 분해 옮기기·스냅 title: ${presses.map((b) => b.title)}`);
    app.toggleExplode(false);
    await settle();

    // ── F16 측정 종류 title, F18 방향 잠금 title ──
    app.toggleMeasure(true);
    await settle();
    const kinds = [...root.querySelectorAll<HTMLElement>('.measure-bar .mb-kind [role=radio]')];
    if (kinds.length !== 2 || kinds.some((b) => !b.title)) bad.push(`F16 측정 종류 title: ${kinds.map((b) => b.title)}`);
    if (!root.querySelector<HTMLElement>('.measure-bar .mb-lock')?.title) bad.push('F18 방향 잠금 title 없음');
    app.toggleMeasure(false);
    await settle();

    none(bad);
  }, 30_000);
});
