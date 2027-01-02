// @vitest-environment jsdom
/**
 * 354차(재발 막기 — NC 343차와 같은 주제, WCAG 2.4.3·2.4.7): 겹쳐 뜨는 것(펼침 메뉴·화면 점 작업 메뉴·대화 상자·패널·측정 띠·간섭 묶음)을 닫거나 거둘 때
 * ① 초점이 연 자리(연 단추·연 칸)로 ② 연 자리가 사라졌으면 알맞은 다음 자리로 ③ 이미 다른 칸으로 간 초점은 빼앗지 않음 ④ 연 단추의 aria-expanded는 false
 * ⑤ 돌려주는 focus는 스크롤 없이({ preventScroll: true }).
 * - 354차 어김과 고침: 여러 개 고르기 띠 「작업」(화면 점 메뉴를 그 단추로 엶 — menu.ts openMenuAt owner)은 돌려줄 곳이 「열 때 초점 자리」라, 누름에 단추 초점을
 *   주지 않는 사파리·맥 파이어폭스에서는 Esc·Tab·항목 뒤 초점이 단추가 아닌 앞 칸(3D 보기·문서)으로 갔고, 그 단추를 다시 누르면 누름(pointerdown)이 먼저 닫고
 *   click이 다시 열어 닫히지 않았다(NC 343 어김 꼴) → 돌려줄 곳은 연 단추, 그 단추 다시 누름은 294차 leaveMenu 길, 그 단추의 누름·초점은 바깥 누름이 아님.
 *   ⑤ 셋(간섭 묶음이 빠질 때 「간섭 검사」·다시 그린 나무 거르기 칸·최근 문서 지운 줄 자리) → preventScroll.
 * - 정적: src/app의 focus 부름 가운데 preventScroll 없는 것은 까닭 표(ALLOW — 여는 자리·화살표)의 자리뿐, 354차 고침 줄(FIXES).
 * - 실제 앱(StepApp — jsdom, main.ts 차례, 실제 코어·가짜 WebGL2, 해석은 가짜 Worker가 같은 해석 함수로 — inject347 꼴): 시험 안 글로 만든 두 부품 조립을 열고
 *   펼침 메뉴 일곱(도구 막대 다섯·앱 설정·나무 도구 ⋯)과 「작업」 × 닫는 길(Esc·연 단추 다시 누름·항목·Tab·바깥 누름), 화면 점 작업 메뉴 × 넷, 대화 상자 셋 × 셋
 *   (닫기·Esc·배경 누름), 패널 ✕·측정 띠 ✕·간섭 「결과 지우기」. 누름은 사파리·맥 파이어폭스 꼴(누름이 단추에 초점을 주지 않음 — jsdom도 같다): 연 단추를 누르기 전
 *   초점은 3D 보기, 다시 누름은 초점이 메뉴 항목에 있는 채로. 바깥 누름은 크롬 꼴(누른 칸이 초점을 받음 — 그 뒤 빼앗기지 않는지). jsdom에는 showModal·close가 없어
 *   브라우저 꼴 가짜(open 속성·첫 칸 초점·close 사건은 다음 차례 — backbutton287 꼴에서 닫기 감시 뺌)를 둔다. 어긴 것 목록 전체를 메시지로.
 * - 셈 밖: 여는 중 카드(346차 cancel346)·알림(166차)·최근 문서 ✕(142차 focus.test)는 앞 차수 시험이 실제 길로 고정, 코어 3D 보기·site-kit·브라우저 자체 창.
 * - ci-guard 5번(앞 조각 미리 받기)·13번(마감 안 조건 기다림)·19번(파일 끝 가짜 되돌림 — 시계는 공용 설정). src를 소스 글로 읽는다(12·17번).
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { StepApp } from '../../src/app/app';
import { closeDialog, dialogOpen } from '../../src/app/dialog';
import type { StepDoc } from '../../src/app/doc';
import { installLocalization } from '../../src/app/i18n';
import { parseStepFile } from '../../src/app/job';
import { closeMenu, menuOpen } from '../../src/app/menu';
import { packSceneNormals } from '../../src/app/normals';
import { errorText, type ParseOptions } from '../../src/app/protocol';
import { cube, StepText } from '../stepText';
import { fake2d, fakeGL } from './fakeview';
import { fastApp } from './idle';

const ROOT = join(__dirname, '../..');
const read = (p: string): string => readFileSync(join(ROOT, p), 'utf8');
/** dir 아래 .ts 전부(저장소 기준 경로, 이름 차례) */
function tsFiles(dir: string): string[] {
  return readdirSync(join(ROOT, dir))
    .sort()
    .flatMap((f) => (statSync(join(ROOT, dir, f)).isDirectory() ? tsFiles(`${dir}/${f}`) : f.endsWith('.ts') ? [`${dir}/${f}`] : []));
}
/** 줄머리 주석(/** … *\/·//)을 뺀 코드(246차 keytrap246과 같은 꼴) */
const codeOf = (t: string): string => t.replace(/^\s*\/\*[\s\S]*?\*\//gm, '').replace(/^\s*\/\/.*$/gm, '');

const MENU = 'src/app/menu.ts';
const PANEL = 'src/app/panel.ts';
const RECENT = 'src/app/recent.ts';

// ───────────────────────── 정적 ─────────────────────────

/** preventScroll 없이 쓰는 focus 자리 — [파일, 그 줄 글, 수, 까닭]: 여는 자리(보여야 함)·화살표 이동만 */
const ALLOW: [file: string, line: string, n: number, why: string][] = [
  ['src/app/app.ts', "skip.addEventListener('click', () => (this.loading ? cancel : this.doc ? this.viewer?.canvas : this.startOpen)?.focus());", 1, '쪽 첫 칸 건너뛰기 링크(320차) — 옮겨 간 칸을 보이게(여는 자리)'],
  // 파일 주소로 열기(openurl): 「주소로 열기」 상자를 열 때·받지 않는 주소를 낸 뒤 그 칸으로(상자 안 칸 — 보여야 함)
  ['src/app/app.ts', 'input.focus();', 2, '「주소로 열기」 상자의 주소 칸(열 때·까닭 글 뒤) — 여는 자리'],
  ['src/app/fulltext.ts', 'box.focus();', 1, '「전체 값 보기」를 누른 자리에 연 글 칸(512차) — 여는 자리(보여야 함)'],
  ['src/app/explodebar.ts', 'this.distInput.focus();', 2, '분해 거리 칸에 들어가기(첫 글자·Enter) — 여는 자리'],
  ['src/app/explodetool.ts', 'return f.focus();', 1, '거리 칸에 들어가기(작업 메뉴 「거리로 옮기기…」·Enter) — 여는 자리'],
  ['src/app/keynav.ts', 'to.focus();', 1, '화살표로 탭·라디오·도구 단추 옮기기'],
  ['src/app/menu.ts', 'usable[i < 0 ? 0 : next]?.focus();', 1, '메뉴 안 ↑↓ — 화살표'],
  ['src/app/menu.ts', "usable[e.key === 'Home' ? 0 : usable.length - 1]?.focus();", 1, '메뉴 안 Home·End — 처음·끝 항목'],
  ['src/app/panelview.ts', 'all[to]?.focus();', 1, '간섭 쌍 목록 안 ↑↓·Home·End(548차) — 화살표'],
  ['src/app/compareview.ts', 'if (held && making) cancel.focus();', 1, '차이 보고서를 시작하면 바뀐 줄의 취소 단추로(570차 — 낮은 화면에서 칸 밖이면 보이게) — 여는 자리'],
  ['src/app/inspectview.ts', 'next?.focus();', 1, '검사표에서 잰 값을 적고 Enter — 다음 줄의 칸으로(598차. 줄이 이어져 칸 밖이면 보이게) — 여는 자리'],
  ['src/app/treeview.ts', 'f.focus();', 1, 'Ctrl·⌘+F 나무 거르기 칸 — 여는 자리'],
  ['src/app/treeview.ts', "else if (k === 'ArrowUp') (i ? focusAt(i - 1) : o.filter.focus());", 1, '나무 첫 줄 ↑ → 거르기 칸 — 화살표'],
];

/** 354차 고침 줄(.runtime/r354 초점 표·README 354차 문단과 같은 id) */
const FIXES: [id: string, what: string, file: string, re: RegExp][] = [
  ['F1', '화면 점 메뉴를 연 버튼으로 다시 누르면 닫고 메뉴 안 초점은 그 버튼으로(294차 openMenu 꼴)', MENU, /if \(owner && current\?\.owner === owner\) \{\s*leaveMenu\(\);\s*return null;\s*\}\s*closeMenu\(\);/],
  ['F1', '연 버튼의 누름·초점은 메뉴 쪽(바깥 누름 아님)', MENU, /if \(current\?\.owner\?\.contains\(t\)\) return;\s*if \(!el\.contains\(t\) && !anchor\.contains\(t\)/],
  ['F1', '돌려줄 곳은 연 버튼 — 누름에 초점이 가지 않는 브라우저에서도', MENU, /const opener = owner \?\? \(anchor\.tagName === 'BUTTON'/],
  ['F1', 'openMenuAt이 연 버튼을 openMenu에 넘김', MENU, /openMenu\(anchor, items, label, owner\);/],
  // 548차: 시트에서 그 단추가 「⋯」 메뉴로 접혀 숨었으면 메뉴 단추로
  ['F2', '간섭 묶음이 빠질 때 「간섭 검사」로 — 스크롤 없이', PANEL, /const to = this\.checkBtn;\s*if \(held\) \(to\?\.checkVisibility\?\.\(\) === false \? to\.parentElement!\.querySelector<HTMLElement>\('\.tree-more-btn'\) : to\)\?\.focus\(\{ preventScroll: true \}\);/],
  ['F2', '다시 그린 나무 거르기 칸으로 — 스크롤 없이', PANEL, /inp\.focus\(\{ preventScroll: true \}\);/],
  ['F2', '최근 문서 지운 줄 자리·「파일 열기」로 — 스크롤 없이', RECENT, /\?\? open\)\?\.focus\(\{ preventScroll: true \}\);/],
];

describe('354차 정적: 돌려주는 focus는 스크롤 없이, 고침 줄', () => {
  it('src/app의 focus 부름 132줄 가운데 preventScroll 없는 15줄은 까닭 표(여는 자리·화살표)뿐 — 돌려주는 focus 117줄은 모두 { preventScroll: true }', () => {
    const got = new Map<string, number>();
    let all = 0;
    let kept = 0;
    for (const f of tsFiles('src/app'))
      for (const l of codeOf(read(f)).split('\n')) {
        if (!/\.focus\(/.test(l)) continue;
        all++;
        if (l.includes('preventScroll: true')) kept++;
        else got.set(`${f} ${l.trim()}`, (got.get(`${f} ${l.trim()}`) ?? 0) + 1);
      }
    const want = new Map(ALLOW.map(([f, l, n]) => [`${f} ${l}`, n]));
    const diff = [...new Set([...got.keys(), ...want.keys()])].filter((k) => got.get(k) !== want.get(k)).map((k) => `${k} — 셈 ${got.get(k) ?? 0}, 표 ${want.get(k) ?? 0}`);
    expect(diff, `표와 다른 자리 ${diff.length}:\n${diff.join('\n')}`).toEqual([]);
    // 파일 주소로 열기(openurl): 주소 칸 여는 자리 둘(30 → 32, preventScroll 21 그대로)
    // 511차: 긴 목록 「N줄 더 보기」 뒤 새로 보인 첫 줄(panelview.ts growList — 32 → 33, preventScroll 21 → 22). 512차: 「전체 값 보기」가 연 글 칸(fulltext.ts — 33 → 34). 548차: 간섭 쌍 목록 ↑↓(34 → 35). 556차: 부품 파일을 더해 연 뒤 3D 보기로(app.ts openFiles — 35 → 36, preventScroll 22 → 23). 557차: 갈아 끼우거나 빠진 구멍 표 안 초점(36 → 37, preventScroll 23 → 24). 560차: 다시 그린 단면 성질 묶음 안 초점(37 → 38, preventScroll 24 → 25). 564차: 다시 연 투영도 메뉴에서 방금 켜고 끈 항목으로(38 → 39, preventScroll 25 → 26)
    // 566차: 견주기 탭이 사라질 때 그 안 초점을 새 탭으로(compareview.ts — 39 → 40, preventScroll 26 → 27)
    // 570차: 차이 보고서를 만드는 단추가 취소 단추로 바뀌고 되돌아올 때(40 → 42, preventScroll 27 → 28 — 취소 단추로는 보이게 굴린다)
    // 574차: 도면에 넣을 단면의 차례를 바꾸거나 뺀 뒤 그 줄(없으면 이웃 줄)의 단추로(42 → 43, preventScroll 28 → 29)
    // 587차: 조립 차례를 고친 뒤 그 단계의 단추로, 목록을 닫은 뒤 고른 탭으로(43 → 45, preventScroll 29 → 31)
    // 590차: 부품 도면을 그리기 시작하면 멈추는 단추로, 저장하지 못하고 돌아오면 저장 단추로(45 → 47, preventScroll 31 → 33 — 누른 단추가 숨는다)
    // 591차: 끼움 표를 갈아 끼울 때 그 안에 있던 초점만 도구 단추로, 줄을 누르면 다시 그린 그 줄로(47 → 49, 33 → 35)
    // 595차: 앞 판을 읽기 시작하면 멈추는 단추로, 끝나거나 멈추면 그 자리에 다시 선 단추로, 견적의 창을 앞 판과 다시 그릴 때(49 → 52, 35 → 38)
    // 596차: 재는 것(두께 · 구배)을 바꾸면 칸이 새로 서므로 그 고르기 칸으로, 결과를 지우면 도구 단추로(52 → 54, 38 → 40)
    // 597차: 움직임이나 축을 바꾸면 칸이 새로 서므로 그 고르기 칸으로, 묶음을 닫으면 도구 단추로(54 → 56, 40 → 42)
    // 599차: 공차 쌓기 — 방향을 바꾸면 다시 선 그 고르기 칸으로, 묶음을 닫으면 도구 단추로(60 → 62, 45 → 47)
    // 598차: 검사표 — 줄을 빼거나 시료를 더하거나 바꾸면 다시 선 그 칸으로, 묶음을 닫으면 도구 단추로(56 → 60, 42 → 45 — Enter로 다음 줄에 가는 하나는 보이게 굴린다)
    // 603차: 용접 표의 목록을 다시 그린 뒤 같은 차례의 칸으로(62 → 63, 47 → 48). 604차: 깎기 표의 목록도(63 → 64, 48 → 49)
    // 605차: 깎기 표의 달라진 것만 보기는 다시 선 그 상자로, 3D 프린트 표는 다시 그린 같은 자세의 단추 · 보던 자세의 단추 · 같은 차례의 단추로(64 → 68, 49 → 53)
    // 606차: 원판에 앉히기 — 멈추면 다시 켜진 「앉히기」로, 배치를 다시 그린 뒤 누른 그 단추로(68 → 70, 53 → 55). 607차: 접는 차례를 손으로 바꾸면 옮긴 걸음의 단추로(→ 71, 56). 608차: 원판의 크기를 더하면 그 줄의 첫 칸으로, 빼면 더하는 단추로(→ 73, 58)
    // 608차 검토: 조립 자리의 「모두 놓기」를 누르거나 그 띠를 거두면 3D 보기로(누른 단추가 없어진다 — 73 → 75, 58 → 60)
    // 619차: 손이 끼일 데 — 칸을 열면 첫 굵기 칸으로, 볼 몸을 더하면 그 이름 칸으로, 빼면 더하는 단추로, 줄을 누르면 다시 그린 그 줄로(→ 109, 94)
    // 618차: 볼트 종류 줄이기 — 살 수 있는 길이나 「바꾸지 않음」을 바꾸면 다시 그린 그 칸으로(→ 105, 90)
    // 617차: 전에 만든 부품 찾기 — 다시 그린 그 단추로 셋 · 요약을 지운 뒤 확인란으로 · 멈춘 뒤 찾기로, 닫으면 도구 단추로(→ 103, 88)
    // 616차: 빼는 차례 — 걸음 넘기기 · 걸음 고르기 · 조립 차례로 보기를 누르면 다시 그린 그 자리로, 닫으면 도구 단추로(→ 98, 83)
    // 615차: 칠할 넓이 — 가리기 · 칠하기 · 나사로 정하기를 바꾸면 다시 그린 그 확인란으로, 닫으면 도구 단추로(→ 94, 79)
    // 614차: 상자에 담기 — 상자를 빼면 상자를 더하는 단추로, 더하면 그 상자의 첫 칸으로, 눕히기 · 얹기를 바꾸면 다시 그린 그 상자로, 상자를 고르거나 차례를 밟으면 다시 그린 그 단추로, 닫으면 도구 단추로(→ 92, 77)
    // 613차: 여러 공구를 견주고 나면 다시 그린 그 단추로, 이름이 비었으면 이름 칸으로(→ 86, 71)
    // 612차: 액이 고이는 데를 닫으면 도구 단추로(→ 84, 69)
    // 611차: 걸이와 줄을 처음 값으로 되돌리면 다시 선 첫 칸으로, 용접 토치의 구간을 고르면 다시 그린 그 단추로, 치수를 되돌리면 다시 그린 그 단추로(→ 83, 68)
    // 609차: 조일 공구를 고르면 다시 그린 그 단추로(75 → 76, 60 → 61). 610차: 공구의 치수를 되돌리면 다시 그린 그 단추로, 들어 올릴 때를 닫으면 도구 단추로, 걸 자리를 빼거나 찾은 짝을 쓰면 걸 자리를 더하는 단추로(→ 80, 65)
    // 621차: 걸리는 데를 더 찾아 줄을 다시 그리면, 거기 있던 초점을 같은 줄로(→ 118, 103)
    // 622차: 센 잇수를 칸에 넣으면 「이음 더하기」로(→ 119, 104)
    // 624차: 공차 쌓기 — 직접 넣는 줄을 더하면 그 줄의 이름 칸으로, 칸을 새로 그리면 누르던 이름의 단추로(→ 121, 106)
    // 625차: 정보를 지운 STEP — 만드는 동안 꺼진 단추에서 초점이 나가 있으면 저장 단추로(→ 122, 107)
    // 626차: 호스와 케이블 — 끝이나 지나갈 데를 바꿔 칸을 새로 그리면 누르던 이름의 단추로, 목록을 다시 그리면 같은 줄로, 닫으면 도구 단추로. 보이지 않는 부품을 찾고 나면 첫 상자로(→ 126, 111)
    // 627차: 움직일 때의 호스 — 붙잡은 데나 둔 길이의 칸을 새로 그리면 있던 칸으로(→ 127, 112)
    // 628차: 여러 가닥의 배선 — 표의 칸과 답을 새로 그리면 있던 칸이나 가닥으로(→ 129, 114)
    // 629차: O링 자리 — 「O링 자리로 셈하기」를 켜 그 줄의 칸을 새로 그리면 그 상자로(→ 130, 115)
    // 630차: 기어의 이 — 모듈과 압력각을 고르거나 넣으면 다시 그린 그 칸으로. O링 자리 — 「넣은 값 지우기」를 누르면 다시 그린 그 단추로(→ 132, 117)
    // 620차: 이어 움직이기 — 칸을 열면 첫 이음 상자로, 이음 · 종류 · 부품을 고르면 다시 그린 그 칸으로, 길을 더하거나 빼면 더하는 단추로. 볼트 종류 줄이기는 공구까지 본 답으로 다시 그린 뒤 쓰던 칸으로(→ 117, 102)
    expect([all, kept, ALLOW.filter(([, , , why]) => why.length < 6).length]).toEqual([132, 117, 0]);
  });

  it('354차 고침 줄이 있다(연 버튼 다시 누름·돌려줄 곳·preventScroll 셋)', () => {
    const bad = FIXES.filter(([, , file, re]) => !re.test(read(file))).map(([id, what, file]) => `${id} ${what} ${file}`);
    expect(bad, bad.join('\n')).toEqual([]);
  });
});

// ───────────────────────── 실제 앱 ─────────────────────────

/** 앱이 쓰는 꼴만 가진 파일(jsdom File에는 arrayBuffer가 없다 — inject347과 같음) */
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

/** 시험 안 글로 만든 두 부품 조립(나무 도구·간섭 검사 단추가 서는 꼴) */
function twoParts(): Uint8Array {
  const w = new StepText();
  const ctx = w.context();
  const at = [w.ax2([0, 0, 0]), w.ax2([30, 0, 0])];
  const top = w.product('조립354', at, ctx, 'SHAPE_REPRESENTATION');
  ['가354', '나354'].forEach((name, i) => w.place(top, w.product(name, [cube(w, 10, [0, 0, 0], name).solid], ctx), at[i]!, `n${i + 1}`));
  return w.bytes('focus354.stp');
}

/** 해석 워커 대신(화면 쪽 — inject347 꼴: 같은 해석 함수) */
class FakeWorker {
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  onmessageerror: ((ev: unknown) => void) | null = null;
  postMessage(m: { id: number; type: string; name?: string; bytes?: ArrayBuffer; options?: ParseOptions }): void {
    setTimeout(() => {
      if (m.type === 'parse')
        void parseStepFile(m.name!, m.bytes!, () => {}, m.options).then(
          (result) => {
            packSceneNormals(result.scene);
            this.onmessage?.({ data: { id: m.id, type: 'done', result } });
          },
          (e: unknown) => this.onmessage?.({ data: { id: m.id, type: 'error', message: String(e) } }),
        );
      else if (m.type === 'surfaces') this.onmessage?.({ data: { id: m.id, type: 'surfaces', data: null } });
    }, 0);
  }
  terminate(): void {}
}

/** 브라우저 꼴 모달 상자(jsdom에 없음): 열면 첫 칸에 초점, 닫으면 close 사건은 다음 차례(작업) */
function fakeShowModal(this: HTMLDialogElement): void {
  this.setAttribute('open', '');
  this.querySelector<HTMLElement>('button, select, input')?.focus();
}
function fakeClose(this: HTMLDialogElement): void {
  if (!this.hasAttribute('open')) return;
  this.removeAttribute('open');
  setTimeout(() => this.dispatchEvent(new Event('close')), 0);
}

/** 한 번 누름(브라우저 차례 — 누름은 단추에 초점을 주지 않는다: 사파리·맥 파이어폭스, jsdom도 같다). upTo가 'down'이면 누르기만(뗌·click 없음) */
function press(el: Element, upTo: 'down' | 'click' = 'click'): void {
  for (const type of upTo === 'down' ? ['pointerdown', 'mousedown'] : ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) {
    const e = new MouseEvent(type, { bubbles: true, cancelable: true, detail: 1, button: 0 });
    Object.defineProperty(e, 'pointerType', { value: 'mouse' });
    el.dispatchEvent(e);
  }
}
/** 지금 초점 칸에서 글쇠 하나 */
function key(k: string): void {
  (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
}

type G = Record<string, unknown>;
const g = globalThis as unknown as G;
/** 앱 안쪽(시험에서만 읽는다) */
interface Inner {
  themeBtn: HTMLButtonElement;
  selMore: HTMLButtonElement;
  measureClose: HTMLButtonElement;
  panel: { el: HTMLElement; onInterference(): void };
}
const put = (o: object, k: string, d: PropertyDescriptor | undefined): void => void (d ? Object.defineProperty(o, k, d) : Reflect.deleteProperty(o, k));

describe('354차 실제 앱: 겹쳐 뜨는 것을 닫는 길마다 초점이 연 자리로(빼앗지 않음·펼침 false)', () => {
  let root: HTMLElement;
  let app: StepApp;
  let inner: Inner;
  let unlocalize: (() => void) | null = null;
  const proto = HTMLDialogElement.prototype as unknown as G;
  const saved = {
    worker: g.Worker,
    getContext: HTMLCanvasElement.prototype.getContext,
    rect: Element.prototype.getBoundingClientRect,
    ro: g.ResizeObserver,
    mm: g.matchMedia,
    showModal: Object.getOwnPropertyDescriptor(proto, 'showModal'),
    close: Object.getOwnPropertyDescriptor(proto, 'close'),
  };
  /** 잡히지 않은 약속 거부·예외(process·창) */
  const uncaught: string[] = [];
  const onRejection = (r: unknown): void => void uncaught.push(`unhandledRejection: ${errorText(r)}`);
  const onException = (e: unknown): void => void uncaught.push(`uncaughtException: ${errorText(e)}`);
  const onWindowError = (ev: ErrorEvent): void => void uncaught.push(`window error: ${ev.message}`);

  beforeAll(async () => {
    fast = fastApp();
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(inject347과 같은 목록)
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
    // jsdom에 없는 ResizeObserver·matchMedia는 하는 일 없는 꼴로(넓은 화면 마우스 — 패널이 열린다)
    g.ResizeObserver = class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    };
    g.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
    g.Worker = FakeWorker;
    proto.showModal = fakeShowModal;
    proto.close = fakeClose;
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
    // main.ts와 같은 차례: 앱 → 번역층 → start → 문서 열기
    root = document.createElement('div');
    root.id = 'app';
    document.body.append(root);
    app = new StepApp(root);
    inner = app as unknown as Inner;
    unlocalize = await installLocalization(root);
    await app.start();
    await settle();
    if (!(await app.openFile(fileOf('focus354.stp', twoParts()), false))) throw new Error(`두 부품 조립이 열리지 않음: ${root.querySelector('.toasts')?.textContent ?? ''}`);
    await settle();
  });

  afterAll(() => {
    closeMenu();
    closeDialog();
    unlocalize?.();
    root.remove();
    process.off('unhandledRejection', onRejection);
    process.off('uncaughtException', onException);
    window.removeEventListener('error', onWindowError);
    (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = saved.getContext;
    Element.prototype.getBoundingClientRect = saved.rect;
    g.ResizeObserver = saved.ro;
    g.matchMedia = saved.mm;
    g.Worker = saved.worker;
    put(proto, 'showModal', saved.showModal);
    put(proto, 'close', saved.close);
    fast.restore();
  });

  let fast: ReturnType<typeof fastApp>;
  /** 앱이 할 일이 없을 때까지(idle.ts) */
  const settle = (): Promise<void> => fast.settle();
  /** 조건이 설 때까지(마감 3 s — ci-guard 13번). 서지 않으면 false(어긴 것으로 적는다) */
  async function waitFor(cond: () => boolean): Promise<boolean> {
    const end = Date.now() + 3_000;
    while (!cond()) {
      if (Date.now() > end) return false;
      await new Promise((r) => setTimeout(r, 10));
    }
    return true;
  }
  /** 다음 차례 한 번(뒤늦게 초점을 빼앗는 일이 있으면 이때 돈다 — 고정 대기 아님, 0 ms) */
  const tick = (): Promise<void> => new Promise((r) => setTimeout(r, 0));
  const tool = (name: string): HTMLButtonElement => root.querySelector<HTMLButtonElement>(`.toolbar [data-tool=${name}]`)!;
  const canvas = (): HTMLElement => root.querySelector<HTMLElement>('.viewer-host canvas')!;
  const items = (): HTMLButtonElement[] => [...document.querySelectorAll<HTMLButtonElement>('.menu .menu-item')];
  const checked = (): HTMLButtonElement | undefined => items().find((b) => b.getAttribute('role') === 'menuitemradio' && b.getAttribute('aria-checked') === 'true');
  const labelled =
    (re: RegExp) =>
    (): HTMLButtonElement | undefined =>
      items().find((b) => re.test(b.querySelector('.menu-label')?.textContent ?? ''));
  const inMenu = (): boolean => !!document.activeElement?.closest('.menu');
  /** 초점 칸 이름(메시지용) */
  const name = (el: Element | null | undefined): string => {
    if (!el || el === document.body) return 'body';
    const x = el as HTMLElement;
    return `${x.tagName.toLowerCase()}${x.dataset.tool ? `[${x.dataset.tool}]` : ''}${x.getAttribute('aria-label') ? `「${x.getAttribute('aria-label')}」` : ''}`;
  };
  /** 어긴 것 목록을 한 번에(비어야 통과) */
  const none = (bad: string[]): void => expect(bad, `어긴 것 ${bad.length}:\n${bad.join('\n')}`).toEqual([]);

  /** 사파리 꼴로 연다: 초점은 3D 보기(누름이 단추에 초점을 주지 않음) → 단추 누름 → 메뉴가 열리고 초점은 메뉴 항목 */
  function openBy(what: string, btn: HTMLElement, bad: string[]): boolean {
    closeMenu();
    canvas().focus();
    press(btn);
    if (menuOpen() && inMenu() && btn.getAttribute('aria-expanded') === 'true') return true;
    bad.push(`${what}: 열리지 않음(메뉴 ${menuOpen()} · 초점 ${name(document.activeElement)} · 펼침 ${btn.getAttribute('aria-expanded')})`);
    closeMenu();
    return false;
  }

  /**
   * 펼침 메뉴 하나의 닫는 길 다섯: Esc·연 단추 다시 누름(초점은 메뉴 항목에 둔 채)·항목(item이 있을 때 — 문서를 바꾸지 않는 항목)·Tab → 연 단추,
   * 바깥 누름(누른 칸이 초점을 받는 크롬 꼴) → 누른 칸 그대로(빼앗지 않음). 모두 닫힌 뒤 펼침 false. btn은 다시 그려질 수 있어 매번 새로 찾는다
   */
  async function menuPaths(what: string, btn: () => HTMLElement, item: (() => HTMLButtonElement | undefined) | null, bad: string[]): Promise<number> {
    const outside = tool('grid');
    const paths: [string, () => void][] = [
      ['Esc', () => key('Escape')],
      ['연 단추 다시 누름', () => press(btn())],
      ['Tab', () => key('Tab')],
      [
        '바깥 누름',
        () => {
          press(outside, 'down');
          outside.focus();
        },
      ],
    ];
    if (item)
      paths.push([
        '항목',
        () => {
          const it = item();
          if (!it) return void bad.push(`${what} 항목: 누를 항목 없음`);
          it.focus();
          press(it);
        },
      ]);
    for (const [how, act] of paths) {
      if (!openBy(`${what} ${how}`, btn(), bad)) continue;
      act();
      await tick();
      const want = how === '바깥 누름' ? outside : btn();
      const a = document.activeElement;
      const exp = btn().getAttribute('aria-expanded');
      if (menuOpen() || a !== want || exp !== 'false') bad.push(`${what} ${how}: 메뉴 ${menuOpen() ? '열림' : '닫힘'} · 초점 ${name(a)}(기대 ${name(want)}) · 펼침 ${exp}`);
      closeMenu();
    }
    return paths.length;
  }

  it('펼침 메뉴 일곱(도구 막대 다섯·앱 설정·나무 도구 ⋯) × 닫는 길: 연 단추로 돌아오고(바깥 누름은 누른 칸 그대로) 펼침 false', async () => {
    const bad: string[] = [];
    let n = 0;
    const menus: [string, () => HTMLElement, (() => HTMLButtonElement | undefined) | null][] = [
      ['표준 뷰', () => tool('views'), labelled(/^홈 뷰$/)],
      ['단면', () => tool('section'), checked],
      ['고르기', () => tool('pick'), checked],
      ['그리기 모드', () => tool('shade'), checked],
      // 항목은 모두 일을 한다(저장·복사) — 항목 길은 아래 상자 시험의 「PNG 크게·투명 배경…」
      ['내보내기', () => tool('image'), null],
      // 항목은 테마·설정 상자·한 글자 키 — 항목 길은 아래 상자 시험의 「표시 설정…」
      ['앱 설정', () => inner.themeBtn, null],
      ['나무 도구 ⋯', () => root.querySelector<HTMLElement>('.tree-more-btn')!, labelled(/^모두 펼치기$/)],
    ];
    for (const [what, btn, item] of menus) n += await menuPaths(what, btn, item, bad);
    none(bad);
    expect(n).toBe(33);
  });

  it('여러 개 고르기 띠 「작업」(화면 점 메뉴를 그 단추로 엶 — owner) × 닫는 길 다섯: 사파리 꼴에서도 그 단추로, 다시 누르면 닫힌다(354차 고침)', async () => {
    const bad: string[] = [];
    let n = 0;
    try {
      app.togglePanel(false);
      app.selectKey(root.querySelector<HTMLElement>('.tree-row[data-key]')?.dataset.key ?? null);
      app.toggleMultiPick(true);
      await settle();
      if (inner.selMore.hidden) bad.push('「작업」 단추가 숨음(여러 개 고르기 띠가 아님)');
      else n = await menuPaths('작업', () => inner.selMore, labelled(/^맞춰 보기$/), bad);
    } finally {
      closeMenu();
      app.toggleMultiPick(false);
      app.selectKey(null);
      app.togglePanel(true);
      await settle();
    }
    none(bad);
    expect(n).toBe(5);
  });

  it('화면 점 작업 메뉴(3D 보기 — 연 단추 없음) × 닫는 길 넷: 연 때 초점 자리(3D 보기)로, 바깥 누름은 누른 칸 그대로', async () => {
    const bad: string[] = [];
    const outside = tool('grid');
    const paths: [string, () => void][] = [
      ['Esc', () => key('Escape')],
      ['Tab', () => key('Tab')],
      [
        '항목',
        () => {
          const it = labelled(/^(?:전체 보기|맞춰 보기)$/)();
          if (!it) return void bad.push('작업 메뉴 항목: 「전체 보기」·「맞춰 보기」 없음');
          it.focus();
          press(it);
        },
      ],
      [
        '바깥 누름',
        () => {
          press(outside, 'down');
          outside.focus();
        },
      ],
    ];
    try {
      for (const [how, act] of paths) {
        closeMenu();
        canvas().focus();
        if (!app.contextMenuAt(400, 300) || !menuOpen() || !inMenu()) {
          bad.push(`작업 메뉴 ${how}: 열리지 않음(메뉴 ${menuOpen()} · 초점 ${name(document.activeElement)})`);
          continue;
        }
        act();
        await tick();
        const want = how === '바깥 누름' ? outside : canvas();
        if (menuOpen() || document.activeElement !== want) bad.push(`작업 메뉴 ${how}: 메뉴 ${menuOpen() ? '열림' : '닫힘'} · 초점 ${name(document.activeElement)}(기대 ${name(want)})`);
      }
    } finally {
      closeMenu();
      app.selectKey(null);
      await settle();
    }
    none(bad);
  });

  it('대화 상자 셋(표시 설정·키 도움·그림 저장 — 메뉴 항목으로 엶) × 닫는 길 셋(닫기 단추·Esc·배경 누름): 메뉴를 연 단추로', async () => {
    const bad: string[] = [];
    const dialogs: [string, () => HTMLElement, RegExp][] = [
      ['표시 설정', () => inner.themeBtn, /^표시 설정…$/],
      ['키보드로 3D 보기 다루기', () => tool('views'), /^키보드로 3D 보기 다루기$/],
      ['그림 저장', () => tool('image'), /^PNG 크게·투명 배경…$/],
    ];
    const paths: [string, (d: HTMLDialogElement) => void][] = [
      ['닫기 단추', (d) => press(d.querySelector('.dlg-close')!)],
      ['Esc', () => key('Escape')],
      ['배경 누름', (d) => d.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }))],
    ];
    try {
      for (const [what, btn, label] of dialogs)
        for (const [how, act] of paths) {
          if (!openBy(`${what} ${how}`, btn(), bad)) continue;
          const it = labelled(label)();
          if (!it) {
            bad.push(`${what} ${how}: 메뉴 항목 없음`);
            continue;
          }
          it.focus();
          press(it);
          if (!(await waitFor(() => dialogOpen() && !!document.activeElement?.closest('dialog')))) {
            bad.push(`${what} ${how}: 상자가 뜨지 않음(초점 ${name(document.activeElement)})`);
            closeDialog();
            continue;
          }
          act(document.querySelector('dialog')!);
          const back = await waitFor(() => !dialogOpen() && !document.querySelector('dialog') && document.activeElement === btn());
          if (!back) bad.push(`${what} ${how}: 상자 ${dialogOpen() ? '열림' : '닫힘'} · 초점 ${name(document.activeElement)}(기대 ${name(btn())})`);
        }
    } finally {
      closeDialog();
      await settle();
    }
    none(bad);
  });

  it('패널 ✕·측정 띠 ✕·간섭 「결과 지우기」: 숨거나 빠진 칸의 초점은 알맞은 다음 자리(도구 막대 패널 단추·3D 보기·「간섭 검사」)로', async () => {
    const bad: string[] = [];
    try {
      // 패널 ✕ → 패널이 숨어 도구 막대의 패널 단추(keynav 되찾기)
      const shut = inner.panel.el.querySelector<HTMLButtonElement>('button[aria-label="패널 닫기"]');
      if (!shut) bad.push('패널 ✕ 없음');
      else {
        shut.focus();
        press(shut);
        if (!(await waitFor(() => document.activeElement === tool('panel'))) || app.panelOpen) bad.push(`패널 ✕: 패널 ${app.panelOpen ? '열림' : '닫힘'} · 초점 ${name(document.activeElement)}(기대 도구 막대 패널 단추)`);
        app.togglePanel(true);
        await settle();
      }
      // 측정 띠 ✕ → 띠가 숨어 3D 보기
      app.toggleMeasure(true);
      await settle();
      inner.measureClose.focus();
      press(inner.measureClose);
      if (!(await waitFor(() => document.activeElement === canvas())) || app.measuring) bad.push(`측정 띠 ✕: 측정 ${app.measuring} · 초점 ${name(document.activeElement)}(기대 3D 보기)`);
      // 간섭 「결과 지우기」 → 묶음이 빠져 같은 일을 다시 하는 「간섭 검사」(142차 자리 — 354차 preventScroll)
      const d = app.doc!;
      const m = d.scene.meshes;
      d.interference = { running: false, done: 1, total: 1, result: { pairs: [{ a: m[0]!.id, b: m[1]!.id, count: 1, trisA: [0], trisB: [0] }], tested: 1, ms: 1 } } as StepDoc['interference'];
      inner.panel.onInterference();
      await settle();
      const clear = [...inner.panel.el.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent === '결과 지우기');
      if (!clear) bad.push('간섭 「결과 지우기」 없음');
      else {
        clear.focus();
        press(clear);
        await tick();
        if (d.interference || document.activeElement?.textContent !== '간섭 검사') bad.push(`간섭 결과 지우기: 결과 ${d.interference ? '남음' : '지움'} · 초점 ${name(document.activeElement)} 「${document.activeElement?.textContent ?? ''}」(기대 「간섭 검사」)`);
      }
    } finally {
      if (app.measuring) app.toggleMeasure(false);
      app.clearInterference();
      if (!app.panelOpen) app.togglePanel(true);
      await settle();
    }
    none(bad);
  });

  it('처음부터 잡히지 않은 약속 거부·예외가 없다', () => {
    expect(uncaught).toEqual([]);
  });
});
