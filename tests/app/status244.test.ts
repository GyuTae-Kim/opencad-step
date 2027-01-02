// @vitest-environment jsdom
/**
 * 244차(WCAG 4.1.3 Status Messages — 재발 막기): 초점을 옮기지 않고 화면에 나타나는 상태 글(결과·진행·오류·찾은 수)은 화면 읽기에 알려져야 한다 —
 * role=status·role=alert·aria-live 칸 안에 들거나 같은 글을 그런 칸으로 알림(리드가 적어 둔 기준). 초점이 그 글로 옮겨 가는 것·사용자가 연 대화 상자 본문·
 * 너무 자주 바뀌는 칸(포인터를 따라 바뀜·백분율)은 셈 밖이고, 같은 글이 짧은 사이에 거듭 알려지면 고칠 거리.
 * - 감사 표(ROWS — README 개발 절 244차 문단): src 전체 .ts에서 상태 글을 쓰는 꼴 여섯(textContent·replaceChildren·innerHTML 대입, 'aria-live', role status·alert,
 *   알림 칸으로 보내는 say)을 파일마다 세어 표의 자리 수와 같다 — 새 자리가 생기면 표에 칸·갈래·알려지는가를 적어야 통과. 알림 칸을 띄우는 자리(toast·showError·fail)는
 *   243차 timing243의 셈(띄우는 자리 62 + 넘기는 자리 4)과 같은 수인지 그 시험도 읽어 견준다.
 * - 244차 고침: (F1) 이름 거르기 결과 수(「맞는 마디 {0}개 …」·「맞는 마디가 없습니다.」 — 다시 그린 본문의 새 줄이라 알리지 않았다)를 같은 글로 앱 알림 칸
 *   (상태 막대 안 role=status — 53차 「열었습니다」 칸)에 거르기 값이 바뀌어 다시 그렸을 때 한 번, (F2) 처음 화면 읽기 오류 칸은 알림 영역이 아니다(같은 글을 같은 차례 오류 알림
 *   role=alert가 알려 두 번 읽혔다), (F3) 패널 아래 띠(aria-live)는 만든 글이 그대로면 바꾸지 않는다(탭을 바꾸거나 다시 그릴 때마다 같은 고른 것을 다시 넣어 거듭 읽혔다 — 53차 측정 띠 글 칸 꼴).
 * - 248차: 주소로 받기의 받은 양은 단계 칸 밖 백분율 자리(L3·N5 근거 — 실제 받기 사건 시험은 remain248).
 * - 실제 앱(StepApp — jsdom)·실제 패널(나무 조각): 사건(거르기 칸 input·Esc, 탭 누름, 열기 오류) 뒤 알림 칸에 같은 글이 한 번만 드는지 MutationObserver로 센다.
 * src를 소스 글로 읽는다(ci-guard 12번 — 상태 글을 쓰는 줄·알림 칸 줄을 바꾸면 이 시험도).
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createDoc, type ProductNode, type StepDoc } from '../../src/app/doc';
import type { ParseResult } from '../../src/app/protocol';
import { Panel, type PanelHost } from '../../src/app/panel';
import * as TV from '../../src/app/treeview';
import * as PV from '../../src/app/panelview';
import { Fmt } from '../../src/app/display';
import { StepApp } from '../../src/app/app';

const ROOT = join(__dirname, '../..');
const read = (p: string): string => readFileSync(join(ROOT, p), 'utf8');
/** src 아래 .ts 전부(저장소 기준 경로, 이름 차례) */
function tsFiles(dir: string): string[] {
  return readdirSync(join(ROOT, dir))
    .sort()
    .flatMap((f) => (statSync(join(ROOT, dir, f)).isDirectory() ? tsFiles(`${dir}/${f}`) : f.endsWith('.ts') ? [`${dir}/${f}`] : []));
}
const SRC: [file: string, text: string][] = tsFiles('src').map((f) => [f, read(f)]);
const textOf = (file: string): string => SRC.find(([f]) => f === file)?.[1] ?? '';
/** 줄머리 주석(/** … *\/·//)을 뺀 코드 */
const codeOf = (t: string): string => t.replace(/^\s*\/\*[\s\S]*?\*\//gm, '').replace(/^\s*\/\/.*$/gm, '');

const APP = 'src/app/app.ts';
const PANEL = 'src/app/panel.ts';
const PVIEW = 'src/app/panelview.ts';
const KEYSNAP = 'src/app/keysnap.ts';
const BAR = 'src/app/explodebar.ts';
const SECT = 'src/app/sectionbar.ts';
const DOM = 'src/app/dom.ts';

/** 알림 칸(화면 읽기 프로그램이 바뀐 글을 알리는 칸) */
const LIVE = '[role=status], [role=alert], [role=log], [aria-live]:not([aria-live=off])';

// ───────────────────────── 감사 표 ─────────────────────────

/** 상태 글을 쓰는 꼴 */
type Pat = 'text' | 'children' | 'html' | 'live' | 'role' | 'say';
const PATS: Record<Pat, RegExp> = {
  text: /\.textContent\s*=(?!=)/g,
  children: /\.replaceChildren\(/g,
  html: /\.innerHTML\s*=(?!=)/g,
  live: /'aria-live'/g,
  role: /\brole: [^,}]*'(?:status|alert)'|setAttribute\('role', '(?:status|alert)'/g,
  say: /\.say\?\.\(|\bthis\.say\(/g,
};
/**
 * 알려지는가 — toast·status·alert·live: 그 칸이 알림 칸, same: 같은 글을 다른 알림 칸이 알림(이 칸은 알리지 않음 — 두 번 읽지 않게),
 * none: 알려지지 않음(둔 것 — 까닭), out: 셈 밖(포인터를 따라 바뀜·백분율·초점 칸의 값·이름표·정적·사용자가 고른 탭 본문)
 */
type Heard = 'toast' | 'status' | 'alert' | 'live' | 'same' | 'none' | 'out';
interface Row {
  id: string;
  what: string;
  kind: '결과' | '진행' | '오류' | '수' | '안내' | '이름표' | '정적';
  heard: Heard;
  /** 244차 고침(F1 거르기 결과 수·F2 처음 화면 오류 칸·F3 아래 띠 거듭) */
  fix?: 'F1' | 'F2' | 'F3';
  /** 쓰는 자리 수(「파일 꼴」 → 수) */
  sites: Record<string, number>;
  /** 근거 원문(파일·정규식 — 하나 이상) */
  proof: [file: string, re: RegExp][];
}
const ROWS: Row[] = [
  {
    id: 'L1',
    what: '알림 칸(.toasts aria-live polite — 알림마다 오류 role=alert·그 밖 role=status) — 띄우는 자리 62(243차 17갈래). 모달 상자가 열린 동안(상자 밖 inert)은 글 칸 사본을 상자 안 칸(dialog.ts dlg-say role=status)에도(481차)',
    kind: '결과',
    heard: 'toast',
    // 481차: 상자 안 알림 칸(role 1·dialogSay의 replaceChildren 1 — dialoglive481)
    sites: { [`${APP} live`]: 1, [`${APP} role`]: 1, ['src/app/dialog.ts role']: 1, ['src/app/dialog.ts children']: 1 },
    proof: [
      [APP, /this\.toasts = h\('div', \{ class: 'toasts', 'aria-live': 'polite' \}\);/],
      [APP, /role: kind === 'error' \? 'alert' : 'status'/],
      // 522차: 사본에서는 「전체 값 보기」 단추를 뺀다(보이지 않는 칸 — Tab이 닿지 않게)
      [APP, /if \(say && dialogOpen\(\)\) \{\n {6}const copy = say\.cloneNode\(true\);\n {6}if \(copy instanceof Element\) for \(const b of copy\.querySelectorAll\('button'\)\) b\.remove\(\);\n {6}dialogSay\(copy\);\n {4}\}/],
      ['src/app/dialog.ts', /const say = h\('div', \{ class: 'sr-only dlg-say', role: 'status' \}\);/],
      // 260차: 닫는 함수는 약하게 쥔다(WeakRef — 떠 있는 동안은 닫기 단추·시계가 쥔다)
      [DOM, /failing\.get\(msg\)\?\.deref\(\)\?\.\(\);/],
    ],
  },
  {
    id: 'L2',
    what: '화면 읽기 전용 칸(상태 막대 안 sr-only role=status) — 「{0}을(를) 열었습니다.」(53차)·앱 say(244차 — 거르기 결과 수)·띠도 패널 아래 띠도 읽지 않는 넓은 화면·패널 닫힘의 고른 결과(475차)',
    kind: '결과',
    heard: 'status',
    // 288차: 열기 끝 알림도 say로(children 2 → 1·say 1), say는 글을 span으로 넣고 한 번 그린 뒤 읽게(dom.ts hearLate — 같은 글을 다시 알려도 읽힘)
    // 582차: 떼는 차례를 찾기 시작함(분해 막대가 WayHost.say로 — app.ts 한 자리)
    // 475차: refreshBar가 띠 글 조각(노드)을 say로(say 1 → 2 — 넓은 화면·마우스·패널 닫힘의 고른 면·부품 결과, 만든 글이 바뀔 때만 — selectlive475)
    sites: { [`${APP} role`]: 1, [`${APP} children`]: 1, [`${APP} say`]: 3, 'src/app/holesview.ts say': 1, 'src/app/sectionview.ts say': 1 },
    proof: [
      [APP, /private readonly sayEl = h\('div', \{ class: 'sr-only', role: 'status' \}\);/],
      // 482차: say 둘째 인자 dlg — 모달 상자가 열렸으면 상자 안 알림 칸(dialog.ts dialogSay)에도 사본, 다시 삼각화 열기 끝은 거짓(알림 상자 사본 하나만 — dialogsay482)
      [APP, /this\.say\(`\$\{isolateText\(name\)\}을\(를\) 열었습니다\.`, !carry\);/],
      [APP, /\n {2}say\(text: string \| Node\[\], dlg = true\): void \{\n {4}const t = h\('span', \{\}, \.\.\.\(typeof text === 'string' \? \[text\] : text\)\);\n[\s\S]*?\n {4}if \(dlg && dialogOpen\(\)\) dialogSay\(t\.cloneNode\(true\)\);\n[\s\S]*?\n {4}hearLate\(\[t\]\);\n {4}this\.sayEl\.replaceChildren\(t\);\n {2}\}\n/],
      [APP, /if \(this\.barSrc !== was && !this\.panelOpen && !this\.narrow\?\.matches && !this\.touch && \(mode === 'select' \|\| \(mode === 'face' && !many && !!\(d\.face \|\| d\.edge\)\)\)\) this\.say\(\[\.\.\.this\.measureText\.cloneNode\(true\)\.childNodes\]\);/],
      [APP, /const status = h\('footer', \{ class: 'statusbar' \}, this\.statusDoc, this\.statusSnap, this\.statusSel, this\.sayEl\);/],
    ],
  },
  {
    id: 'L3',
    what: '여는 중 덮개 단계 칸(role=status) — 단계가 바뀔 때만, 숨었던 카드는 빈 칸을 그린 뒤 첫 글(157차). 248차: 주소 받기의 받은 양은 단계 글 밖(N5 자리 — 전에는 「파일 받는 중 ({받은 양})」이 80 ms마다 다시 알림)',
    kind: '진행',
    heard: 'status',
    sites: { [`${APP} role`]: 1, [`${APP} children`]: 2 },
    proof: [
      [APP, /this\.busyStage = h\('div', \{ class: 'busy-stage', role: 'status' \}\);/],
      [APP, /if \(this\.busyStage\.dataset\.stage !== l\.stage\) \{/],
      [APP, /stage: stageLabel\(got \? '받기' : stage\), amount: got \? stage\.slice\(3\) : undefined/],
    ],
  },
  {
    id: 'L4',
    what: '측정 띠 글 칸(aria-live polite) — 거리·dx·dy·dz·잠금 안내·면 치수·고른 부품 이름·안내, 만든 글이 그대로면 바꾸지 않음(53차)',
    kind: '결과',
    heard: 'live',
    sites: { [`${APP} live`]: 1, [`${APP} children`]: 1 },
    proof: [
      [APP, /this\.measureText = h\('div', \{ class: 'mb-text', 'aria-live': 'polite' \}\);/],
      [APP, /if \(src !== this\.barSrc\) \{\s*this\.barSrc = src;\s*this\.measureText\.replaceChildren\(\.\.\.t\.childNodes\);/],
    ],
  },
  {
    id: 'L5',
    what: '격리 띠 이름표·이름 칸(role=status — 145차) — 격리가 바뀔 때만 맞춤',
    kind: '결과',
    heard: 'status',
    sites: { [`${APP} role`]: 2, [`${APP} text`]: 2 },
    proof: [
      [APP, /this\.isoText = h\('span', \{ class: 'iso-text', role: 'status', 'data-i18n-ui': '' \}\);/],
      [APP, /this\.isoLabel = h\('span', \{ class: 'iso-label', role: 'status' \}, '이것만 보기'\);/],
    ],
  },
  {
    id: 'L5b',
    what: '조립 자리를 다 놓지 못한 문서의 띠(608차, role=status) — 문서를 보인 뒤 새로 만들어 넣고, 한 번 그린 뒤의 글로 알린다(hearLate)',
    kind: '결과',
    heard: 'status',
    sites: { ['src/app/placed.ts role']: 1 },
    proof: [['src/app/placed.ts', /hearLate\(\[line\]\);\s*say\.append\(line\);/]],
  },
  {
    id: 'L6',
    what: '패널 아래 띠(aria-live — 측정·여러 개 띠가 보이는 동안 off, 53·147차) — 고른 것·점·법선·치수·측정 결과. 244차: 만든 글이 그대로면 바꾸지 않음',
    kind: '결과',
    heard: 'live',
    fix: 'F3',
    sites: { [`${PANEL} live`]: 2, [`${PANEL} children`]: 1 },
    proof: [
      [PANEL, /this\.foot = h\('div', \{ class: 'panel-foot', 'aria-live': 'polite', hidden: true \}\);/],
      [PANEL, /const src = lines\.map\(\(l\) => l\.outerHTML\)\.join\(''\);\s*if \(src === this\.footSrc\) return;\s*this\.footSrc = src;/],
      [APP, /this\.panel\.footLive\(!\(mode === 'measure' \|\| many \|\| \(!!mode && \(!!this\.narrow\?\.matches \|\| this\.touch\)\)\)\);/],
    ],
  },
  {
    id: 'L7',
    what: '가상 커서 알림 칸(aria-live polite — 후보·찍은 점·측정·고름·잠금, 같은 프레임 두 글은 한 글로 216차, 언어를 바꾸면 비움 230차) + 마우스 Tab 돌리기 차례(118차)',
    kind: '결과',
    heard: 'live',
    sites: { [`${KEYSNAP} live`]: 1, [`${KEYSNAP} text`]: 3, [`${APP} text`]: 1 },
    proof: [
      [KEYSNAP, /const live = h\('div', \{ class: 'sr-only', 'aria-live': 'polite', 'data-i18n-skip': '' \}\);/],
      [KEYSNAP, /live\.textContent = lead && a\.reason === 'refresh' \? lead \+ gap \+ t : t;/],
      [APP, /if \(text === this\.hoverSnapText\) return;/],
      [APP, /if \(c\) this\.keySnap!\.live\.textContent = c\.said;/],
    ],
  },
  {
    id: 'L8',
    what: '간섭 검사 오류 줄(role=alert — 워커 알림으로 갈아 끼울 때만 143차, 패널이 그 탭을 안 보이면 알림 칸 오류만 156차)',
    kind: '오류',
    heard: 'alert',
    // 557차: 구멍 찾기 오류 줄도 같은 꼴
    sites: { [`${PVIEW} role`]: 1, 'src/app/holesview.ts role': 1 },
    proof: [
      [PVIEW, /role: fresh && 'alert'/],
      ['src/app/holesview.ts', /role: fresh && 'alert'/],
      [PANEL, /if \(err && !\(this\.open && d\?\.panelTab === 'tree'\)\) this\.host\.toast\?\.\(\['검사하지 못했습니다:', err\], 'error', 9000\);/],
    ],
  },
  {
    id: 'L9',
    what: '처음 화면 읽기 오류 칸 — 같은 글을 같은 차례 오류 알림(L1 role=alert)이 알림. 244차: 알림 영역이 아님(남아 보이는 칸 — 243차 E1 「다른 자리」)',
    kind: '오류',
    heard: 'same',
    fix: 'F2',
    sites: { [`${APP} children`]: 1 },
    proof: [
      [APP, /this\.startError = h\('div', \{ class: 'start-error', hidden: true, 'data-i18n-ui': '' \}\);/],
      // 504차: showError 시간 인자 ms(기본 9초 — IFC·다른 사이트 갈래만 24시간, soleaction504)
      [APP, /const close = this\.toast\(parts, 'error', ms, action\);\s*this\.errorCloses\.push\(close\);\s*this\.updateAll\(\);/],
    ],
  },
  // 파일 주소로 열기(openurl): 「주소로 열기」 상자의 까닭 글 칸(role=alert — 받지 않는 주소를 낼 때만 글을 넣음, 상자 안이라 알림 칸 대신)
  {
    id: 'L10',
    what: '「주소로 열기」 상자 까닭 글(p.dlg-error role=alert — 받지 않는 주소를 낸 때만 글, 칸에 aria-invalid·설명 이음)',
    kind: '오류',
    heard: 'alert',
    sites: { [`${APP} text`]: 1, [`${APP} role`]: 1 },
    proof: [
      [APP, /const say = h\('p', \{ class: 'dlg-error', id: errorId, role: 'alert', 'data-i18n-ui': '', hidden: true \}\);/],
      [APP, /say\.textContent = OPEN_REFUSED\[t\.reason\];/],
    ],
  },
  // 566차: 앞 판과 견주기 — 단계가 바뀔 때와 끝날 때만 상태 줄에, 오갈 때 차례를 「3 / 12」 칸에(같은 글이면 다시 쓰지 않음)
  {
    id: 'L11',
    // 570차: 차이 보고서를 만드는 중(시작할 때 한 번 — 나아간 수는 숨겨 읽지 않고 진행 막대의 값으로)
    what: '견주기 탭의 상태 줄(role=status — 읽는 단계 · 결과, 방금 실패했을 때만 role=alert)과 오가는 줄의 차례 칸(role=status), 차이 보고서를 만드는 중(role=status)',
    kind: '결과',
    heard: 'status',
    sites: { ['src/app/compareview.ts role']: 3, ['src/app/compareview.ts text']: 3 },
    proof: [
      ['src/app/compareview.ts', /if \(p && p\.dataset\.stage !== stage\) \{\n\s*p\.dataset\.stage = stage;\n\s*p\.textContent = stage;/],
      ['src/app/compareview.ts', /if \(count\.dataset\.at !== now\) count\.textContent = count\.dataset\.at = now;/],
      ['src/app/compareview.ts', /role: failed \? this\.fresh && 'alert' : 'status'/],
      ['src/app/compareview.ts', /class: 'cmp-making', role: 'status' \}, h\('span', \{\}, '차이 보고서를 만드는 중'\), ' ', h\('span', \{ class: 'cmp-made', 'aria-hidden': 'true' \}/],
    ],
  },
  {
    id: 'N1',
    what: '이름 거르기 결과 수(「맞는 마디 {0}개 (조상 마디와 함께 보입니다)」·1개 열쇠·「맞는 마디가 없습니다.」) — 244차: 같은 글을 L2로(거르기 값이 바뀌어 다시 그렸을 때 한 번)',
    kind: '수',
    heard: 'status',
    fix: 'F1',
    sites: { [`${PANEL} say`]: 1 },
    proof: [
      [PANEL, /this\.filterNote = filtering \? \(res\.matches \? `맞는 마디 \$\{fmtCount\(res\.matches\)\}개 \(조상 마디와 함께 보입니다\)` : '맞는 마디가 없습니다\.'\) : '';/],
      [PANEL, /const filterInfo = this\.filterNote \? h\('p', \{ class: 'hint filter-info' \}, this\.filterNote\) : null;/],
      [PANEL, /if \(input\.value\.trim\(\) !== was\.trim\(\) && this\.doc === d && d\.panelTab === 'tree' && this\.filterNote\) this\.host\.say\?\.\(this\.filterNote\);/],
      [PANEL, /\n {2}say\?\(text: string\): void;\n/],
    ],
  },
  {
    id: 'N2',
    what: '상태 막대 고른 것·측정 결과·잠금 안내 — 같은 글을 L4(띠가 보이는 화면)·L6(아래 띠)이 알림(53차 — 두 번 읽지 않게)',
    kind: '결과',
    heard: 'same',
    sites: { [`${APP} children`]: 1 },
    proof: [[APP, /this\.statusSel = h\('div', \{ class: 'status-sel', 'data-i18n-ui': '' \}\);/]],
  },
  {
    id: 'N3',
    what: '상태 막대 문서 칸 — 여는 중·화면에 올리는 중 백분율(자주 바뀜 — L3·진행 막대·열기 끝 L2), 문서 요약·빈 화면 안내(정적)',
    kind: '진행',
    heard: 'out',
    sites: { [`${APP} html`]: 1 },
    proof: [[APP, /this\.statusDoc = h\('div', \{ class: 'status-doc' \}\);/]],
  },
  {
    id: 'N4',
    what: '상태 막대·측정 띠 스냅 이름 — 포인터를 따라 바뀜(Tab 돌리기 차례만 L7), 276차: 끄는 동안 옮긴 거리 글의 값 칸(분해 손질 — aria-hidden 덧그림, 값 칸 통째 갈기), 288차: 측정 띠 잠금 안내(마우스를 따라 바뀌는 동안 — 알림 밖 빈 칸에 그 자리 글)',
    kind: '결과',
    heard: 'out',
    sites: { [`${APP} children`]: 1, [`${APP} text`]: 2, ['src/app/explodetool.ts text']: 1 },
    proof: [
      [APP, /this\.measureHoverEl = h\('span', \{ class: 'mb-hover', 'aria-hidden': 'true'/],
      [APP, /'aria-hidden': !!hover && 'true' \}, hover \? '' : lockText\)\);[\s\S]*?if \(hover\) this\.measureText\.lastChild!\.textContent = hover;/],
      ['src/app/explodetool.ts', /'aria-hidden': 'true' \}, \.\.\.lines\.map\(row\), \.\.\.tip\);[\s\S]*lb!\.vals\[i\]!\.textContent = v/],
    ],
  },
  {
    id: 'N5',
    what: '여는 중 덮개 백분율·248차 주소 받기의 받은 양(진행 막대 aria-valuenow — 알림 칸 밖)·파일 이름(정적)·562차 투영도 진행 알림의 백분율(aria-hidden — 알림 글은 한 번만 읽음)',
    kind: '진행',
    heard: 'out',
    sites: { [`${APP} text`]: 2, 'src/app/projectrun.ts text': 1 },
    // 350차(진행 표시 ③④): 값·글은 바뀔 때만 쓰고, 크기를 모르는 받기는 값 없는 막대(progress350)
    proof: [
      [APP, /if \(bar\.getAttribute\('aria-valuenow'\) !== now\) \{\n\s*if \(now === null\) bar\.removeAttribute\('aria-valuenow'\);\n\s*else bar\.setAttribute\('aria-valuenow', now\);/],
      [APP, /const pct = l\.amount \?\? \(l\.unknown \? '' : fmtPercent\(l\.fraction\)\);[\s\S]*?if \(\(bar\.getAttribute\('aria-valuetext'\) \?\? ''\) !== pct\) \{\n\s*this\.busyPct\.textContent = pct;/],
      ['src/app/projectrun.ts', /const pct = h\('span', \{ class: 'num', 'aria-hidden': 'true' \}, fmtPercent\(0\)\);/],
    ],
  },
  {
    id: 'N6',
    what: '분해 막대 값 글 — 밀대(초점 칸) aria-valuetext와 같은 글',
    kind: '정적',
    heard: 'out',
    sites: { [`${APP} text`]: 1 },
    proof: [[APP, /this\.explodeSlider\.setAttribute\('aria-valuetext', pct\);/]],
  },
  {
    id: 'N7',
    what: '분해 막대 단계 글(「단계 {0}/{1}」) — 둠: 밀대를 움직일 때 함께 바뀌는 보조 표시(밀대 값이 초점 칸으로 알려짐, 칸으로 알리면 밀대 값과 겹침)',
    kind: '진행',
    heard: 'none',
    // 582차: 떼는 차례를 찾는 동안(백분율째 — children 하나, 백분율만 바꾸는 text 하나)과 뺄 것이 없음 · 찾지 못함(text 하나). 찾기 시작은 L2의 say로, 두 결과는 알림 칸으로도 알린다
    // 587차: 조립 차례의 목록을 열었거나 고친 차례면 그 단계의 번호와 나아간 만큼(text 하나), 거기 적은 말(children 하나)
    sites: { [`${BAR} text`]: 4, [`${BAR} children`]: 2 },
    proof: [[BAR, /this\.stage = h\('span', \{ class: 'explode-stage', hidden: true \}\);/]],
  },
  {
    id: 'N8',
    what: '분해 거리 칸 오류 설명(aria-describedby — 242차) — 같은 글을 L1(경고)이 알림',
    kind: '오류',
    heard: 'same',
    sites: { [`${BAR} text`]: 2 },
    proof: [[BAR, /this\.distInput\.setAttribute\('aria-describedby', this\.distError\.id\);/]],
  },
  {
    id: 'N9',
    what: '분해 거리 칸·단면 막대 이름표·단위',
    kind: '이름표',
    heard: 'out',
    sites: { [`${BAR} text`]: 2, [`${SECT} text`]: 2 },
    proof: [[SECT, /this\.label\.textContent = st\.axis \? `\$\{st\.axis\.toUpperCase\(\)\} =` : '위치';/]],
  },
  {
    id: 'N10',
    what: '속성 탭 곡면 적분 진행(입체마다 바뀜 — 다 되면 값이 같은 줄에)',
    kind: '진행',
    heard: 'out',
    sites: { ['src/app/propsview.ts text']: 1 },
    // 350차(진행 표시 ④): 끝낸 입체 수가 바뀔 때만(progress350)
    proof: [['src/app/propsview.ts', /const t = `곡면 적분 계산 중\(입체 [^\n]*\n\s*if \(v && t !== said\) v\.textContent = said = t;/]],
  },
  {
    id: 'N11',
    what: '간섭 검사 진행(「검사 중…」·「겹친 부피 계산 중…」 — 진행마다 다시 그림, 결과 수는 L1·오류는 L8)',
    kind: '진행',
    heard: 'out',
    sites: {},
    proof: [
      [PVIEW, /h\('span', \{\}, '검사 중…'\)/],
      [APP, /this\.toast\(n \? \(inside \? `간섭 \$\{fmtCount\(n\)\}쌍을 찾았습니다/],
    ],
  },
  {
    id: 'N12',
    what: '패널 탭 본문의 「없음」·안내 글 — 사용자가 고른 탭 본문(탭에 초점)',
    kind: '안내',
    heard: 'out',
    sites: {},
    proof: [
      [PANEL, /'이 파일에는 제품 구조 정보가 없습니다\.'/],
      [PANEL, /this\.body\.setAttribute\('aria-labelledby', `tab-\$\{d\.panelTab\}`\);/],
    ],
  },
  {
    id: 'N13',
    what: '나무 「{0}줄 가운데 처음 {1}줄만 보입니다」 — 「더 보기」 뒤 결과는 늘어난 줄',
    kind: '안내',
    heard: 'out',
    sites: {},
    proof: [[PANEL, /줄 가운데 처음 \$\{fmtCount\(rows\.length\)\}줄만 보입니다/]],
  },
  {
    id: 'N14',
    what: '도구 막대 단추 글(이름 — 상태는 aria-pressed)',
    kind: '이름표',
    heard: 'out',
    sites: { ['src/app/toolbar.ts text']: 1 },
    // 276차: 마지막에 넣은 원문과 견준다(화면 글은 번역층·브라우저 쪽 번역이 옮긴 글 — pagetranslate276)
    proof: [['src/app/toolbar.ts', /if \(was !== label\) span\.textContent = label;/]],
  },
  {
    id: 'N15',
    what: '문서 이름·최근 문서 목록·앱 틀 — 374차: 시작 화면을 켜 둔 채 0시를 넘기면 최근 문서 줄 때 글을 그 자리에서 다시 씀(날짜가 붙을 뿐 — 알리지 않음, recentmidnight374)',
    kind: '정적',
    heard: 'out',
    sites: { [`${APP} text`]: 2, [`${APP} children`]: 2 },
    // 320차: 맨 앞 건너뛰기 단추(쪽 첫 Tab 칸 — 알림 칸 아님, bypass320)
    proof: [
      [APP, /root\.replaceChildren\(skip, title, this\.toolbar\.el, workspace, status, this\.fileInput\);/],
      [APP, /for \(const \[r, meta\] of rows\) meta\.textContent = recentMeta\(r, at, locale\);/],
    ],
  },
  {
    id: 'N16',
    what: '꾸밈 SVG·h() 도우미·패널 비우기',
    kind: '정적',
    heard: 'out',
    sites: { [`${DOM} text`]: 1, [`${DOM} html`]: 2, [`${BAR} html`]: 1, [`${SECT} html`]: 3, ['src/app/aim.ts html']: 1, [`${PANEL} html`]: 3 },
    proof: [[DOM, /else if \(k === 'text'\) el\.textContent = String\(v\);/]],
  },
  {
    id: 'N18',
    what: '견주기 목록(「보일 것」 상자의 결과 — 바로 아래)과 지금 차이의 세부(오가는 단추 바로 뒤 — 차례는 L11, 고른 부품은 아래 띠 L6이 알림), 단추 줄(570차 — 만드는 중은 L11)',
    kind: '안내',
    heard: 'out',
    sites: { ['src/app/compareview.ts children']: 3 },
    proof: [['src/app/compareview.ts', /h\('span', \{ class: 'cmp-at', role: 'status' \}\), h\('div', \{ class: 'cmp-here' \}\)/]],
  },
  {
    id: 'N22',
    what: '판금 전개도의 대화 상자(588차) — 찾는 중은 상태 줄(role=status), 찾지 못한 까닭과 받지 않은 수의 까닭 글은 role=alert. 나머지는 대화 상자의 본문(초점은 친 칸에 남고, 그 값이 바뀐다)',
    kind: '안내',
    heard: 'out',
    sites: { ['src/app/flatview.ts children']: 5, ['src/app/flatview.ts role']: 3, ['src/app/flatview.ts text']: 2 },
    proof: [
      ['src/app/flatview.ts', /role: 'status' \}, h\('span', \{\}, '판금 부품을 찾는 중…'\), count\)/],
      ['src/app/flatview.ts', /const wrong = h\('p', \{ class: 'dlg-error', role: 'alert', hidden: true \}\);/],
    ],
  },
  {
    id: 'N41',
    what: '드릴 프로그램의 대화 상자(608차) — 찾는 중과 지은 답의 한 줄(없는 값 · 도로 읽어 본 답)은 상태 줄(role=status), 찾지 못한 까닭과 받지 않은 수의 까닭 글은 role=alert. 규격마다의 까닭과 공구 칸, 그림, 지은 글은 대화 상자의 본문',
    kind: '안내',
    heard: 'out',
    sites: { ['src/app/drillview.ts children']: 13, ['src/app/drillview.ts role']: 4, ['src/app/drillview.ts text']: 6 },
    proof: [
      ['src/app/drillview.ts', /const told = h\('p', \{ class: 'dlg-text drill-told', role: 'status' \}\);/],
      ['src/app/drillview.ts', /const wrong = h\('p', \{ class: 'dlg-error', role: 'alert', hidden: true \}\);/],
    ],
  },
  {
    id: 'N40',
    what: '접는 차례의 대화 상자(607차) — 찾는 중과 찾은 답의 한 줄은 상태 줄(role=status), 찾지 못한 까닭과 받지 않은 수의 까닭 글은 role=alert. 걸음과 그림은 대화 상자의 본문이고 저장 단추 밑의 한 줄은 저장할 수 없는 까닭',
    kind: '안내',
    heard: 'out',
    sites: { ['src/app/foldview.ts children']: 8, ['src/app/foldview.ts role']: 4, ['src/app/foldview.ts text']: 4 },
    proof: [
      ['src/app/foldview.ts', /const told = h\('p', \{ class: 'dlg-text fold-told', role: 'status' \}\);/],
      ['src/app/foldview.ts', /const wrong = h\('p', \{ class: 'dlg-error', role: 'alert', hidden: true \}\);/],
    ],
  },
  {
    id: 'N34',
    what: '원판에 앉히기의 대화 상자(606차) — 찾는 중과 앉히는 중 · 멈춘 뒤의 말은 상태 줄(role=status), 찾지 못한 까닭과 받지 않은 수의 까닭 글은 role=alert. 나머지는 대화 상자의 본문(누른 단추에 초점이 남고, 그 배치가 바뀐다)',
    kind: '안내',
    heard: 'out',
    sites: { ['src/app/nestview.ts children']: 9, ['src/app/nestview.ts role']: 4, ['src/app/nestview.ts text']: 5 },
    proof: [
      ['src/app/nestview.ts', /const told = h\('p', \{ class: 'dlg-text nest-told', role: 'status' \}\);/],
      ['src/app/nestview.ts', /const wrong = h\('p', \{ class: 'dlg-error', role: 'alert', hidden: true \}\);/],
    ],
  },
  {
    id: 'N25',
    what: '끼움 표(591차) — 찾은 수는 say로, 벗어난 자리의 수는 상태 줄(role=status), 찾지 못한 까닭과 받지 않은 한계는 role=alert. 줄은 한계 칸 바로 아래에 다시 그리고, 지금 자리 「2 / 4」는 누른 단추 옆 칩(고른 것은 아래 띠가 읽힌다)',
    kind: '안내',
    heard: 'out',
    sites: { ['src/app/fitsview.ts children']: 2, ['src/app/fitsview.ts role']: 2, ['src/app/fitsview.ts say']: 1, ['src/app/findgroup.ts role']: 1, ['src/app/findgroup.ts text']: 2 },
    proof: [
      ['src/app/fitsview.ts', /const found = h\('p', \{ class: 'hint', role: 'status' \}\);/],
      ['src/app/fitsview.ts', /if \(fresh\) host\.say\?\.\(say\);/],
      ['src/app/fitsview.ts', /if \(set && told !== text\)/],
    ],
  },
  {
    id: 'N70',
    what: '기어의 이(630차) — 찾은 수는 say로, 펼친 맞물림의 답은 상태 줄(role=status), 받지 않은 압력각과 모듈은 role=alert. 짝을 고르면 그 칸과 펼친 줄의 답만 다시 그리고, 고른 것은 아래 띠가 읽힌다',
    kind: '안내',
    heard: 'out',
    sites: { ['src/app/gearpane.ts children']: 5, ['src/app/gearpane.ts role']: 2, ['src/app/gearview.ts children']: 1, ['src/app/gearview.ts say']: 1 },
    proof: [['src/app/gearview.ts', /if \(fresh\) host\.say\?\.\(say\);/], ['src/app/gearpane.ts', /role: 'status' \}, h\('b', \{\}, v\.head\)\)/]],
  },
  {
    id: 'N69',
    what: 'O링 자리(629차) — 찾은 수는 say로, 펼친 줄의 답은 상태 줄(role=status), 받지 않은 수와 공차는 role=alert. 답은 고친 칸 바로 아래에 다시 그리고, 고른 것은 아래 띠가 읽힌다',
    kind: '안내',
    heard: 'out',
    sites: { ['src/app/oringpane.ts children']: 5, ['src/app/oringpane.ts role']: 5, ['src/app/oringpane.ts say']: 2, ['src/app/oringpane.ts text']: 2, ['src/app/oringview.ts children']: 1, ['src/app/oringview.ts say']: 1 },
    proof: [['src/app/oringview.ts', /if \(fresh\) host\.say\?\.\(say\);/], ['src/app/oringpane.ts', /role: 'status' \}, h\('b', \{\}, v\.head\)\)/]],
  },
  {
    id: 'N33',
    what: '벤딩 표(602차) — 찾은 수는 say로, 받지 않은 늘어남 · 스프링백 · 척이 무는 길이는 role=alert. 줄과 두 표는 켠 상자 바로 아래에서 다시 그리고, 고른 것은 아래 띠가 읽힌다',
    kind: '안내',
    heard: 'out',
    sites: { ['src/app/bendview.ts children']: 3, ['src/app/bendview.ts role']: 1, ['src/app/bendview.ts say']: 1 },
    proof: [['src/app/bendview.ts', /if \(fresh\) host\.say\?\.\(say\);/]],
  },
  {
    id: 'N34',
    what: '벤딩 표의 앞 판(603차) — 찾는 중은 role=status, 찾지 못한 까닭은 role=alert. 견준 결과는 고른 칸 바로 아래의 줄마다 적힌다',
    kind: '안내',
    heard: 'out',
    sites: { ['src/app/bendwas.ts children']: 3, ['src/app/bendwas.ts role']: 2 },
    proof: [['src/app/bendwas.ts', /role: 'status' \}, '앞 판에서 굽힌 관과 봉을 찾는 중…'\)/]],
  },
  {
    id: 'N36',
    what: '용접 표의 앞 판(604차) — 찾는 중은 role=status, 찾지 못한 까닭은 role=alert. 견준 결과는 고른 칸 바로 아래의 줄마다 적힌다',
    kind: '안내',
    heard: 'out',
    sites: { ['src/app/weldwas.ts children']: 3, ['src/app/weldwas.ts role']: 2 },
    proof: [['src/app/weldwas.ts', /role: 'status' \}, '앞 판에서 맞닿은 가장자리를 찾는 중…'\)/]],
  },
  {
    id: 'N38',
    what: '깎기 표의 앞 판(605차) — 재는 중은 role=status, 재지 못한 까닭은 role=alert. 견준 결과는 고른 칸 바로 아래의 줄마다 적힌다',
    kind: '안내',
    heard: 'out',
    sites: { ['src/app/millwas.ts children']: 3, ['src/app/millwas.ts role']: 2 },
    proof: [['src/app/millwas.ts', /role: 'status' \}, '앞 판의 깎는 방향을 재는 중…'\)/]],
  },
  {
    id: 'N39',
    what: '3D 프린트 표(605차) — 잰 부품의 수는 say로, 받지 않은 조건과 판의 크기는 role=alert. 줄은 칸 바로 아래에서 다시 그린다',
    kind: '안내',
    heard: 'out',
    sites: { ['src/app/printview.ts children']: 2, ['src/app/printview.ts role']: 1, ['src/app/printview.ts say']: 1 },
    proof: [['src/app/printview.ts', /if \(fresh\) host\.say\?\.\(say\);/]],
  },
  {
    id: 'N37',
    what: '깎기 표(604차) — 잰 부품의 수는 say로, 받지 않은 한계와 깊이는 role=alert. 줄은 한계 칸 바로 아래에서 다시 그린다',
    kind: '안내',
    heard: 'out',
    sites: { ['src/app/millview.ts children']: 4, ['src/app/millview.ts role']: 1, ['src/app/millview.ts say']: 1 },
    proof: [['src/app/millview.ts', /if \(fresh\) host\.say\?\.\(say\);/]],
  },
  {
    id: 'N35',
    what: '용접 표(603차) — 찾은 수는 say로, 켠 이음의 합은 상태 칸(role=status), 받지 않은 길이와 값은 role=alert. 줄은 정한 칸 바로 아래에서 다시 그린다',
    kind: '안내',
    heard: 'out',
    sites: { ['src/app/weldview.ts children']: 4, ['src/app/weldview.ts role']: 2, ['src/app/weldview.ts say']: 1 },
    proof: [['src/app/weldview.ts', /const total = h\('div', \{ class: 'weld-total', role: 'status' \}\);/]],
  },
  {
    id: 'N29',
    what: '움직여 보기(597차) — 찾는 동안은 상태 줄(role=status), 끝나면 처음 걸리는 데를 say로, 찾지 못한 까닭과 받지 않은 범위는 role=alert. 줄과 칸은 다시 그린다. 지금 각 · 길이는 막대의 aria-valuetext가 읽힌다',
    kind: '안내',
    heard: 'out',
    sites: { ['src/app/moveview.ts children']: 18, ['src/app/moveview.ts role']: 6, ['src/app/moveview.ts say']: 1, ['src/app/moveview.ts text']: 1 },
    proof: [
      ['src/app/moveview.ts', /h\('p', \{ class: 'hint', role: 'status' \}, h\('span', \{\}, '걸리는 데를 찾는 중…'\)/],
      ['src/app/moveview.ts', /role: bad \? 'alert' : 'status'/],
      ['src/app/moveview.ts', /if \(fresh\) this\.host\.say\?\.\(said\.join\(' · '\)\);/],
    ],
  },
  {
    id: 'N30',
    what: '검사표(598차) — 여는 동안과 판정마다의 수, 이어 쓴 번호와 들인 값의 말은 상태 줄(role=status), 열지 못한 까닭과 받지 않은 공차 · 이름 · 일반 공차는 role=alert. 줄마다의 판정 칩은 다시 적고, 바뀐 수는 위의 상태 줄이 말한다',
    kind: '안내',
    heard: 'out',
    sites: { ['src/app/inspectview.ts children']: 4, ['src/app/inspectview.ts role']: 6, ['src/app/inspectview.ts say']: 3, ['src/app/inspectview.ts text']: 7 },
    proof: [
      ['src/app/inspectview.ts', /const sum = h\('p', \{ class: 'hint', role: 'status' \}\);/],
      ['src/app/inspectview.ts', /role: bad \? 'alert' : 'status'/],
      ['src/app/inspectview.ts', /if \(text === told\) return;/],
    ],
  },
  {
    id: 'N31',
    what: '공차 쌓기(599차) — 기억하거나 연 사슬과 넣은 잰 값의 말은 상태 줄(600차), 값을 바꾼 뒤의 새 범위와 더한 면의 수는 앱의 알리는 칸(say)이 말하고, 사슬이 되지 않는 까닭은 상태 줄(role=status), 받지 않은 값의 까닭은 role=alert. 두 면 사이를 이은 답은 상태 줄과 say(624차). 줄마다 고쳐 적는 공칭 · 흔드는 만큼은 그 범위와 함께 바뀌는 것',
    kind: '안내',
    heard: 'out',
    sites: { ['src/app/stackview.ts children']: 3, ['src/app/stackview.ts role']: 3, ['src/app/stackview.ts say']: 4, ['src/app/stackview.ts text']: 6 },
    proof: [
      ['src/app/stackview.ts', /if \(tell\) this\.host\.say\?\.\(\[first\.text, /],
      ['src/app/stackview.ts', /role: 'alert', hidden: true/],
    ],
  },
  {
    id: 'N56',
    what: '이어 움직이기(620차) — 끼움에서 축을 찾는 중 · 셈하지 않은 것 · 어디까지 움직이는지는 상태 줄(role=status — 이음을 고른 뒤), 더할 이음과 점을 고르지 않은 까닭은 role=alert. 부품마다의 줄과 그래프, 지금 자세의 각은 그 아래에 이어지는 글(막대의 값은 막대가 읽는다). 621차: 걸리는 데를 찾는 중은 상태 줄, 다 찾으면 어디서 걸리는지를 say로, 찾지 못한 까닭은 role=alert. 622차: 가까워지는 틈도 다 찾으면 say로, 받지 않은 잇수와 틈의 까닭은 role=alert',
    kind: '안내',
    heard: 'out',
    sites: { ['src/app/linkview.ts children']: 13, ['src/app/linkview.ts role']: 11, ['src/app/linkview.ts say']: 2, ['src/app/linkview.ts text']: 2 },
    proof: [
      ['src/app/linkview.ts', /h\('p', \{ class: 'hint', role: 'status' \}, '끼움에서 축을 찾는 중…'\)/],
      ['src/app/linkview.ts', /const wrong = h\('p', \{ class: 'dlg-error', role: 'alert', hidden: true \}\);/],
    ],
  },
  {
    id: 'N55',
    what: '손이 끼일 데(619차) — 찾는 중 · 비어 있는 값 · 물리는 데의 수는 상태 줄(role=status — 누른 뒤), 받지 않은 값의 까닭은 role=alert. 자리마다의 줄과 뺀 것의 수는 그 아래에 이어지는 글',
    kind: '안내',
    heard: 'out',
    sites: { ['src/app/pinchview.ts children']: 7, ['src/app/pinchview.ts role']: 4, ['src/app/pinchview.ts text']: 1 },
    proof: [
      ['src/app/pinchview.ts', /h\('p', \{ class: 'hint', role: 'status' \}, span\('물리는 데를 찾는 중…'\)/],
      ['src/app/pinchview.ts', /private readonly wrong = h\('p', \{ class: 'dlg-error', role: 'alert', hidden: true \}\);/],
    ],
  },
  {
    id: 'N54',
    what: '볼트 종류 줄이기(618차) — 재는 중 · 비어 있는 값 · 종류의 수는 상태 줄(role=status — 연 뒤 · 값을 바꾼 뒤), 받지 않은 한계와 읽지 못한 길이는 role=alert. 묶음과 볼트마다의 줄은 그 아래에 이어지는 글',
    kind: '안내',
    heard: 'out',
    sites: { ['src/app/boltlenview.ts children']: 10, ['src/app/boltlenview.ts role']: 6, ['src/app/boltlenview.ts text']: 1 },
    proof: [
      ['src/app/boltlenview.ts', /private readonly told = h\('p', \{ class: 'hint', role: 'status' \}\);/],
      ['src/app/boltlenview.ts', /private readonly wrong = h\('p', \{ class: 'dlg-error', role: 'alert', hidden: true \}\);/],
    ],
  },
  {
    id: 'N53',
    what: '전에 만든 부품 찾기(617차) — 읽는 단계와 다 본 뒤의 합 · 겹쳐 놓을 파일을 읽는 중은 상태 줄(role=status — 누른 뒤), 받지 않은 수 · 고른 부품이 없음 · 워커 멈춤은 role=alert. 찾은 것의 목록과 지금 읽는 파일의 이름은 그 아래에 이어지는 글',
    kind: '안내',
    heard: 'out',
    sites: { ['src/app/madeview.ts children']: 5, ['src/app/madeview.ts role']: 5, ['src/app/madeview.ts text']: 2 },
    proof: [
      ['src/app/madeview.ts', /h\('span', \{ role: 'status' \}, this\.step\.stage\)/],
      ['src/app/madeview.ts', /private readonly wrong = h\('p', \{ class: 'dlg-error', role: 'alert', hidden: true \}\);/],
    ],
  },
  {
    id: 'N52',
    what: '이 부품을 빼려면(616차) — 찾는 중과 답의 합 · 곧게 나오지 않음 · 지금 걸음은 상태 줄(role=status — 연 뒤 · 값이나 걸음을 바꾼 뒤), 받지 않은 수와 고른 부품이 없는 것은 role=alert. 걸음의 목록은 그 아래에 이어지는 글',
    kind: '안내',
    heard: 'out',
    sites: { ['src/app/pullview.ts children']: 8, ['src/app/pullview.ts role']: 8, ['src/app/pullview.ts say']: 4, ['src/app/pullview.ts text']: 2 },
    proof: [
      ['src/app/pullview.ts', /h\('p', \{ class: 'move-say', role: 'status' \}, `먼저 풀 볼트 /],
      ['src/app/pullview.ts', /private readonly wrong = h\('p', \{ class: 'dlg-error', role: 'alert', hidden: true \}\);/],
    ],
  },
  {
    id: 'N51',
    what: '칠할 넓이(615차) — 찾는 중과 칠할 넓이는 상태 줄(role=status — 연 뒤 · 값을 바꾼 뒤), 받지 않은 수와 고른 면이 없는 것은 role=alert. 나머지 합과 목록은 그 아래에 이어지는 글',
    kind: '안내',
    heard: 'out',
    sites: { ['src/app/coatview.ts children']: 5, ['src/app/coatview.ts role']: 5, ['src/app/coatview.ts say']: 4, ['src/app/coatview.ts text']: 2 },
    proof: [
      ['src/app/coatview.ts', /h\('p', \{ class: 'move-say', role: 'status' \}, h\('b', \{\}, `칠할 넓이 /],
      ['src/app/coatview.ts', /private readonly wrong = h\('p', \{ class: 'dlg-error', role: 'alert', hidden: true \}\);/],
    ],
  },
  {
    id: 'N49',
    what: '상자에 담기(614차) — 재고 담는 중과 답의 수는 상태 줄(role=status — 연 뒤 · 값을 바꾼 뒤), 넣는 차례도 상태 줄(밟은 뒤), 받지 않은 수와 묶지 못한 까닭은 role=alert',
    kind: '안내',
    heard: 'out',
    sites: { ['src/app/packview.ts children']: 9, ['src/app/packview.ts role']: 4, ['src/app/packview.ts text']: 2 },
    proof: [
      ['src/app/packview.ts', /private readonly told = h\('p', \{ class: 'hint', role: 'status' \}\);/],
      ['src/app/packview.ts', /private readonly wrong = h\('p', \{ class: 'dlg-error', role: 'alert', hidden: true \}\);/],
    ],
  },
  {
    id: 'N46',
    what: '들어 올릴 때(610차) — 기다리는 중과 매달린 자세는 상태 줄(role=status — 연 뒤 · 값을 바꾼 뒤), 더한 걸 자리의 수는 say로, 받지 않은 수와 더하지 못한 자리는 role=alert',
    kind: '안내',
    heard: 'out',
    sites: { ['src/app/liftview.ts children']: 7, ['src/app/liftview.ts role']: 5, ['src/app/liftview.ts say']: 1, ['src/app/liftview.ts text']: 1 },
    proof: [
      ['src/app/liftview.ts', /role: 'status' \}, h\('b', \{\}, tiltText\(x\.hang, f\)\)\)/],
      ['src/app/liftview.ts', /private readonly wrong = h\('p', \{ class: 'dlg-error', role: 'alert', hidden: true \}\);/],
    ],
  },
  {
    id: 'N48',
    what: '액이 고이는 데(612차) — 셈하는 중 · 답의 합 · 셈하지 않은 까닭은 상태 줄(role=status — 연 뒤 · 값이나 자세를 바꾼 뒤), 고른 자리의 번호와 양은 say로, 받지 않은 수는 role=alert',
    kind: '안내',
    heard: 'out',
    sites: { ['src/app/drainview.ts children']: 9, ['src/app/drainview.ts role']: 7, ['src/app/drainview.ts say']: 4, ['src/app/drainview.ts text']: 1 },
    proof: [
      ['src/app/drainview.ts', /\.\.\.\(i \? \{\} : \{ role: 'status' \}\) \}, h\('b', \{\}, s\)\)/],
      ['src/app/drainview.ts', /private readonly wrong = h\('p', \{ class: 'dlg-error', role: 'alert', hidden: true \}\);/],
    ],
  },
  {
    id: 'N47',
    what: '용접 토치(611차) — 대어 보는 중과 답의 수는 상태 줄(role=status — 연 뒤 · 치수를 바꾼 뒤), 받지 않은 치수는 role=alert',
    kind: '안내',
    heard: 'out',
    sites: { ['src/app/torchview.ts children']: 7, ['src/app/torchview.ts role']: 2, ['src/app/torchview.ts text']: 1 },
    proof: [
      ['src/app/torchview.ts', /private readonly told = h\('p', \{ class: 'hint', role: 'status' \}\);/],
      ['src/app/torchview.ts', /private readonly wrong = h\('p', \{ class: 'dlg-error', role: 'alert', hidden: true \}\);/],
    ],
  },
  {
    id: 'N46',
    what: '여러 공구를 한 번에 견주기(613차) — 대어 보는 중은 상태 줄(role=status — 누른 뒤), 셈하지 못한 까닭과 빈 이름의 까닭은 role=alert',
    kind: '안내',
    heard: 'out',
    sites: { ['src/app/wrenchtries.ts children']: 2, ['src/app/wrenchtries.ts role']: 3, ['src/app/wrenchtries.ts text']: 1 },
    proof: [
      ['src/app/wrenchtries.ts', /h\('span', \{ class: 'hint', role: 'status' \}, '대어 보는 중…'\)/],
      ['src/app/wrenchtries.ts', /h\('p', \{ class: 'dlg-error', role: 'alert' \}, this\.error\)/],
    ],
  },
  {
    id: 'N45',
    what: '조일 공구(609차) — 대어 보는 중과 답의 수는 상태 줄(role=status — 연 뒤 · 치수를 바꾼 뒤), 받지 않은 치수는 role=alert',
    kind: '안내',
    heard: 'out',
    sites: { ['src/app/wrenchview.ts children']: 10, ['src/app/wrenchview.ts role']: 2, ['src/app/wrenchview.ts text']: 1 },
    proof: [
      ['src/app/wrenchview.ts', /private readonly told = h\('p', \{ class: 'hint', role: 'status' \}\);/],
      ['src/app/wrenchview.ts', /private readonly wrong = h\('p', \{ class: 'dlg-error', role: 'alert', hidden: true \}\);/],
    ],
  },
  {
    id: 'N27',
    what: '체결 부품 표(593차) — 끼움 표와 같은 꼴(틀은 findgroup.ts): 찾은 수는 say로, 살펴볼 볼트의 수는 상태 줄(role=status), 찾지 못한 까닭과 받지 않은 한계는 role=alert',
    kind: '안내',
    heard: 'out',
    sites: { ['src/app/fastview.ts children']: 2, ['src/app/fastview.ts role']: 2, ['src/app/fastview.ts say']: 1 },
    proof: [
      ['src/app/fastview.ts', /const found = h\('p', \{ class: 'hint', role: 'status' \}\);/],
      ['src/app/fastview.ts', /if \(fresh\) host\.say\?\.\(say\);/],
      ['src/app/fastview.ts', /if \(told !== text\)/],
    ],
  },
  {
    id: 'N26',
    what: '가공 견적의 상자(592차) — 켠 부품의 수와 무게 · 금액의 합은 상태 줄(role=status), 찾지 못한 까닭과 받지 않은 값은 role=alert, 찾는 동안은 진행 막대(progress)가 읽힌다. 줄은 값 칸 아래에 다시 그린다. 저장하면 상자를 닫고 알림(L1)',
    kind: '안내',
    heard: 'out',
    sites: { ['src/app/quoteview.ts children']: 5, ['src/app/quoteview.ts role']: 3, ['src/app/quoteview.ts text']: 1 },
    proof: [
      ['src/app/quoteview.ts', /const total = h\('div', \{ class: 'quote-total num', role: 'status' \}\);/],
      ['src/app/quoteview.ts', /const wrong = h\('p', \{ class: 'dlg-error', role: 'alert', hidden: true \}\);/],
    ],
  },
  {
    id: 'N28',
    what: '두께와 구배(596차) — 재는 동안은 상태 줄(role=status), 끝나면 벗어난 자리의 수를 say로, 재지 못한 까닭과 받지 않은 한계는 role=alert. 줄과 칸은 다시 그린다',
    kind: '안내',
    heard: 'out',
    sites: { ['src/app/moldview.ts children']: 5, ['src/app/moldview.ts role']: 3, ['src/app/moldview.ts say']: 2, ['src/app/moldview.ts text']: 1 },
    proof: [
      ['src/app/moldview.ts', /h\('p', \{ class: 'hint', role: 'status' \}, h\('span', \{\}, '재는 중…'\)/],
      ['src/app/moldview.ts', /role: bad \? 'alert' : 'status'/],
      ['src/app/moldview.ts', /if \(fresh\) this\.host\.say\?\.\(say\);/],
    ],
  },
  {
    id: 'N27',
    what: '앞 판의 칸(595차 — 부품 도면 · 견적의 상자) — 읽는 단계와 견준 결과는 상태 글(role=status), 읽지 못한 까닭은 role=alert, 나아간 만큼은 진행 막대(progress)가 읽힌다',
    kind: '안내',
    heard: 'out',
    sites: { ['src/app/revisefield.ts children']: 3, ['src/app/revisefield.ts role']: 3, ['src/app/revisefield.ts text']: 1 },
    proof: [
      ['src/app/revisefield.ts', /const say = h\('span', \{ role: 'status' \}, '앞 판을 읽는 중'\);/],
      ['src/app/revisefield.ts', /h\('p', \{ class: 'dlg-error', role: 'alert' \}, h\('span', \{\}, '앞 판과 견주지 못했습니다:'\)/],
    ],
  },
  {
    id: 'N24',
    what: '부품 도면 한 벌의 상자(590차) — 켠 부품의 수 · 쪽수는 상태 줄(role=status), 저장하지 못한 까닭은 role=alert, 나아간 만큼은 진행 막대(progress)가 읽힌다. 찾은 목록은 찾기 칸 바로 아래에 그린다. 끝나면 상자를 닫고 알림(L1)',
    kind: '안내',
    heard: 'out',
    sites: { ['src/app/drawset.ts children']: 4, ['src/app/drawset.ts role']: 2 },
    proof: [
      ['src/app/drawset.ts', /const say = h\('p', \{ class: 'dlg-text set-say', role: 'status' \}\);/],
      ['src/app/drawset.ts', /const wrong = h\('p', \{ class: 'dlg-error', role: 'alert', hidden: true \}\);/],
    ],
  },
  {
    id: 'N23',
    what: '고른 부품의 STEP 저장 상자(589차) — 옮기는 중은 상태 줄(role=status), 저장하지 못한 까닭은 role=alert. 끝나면 상자를 닫고 알림(L1)',
    kind: '안내',
    heard: 'out',
    sites: { ['src/app/stepsave.ts children']: 2, ['src/app/stepsave.ts role']: 2, ['src/app/stepsave.ts text']: 1 },
    proof: [
      ['src/app/stepsave.ts', /const state = h\('p', \{ class: 'dlg-text', role: 'status', hidden: true \}\);/],
      ['src/app/stepsave.ts', /const wrong = h\('p', \{ class: 'dlg-error', role: 'alert', hidden: true \}\);/],
    ],
  },
  {
    id: 'N63',
    what: '호스와 케이블(626차) — 두 끝을 고르라는 말 · 셈하는 중 · 걸리는 데가 있는지는 상태 줄(role=status — 고르거나 값을 바꾼 뒤), 받지 않은 수와 고르지 않은 까닭은 role=alert. 줄의 목록과 답은 그 밑에 다시 그림',
    kind: '안내',
    heard: 'out',
    sites: { ['src/app/hoseview.ts children']: 5, ['src/app/hoseview.ts role']: 7, ['src/app/hoseview.ts say']: 5 },
    proof: [
      ['src/app/hoseview.ts', /role: 'status' \}, h\('b', \{\}, headText\(v\)\)\)/],
      ['src/app/hoseview.ts', /private readonly wrong = h\('p', \{ class: 'dlg-error', role: 'alert', hidden: true \}\);/],
    ],
  },
  {
    id: 'N65',
    what: '여러 가닥의 배선(628차) — 셈하는 중 · 두 끝을 고르라는 말 · 길을 모르는 가닥이 있는지는 상태 줄(role=status — 표나 값을 바꾼 뒤), 읽지 못한 줄과 그 까닭은 role=alert. 가닥 · 토막 · 끝마다의 답은 그 밑에 다시 그림',
    kind: '안내',
    heard: 'out',
    sites: { ['src/app/wiresview.ts children']: 4, ['src/app/wiresview.ts role']: 4 },
    proof: [['src/app/wiresview.ts', /role: 'status' \}, h\('b', \{\}, netHead\(s\)\)\)/], ['src/app/wiresview.ts', /private readonly wrong = h\('p', \{ class: 'dlg-error', role: 'alert', hidden: true \}\);/]],
  },
  {
    id: 'N64',
    what: '움직일 때의 호스(627차) — 움직임을 읽지 못한 까닭 · 셈하는 중 · 셈하지 않은 까닭 · 걸리는 데가 있는지는 상태 줄(role=status — 움직임이나 값을 바꾼 뒤). 구간마다의 답과 그래프는 그 밑에 다시 그림',
    kind: '안내',
    heard: 'out',
    sites: { ['src/app/hosemoveview.ts children']: 3, ['src/app/hosemoveview.ts role']: 6 },
    proof: [['src/app/hosemoveview.ts', /role: 'status' \}, h\('b', \{\}, rideHead\(v\)\)\)/]],
  },
  {
    id: 'N62',
    what: '정보를 지운 STEP의 상자(625차) — 만드는 중과 확인한 답, 보이지 않는 부품을 찾은 수(626차)는 상태 줄(role=status), 만들지 못한 까닭은 role=alert. 담고 빼는 것의 글은 사용자가 바꾼 칸 바로 밑',
    kind: '안내',
    heard: 'out',
    sites: { ['src/app/scrubview.ts children']: 8, ['src/app/scrubview.ts role']: 4, ['src/app/scrubview.ts text']: 2 },
    proof: [
      ['src/app/scrubview.ts', /const state = h\('p', \{ class: 'dlg-text', role: 'status', hidden: true \}\);/],
      ['src/app/scrubview.ts', /const wrong = h\('p', \{ class: 'dlg-error', role: 'alert', hidden: true \}\);/],
    ],
  },
  {
    id: 'N21',
    what: '조립 차례의 목록(587차) — 고친 결과는 초점이 고친 단계의 단추로 옮겨 가 읽히고, 셈하는 중은 상태 줄(role=status), 못 한 까닭은 role=alert. 나아간 백분율은 숨김(aria-hidden)',
    kind: '안내',
    heard: 'out',
    sites: { ['src/app/stepview.ts children']: 1, ['src/app/stepview.ts role']: 2, ['src/app/stepview.ts text']: 1 },
    proof: [
      ['src/app/stepview.ts', /role: 'status' \}, h\('span', \{\}, '떼는 차례를 찾는 중…'\), ' ', h\('span', \{ class: 'num steps-part', 'aria-hidden': 'true' \}/],
      ['src/app/stepview.ts', /if \(to && this\.order\.busy === null\) this\.refocus\(body, to\);/],
    ],
  },
  {
    id: 'N19',
    what: '도면에 넣을 단면의 목록(차례 바꾸기 · 빼기 · 더하기를 누른 결과 — 초점이 새 이름이 붙은 그 줄의 단추로 옮겨 가 읽힌다, 574차)',
    kind: '안내',
    heard: 'out',
    sites: { ['src/app/cutlist.ts children']: 1 },
    proof: [['src/app/cutlist.ts', /const line = rows\.children\[at\];/]],
  },
  {
    id: 'N20',
    what: '꺾는 자리를 받지 않은 까닭 글(상자 안 role=alert — 받지 않는 수를 낼 때만 글이 들고, 받으면 비운다, 575차)',
    kind: '오류',
    heard: 'alert',
    sites: { ['src/app/cutlist.ts role']: 1, ['src/app/cutlist.ts text']: 1 },
    proof: [['src/app/cutlist.ts', /wrong\.textContent = why;\s*wrong\.hidden = !why;/]],
  },
  {
    id: 'N17',
    what: '구조화 자료(JSON-LD)',
    kind: '정적',
    heard: 'out',
    sites: { ['src/app/i18n.ts text']: 1 },
    proof: [['src/app/i18n.ts', /graph\.textContent=JSON\.stringify\(existing\)/]],
  },
  // ── STEP STL 변환 쪽(step-stl-converter/index.html — 앱 밖 다른 쪽, src/convert). 칸의 역할은 쪽 HTML에 있다(#cv-status role=status·#cv-alert role=alert)
  {
    id: 'S1',
    what: 'STEP STL 변환 쪽 상태 칸(#cv-status role=status, 처음부터 빈 채 붙어 있음) — 변환 시작·끝 묶음(파일마다 알리지 않음)·ZIP 만드는 중·비움·고른 언어 받기 실패',
    kind: '결과',
    heard: 'status',
    sites: { ['src/convert/tool.ts text']: 1, ['src/convert/main.ts text']: 1 },
    proof: [
      ['src/convert/tool.ts', /const announce = \(text: string\) => \{\n {4}status\.textContent = text;/],
      ['src/convert/main.ts', /if \(status\) status\.textContent = '고른 언어를 받지 못했습니다\.';/],
    ],
  },
  {
    id: 'S2',
    what: 'STEP STL 변환 쪽 오류 칸(#cv-alert role=alert) — ZIP을 만들지 못함(4GB·메모리·그 밖), 새로 넣기·ZIP·비우기 때 비움',
    kind: '오류',
    heard: 'alert',
    sites: { ['src/convert/tool.ts text']: 4 },
    proof: [['src/convert/tool.ts', /alert\.textContent = e instanceof Error && e\.message === ZIP_TOO_LARGE \? ZIP_TOO_LARGE/]],
  },
  {
    id: 'S3',
    what: 'STEP STL 변환 쪽 결과 줄(파일마다 기다림·진행 막대·완료·실패와 그 안내·요약·크기·내려받기) — 줄은 알리지 않고 끝에 상태 칸(S1)이 수로 묶어 알림(작은 파일 여럿이면 몰린다)',
    kind: '결과',
    heard: 'same',
    sites: { ['src/convert/tool.ts text']: 1, ['src/convert/tool.ts children']: 7 },
    proof: [['src/convert/tool.ts', /announce\(`파일 \$\{n\}개를 모두 변환했습니다\.`\)/]],
  },
  {
    id: 'S4',
    what: 'STEP STL 변환 쪽 결과 칸 제목(고른 형식·곡면 품질 이름)',
    kind: '이름표',
    heard: 'out',
    sites: { ['src/convert/tool.ts children']: 1 },
    proof: [['src/convert/tool.ts', /title\.replaceChildren\(\.\.\.spec\.title\(queue\.target\)\);/]],
  },
  // ── 규격 부품 CAD 쪽(standard-parts/index.html — 앱 밖 다른 쪽, src/parts). 상태 칸의 역할은 쪽 HTML에 있다(#sp-status role=status)
  {
    id: 'S5',
    what: '규격 부품 CAD 쪽 상태 칸(#sp-status role=status, 처음부터 빈 채 붙어 있음) — 만든 파일(STEP·DXF)·STEP 뷰어로 넘기기·넘기지 못함, 고르기를 바꾸면 비움, 고른 언어 받기 실패',
    kind: '결과',
    heard: 'status',
    sites: { ['src/parts/page.ts text']: 1, ['src/parts/main.ts text']: 1 },
    proof: [
      ['src/parts/page.ts', /const say = \(text: string\): void => \{\n {4}status\.textContent = text;/],
      ['src/parts/main.ts', /if \(status\) status\.textContent = '고른 언어를 받지 못했습니다\.';/],
    ],
  },
  {
    id: 'S6',
    what: '규격 부품 CAD 쪽 도면 미리보기 제목(figcaption — 고른 부품의 호칭, SVG 그림의 이름). 고른 값은 초점이 있는 고르기 칸이 읽힌다',
    kind: '이름표',
    heard: 'out',
    sites: { ['src/parts/page.ts text']: 1 },
    proof: [['src/parts/page.ts', /caption\.textContent = designation\(current\);/]],
  },
  {
    id: 'S7',
    what: '규격 부품 CAD 쪽 도면 미리보기 갈기(role=img SVG — 이름은 제목 칸 S6)',
    kind: '정적',
    heard: 'out',
    sites: { ['src/parts/page.ts children']: 1 },
    proof: [['src/parts/page.ts', /preview\.replaceChildren\(drawingSvg\(partDrawing\(current\), root\.ownerDocument, caption\.id\)\);/]],
  },
  {
    id: 'S8',
    what: '규격 부품 CAD 쪽 도면 SVG 안의 치수 글(role=img 그림 안 — 하나씩 읽히지 않는다)',
    kind: '정적',
    heard: 'out',
    sites: { ['src/parts/svg.ts text']: 1 },
    proof: [['src/parts/svg.ts', /t\.textContent = e\.text;/]],
  },
  {
    // 492차(리드 결정 12-11 — SKP 481과 같은 꼴): 문맥을 잃은 동안 3D 캔버스 바로 앞 인쇄용 한 줄 — 같은 글을 알림 칸(L1 toast)이 읽고 이 줄은 aria-hidden(종이용)
    id: 'N16',
    what: '문맥을 잃은 동안의 인쇄용 까닭 줄(gpucontext.ts .gl-print-note — 화면에서는 숨김, 인쇄 때만)',
    kind: '안내',
    heard: 'same',
    sites: { ['src/app/gpucontext.ts text']: 1 },
    proof: [['src/app/gpucontext.ts', /note\.setAttribute\('aria-hidden', 'true'\);\s*note\.textContent = text;/]],
  },
];

/** 알림 칸을 띄우는 꼴(243차 timing243 LAUNCH와 같은 꼴) */
const LAUNCH = /(?<![\w.])(?:(?:this\.)?host\.toast(?:\?\.)?\(|this\.toast\(|this\.showError\(|(?:this|app)\.fail\('|toast\(CONTEXT_)/g;

describe('244차: 상태 글을 쓰는 자리 감사 표(WCAG 4.1.3)', () => {
  // 276차: 분해 손질 거리 글 값 칸을 쥔 글 마디 고치기(nodeValue — 셈 꼴 밖)에서 칸 통째 갈기(textContent)로 — N4에 한 자리 더해 54 → 55
  // 288차: 열기 끝 알림을 say로(L2 children −1·say +1), 측정 띠 잠금 안내 그 자리 글(N4 text +1) — 55 → 56
  // 374차: 최근 문서 줄 때 글을 0시에 그 자리에서 다시 씀(N15 text +1) — 56 → 57
  // STEP STL 변환 쪽(src/convert): 상태 칸·오류 칸·결과 줄·결과 칸 제목(S1~S4)을 더해 57 → 72·표 26 → 30
  // 규격 부품 CAD 쪽(src/parts): 상태 칸·미리보기 제목·미리보기 그림·그림 안 치수 글(S5~S8)을 더해 72 → 77·표 30 → 34
  // 파일 주소로 열기(openurl): 「주소로 열기」 상자 까닭 글(L10 — role·글 한 자리씩)을 더해 77 → 79·표 34 → 35
  // 475차: 넓은 화면·패널 닫힘의 고른 결과를 say로(L2 say +1) — 79 → 80·표 35 그대로
  // 481차: 모달 상자 안 알림 칸(L1 — dialog.ts role +1·children +1) — 80 → 82·표 35 그대로
  // 557차: 구멍 표의 오류 줄(L8)과 결과 수 알림(L1 꼴 — say) 83 → 85
  // 492차: 문맥 잃은 동안 인쇄용 한 줄(N16 — gpucontext.ts text +1, 같은 글은 알림 칸이) — 82 → 83·표 35 → 36
  // 560차: 단면 성질 — 셈한 넓이 알림(L2 — say)과 막대 단추의 그림(N16 — html) 85 → 87
  // 562차: 투영도 진행 알림의 백분율(N5 — text) 87 → 88
  // 566차: 앞 판과 견주기(L11 — role 2·text 2, N18 — children 2) 88 → 94·표 36 → 38
  // 582차: 떼는 차례를 찾는 동안과 그 끝(L2 say 1 · N7 text 2 · children 1) 101 → 105
  // 587차: 조립 차례의 목록(N21 — children 1 · role 2 · text 1)과 분해 막대의 단계 글(N7 — text 1 · children 1) 105 → 111·표 40 → 41
  it('src의 상태 글 쓰는 꼴 여섯이 파일·꼴마다 표의 자리 수와 같다(새 자리면 표에 넣어야 통과) — 알리는 칸·같은 글을 다른 칸이·둔 것', () => {
    const got: Record<string, number> = {};
    for (const [f, t] of SRC)
      for (const [p, re] of Object.entries(PATS)) {
        const n = [...codeOf(t).matchAll(re)].length;
        if (n) got[`${f} ${p}`] = n;
      }
    const want: Record<string, number> = {};
    for (const r of ROWS) for (const [k, n] of Object.entries(r.sites)) want[k] = (want[k] ?? 0) + n;
    expect(got).toEqual(want);
    const by = (h: Heard): string[] => ROWS.filter((r) => r.heard === h).map((r) => r.id);
    expect([by('toast'), by('status'), by('alert'), by('live'), by('same'), by('none')]).toEqual([
      ['L1'],
      ['L2', 'L3', 'L5', 'L5b', 'L11', 'N1', 'S1', 'S5'],
      ['L8', 'L10', 'N20', 'S2'],
      ['L4', 'L6', 'L7'],
      ['L9', 'N2', 'N8', 'S3', 'N16'],
      ['N7'],
    ]);
    expect(ROWS.filter((r) => r.fix).map((r) => [r.id, r.fix])).toEqual([
      ['L6', 'F3'],
      ['L9', 'F2'],
      ['N1', 'F1'],
    ]);
    // 그 밖 알림 꼴(log·marquee·timer 역할, aria-atomic·relevant·busy)은 없다 — 새로 생기면 표에
    expect(SRC.filter(([, t]) => /role: [^,}]*'(?:log|marquee|timer)'|setAttribute\('role', '(?:log|marquee|timer)'|'aria-(?:atomic|relevant|busy)'/.test(codeOf(t))).map(([f]) => f)).toEqual([]);
  });

  // 257차: 파일 내보내기 실패 알림 셋(timing243 E3)을 더해 66 → 69(띄우는 자리 65 + 넘기는 자리 4)
  // 301차: 간섭 검사 워커 파일을 받지 못함 알림 하나(timing243 A2 fail)를 더해 69 → 70(띄우는 자리 66 + 넘기는 자리 4)
  // 302차: 깨진 보기 링크 경고 하나(timing243 W7 — app.ts start hashView)를 더해 70 → 71(띄우는 자리 67 + 넘기는 자리 4)
  // 314차: 최근 문서 지운 뒤 「되돌리기」 알림 하나(timing243 A5 — app.ts forgetRecent, undo314)를 더해 71 → 72(띄우는 자리 68 + 넘기는 자리 4)
  // 357차: 빈 목록 놓기 알림(timing243 W6 — app.ts bindWindow 놓기, emptydrop357)을 더해 72 → 73(띄우는 자리 69 + 넘기는 자리 4)
  // IFC 뷰어 단추(PR #502): IFC 안내 오류 알림(timing243 A6 — app.ts load catch의 showError, 「IFC 뷰어 열기」)을 더해 73 → 74(띄우는 자리 70 + 넘기는 자리 4)
  // 파일 주소로 열기(openurl): 받지 않는 주소·「원래 주소 열기」·파일 링크 복사 안내·대체 길 경고(timing243 E1·A7·I2·W7)를 더해 74 → 78(띄우는 자리 74 + 넘기는 자리 4)
  // 공유용 HTML로 저장(sharehtml): 공유 모듈 받지 못함·까닭 글·저장 안내(timing243 A2·E3·I2)를 더해 78 → 81(띄우는 자리 77 + 넘기는 자리 4)
  // 491차: 문맥을 끝내 못 되찾을 때 할 일 안내(timing243 K1 — gpucontext.ts, stuckcontext491)를 더해 81 → 82(띄우는 자리 78 + 넘기는 자리 4)
  // 496차: 숫자 칸 받는 끝 밖 경고 둘(timing243 W1 — sectionbar.ts·propsview.ts, fields496)을 더해 82 → 84(띄우는 자리 80 + 넘기는 자리 4)
  // 498차: 60 MB가 넘어 최근 문서에 남기지 않는 파일 알림(timing243 I2 — app.ts openFile, recentfields498)을 더해 84 → 85(띄우는 자리 81 + 넘기는 자리 4)
  // 551차: 숨긴 형상 안내의 「숨긴 형상도 보이기」(timing243 A8 — app.ts toastHidden)를 더하고 경고 둘을 그 메서드로 모으고, 다시 해석의 끝 알림이 갈려 85 → 86(띄우는 자리 82 + 넘기는 자리 4)
  // 553차: 부품표 CSV의 기다림·저장 안내·건네지 못함(timing243 I3·E3 — app.ts saveBomCsv)을 더해 86 → 89(띄우는 자리 85 + 넘기는 자리 4)
  // 555차: 함께 고른 파일을 읽지 못한 까닭(timing243 E1 — app.ts openFiles)을 더해 89 → 90(띄우는 자리 86 + 넘기는 자리 4)
  // 556차: 부품이 모두 다른 파일에 있는 조립 · 모자란 부품이 아닌 파일 · 함께 공유한 파일을 찾지 못함(timing243 A9·W6·W7)을 더해 90 → 93(띄우는 자리 89 + 넘기는 자리 4)
  // 557차: 구멍 표 CSV 저장 안내(I3)를 더해 93 → 94(띄우는 자리 90 + 넘기는 자리 4)
  // 558차: 면 윤곽 DXF의 저장 안내 · 저장하지 않는 까닭(I3)을 더해 94 → 96(띄우는 자리 92 + 넘기는 자리 4)
  // 560차: 단면이 지나는 보이는 부품이 없음(timing243 I3)을 더해 96 → 97(띄우는 자리 93 + 넘기는 자리 4)
  // 562차: 투영도의 진행 · 워커를 받지 못함 · 만들지 못함 · 그릴 부품이 없음(timing243 A10·A2·E3·W7)을 더해 97 → 101(띄우는 자리 97 + 넘기는 자리 4)
  // 566차: 견주기 조각을 받지 못함 · 견주기 끝 · 견주지 못함(timing243 A2·I4)을 더해 101 → 104(띄우는 자리 100 + 넘기는 자리 4)
  // 567차: 저장 앞에 달라진 면을 찾는 중(timing243 I4)을 더해 104 → 105(띄우는 자리 101 + 넘기는 자리 4). 570차: 차이 보고서를 만들지 못함(timing243 I4) 105 → 106(102 + 4)
  // 574차: 도면에 넣을 단면을 더함 · 이미 있음(timing243 A11)을 더해 106 → 108(띄우는 자리 104 + 넘기는 자리 4)
  // 582차: 떼는 셈의 워커를 받지 못함 · 떼는 셈의 알림(timing243 A2·I2)을 더해 108 → 110(띄우는 자리 106 + 넘기는 자리 4). 587차: 조립 차례 둘을 더해 112(띄우는 자리 108 + 넘기는 자리 4)
  it('줄마다 근거 원문(알림 칸 만들기·거듭 막기·셈 밖 까닭), 알림 칸을 띄우는 자리는 243차가 같은 꼴로 파일마다 표와 견준다(넘기는 자리 4)', () => {
    for (const r of ROWS) {
      expect(r.proof.length, r.id).toBeGreaterThan(0);
      for (const [file, re] of r.proof) expect(re.test(textOf(file)), `${r.id} ${file} ${re}`).toBe(true);
    }
    const t243 = read('tests/app/timing243.test.ts');
    expect(t243).toContain(`const LAUNCH = ${String(LAUNCH)};`);
    expect(t243).toContain('expect(launches()).toEqual(want);');
    expect(t243).toMatch(/const PASS: Record<string, \[count: number, proof: RegExp\[\]\]> = \{\s*\[`\$\{APP\} toast`\]: \[\s*4,/);
  });
});

// ───────────────────────── 실제 앱·패널 ─────────────────────────

let app: StepApp;
let root: HTMLElement;
beforeAll(() => {
  root = document.createElement('div');
  document.body.append(root);
  app = new StepApp(root);
});
afterAll(() => root.remove());
afterEach(() => {
  for (const x of [...root.querySelectorAll<HTMLButtonElement>('.toasts button.icon-btn[aria-label="알림 닫기"]')]) x.click();
  // 505차: 패널은 이름 있는 section(전에는 aside)
  document.body.querySelectorAll(':scope > section.panel').forEach((p) => p.remove());
  vi.useRealTimers();
});

/** 상태 막대 안 화면 읽기 전용 칸(앱 sayEl) */
const sayEl = (): HTMLElement => root.querySelector<HTMLElement>('footer.statusbar > .sr-only[role="status"]')!;

/** 뿌리 → 모듈 둘 → 모듈마다 부품 셋(자리 이름 p1…) */
function treeDoc(): StepDoc {
  let k = 0;
  const part = (m: number, p: number): ProductNode => ({ name: `part-${m}-${p}`, productId: `pp-${m}-${p}`, instance: `p${p}`, meshIds: [`mesh-${k++}`], children: [] });
  const mod = (m: number): ProductNode => ({ name: `mod-${m}`, productId: `mod-${m}`, instance: `m${m}`, meshIds: [], children: [1, 2, 3].map((p) => part(m, p)) });
  const products = [{ name: 'asm', productId: 'asm', meshIds: [], children: [mod(1), mod(2)] }];
  return createDoc('tree.stp', 1, { scene: { meshes: [], lines: [], meta: { products } }, ms: 1 } as unknown as ParseResult);
}

/** 실제 패널(나무 조각 — 앱처럼 넣음). 호스트의 say는 실제 앱의 say(앱 알림 칸), 나머지는 아무것도 하지 않음 */
function mountPanel(d: StepDoc): Panel {
  const target: Record<string, unknown> = {
    measuring: false,
    measureKind: 'points',
    touch: false,
    multiPick: false,
    fmt: new Fmt('mm'),
    isVisible: () => true,
    groups: () => [],
    say: (t: string) => (app as unknown as { say?(t: string): void }).say?.(t),
  };
  const host = new Proxy(target, { get: (t, k) => (k in t ? t[k as string] : () => {}) }) as unknown as PanelHost;
  const panel = new Panel(host);
  panel.kit = { ...TV, ...PV };
  document.body.append(panel.el);
  panel.show(d);
  panel.setOpen(true);
  return panel;
}

/** 칸에 글이 든 바뀜 수(MutationObserver — 넣은 마디가 있는 기록) */
function watch(el: Element): () => number {
  const mo = new MutationObserver(() => {});
  mo.observe(el, { childList: true, subtree: true, characterData: true });
  return () => mo.takeRecords().filter((r) => r.addedNodes.length > 0 || r.type === 'characterData').length;
}

describe('244차: 실제 앱 — 알림 칸', () => {
  it('문서 없는 앱의 알림 칸은 일곱(처음 화면 오류 칸은 빠짐 — 244차), 상태 막대 안 화면 읽기 전용 칸이 하나', () => {
    // 329차(navorder329): 알림 칸(toasts)이 측정 띠(mb-text 든 칸) 앞 — 3D 보기 위 보이는 위아래 차례. 칸 일곱은 그대로
    expect([...root.querySelectorAll<HTMLElement>(LIVE)].map((el) => el.classList[0])).toEqual(['busy-stage', 'iso-label', 'iso-text', 'toasts', 'mb-text', 'panel-foot', 'sr-only']);
    expect(sayEl().textContent).toBe('');
  });

  it('F2 열기 오류(문서 없음): 같은 글을 알리는 칸은 오류 알림(role=alert) 하나 — 처음 화면 오류 칸은 같은 글로 남아 보이되 알림 영역이 아님', () => {
    const parts = ['a.stp: 파일을 열지 못했습니다.', '파일이 비어 있습니다.'];
    (app as unknown as { showError(parts: string[]): () => void }).showError(parts);
    const msg = parts.join(' ');
    // 그 글을 품은 가장 안쪽 알림 칸(바깥 칸은 안쪽 칸이 품으면 뺀다)
    const said = [...root.querySelectorAll<HTMLElement>(LIVE)].filter((el) => el.textContent?.includes(parts[0]!) && ![...el.querySelectorAll(LIVE)].some((x) => x.textContent?.includes(parts[0]!)));
    expect(said.map((el) => [el.className, el.getAttribute('role'), el.textContent])).toEqual([['toast error', 'alert', msg]]);
    const start = root.querySelector<HTMLElement>('.start-error')!;
    expect([start.hidden, start.textContent, start.getAttribute('role'), start.closest(LIVE)]).toEqual([false, msg, null, null]);
  });
});

describe('244차: 실제 패널 — 이름 거르기 결과 수(F1)·아래 띠 거듭(F3)', () => {
  it('F1 거르기 칸에 친 글로 다시 그린 뒤 결과 수가 앱 알림 칸에 보이는 글과 같은 글로 한 번 — 다시 그리기·같은 값·Esc로 지움은 알리지 않음', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const panel = mountPanel(treeDoc());
    const heard = watch(sayEl());
    const input = () => panel.el.querySelector<HTMLInputElement>('.tree-filter')!;
    const info = () => panel.el.querySelector('.filter-info')?.textContent ?? null;
    const type = (v: string) => {
      input().value = v;
      input().dispatchEvent(new Event('input'));
      vi.advanceTimersByTime(160);
    };
    input().focus();
    input().value = 'p2';
    input().dispatchEvent(new Event('input'));
    vi.advanceTimersByTime(159);
    expect([info(), heard()]).toEqual([null, 0]);
    vi.advanceTimersByTime(1);
    expect([info(), sayEl().textContent, heard(), document.activeElement === input()]).toEqual(['맞는 마디 2개 (조상 마디와 함께 보입니다)', '맞는 마디 2개 (조상 마디와 함께 보입니다)', 1, true]);
    // 다시 그려도(보이기 바뀜·고르기) 결과 글이 그대로면 알리지 않는다
    panel.onVisibility();
    panel.onSelection();
    expect([info(), heard()]).toEqual(['맞는 마디 2개 (조상 마디와 함께 보입니다)', 0]);
    // 같은 값(앞뒤 빈칸만 다름)을 다시 쳐도 알리지 않는다
    type(' p2 ');
    expect(heard()).toBe(0);
    // 한 개(단수 열쇠 그대로 — 보이는 글과 같은 글)·없음
    type('part-2-3');
    expect([info(), sayEl().textContent, heard()]).toEqual(['맞는 마디 1개 (조상 마디와 함께 보입니다)', '맞는 마디 1개 (조상 마디와 함께 보입니다)', 1]);
    type('zzz');
    expect([info(), sayEl().textContent, heard()]).toEqual(['맞는 마디가 없습니다.', '맞는 마디가 없습니다.', 1]);
    // Esc로 지우면 결과 줄이 빠지고 알리지 않는다(나무가 돌아옴)
    input().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    vi.advanceTimersByTime(160);
    expect([input().value, info(), heard()]).toEqual(['', null, 0]);
  });

  it('F3 아래 띠(aria-live): 고른 것이 그대로면 탭을 눌러 바꾸고 다시 그려도 글을 다시 넣지 않는다 — 고른 것이 바뀌면 한 번, 풀면 숨김', () => {
    const d = treeDoc();
    d.selKey = '0/0/1';
    const panel = mountPanel(d);
    const foot = panel.el.querySelector<HTMLElement>('.panel-foot')!;
    panel.onSelection();
    const first = foot.textContent;
    expect([foot.hidden, foot.getAttribute('aria-live'), first?.includes('part-1-2')]).toEqual([false, 'polite', true]);
    const heard = watch(foot);
    for (const t of ['props', 'info', 'tree']) panel.el.querySelector<HTMLElement>(`#tab-${t}`)!.click();
    panel.redraw();
    panel.onSelection();
    expect([heard(), foot.textContent]).toEqual([0, first]);
    d.selKey = '0/1/2';
    panel.onSelection();
    expect([heard(), foot.textContent?.includes('part-2-3')]).toEqual([1, true]);
    panel.onSelection();
    expect(heard()).toBe(0);
    d.selKey = null;
    panel.onSelection();
    expect([foot.hidden, foot.textContent]).toEqual([true, '']);
  });
});
