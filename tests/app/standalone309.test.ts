// @vitest-environment jsdom
/**
 * 309차(재발 막기): 설치 앱(홈 화면에 더함·데스크톱 설치 — display-mode standalone, iOS navigator.standalone) 견딤. 그 창에는 주소창·뒤로 단추·새로 고침·탭이 없다.
 * 리드가 적어 둔 기준: (가) 브라우저 띠에 기대는 길 — 바깥 링크가 같은 창에서 열려 돌아올 길이 없거나, 「주소 막대에」 같은 안내 글이 있거나, 처음 화면으로 돌아갈 길이
 * 띠(뒤로·새로 고침)뿐이면 어김, (나) 설치 앱 파일 열기(manifest file_handlers + launchQueue)가 받은 파일을 열고 앞 문서와 엇갈리지 않는지, (다) 노치·홈 표시줄
 * 안전 영역, (라) 머리 색·상태 막대·첫 바탕, (마) 새 판·오류 알림이 앱 안 「새로 고침」을 주는지, (바) 고침이 보통 탭을 바꾸지 않는지.
 * README 개발 절 309차 문단·.runtime/r309 표(#1~#26)와 같은 번호. 고치기 전 실패: #5(독립 창에서 「주소 막대에 넣었습니다」·주소 바뀜), #6(처음 화면으로 돌아갈 길 없음 —
 * 「앱 설정」에 「새로 고침」 없음), #9(설치 앱으로 파일 여럿을 열면 첫 파일만 말없이 — STEP이 아니면 그 파일을 열다 실패), #17(대화 상자가 안전 영역 밖까지).
 * - 1부 소스 글: 바깥 링크마다 target·rel, 쪽을 떠나는 길 0(새 창+noopener window.open은 표 OPENS — IFC 뷰어 단추, PR #502), 붙은 띠·고정 요소마다 안전 영역 표,
 *   manifest·메타 값, 앱 안 「새로 고침」 자리.
 * - 2부 실제 앱(StepApp — jsdom, main.ts 차례, 실제 코어·가짜 WebGL2, 해석은 가짜 Worker — dragdrop268 꼴): matchMedia `(display-mode: standalone)` 참(Android·데스크톱)·
 *   navigator.standalone 참(iOS)·둘 다 거짓(보통 탭) 세 꼴로 보기 링크 대체 길·앱 설정 메뉴·링크를 보고, launchQueue 가짜로 설치 앱 파일 열기(여럿·둘째·잇달아·주소만)를 본다.
 *   시험은 어긴 것 목록 전체를 메시지로 낸다.
 * - ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저(dragdrop268과 같은 목록). 13번: 기다림은 vi.waitFor(조건·상한)·마감 안 DOM 조용함뿐.
 *   18·19번: 가짜(matchMedia·navigator.standalone·launchQueue·Worker·WebGL2·page.reload)는 파일 끝에 모두 되돌리고, 시계는 공용 설정(file-end-timers)이 비운다.
 * src·index.html·manifest를 소스 글로 읽는다(ci-guard 12번).
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { StepApp } from '../../src/app/app';
import { closeDialog } from '../../src/app/dialog';
import * as dom from '../../src/app/dom';
import { isolateText } from '../../src/app/ftext';
import { CONTEXT_LOST_MESSAGE } from '../../src/app/gpucontext';
import { installLocalization } from '../../src/app/i18n';
import { parseStepFile } from '../../src/app/job';
import { closeMenu } from '../../src/app/menu';
import { packSceneNormals } from '../../src/app/normals';
import { errorText, type ParseOptions } from '../../src/app/protocol';
import { sampleStepText } from '../../src/app/sample';
import { fake2d, fakeGL } from './fakeview';

const ROOT = join(__dirname, '../..');
const read = (p: string): string => readFileSync(join(ROOT, p), 'utf8');
/** dir 아래 .ts 전부(저장소 기준 경로, 이름 차례) */
function tsFiles(dir: string): string[] {
  return readdirSync(join(ROOT, dir))
    .sort()
    .flatMap((f) => (statSync(join(ROOT, dir, f)).isDirectory() ? tsFiles(`${dir}/${f}`) : f.endsWith('.ts') ? [`${dir}/${f}`] : []));
}
const APP = read('src/app/app.ts');
const DOM = read('src/app/dom.ts');
const CSS = read('src/app/styles.css').replace(/\/\*[\s\S]*?\*\//g, '');
const INDEX = read('index.html');
const MANIFEST = JSON.parse(read('public/manifest.webmanifest')) as Record<string, unknown>;

/** `head {` 뒤 짝이 맞는 중괄호 안 글(없으면 빈 글) */
function blockOf(css: string, head: string): string {
  const at = css.indexOf(`${head} {`);
  if (at < 0) return '';
  let depth = 0;
  for (let i = css.indexOf('{', at); i < css.length; i++) {
    if (css[i] === '{') depth++;
    else if (css[i] === '}' && --depth === 0) return css.slice(css.indexOf('{', at) + 1, i);
  }
  return '';
}

const SAMPLE = new TextEncoder().encode(sampleStepText());
/** 끝나야 하는 상한(ms) */
const LIMIT_MS = 5_000;
/** 앱 원문(app.ts copyViewLink·firstFile) */
const LINK_BAR = '클립보드를 쓸 수 없어 주소 막대에 보기 링크를 넣었습니다.';
/** 파일 주소로 열기(openurl): 파일 링크 복사의 같은 대체 길(보기 링크와 같은 독립 창 판정) */
const FILE_LINK_BAR = '클립보드를 쓸 수 없어 주소 막대에 파일 링크를 넣었습니다.';
const LINK_BLOCKED = '클립보드를 쓸 수 없어 보기 링크를 복사하지 못했습니다.';
const oneOnly = (name: string): string => `한 번에 파일 하나만 엽니다 — ${isolateText(name)}을(를) 엽니다.`;
const RELOAD = '새로 고침';
/**
 * 새 창 window.open 자리(파일: 부름 — 새 창 '_blank'·'noopener'): 쪽을 떠나지 않고(새 창 링크 target=_blank·rel=noopener와 같은 꼴) 독립 창에서도 앱 창이 남는다.
 * IFC 뷰어 단추(PR #502): IFC 안내 오류 알림의 동작 단추(알림 동작은 단추 꼴 — 링크가 아님)가 OpenCAD IFC 뷰어를 화면 언어 쪽으로. 그 밖의 window.open은 쪽을 떠나는 길
 */
// 파일 주소로 열기(openurl): 다른 사이트 받기 실패 알림의 「원래 주소 열기」(받은 링크의 주소 — 새 창+noopener)
const OPENS = ["src/app/app.ts: window.open(ifcViewerUrl(screenLanguage()), '_blank', 'noopener')", "src/app/app.ts: window.open(e.page, '_blank', 'noopener')"];
/**
 * 같은 창으로 옮기는 자리(파일: 부름 — 앱 범위 안): 규격 부품 CAD 쪽(standard-parts/ — 앱 안 도구 쪽)의 「3D 뷰어에서 보기」 단추가 만든 STEP을 최근 문서 저장소에 넣은 뒤
 * 앱 뿌리(쪽 HTML의 뷰어 링크 — 그 언어 앱 주소) + ?recent=<id>로(앱 공유 받기와 같은 길). 도구 쪽과 앱 뿌리는 같은 앱 범위(manifest scope)라 독립 창에서도 앱 창 그대로 —
 * 그 밖의 location 바꿈은 그대로 쪽을 떠나는 길
 */
const MOVES = ['src/parts/page.ts: location.assign(url)'];

describe('309차 소스 글: 독립 창에서 띠에 기대는 길·안전 영역·머리 색', () => {
  // IFC 뷰어 단추(PR #502): window.open 0 → 새 창+noopener 표(OPENS) — 그 밖의 window.open(같은 창·opener 남김)은 그대로 쪽을 떠나는 길
  it('(가) 바깥 링크는 모두 새 창(target=_blank·rel=noopener — 내려받기 a[download]는 셈 밖), 쪽을 떠나는 길(새 창이 아닌 window.open·location 바꿈) 0 — 새 창 window.open은 표(IFC 뷰어 단추 하나), 같은 앱 범위 안 옮기기는 표(MOVES — 규격 부품 CAD 쪽 「3D 뷰어에서 보기」 하나), 다시 읽기는 dom.ts page 하나', () => {
    const bad: string[] = [];
    const links: string[] = [];
    const opens: string[] = [];
    const moved: string[] = [];
    for (const f of tsFiles('src'))
      for (const m of read(f).matchAll(/h\('a', \{([^}]*)\}/g)) {
        const attrs = m[1]!;
        if (/\bdownload:/.test(attrs)) continue;
        links.push(`${f}: ${/href: (\w+)/.exec(attrs)?.[1]}`);
        if (!/target: '_blank'/.test(attrs) || !/rel: '[^']*noopener[^']*'/.test(attrs)) bad.push(`${f}: 새 창이 아닌 링크 — ${attrs.trim()}`);
      }
    for (const f of tsFiles('src')) {
      const t = read(f).replace(/^\s*(?:\/\/|\*).*$/gm, '');
      const newTab = [...t.matchAll(/window\.open\([^\n]*?, '_blank', 'noopener'\)/g)].map((m) => `${f}: ${m[0]}`);
      opens.push(...newTab);
      if ((t.match(/window\.open\(/g) ?? []).length !== newTab.length) bad.push(`${f}: 쪽을 떠나는 길 — 새 창('_blank'·'noopener')이 아닌 window.open`);
      const moves = [...t.matchAll(/location\.assign\([^)\n]*\)/g)].map((m) => `${f}: ${m[0]}`);
      for (const m of moves) if (!MOVES.includes(m)) bad.push(`${m}: 쪽을 떠나는 길(표 밖 — 같은 앱 범위 안 옮기기는 MOVES에)`);
      for (const re of [/location\.replace\(/, /location\.href = /])
        if (re.test(t)) bad.push(`${f}: 쪽을 떠나는 길 ${re}`);
      moved.push(...moves);
      if (/location\.reload\(\)/.test(t) && f !== 'src/app/dom.ts') bad.push(`${f}: page.reload 밖의 다시 읽기`);
    }
    if (!DOM.includes('export const page = { reload: (): void => location.reload() };')) bad.push('dom.ts page.reload 자리 없음');
    expect([links, opens, moved, bad], bad.join('\n')).toEqual([['src/app/app.ts: TOOLS_URL', 'src/app/app.ts: REPO_URL'], OPENS, MOVES, []]);
  });

  it('(가)(나)(마) 독립 창 판정 하나로 보기 링크 대체 길·앱 설정 「새로 고침」을 가르고, 설치 앱 파일 열기는 끌어 놓기와 같은 firstFile, 새 판·받지 못한 조각 알림은 앱 안 「새로 고침」', () => {
    const bad: string[] = [];
    const need: [string, RegExp][] = [
      // #5·#6 판정 — 홈 화면·설치 앱 창(Android·데스크톱 display-mode, iOS navigator.standalone), 부를 때마다 지금 값
      ['판정 함수', /function standaloneWindow\(\): boolean \{\s*return \(typeof matchMedia === 'function' && matchMedia\('\(display-mode: standalone\)'\)\.matches\) \|\| \(navigator as \{ standalone\?: boolean \}\)\.standalone === true;\s*\}/],
      // #5 주소 막대가 없는 창(넣은 화면·독립 창)은 주소를 바꾸지 않고 「복사하지 못했습니다」
      ['보기 링크 대체 길', /const noBar = isFramed\(\) \|\| standaloneWindow\(\);\s*if \(!noBar\) history\.replaceState\(history\.state, '', url\);\s*this\.toast\(\[noBar \? '클립보드를 쓸 수 없어 보기 링크를 복사하지 못했습니다\.' : '클립보드를 쓸 수 없어 주소 막대에 보기 링크를 넣었습니다\.', \.\.\.cut\], 'warn', ms, act\);/],
      // 파일 주소로 열기(openurl): 파일 링크 복사도 같은 판정
      ['파일 링크 대체 길', /const noBar = isFramed\(\) \|\| standaloneWindow\(\);\s*if \(!noBar\) history\.replaceState\(history\.state, '', url\);\s*this\.toast\(noBar \? '클립보드를 쓸 수 없어 파일 링크를 복사하지 못했습니다\.' : '클립보드를 쓸 수 없어 주소 막대에 파일 링크를 넣었습니다\.', 'warn'\);/],
      // #6 처음 화면(최근 문서)으로 돌아갈 길·다시 읽기 — 독립 창에서만
      ['앱 설정 새로 고침', /\.\.\.\(standaloneWindow\(\) \? \[\{ label: '새로 고침', run: \(\) => page\.reload\(\) \}\] : \[\]\),\s*\], '앱 설정'\);/],
      // #9 설치 앱 파일 열기
      ['launchQueue openFiles(555차 — 조립과 부품 파일, 아니면 firstFile)', /consumeLaunchFiles\(\(files\) => void this\.openFiles\(files\)\);/],
      // #23·#24(301차 — 지킴)
      ['새 판 알림 새로 고침', /\{ label: '새로 고침', run: \(\) => \(sw\.controller === was \? apply\(\) : page\.reload\(\)\) \}/],
    ];
    for (const [what, re] of need) if (!re.test(APP)) bad.push(`app.ts: ${what} 줄 없음 — ${re}`);
    if (!/\{ label: '새로 고침', run: reload \} : \{ label: '다시 시도'/.test(DOM)) bad.push('dom.ts: 받지 못한 조각 알림의 「새로 고침」 없음');
    // 「주소 막대」 원문은 보기 링크 대체 길 한 자리뿐(위 판정 뒤), 「새로 고치」·「주소창」을 시키는 글 0
    const bars = tsFiles('src').flatMap((f) => [...read(f).matchAll(/'[^'\n]*(?:주소 막대|주소창|새로 고치|뒤로 가기 단추)[^'\n]*'/g)].map((m) => `${f}: ${m[0]}`));
    // 파일 주소로 열기(openurl): 파일 링크 대체 길 한 자리 더(둘 다 위 판정 뒤)
    if (bars.length !== 2 || !bars[0]!.includes(LINK_BAR) || !bars[1]!.includes(FILE_LINK_BAR)) bad.push(`띠를 말하는 원문: ${JSON.stringify(bars)}`);
    // #25 그래픽 문맥 잃음은 스스로 되찾는다 — 새로 고침을 시키지 않음
    if (/새로 고/.test(CONTEXT_LOST_MESSAGE)) bad.push(`문맥 잃음 안내가 새로 고침을 시킴: ${CONTEXT_LOST_MESSAGE}`);
    // manifest: 독립 창·파일 열기·공유 받기·이미 열린 창으로
    const fh = (MANIFEST.file_handlers as { action: string; accept: Record<string, string[]> }[] | undefined)?.[0];
    const st = MANIFEST.share_target as { action?: string; method?: string } | undefined;
    const got = [MANIFEST.display, MANIFEST.start_url, MANIFEST.scope, fh?.action, Object.values(fh?.accept ?? {}).flat().includes('.stp'), st?.action, st?.method, (MANIFEST.launch_handler as { client_mode?: string } | undefined)?.client_mode];
    if (JSON.stringify(got) !== JSON.stringify(['standalone', './', './', './', true, './share-target', 'POST', 'focus-existing'])) bad.push(`manifest: ${JSON.stringify(got)}`);
    expect(bad, bad.join('\n')).toEqual([]);
  });

  it('(다) 붙은 띠·고정 요소 표: 제목 막대 위(독립 창)·상태 막대 아래·앱 좌우는 안전 영역, 3D 보기 안 띠는 그 사이 줄, 대화 상자는 독립 창에서 안전 영역 안 가운데, 화면 고정 요소는 표의 셋', () => {
    const bad: string[] = [];
    const rule = (sel: string): string => new RegExp(`(?:^|\\n)${sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\{([^}]*)\\}`).exec(CSS)?.[1] ?? '';
    const env = (side: string): string => `env(safe-area-inset-${side}, 0px)`;
    // #15·#14 늘(보통 탭도 — viewport-fit=cover)
    if (!rule('#app.app').includes(`padding-left: ${env('left')};`) || !rule('#app.app').includes(`padding-right: ${env('right')};`)) bad.push('#15 앱 좌우 안전 영역 없음');
    if (!rule('.statusbar').includes(`padding-bottom: ${env('bottom')};`)) bad.push('#14 상태 막대 아래 안전 영역 없음');
    // 앱 틀: 제목·도구·3D 보기·상태 막대 네 줄 — 3D 보기 안 띠(#16 분해·단면 막대·측정 띠·알림·덮개)는 위아래 막대 사이 줄 안
    if (!rule('#app.app').includes('grid-template-rows: auto auto minmax(0, 1fr) auto;')) bad.push('#16 앱 틀 줄이 바뀜 — 3D 보기 안 띠가 막대 사이인지 다시 볼 것');
    if (!/position: absolute;/.test(rule('.toasts')) || !/bottom: 12px;/.test(rule('.toasts'))) bad.push('#16 알림 칸이 3D 보기 안 아래가 아님');
    const sa = blockOf(CSS, '@media (display-mode: standalone)');
    // #13 제목 막대 위(iOS black-translucent — 상태 막대가 겹친다), 그 띠는 흰 상태 막대 글이 보이게 어두운 색
    for (const s of ['#app.app > .titlebar {', `padding-top: ${env('top')};`, `box-shadow: inset 0 ${env('top')} 0 #232830;`]) if (!sa.includes(s)) bad.push(`#13 독립 창 덩이에 ${s} 없음`);
    // #17 대화 상자(모달 — 화면 기준 가운데): 안전 영역 안 가운데, 높이는 둘을 뺀 만큼(.dlg 규칙이 이 덩이 뒤에 있어 dialog.dlg로 앞선다)
    const dlg = /dialog\.dlg \{([^}]*)\}/.exec(sa)?.[1] ?? '';
    for (const s of [`top: ${env('top')};`, `bottom: ${env('bottom')};`, `max-height: calc(100dvh - 32px - ${env('top')} - ${env('bottom')});`]) if (!dlg.includes(s)) bad.push(`#17 독립 창 대화 상자에 ${s} 없음`);
    if (!rule('.dlg').includes('max-height: calc(100dvh - 32px);')) bad.push('보통 탭 대화 상자 높이가 바뀜(바)');
    // 화면에 붙는 고정 요소(position: fixed — 새로 생기면 안전 영역을 보고 표에): #18 메뉴(menu.ts가 화면 안에 놓음 — 둠)·#19 언어 단추·목록(site-kit 몫)
    const fixed = [...CSS.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => /position: fixed/.test(m[2]!)).map((m) => m[1]!.trim());
    if (JSON.stringify(fixed) !== JSON.stringify(['.menu', '.language-control-floating', '.language-list'])) bad.push(`고정 요소 표 밖: ${JSON.stringify(fixed)}`);
    if (!/viewport-fit=cover/.test(/<meta name="viewport" content="([^"]+)"/.exec(INDEX)?.[1] ?? '')) bad.push('viewport-fit=cover 없음 — 안전 영역 값이 0');
    expect(bad, bad.join('\n')).toEqual([]);
  });

  it('(라) 머리 색·상태 막대·첫 바탕: manifest·메타·앱 어두운 테마 색이 같고, 홈 화면 메타 넷, 시작 전 어두운 바탕 = 앱 어두운 바탕', () => {
    const meta = (name: string): string | undefined => new RegExp(`<meta name="${name}" content="([^"]+)"`).exec(INDEX)?.[1];
    const bgDark = /:root\[data-theme='dark'\] \{[^}]*--bg-app: (#[0-9a-f]+);/.exec(CSS)?.[1];
    const got = {
      manifest: [MANIFEST.theme_color, MANIFEST.background_color],
      meta: [meta('theme-color'), meta('mobile-web-app-capable'), meta('apple-mobile-web-app-capable'), meta('apple-mobile-web-app-status-bar-style')],
      applyTheme: /setAttribute\('content', this\.theme === 'dark' \? '(#[0-9a-f]+)' : '(#[0-9a-f]+)'\)/.exec(APP)?.slice(1),
      boot: /@media \(prefers-color-scheme:dark\)\{body\{background:(#[0-9a-f]+)\}/.exec(INDEX)?.[1],
      bgDark,
    };
    expect(got).toEqual({
      manifest: ['#232830', '#232830'],
      meta: ['#232830', 'yes', 'yes', 'black-translucent'],
      applyTheme: ['#232830', '#ffffff'],
      boot: '#1e232a',
      bgDark: '#1e232a',
    });
  });
});

/** 해석 워커 대신(화면 쪽): 해석은 같은 해석 함수로, 검사는 붙잡아 둔다(dragdrop268 꼴) */
class FakeWorker {
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  onmessageerror: ((ev: unknown) => void) | null = null;
  terminated = false;
  readonly kind: 'parse' | 'check';
  constructor(_url: unknown, opts?: { name?: string }) {
    this.kind = opts?.name?.includes('check') ? 'check' : 'parse';
  }
  postMessage(m: { id: number; type: string; name?: string; bytes?: ArrayBuffer; options?: ParseOptions }): void {
    if (this.kind === 'check') return;
    setTimeout(() => {
      if (this.terminated) return;
      if (m.type === 'parse')
        void parseStepFile(m.name!, m.bytes!, () => {}, m.options).then(
          (result) => {
            packSceneNormals(result.scene);
            if (!this.terminated) this.onmessage?.({ data: { id: m.id, type: 'done', result } });
          },
          (e: unknown) => this.onmessage?.({ data: { id: m.id, type: 'error', message: String(e) } }),
        );
      else if (m.type === 'surfaces') this.onmessage?.({ data: { id: m.id, type: 'surfaces', data: null } });
    }, 0);
  }
  terminate(): void {
    this.terminated = true;
  }
}

/** 앱이 쓰는 꼴만 가진 파일(jsdom File에는 arrayBuffer가 없다 — 253차와 같음) */
function fileOf(name: string, bytes: Uint8Array): File {
  return {
    name,
    size: bytes.length,
    type: '',
    lastModified: 0,
    arrayBuffer: async () => bytes.slice().buffer,
    slice: (s?: number, e?: number) => ({ arrayBuffer: async () => bytes.slice(s, e).buffer }),
  } as unknown as File;
}

type G = Record<string, unknown>;
const g = globalThis as unknown as G;
/** 창 꼴: 보통 탭 · Android·데스크톱 설치 앱(display-mode standalone) · iOS 홈 화면(navigator.standalone) */
type Mode = 'tab' | 'standalone' | 'ios';
const scr = { mode: 'tab' as Mode };
const STANDALONE_Q = '(display-mode: standalone)';
function fakeMatchMedia(q: string): unknown {
  return {
    get matches() {
      return q === STANDALONE_Q && scr.mode === 'standalone';
    },
    media: q,
    onchange: null,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
    dispatchEvent: () => true,
  };
}
/** 설치 앱 파일 열기(launchQueue — 브라우저가 소비자에게 넘기는 꼴) */
type LaunchParams = { files?: { getFile(): Promise<File> }[]; targetURL?: string };
let consumer: ((p: LaunchParams) => void) | null = null;
const launch = (files: File[], targetURL?: string): void => consumer!({ files: files.map((f) => ({ getFile: async () => f })), ...(targetURL ? { targetURL } : {}) });

describe('309차 실제 앱: 독립 창(Android·데스크톱·iOS)과 보통 탭에서 보기 링크·처음 화면 길·설치 앱 파일 열기', () => {
  let root: HTMLElement;
  let app: StepApp;
  let unlocalize: (() => void) | null = null;
  let reloads = 0;
  /** 앱 알림(글 — 조각을 이음)·종류 */
  const toasts: [string, string][] = [];
  const saved = {
    worker: g.Worker,
    getContext: HTMLCanvasElement.prototype.getContext,
    rect: Element.prototype.getBoundingClientRect,
    ro: g.ResizeObserver,
    mm: g.matchMedia,
    lq: Object.getOwnPropertyDescriptor(globalThis, 'launchQueue'),
    standalone: Object.getOwnPropertyDescriptor(navigator, 'standalone'),
    href: location.href,
  };
  /** 잡히지 않은 약속 거부·예외(process·창) */
  const uncaught: string[] = [];
  const onRejection = (r: unknown): void => void uncaught.push(`unhandledRejection: ${errorText(r)}`);
  const onException = (e: unknown): void => void uncaught.push(`uncaughtException: ${errorText(e)}`);
  const onWindowError = (ev: ErrorEvent): void => void uncaught.push(`window error: ${ev.message}`);

  beforeAll(async () => {
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(dragdrop268과 같은 목록)
    await import('opencad-viewer3d/mergegl');
    await import('opencad-viewer3d/pickpreview');
    await import('../../src/app/viewerkit');
    await import('../../src/app/tangent');
    await import('../../src/app/export');
    await import('../../src/app/selink');
    await import('../../src/app/explodebar');
    await import('../../src/app/sample');
    await import('../../src/facesurf');
    process.on('unhandledRejection', onRejection);
    process.on('uncaughtException', onException);
    window.addEventListener('error', onWindowError);
    g.ResizeObserver = class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    };
    g.matchMedia = fakeMatchMedia;
    Object.defineProperty(navigator, 'standalone', { configurable: true, get: () => (scr.mode === 'ios' ? true : undefined) });
    Object.defineProperty(globalThis, 'launchQueue', { configurable: true, writable: true, value: { setConsumer: (fn: (p: LaunchParams) => void) => void (consumer = fn) } });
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
    vi.spyOn(dom.page, 'reload').mockImplementation(() => void reloads++);
    root = document.createElement('div');
    root.id = 'app';
    document.body.append(root);
    app = new StepApp(root);
    const realToast = app.toast.bind(app);
    vi.spyOn(app, 'toast').mockImplementation((msg, kind = 'info', ...rest) => (toasts.push([[msg].flat().join(' '), kind]), realToast(msg, kind, ...rest)));
    unlocalize = await installLocalization(root);
    await app.start();
  });

  afterAll(() => {
    closeMenu();
    closeDialog();
    unlocalize?.();
    root.remove();
    vi.restoreAllMocks();
    process.off('unhandledRejection', onRejection);
    process.off('uncaughtException', onException);
    window.removeEventListener('error', onWindowError);
    (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = saved.getContext;
    Element.prototype.getBoundingClientRect = saved.rect;
    g.ResizeObserver = saved.ro;
    g.matchMedia = saved.mm;
    g.Worker = saved.worker;
    // ci-guard 19번: 창 꼴 가짜를 거둔다(같은 조각의 다른 파일에 새지 않게)
    const put = (o: object, k: string, d: PropertyDescriptor | undefined): void => void (d ? Object.defineProperty(o, k, d) : Reflect.deleteProperty(o, k));
    put(navigator, 'standalone', saved.standalone);
    put(globalThis, 'launchQueue', saved.lq);
    scr.mode = 'tab';
    history.replaceState(null, '', saved.href);
  });

  const frame = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
  /** 그림 두 번 뒤 DOM이 40 ms 잇달아 조용할 때까지(마감 15 s — ci-guard 13번) */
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
  /** 조건이 설 때까지(상한) */
  const until = (what: string, ok: () => boolean): Promise<void> =>
    vi.waitFor(
      () => {
        if (!ok()) throw new Error(what);
      },
      { timeout: LIMIT_MS, interval: 10 },
    );
  /** 다 열었음: 문서 있음·여는 중 아님 */
  const opened = (name: string): boolean => app.doc?.name === name && !app.loading;
  /** 그 사이 띄운 알림 */
  async function shown(run: () => Promise<unknown>): Promise<[string, string][]> {
    const n = toasts.length;
    await run();
    await settle();
    return toasts.slice(n);
  }
  const themeBtn = (): HTMLButtonElement => root.querySelector<HTMLButtonElement>('button[aria-haspopup="menu"][aria-label="앱 설정"]')!;
  const menuLabels = (): string[] => [...document.querySelectorAll('.menu .menu-item .menu-label')].map((s) => s.textContent ?? '');

  it('(나) 설치 앱 파일 열기: 여럿이면 이름으로 열 만한 것과 「한 번에 파일 하나만」, 연 채 둘째 파일·잇달아 둘은 뒤 것만(엇갈림 0), 주소만 오는 열기는 연 문서 그대로', async () => {
    const bad: string[] = [];
    scr.mode = 'standalone';
    if (!consumer) bad.push('launchQueue 소비자를 걸지 않음');
    else {
      // #9 메모 글과 STEP을 함께 「연결 프로그램」으로 — 메모를 열다 실패하지 않고 STEP을 열고 무엇을 여는지 알린다
      const t1 = await shown(async () => {
        launch([fileOf('notes309.txt', new TextEncoder().encode('메모')), fileOf('b309.stp', SAMPLE)]);
        await until('b309.stp가 열리지 않음', () => opened('b309.stp') || toasts.some(([, k]) => k === 'error'));
      });
      if (!opened('b309.stp')) bad.push(`#9 여럿: 연 문서 ${app.doc?.name ?? '없음'} — 알림 ${JSON.stringify(t1)}`);
      if (!t1.some(([m]) => m === oneOnly('b309.stp'))) bad.push(`#9 여럿: 「한 번에 파일 하나만」 알림 없음 — ${JSON.stringify(t1)}`);
      // #10 연 채 둘째 파일(focus-existing — 같은 창 소비자가 다시)
      const t2 = await shown(async () => {
        launch([fileOf('c309.stp', SAMPLE)]);
        await until('c309.stp가 열리지 않음', () => opened('c309.stp'));
      });
      if (t2.some(([, k]) => k === 'error')) bad.push(`#10 둘째 파일 오류 알림 ${JSON.stringify(t2)}`);
      // #10 잇달아 둘(앞 것이 열리는 사이) — 뒤 것만 남고 늦게 끝난 앞 것이 덮지 않는다
      await shown(async () => {
        launch([fileOf('d309.stp', SAMPLE)]);
        launch([fileOf('e309.stp', SAMPLE)]);
        await until('e309.stp가 열리지 않음', () => opened('e309.stp'));
      });
      if (!opened('e309.stp')) bad.push(`#10 잇달아 둘: 남은 문서 ${app.doc?.name}`);
      // #11 파일 없이 주소만(아이콘 다시 누름) — 연 문서 그대로, 알림 0
      const t3 = await shown(async () => void consumer!({ targetURL: location.href }));
      if (!opened('e309.stp') || t3.length) bad.push(`#11 주소만: 문서 ${app.doc?.name} · 알림 ${JSON.stringify(t3)}`);
    }
    expect([bad, uncaught], bad.join('\n')).toEqual([[], []]);
  });

  it('(가)(바) 보기 링크가 클립보드에 막히면: 독립 창(Android·데스크톱·iOS)은 주소 그대로·「복사하지 못했습니다」, 보통 탭은 전처럼 주소 막대에 넣고 그렇게 알린다', async () => {
    const bad: string[] = [];
    if (!app.doc) bad.push('문서가 없음(앞 시험)');
    for (const mode of ['standalone', 'ios', 'tab'] as const) {
      scr.mode = mode;
      const href = location.href;
      const t = (await shown(() => app.copyViewLink())).map(([m]) => m);
      const tab = mode === 'tab';
      if (!t.some((m) => m.startsWith(tab ? LINK_BAR : LINK_BLOCKED))) bad.push(`${mode}: 알림 ${JSON.stringify(t)}${!tab && t.some((m) => m.startsWith(LINK_BAR)) ? ' — 없는 주소 막대에 넣었다고 알림' : ''}`);
      if ((location.href !== href) !== tab) bad.push(`${mode}: 주소 ${location.href === href ? '그대로' : `바뀜 ${location.href}`}`);
      history.replaceState(null, '', href);
    }
    expect([bad, uncaught], bad.join('\n')).toEqual([[], []]);
  });

  it('(가)(마)(바) 처음 화면(최근 문서)으로 돌아갈 길: 독립 창의 「앱 설정」 메뉴 끝에 「새로 고침」(누르면 다시 읽기 한 번), 보통 탭은 메뉴 그대로 — 바깥 링크는 늘 새 창', async () => {
    const bad: string[] = [];
    const base = ['어두운 테마로 바꾸기', '밝은 테마로 바꾸기'];
    for (const mode of ['standalone', 'ios', 'tab'] as const) {
      scr.mode = mode;
      closeMenu();
      themeBtn().click();
      const labels = menuLabels();
      const r0 = reloads;
      if (mode === 'tab') {
        if (labels.includes(RELOAD)) bad.push(`tab: 메뉴에 「새로 고침」이 생김 ${JSON.stringify(labels)}`);
        if (labels.length !== 4 || !base.includes(labels[0]!)) bad.push(`tab: 메뉴 ${JSON.stringify(labels)}`);
        closeMenu();
        continue;
      }
      if (labels.at(-1) !== RELOAD || labels.length !== 5) bad.push(`${mode}: 메뉴 ${JSON.stringify(labels)} — 끝에 「새로 고침」이 없음`);
      const item = [...document.querySelectorAll<HTMLButtonElement>('.menu .menu-item')].find((b) => b.textContent?.includes(RELOAD));
      item?.click();
      if (reloads !== r0 + (item ? 1 : 0) || (item && reloads !== r0 + 1)) bad.push(`${mode}: 「새로 고침」을 눌러 다시 읽기 ${reloads - r0}번`);
      closeMenu();
    }
    // #1 바깥 링크(제목 막대): 독립 창에서도 새 창 — 앱 창·연 문서 그대로
    const links = [...root.querySelectorAll<HTMLAnchorElement>('a[href]')].filter((a) => /^https?:/.test(a.href));
    for (const a of links) if (a.target !== '_blank' || !/\bnoopener\b/.test(a.rel)) bad.push(`링크 ${a.href}: target ${a.target} rel ${a.rel}`);
    if (links.length !== 2) bad.push(`바깥 링크 ${links.length}개(제목 막대 둘이어야)`);
    scr.mode = 'tab';
    expect([bad, uncaught], bad.join('\n')).toEqual([[], []]);
  });
});
