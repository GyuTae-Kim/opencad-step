// @vitest-environment jsdom
/**
 * 316차(재발 막기): 맥락 바뀜 없이 — 칸에 초점이 가거나 값을 고르기만 해도 문서가 열리거나 보기·탭·쪽이 확 바뀌지 않는지(WCAG 3.2.1 초점·3.2.2 입력 — NC 305차와 같은 주제).
 * 키보드·화면 낭독기·스위치 사용자는 칸을 차례로 지나가며 무엇이 있는지 본다 — 초점이 닿기만 해도·값을 하나 고르기만 해도 큰 일이 일어나면 길을 잃는다.
 * - 316차 감사(.runtime 표 C1~C31): 초점 듣개 10자리는 돌아갈 자리 기억·시계 멈춤(알림), Tab 멈춤 맞춤(도구 막대·나무 줄·가상 목록), 상태 막대 잠금 안내(3D 보기),
 *   겹친 것 미리 강조(3D 강조만 — 닫으면 되돌림), 메뉴 밖으로 간 초점이면 그 메뉴 닫기(팝업 닫음 — 초점은 옮겨 간 칸 그대로), 거리 칸 보낸 글 잊기뿐이다.
 *   값 듣개 18자리는 같은 자리 표시(길이 단위·소수 자리·보이기 상자·단면·분해·나무 거르기·밀도), 사용자가 고르기 창에서 고른 파일, 색 모드·화면 질의(사용자 입력 아님),
 *   그리고 예고가 있는 큰 바뀜 하나 — 「곡면 품질」을 바꾸면 연 파일을 다시 삼각화한다(그 원문 「바꾸면 연 파일을 다시 삼각화합니다」가 칸 설명 aria-describedby — 174차,
 *   NC 305차가 「바꾸면 파일을 다시 읽습니다.」를 이은 것과 같은 꼴). 화살표: 나무·메뉴·도구 막대는 초점만, 탭·라디오는 APG대로 고름(그 칸이 다루는 같은 자리만). 어긴 것 0.
 * - 1부 정적 글: 초점·값 듣개 자리 표(파일마다 수 — 새 자리면 표에 판정을 더해야 통과), 곡면 품질 예고가 칸 설명으로 이어지고 네 사전에 한국어 없이 옮겨짐.
 * - 2부 실제 앱(StepApp — 넓은 화면 jsdom, 실제 코어·가짜 WebGL2, 해석은 가짜 Worker): 상태마다(시작 화면·모델·패널 탭 넷·측정·분해·단면·표시 설정·그림 저장)
 *   보이는 칸마다 focus를 보내 문서·여는 중·패널 탭·메뉴·대화 상자·고른 것·분해·단면·측정·주소·창 열기·카메라 함수 부름·초점 자리가 그대로인지,
 *   나무·도구 막대·메뉴 화살표는 초점만 옮기고 탭·라디오 화살표는 그 칸만 고르는지(카메라·문서 그대로), 고르는 칸마다 change·input 뒤 대화 상자·탭·카메라·초점이
 *   그대로인지(곡면 품질은 예고대로 다시 삼각화 — 보기·탭·초점 그대로), click·Enter로는 지금처럼 되는지. 어긴 것 목록 전체를 메시지로.
 * - ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저. 13번: 기다림은 마감 안 DOM 조용함·vi.waitFor(조건·상한)·카메라 멈춤(479차 camStill — 코어 끝 알림이
 *   모두 풀리고 그림 한 번 사이 두 자리가 같음; 카메라 자리를 잡기 전에)뿐. 18·19번: 파일 끝에 전역·가짜를 되돌리고
 *   앱 시계는 setupFiles(tests/file-end-timers.ts)가 비운다. 12번: src를 소스 글로 읽는다(src/app 파일의 초점·값 듣개 줄을 바꾸면 이 시험도).
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { catalogs } from '../../site/i18n.mjs';
import { StepApp } from '../../src/app/app';
import { closeDialog, dialogOpen } from '../../src/app/dialog';
import { selectionItemIds, type PanelTab } from '../../src/app/doc';
import { installLocalization } from '../../src/app/i18n';
import { parseStepFile } from '../../src/app/job';
import { closeMenu, menuOpen } from '../../src/app/menu';
import { packSceneNormals } from '../../src/app/normals';
import type { ParseOptions } from '../../src/app/protocol';
import type { RecentEntry } from '../../src/app/recent';
import { fake2d, fakeGL } from './fakeview';
import { fastApp } from './idle';

const ROOT = join(__dirname, '../..');
const APP_DIR = 'src/app';
const read = (f: string): string => readFileSync(join(ROOT, APP_DIR, f), 'utf8');
const LANGS = ['en', 'ja', 'zh-CN', 'de'] as const;
/** 곡면 품질 칸 설명의 예고 조각(app.ts 원문 — 바꾸면 이 시험도) */
const QUALITY_NOTICE = '바꾸면 연 파일을 다시 삼각화합니다';

// ───────────────────────── 1부: 정적 글 ─────────────────────────

/**
 * 316차 듣개 자리 표(src/app — .runtime 표 C1~C31): 파일 → 초점 듣개(focus·focusin·focusout) 수·값 듣개(change·input) 수와 판정.
 * 셈: `addEventListener('focus|focusin|focusout'`·알림의 `on('focusin|focusout'`·3D 보기의 `['focus', 'blur']` 고리 / `addEventListener('change|input'`
 */
const SITES: Record<string, { focus: number; value: number; why: string }> = {
  'app.ts': { focus: 1, value: 5, why: '캔버스 focus·blur → 상태 막대 잠금 안내만 / 파일 고르기 창(고른 파일을 엶)·분해 밀대(그 그림)·색 모드·좁은 화면·손가락 기기 질의(사용자 입력 아님)' },
  'compareview.ts': { focus: 0, value: 1, why: '앞 판과 견주기의 「보일 것」 상자(566차) → 그 갈래의 3D 색과 바로 아래 목록' },
  'ctxmenu.ts': { focus: 1, value: 0, why: '겹친 것 고르기 목록 줄 초점 → 3D 미리 강조만(닫으면 되돌림)' },
  'cutlist.ts': { focus: 0, value: 2, why: '꺾는 자리 숫자 칸 change(Enter·떠남, 575차) → 그 단면의 꺾는 자리(칸 글과 받지 않은 까닭 글만 바뀜 — 다시 그리지 않음), 그리는 법 고르기 change(578차) → 그 단면이 온단면인지 반단면인지(목록을 다시 그려도 초점은 같은 줄의 같은 칸)' },
  'flatview.ts': { focus: 0, value: 1, why: '판금 전개도의 K 값 · 펼친 길이 · 공제값 칸 change(Enter·떠남, 588차) → 그림 · 크기 · 표의 다른 값(칸은 그대로 두어 초점을 지킴)' },
  'nestview.ts': { focus: 0, value: 6, why: '원판에 앉히기(606차): 수 칸 change와 돌려 놓기 · 뒤집기 · 부품 켜기 · 결에 직각 → 저장을 막고 까닭을 적을 뿐 앉히기는 단추로. 원판의 값은 금액만 다시 셈. 옮길 부품 고르기 → 그 배치의 고른 표시와 단추만' },
  'foldview.ts': { focus: 0, value: 1, why: '접는 차례(607차): 공구의 값 칸 change → 차례를 다시 찾아 그 칸들 아래의 걸음만 다시 그림. 초점 · 칸 · 창은 그대로이고, 다시 찾는다는 말은 상태 줄(role=status)' },
  'drillview.ts': { focus: 0, value: 3, why: '드릴 프로그램(608차): 수 칸 · 구멍을 켜는 상자 · 절삭유 같은 상자 change → 프로그램을 다시 지어 까닭과 글만 고침. 칸은 다시 만들지 않아 초점이 그대로이고, 답은 상태 줄(role=status)' },
  'findgroup.ts': { focus: 0, value: 1, why: '끼움 표와 체결 부품 표의 한계 칸 셋씩 change(Enter·떠남, 591 · 593차) → 바로 아래 줄과 벗어난 수의 말(칸은 그대로 두어 초점을 지킴)' },
  'bendview.ts': { focus: 0, value: 1, why: '벤딩 표(602차): 3D에 번호 보이기 상자 → 3D의 덧그림만, 뒤 끝에서부터 읽기 · 첫 끝에서 재기 상자 → 바로 아래의 두 표만 갈아 끼운다(상자는 그대로)' },
  'millview.ts': { focus: 0, value: 2, why: '깎기 표(604차): 3D에 깎는 방향의 색과 화살 보이기 상자 → 3D의 덧그림만. 605차: 달라진 것만 보기 상자 → 바로 밑의 목록만' },
  'printview.ts': { focus: 0, value: 1, why: '3D 프린트 표(605차): 앞세울 것 → 바로 밑 목록의 차례만' },
  'weldview.ts': { focus: 0, value: 2, why: '용접 표(603차): 줄마다의 「용접함」과 3D에 번호와 선 보이기 상자 → 3D의 덧그림과 합의 글만, 용접할 쪽 고르기 → 그 줄과 합의 글(목록을 다시 그려도 초점은 같은 차례의 칸)' },
  'fitsview.ts': { focus: 0, value: 1, why: '「한계를 벗어난 것만 보기」 상자 → 바로 아래 줄(591차)' },
  'wrenchview.ts': { focus: 0, value: 1, why: '조일 공구의 「바로 조일 수 없는 것만 보기」 상자 → 바로 아래 볼트의 줄(609차)' },
  'boltlenview.ts': { focus: 0, value: 3, why: '볼트 종류 줄이기의 살 수 있는 길이 칸과 「바꾸지 않음」 상자(618차), 「바꾸면 공구가 나빠지는 길이는 빼고 고르기」 상자(620차) → 바로 아래의 답을 다시 셈함. 초점은 그 칸에 그대로' },
  'linkview.ts': { focus: 0, value: 2, why: '이어 움직이기의 이음 · 가만히 있는 부품 상자와 이음의 종류 고르기 → 바로 아래의 답을 다시 셈함. 초점은 다시 그린 그 칸에 그대로(620차)' },
  'pinchview.ts': { focus: 0, value: 2, why: '손이 끼일 데의 볼 몸 이름 칸과 「밖에서 들어올 수 있는 데만 보기」 상자 → 바로 아래의 답의 글과 줄만 바뀜. 초점은 그 칸에 그대로(619차)' },
  'torchview.ts': { focus: 0, value: 1, why: '용접 토치의 상자 둘(끝까지 댈 수 없는 것만 보기 · 3D에 색으로 보이기) → 바로 아래의 줄과 3D의 덧그림만(611차)' },
  'packview.ts': { focus: 0, value: 1, why: '상자에 담기의 「눕혀도 됨」 · 「위에 얹어도 됨」 상자 → 그 줄을 다시 그리고 다시 담는다. 초점은 그 상자에 남는다(614차)' },
  'coatview.ts': { focus: 0, value: 1, why: '칠할 넓이의 확인란(가릴 것 · 줄마다 가리기 · 칠하기 · 나사로 정하기) → 합과 목록을 그 자리에서 다시 셈한다. 초점은 그 칸에 남는다(615차)' },
  'pullview.ts': { focus: 0, value: 1, why: '빼는 차례를 조립 차례로 뒤집어 보는 확인란 → 목록을 그 자리에서 거꾸로 세운다. 초점은 그 칸에 남는다(616차)' },
  'madeview.ts': { focus: 0, value: 1, why: '읽은 요약을 남길지의 확인란 → 고른 것을 남길 뿐 화면은 그대로(617차)' },
  'wiresview.ts': { focus: 0, value: 2, why: '여러 가닥의 배선(628차): 끝의 이름 change → 그 끝을 가리키는 가닥의 이름까지 고치고 답을 다시 냄, 가닥의 표 change → 읽은 가닥으로 답을 다시 냄(읽지 못한 줄이 있으면 적은 글을 그대로 둠). 칸을 새로 그리면 같은 칸으로 초점을 돌려줌' },
  'oringpane.ts': { focus: 0, value: 2, why: 'O링 자리(629차): 공차 칸 change(Enter·떠남) → 그 줄의 답만(칸은 그대로), 「쏠릴 수 있음」 · 「O링 자리로 셈하기」 상자 → 답과 그 줄의 칸만. 켠 상자에 초점을 돌려줌' },
  'hoseview.ts': { focus: 0, value: 1, why: '호스와 케이블의 줄 이름 칸 change(626차) → 목록의 이름과 3D의 글만(칸은 그대로). 수의 칸은 findgroup.ts의 것' },
  'liftview.ts': { focus: 0, value: 1, why: '들어 올릴 때의 「매달린 자세를 3D에 겹쳐 보기」 상자 → 3D의 덧그림만(610차)' },
  'fastview.ts': { focus: 0, value: 1, why: '「살펴볼 것만 보기」 상자 → 바로 아래 볼트의 줄(593차)' },
  'moldview.ts': { focus: 0, value: 1, why: '두께와 구배의 고르기 칸 셋 change(596차) → 바로 아래에서 다시 재기(재는 것을 바꾸면 그 옆의 칸이 바뀌고 초점은 고른 칸에)' },
  'moveview.ts': { focus: 0, value: 5, why: '움직여 보기(597차): 고르기 칸 둘 change → 바로 아래에서 다시 찾기(초점은 고른 칸에), 막대 input · change와 값 칸 change → 3D의 부품과 막대 옆 값, 함께 움직일 부품 상자 → 다시 찾기' },
  'stackview.ts': { focus: 0, value: 7, why: '공차 쌓기(599차): 직접 넣은 줄의 이름 칸 change → 아래의 범위와 몫만, 파일과 형상 가운데 셈할 값을 고르는 칸 change → 범위만(둘 다 624차 — 칸은 그대로 두어 초점을 지킴). 3D에 화살표 보이기 상자 → 3D의 덧그림만, 검사표의 시료 고르기 → 잰 값 칸을 그 시료의 것으로(둘 다 600차). 공차 · 잰 값 · 요구하는 틈 칸 change(Enter·떠남) → 아래의 범위와 줄 밑의 글(칸은 그대로 두어 초점을 지킴), 방향 고르기 change → 묶음을 다시 그리고 초점은 그 칸으로, 제곱합 · 곧게 잰 거리 상자 → 범위만' },
  'inspectview.ts': { focus: 0, value: 7, why: '검사표(598차): 공차 · 잰 값 칸 change(Enter·떠남) → 그 줄의 판정과 위의 셈(칸은 그대로 두어 초점을 지킴), 고르기 칸 change(시료 → 아래 칸들의 값 · 그림 놓기 → 다음에 저장할 도면), 시료 이름 · 표의 머리 · 일반 공차의 표 → 남기고 판정만, 「3D에 번호 보이기」 상자' },
  'quoteview.ts': { focus: 0, value: 2, why: '가공 견적의 값 칸 여섯 change(Enter·떠남, 592차) → 바로 아래 합과 줄의 금액(칸은 그대로 두어 초점을 지킴), 부품 상자 → 그 합에 넣을지' },
  'drawset.ts': { focus: 0, value: 2, why: '부품 도면 한 벌의 부품 상자 change(590차) → 그 부품을 그릴지와 아래 쪽수의 말, 찾기 칸 input → 바로 아래 목록(칸은 그대로)' },
  'scrubview.ts': { focus: 0, value: 2, why: '정보를 지운 STEP의 새 조립 이름 칸 input(625차) → 만들어 둔 답을 거두어 단추를 다시 누르게 함(칸은 그대로 두어 초점을 지킴). 보이지 않는 부품을 뺄지의 상자 change(626차) → 담고 빼는 수와 목록만(상자는 그대로)' },
  'stepview.ts': { focus: 0, value: 1, why: '조립 차례의 「할 일」 칸 change(Enter·떠남, 587차) → 그 단계에 적은 말(목록과 분해 막대의 글. 다시 그려도 초점은 옮겨 간 그 칸에)' },
  'dialog.ts': { focus: 0, value: 1, why: '고르기 칸 change → onChange(부르는 곳: 단위·소수 자리·곡면 품질(예고)·그림 저장 셋·재질)' },
  'dom.ts': { focus: 3, value: 0, why: '알림 focusin → 돌아갈 자리 기억·시계 멈춤, focusout → 떠남' },
  'explodebar.ts': { focus: 1, value: 2, why: '거리 칸 focus → 보낸 글 잊기 / change(Enter·떠남) → 쳐 넣은 거리로 옮김(같은 그림), input → 오류 표시 떼기' },
  'explodetool.ts': { focus: 0, value: 1, why: '분해 파일 고르기 창 change → 고른 파일을 읽음' },
  'infoview.ts': { focus: 0, value: 1, why: '앞 판 고르기 창 change(566차) → 고른 파일과 견줌(견주기 탭 — 고르기 단추가 할 일을 말함)' },
  'keynav.ts': { focus: 1, value: 0, why: '도구 막대 단추 focusin → Tab 멈춤 맞춤(roving)만' },
  'menu.ts': { focus: 1, value: 0, why: '문서 focusin(캡처) → 초점이 메뉴·연 단추 밖이면 그 메뉴 닫기(초점은 옮겨 간 칸 그대로)' },
  'panel.ts': { focus: 0, value: 1, why: '나무 거르기 칸 input → 늦춰 거른 목록 다시 그림(칸 초점·글 자리 되돌림)·결과 수 알림' },
  'panelview.ts': { focus: 0, value: 1, why: '레이어 보이기 상자 → 그 그림' },
  'pmiview.ts': { focus: 0, value: 2, why: 'PMI 모두·하나 보이기 상자 → 그 그림' },
  'propsview.ts': { focus: 0, value: 1, why: '밀도 칸 change(Enter·떠남) → 같은 탭 질량 값' },
  'holesview.ts': { focus: 0, value: 1, why: '「3D에 구멍 번호 표시」 상자(560차) → 3D 번호와 바로 아래 안내 글' },
  'resize.ts': { focus: 0, value: 1, why: '좁은 화면 질의 change(사용자 입력 아님)' },
  'sectionbar.ts': { focus: 0, value: 2, why: '단면 위치 밀대 input·숫자 칸 change → 그 단면' },
  'treeview.ts': { focus: 2, value: 1, why: '가상 목록 focusin → 앞뒤 줄 만들기, 나무 줄 focusin → Tab 멈춤 맞춤 / 부품별 보이기 상자 → 그 그림' },
};

describe('316차 맥락 바뀜 없이(정적 글)', () => {
  it('(가)(나) src/app 초점·값 듣개 자리가 파일마다 표의 수와 같다(새 자리면 판정과 함께 표에 넣어야 통과) — 초점 10·값 89, onfocus·onchange·oninput 속성 0', () => {
    const bad: string[] = [];
    const files = readdirSync(join(ROOT, APP_DIR))
      .filter((f) => f.endsWith('.ts'))
      .sort();
    let focus = 0;
    let value = 0;
    for (const f of files) {
      const code = read(f);
      const nf =
        (code.match(/addEventListener\(\s*'(?:focus|focusin|focusout)'/g)?.length ?? 0) + (code.match(/\bon\('(?:focusin|focusout)'/g)?.length ?? 0) + (code.match(/\['focus', 'blur'\]/g)?.length ?? 0);
      const nv = code.match(/addEventListener\(\s*'(?:change|input)'/g)?.length ?? 0;
      const want = SITES[f] ?? { focus: 0, value: 0 };
      if (nf !== want.focus || nv !== want.value) bad.push(`${f}: 초점 ${nf}(표 ${want.focus}) · 값 ${nv}(표 ${want.value})`);
      if (/\.on(?:focus|focusin|change|input)\s*=/.test(code)) bad.push(`${f}: onfocus·onchange·oninput 속성`);
      focus += nf;
      value += nv;
    }
    for (const f of Object.keys(SITES)) if (!files.includes(f)) bad.push(`표의 ${f}가 없음`);
    expect([focus, value, bad], bad.join('\n')).toEqual([10, 89, []]);
  });

  it('(나)(마) 큰 바뀜 하나(곡면 품질 — 다시 삼각화)는 예고가 칸 설명(aria-describedby)이고 네 사전에 한국어 없이 옮겨진다 — 같은 자리 표시인 길이 단위 설명도', () => {
    const bad: string[] = [];
    const app = read('app.ts');
    const dlg = read('dialog.ts');
    if (!/const sel = h\('select', \{ class: 'dlg-select', 'aria-label': label, 'aria-describedby': id \}\)/.test(dlg)) bad.push('dialog.ts selectRow: 설명 칸을 aria-describedby로 잇지 않음');
    if (!/hint \? h\('span', \{ class: 'dlg-hint', id \}, hint\) : null/.test(dlg)) bad.push('dialog.ts selectRow: 설명 칸 id 없음');
    const q = /selectRow\(\s*'곡면 품질',[\s\S]*?\(v\) => this\.setDisplay\(\{ quality: [^}]*\}\),\s*'([^']*)',\s*\);/.exec(app);
    const hint = q?.[1] ?? '';
    if (!hint.includes(QUALITY_NOTICE)) bad.push(`곡면 품질 설명에 예고 「${QUALITY_NOTICE}」 없음: ${hint}`);
    if (!/if \(this\.display\.quality !== quality\) void this\.retessellate\(\);/.test(app)) bad.push('setDisplay: 곡면 품질이 바뀌면 다시 삼각화하는 줄이 없음(표를 고쳐야)');
    const u = /selectRow\(\s*'길이 단위',[\s\S]*?known \? '([^']*)' : '([^']*)',\s*\);/.exec(app);
    const hints = [hint, u?.[1] ?? '', u?.[2] ?? ''];
    for (const lang of LANGS) {
      const cat = (catalogs as Record<string, Record<string, string>>)[lang]!;
      for (const h of hints) {
        const v = cat[h];
        if (!h || !v || /[가-힣]/.test(v)) bad.push(`${lang} 「${h.slice(0, 30)}…」: ${v ?? '없음'}`);
      }
    }
    expect(bad, bad.join('\n')).toEqual([]);
  });
});

// ───────────────────────── 2부: 실제 앱 ─────────────────────────

const LIMIT_MS = 10_000;

/** 해석 워커 대신(화면 쪽 — names313 꼴: 같은 해석 함수, 검사 워커는 받기만) */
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

type G = Record<string, unknown>;
const g = globalThis as unknown as G;

/** 앱 안쪽(시험에서만 읽는다) */
interface Inner {
  panel: { setTab(t: PanelTab): void };
  recentList: HTMLElement;
  recentCard: HTMLElement;
  recentRow(r: RecentEntry, now: number, locale: string): HTMLElement;
  measureKind: string;
  explodeMode: string;
  explodeAxis: string;
  source: { quality: string } | null;
}

const frame = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
const tick = (): Promise<void> => new Promise((r) => setTimeout(r, 0));
let fast: ReturnType<typeof fastApp>;
/** 앱이 할 일이 없을 때까지(idle.ts) */
const settle = (): Promise<void> => fast.settle();
const until = (what: string, ok: () => boolean): Promise<void> =>
  vi.waitFor(
    () => {
      if (!ok()) throw new Error(what);
    },
    { timeout: LIMIT_MS, interval: 10 },
  );

/** 앱이 카메라를 옮기는 코어 함수(app.ts가 부르는 것 — fit·fitItems·setView·zoomBy·setCamera) */
const CAM = ['fit', 'fitItems', 'setView', 'zoomBy', 'setCamera'] as const;
/** 초점을 받을 수 있는 칸(보이는 것만 — 아래 controls) */
const FOCUSABLE = 'button, input, select, textarea, a[href], [tabindex], [role=treeitem]';

describe('316차 실제 앱: 초점만·값만으로 문서·보기·탭·초점이 예고 없이 바뀌지 않는다', () => {
  let root: HTMLElement;
  let app: StepApp;
  let inner: Inner;
  let unlocalize: (() => void) | null = null;
  const saved = { worker: g.Worker, getContext: HTMLCanvasElement.prototype.getContext, rect: Element.prototype.getBoundingClientRect, ro: g.ResizeObserver, mm: g.matchMedia, open: window.open };
  /** 카메라 함수 부름(차례) */
  const camCalls: string[] = [];
  /** 479차: 아직 풀리지 않은 코어 끝 알림(0.49.0 — 카메라 함수가 돌려준 Promise는 끝 자리에 닿거나 끊기면 풀림) */
  const moving = new Set<Promise<unknown>>();
  /** 창 열기 부름 수 */
  let opened = 0;

  beforeAll(async () => {
    fast = fastApp();
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(names313과 같은 목록)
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
    window.open = ((): null => {
      opened++;
      return null;
    }) as typeof window.open;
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
    inner = app as unknown as Inner;
    unlocalize = await installLocalization(root);
    await app.start();
    await settle();
  });

  afterAll(() => {
    closeMenu();
    closeDialog();
    unlocalize?.();
    root?.remove();
    document.body.replaceChildren();
    history.replaceState(null, '', '/');
    (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = saved.getContext;
    Element.prototype.getBoundingClientRect = saved.rect;
    g.ResizeObserver = saved.ro;
    g.matchMedia = saved.mm;
    g.Worker = saved.worker;
    window.open = saved.open;
    fast.restore();
  });

  /** 앱이 문서를 연 뒤 카메라 함수 부름을 적는다(한 번) */
  let spied = false;
  async function ready(): Promise<void> {
    if (!app.doc) {
      expect(await app.openSample()).toBe(true);
      await settle();
      for (const b of root.querySelectorAll<HTMLButtonElement>('.toasts [aria-label="알림 닫기"]')) b.click();
      await settle();
    }
    if (spied || !app.viewer) return;
    spied = true;
    const v = app.viewer as unknown as Record<string, (...a: unknown[]) => unknown>;
    for (const k of CAM) {
      const f = v[k]!.bind(v);
      v[k] = (...a: unknown[]) => {
        camCalls.push(k);
        const r = f(...a);
        if (r instanceof Promise) {
          moving.add(r);
          const off = (): void => void moving.delete(r);
          void r.then(off, off);
        }
        return r;
      };
    }
  }

  /** 지금 상태(문서·여는 중·패널 탭·메뉴·대화 상자·고른 것·분해·단면·측정·주소·창 열기·카메라 함수 부름 수·시작 화면) */
  const snap = () => {
    const d = app.doc;
    return {
      문서: d,
      여는중: !!app.loading,
      탭: d?.panelTab,
      메뉴: menuOpen(),
      대화상자: dialogOpen(),
      고른것: d ? selectionItemIds(d).join(',') : '',
      분해: d?.explode,
      단면: JSON.stringify(app.viewer?.section ?? null),
      측정: app.measuring,
      주소: location.href,
      창열기: opened,
      카메라: camCalls.length,
      시작화면: !!root.querySelector<HTMLElement>('.start')?.hidden,
    };
  };
  type Snap = ReturnType<typeof snap>;
  const diff = (a: Snap, b: Snap, allow: (keyof Snap)[] = []): string[] =>
    (Object.keys(a) as (keyof Snap)[])
      .filter((k) => !allow.includes(k) && a[k] !== b[k])
      .map((k) => (k === '카메라' ? `카메라 ${camCalls.slice(a.카메라).join('·')}` : k === '문서' ? '문서 바뀜' : `${k} ${String(a[k])} → ${String(b[k])}`));
  const nameOf = (el: Element | null): string => {
    if (!el) return '없음';
    const t = (el.getAttribute('aria-label') ?? el.textContent ?? '').replace(/[\u2066-\u2069]/g, '').replace(/\s+/g, ' ').trim().slice(0, 30);
    return `${el.localName}${el.getAttribute('role') ? `[${el.getAttribute('role')}]` : ''}「${t}」`;
  };
  /** 보이고 쓸 수 있는 칸(숨김·inert·aria-hidden 조상 밖, 흐린 것·고르기 창 빼고) */
  const controls = (scope: ParentNode): HTMLElement[] =>
    [...scope.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
      (el) => !el.closest('[hidden], [inert], [aria-hidden="true"]') && !(el as HTMLButtonElement).disabled && !(el.localName === 'input' && (el as HTMLInputElement).type === 'file'),
    );
  const camNow = (): string => JSON.stringify(app.viewer?.getCamera() ?? null);
  /**
   * 479차: 카메라가 멈춘 자리(마감 LIMIT_MS 안 조건 — ci-guard 13번). settle()은 DOM 조용함만 기다려, 앞 단계가 건 코어 카메라 움직임(그림마다 자리만 바뀜 —
   * DOM 바뀜 0)이 부하로 덜 끝났어도 지나간다(478차 혼자 돌림에서 「길이 단위: 카메라 자리」 한 번). 조건: 코어 끝 알림이 모두 풀렸고 그림 한 번을 사이에 둔 두 자리가 같음.
   * 견주는 허용 폭은 그대로(자리 글이 같아야).
   */
  async function camStill(): Promise<string> {
    const end = Date.now() + LIMIT_MS;
    let prev = camNow();
    while (Date.now() < end) {
      await frame();
      const now = camNow();
      if (!moving.size && now === prev) return now;
      prev = now;
    }
    throw new Error(`기다림 끝: 카메라가 멈추지 않음(풀리지 않은 끝 알림 ${moving.size})`);
  }
  const tool = (name: string): HTMLButtonElement => root.querySelector<HTMLButtonElement>(`.toolbar [data-tool="${name}"]`)!;
  const key = (k: string): void => void document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));

  /** (가) 칸마다 focus만 보내고 상태·초점 자리를 견준다 */
  async function sweep(state: string, scope: ParentNode, bad: string[], n: { c: number }): Promise<void> {
    const cam0 = await camStill();
    for (const el of controls(scope)) {
      if (!el.isConnected) continue;
      const a = snap();
      el.focus();
      await tick();
      const d = diff(a, snap());
      if (el.isConnected && document.activeElement !== el) d.push(`초점이 ${nameOf(document.activeElement)}로`);
      if (d.length) bad.push(`${state} — ${nameOf(el)} 초점만으로: ${d.join(', ')}`);
      n.c++;
    }
    await settle();
    if (camNow() !== cam0) bad.push(`${state} — 초점 훑기 뒤 카메라가 바뀜`);
  }

  it('(가)(다) 상태 열(시작 화면·모델·패널 탭 넷·측정·분해와 단면·표시 설정·그림 저장)에서 보이는 칸마다 초점만 — 문서·여는 중·탭·메뉴·대화 상자·고른 것·분해·단면·측정·주소·창·카메라·초점 자리 그대로', async () => {
    const bad: string[] = [];
    const n = { c: 0 };
    const states: string[] = [];
    // 시작 화면 + 최근 문서 두 줄(열기·✕ — 초점만으로 열리지 않아야)
    const now = Date.now();
    inner.recentList.replaceChildren(
      inner.recentRow({ id: '부품.stp:2048', name: '부품.stp', size: 2048, time: now - 60_000 }, now, 'ko'),
      inner.recentRow({ id: '부품.stp:5120', name: '부품.stp', size: 5120, time: now - 26 * 3_600_000 }, now, 'ko'),
    );
    inner.recentCard.hidden = false;
    await sweep('시작 화면', root, bad, n);
    states.push('시작 화면');
    await ready();
    await sweep('모델 열림(제품 탭)', root, bad, n);
    states.push('모델 열림');
    for (const tab of ['props', 'layers', 'pmi', 'info'] as PanelTab[]) {
      inner.panel.setTab(tab);
      await settle();
      await sweep(`패널 ${tab} 탭`, root.querySelector('.panel')!, bad, n);
      states.push(tab);
    }
    inner.panel.setTab('tree');
    await settle();
    app.toggleMeasure(true);
    await settle();
    await sweep('측정 켬', root.querySelector('.measure-bar')!, bad, n);
    states.push('측정');
    app.toggleMeasure(false);
    app.toggleExplode(true);
    await until('분해 막대', () => !root.querySelector<HTMLElement>('.explode-bar')!.hidden && !!root.querySelector('.explode-modes'));
    app.setSectionAxis('x');
    await until('단면 막대', () => !!root.querySelector<HTMLElement>('.section-bar') && !root.querySelector<HTMLElement>('.section-bar')!.hidden);
    await settle();
    await sweep('분해·단면 켬', root, bad, n);
    states.push('분해·단면');
    app.setSectionAxis(null);
    app.toggleExplode(false);
    await settle();
    app.showDisplaySettings();
    await settle();
    await sweep('표시 설정', document.querySelector('dialog')!, bad, n);
    states.push('표시 설정');
    closeDialog();
    app.showImageDialog();
    await until('그림 저장 상자', () => !!document.querySelector('dialog select'));
    await settle();
    await sweep('그림 저장', document.querySelector('dialog')!, bad, n);
    states.push('그림 저장');
    closeDialog();
    await settle();
    expect([states.length, n.c > 150, bad], `칸 ${n.c}\n${bad.join('\n')}`).toEqual([10, true, []]);
  }, 60_000);

  it('(라) 화살표: 나무·도구 막대·메뉴는 초점만(고르기·카메라·메뉴 그대로), 탭·라디오는 그 칸만 고름(APG — 문서·카메라·대화 상자 그대로), Enter·click은 지금처럼', async () => {
    await ready();
    const bad: string[] = [];
    const did: string[] = [];
    // 나무: 모두 펼친 뒤 첫 줄에서 ↓ — 초점만 옮긴다(APG 트리 — 고르기는 Enter·Space)
    inner.panel.setTab('tree');
    await settle();
    [...root.querySelectorAll<HTMLButtonElement>('.tree-tools button')].find((b) => b.textContent === '모두 펼치기')?.click();
    await settle();
    const rows = [...root.querySelectorAll<HTMLElement>('[role=treeitem]')];
    rows[0]?.focus();
    let downs = 0;
    for (let i = 1; i < rows.length; i++) {
      const a = snap();
      const was = document.activeElement as HTMLElement | null;
      key('ArrowDown');
      await tick();
      const d = diff(a, snap());
      const now = document.activeElement as HTMLElement | null;
      if (now?.getAttribute('role') !== 'treeitem' || now === was) d.push(`초점 ${nameOf(now)}`);
      if (d.length) bad.push(`나무 ↓ ${i}: ${d.join(', ')}`);
      downs++;
    }
    // Enter: 지금처럼 그 줄을 고른다
    const focused = document.activeElement as HTMLElement;
    const before = snap();
    key('Enter');
    await settle();
    if (before.고른것 === snap().고른것) bad.push(`나무 Enter: 고르지 않음(${nameOf(focused)})`);
    else did.push('나무 Enter 고름');
    app.clearSelection();
    await settle();
    // 도구 막대: → 는 초점만(메뉴 단추도 열지 않음 — ↓만 엶)
    const tb = root.querySelector<HTMLElement>('.toolbar[role=toolbar]')!;
    const tools = [...tb.querySelectorAll<HTMLButtonElement>(':scope > button')].filter((b) => !b.disabled && !b.closest('[hidden]'));
    tools[0]?.focus();
    for (let i = 1; i < Math.min(tools.length, 12); i++) {
      const a = snap();
      key('ArrowRight');
      await tick();
      const d = diff(a, snap());
      if (document.activeElement?.parentElement !== tb) d.push(`초점 ${nameOf(document.activeElement)}`);
      if (d.length) bad.push(`도구 막대 → ${i}: ${d.join(', ')}`);
    }
    // 메뉴(표준 뷰): ↓는 초점만(실행 0·메뉴 그대로), 항목 누름(Enter = click)은 지금처럼 그 보기로
    tool('views').click();
    await settle();
    if (!menuOpen()) bad.push('표준 뷰 메뉴가 열리지 않음');
    for (let i = 0; i < 4; i++) {
      const a = snap();
      key('ArrowDown');
      await tick();
      const d = diff(a, snap());
      if (!document.activeElement?.closest('.menu')) d.push(`초점 ${nameOf(document.activeElement)}`);
      if (d.length) bad.push(`표준 뷰 메뉴 ↓ ${i + 1}: ${d.join(', ')}`);
    }
    const c0 = camCalls.length;
    (document.activeElement as HTMLElement).click();
    await settle();
    if (camCalls.length === c0 || menuOpen()) bad.push(`메뉴 항목 누름: 카메라 부름 ${camCalls.slice(c0).join('·') || '0'} · 메뉴 ${menuOpen()}`);
    else did.push(`메뉴 항목 누름 ${camCalls.slice(c0).join('·')}`);
    // 패널 탭: → 는 APG 자동 활성 — 그 탭의 본문만(초점은 새 탭, 문서·카메라·고른 것 그대로)
    const tabs = (): HTMLElement[] => [...root.querySelectorAll<HTMLElement>('.panel [role=tab]')];
    tabs().find((t) => t.getAttribute('aria-selected') === 'true')?.focus();
    const seen: string[] = [];
    for (let i = 0; i < tabs().length; i++) {
      const a = snap();
      key('ArrowRight');
      await settle();
      const b = snap();
      const d = diff(a, b, ['탭']);
      const on = document.activeElement as HTMLElement | null;
      if (on?.getAttribute('role') !== 'tab' || on.getAttribute('aria-selected') !== 'true' || on.id !== `tab-${b.탭}`) d.push(`초점 ${nameOf(on)}`);
      if (d.length) bad.push(`패널 탭 → ${i + 1}: ${d.join(', ')}`);
      seen.push(String(b.탭));
    }
    did.push(`패널 탭 → ${seen.join('·')}`);
    // 라디오(APG — 화살표 = 고름): 단면 축·측정 종류·분해 방식·분해 방향 — 그 칸이 다루는 같은 자리만, 카메라·문서·탭 그대로
    const radio = async (what: string, group: () => HTMLElement | null, value: () => string, allow: (keyof Snap)[]): Promise<void> => {
      const gEl = group();
      const r = gEl ? [...gEl.querySelectorAll<HTMLElement>('[role=radio]')].find((x) => x.tabIndex === 0) : null;
      if (!r) return void bad.push(`${what}: 라디오 없음`);
      r.focus();
      const v0 = value();
      const a = snap();
      key('ArrowRight');
      await settle();
      const d = diff(a, snap(), allow);
      const on = document.activeElement as HTMLElement | null;
      if (on?.getAttribute('role') !== 'radio' || on === r || on.getAttribute('aria-checked') !== 'true') d.push(`초점 ${nameOf(on)}`);
      if (value() === v0) d.push(`값이 그대로 ${v0}`);
      if (d.length) bad.push(`${what} →: ${d.join(', ')}`);
      else did.push(`${what} ${v0} → ${value()}`);
      key('ArrowLeft');
      await settle();
    };
    app.setSectionAxis('x');
    await until('단면 막대', () => !!root.querySelector<HTMLElement>('.section-bar') && !root.querySelector<HTMLElement>('.section-bar')!.hidden);
    await settle();
    await radio('단면 축', () => root.querySelector('.section-bar [role=radiogroup]'), () => String(app.viewer?.section?.axis), ['단면']);
    app.setSectionAxis(null);
    app.toggleMeasure(true);
    await settle();
    await radio('측정 종류', () => root.querySelector('.measure-bar [role=radiogroup]'), () => inner.measureKind, []);
    app.toggleMeasure(false);
    app.toggleExplode(true);
    await until('분해 막대', () => !!root.querySelector('.explode-modes'));
    await settle();
    await radio('분해 방식', () => root.querySelector('.explode-modes'), () => inner.explodeMode, []);
    await radio('분해 방향', () => root.querySelector('.explode-axes'), () => inner.explodeAxis, []);
    app.toggleExplode(false);
    await settle();
    // 메뉴 항목 누름은 첫 항목(홈 뷰 다음 ↓ 넷 — 메뉴 차례에 달림)이 부른 카메라 함수 이름을 뺀 꼴로
    const sum = did.map((x) => x.replace(/^메뉴 항목 누름 .*/, '메뉴 항목 누름').replace(/^패널 탭 → .*/, '패널 탭 →'));
    expect([downs > 5, sum, seen, bad], bad.join('\n')).toEqual([
      true,
      ['나무 Enter 고름', '메뉴 항목 누름', '패널 탭 →', '단면 축 x → y', '측정 종류 points → entities', '분해 방식 step → all', '분해 방향 free → x'],
      ['props', 'layers', 'pmi', 'info', 'tree'],
      [],
    ]);
  }, 60_000);

  it('(나)(마)(바) 값만: 고르는 칸마다 change·input 뒤 대화 상자·탭·카메라·초점 그대로 — 곡면 품질은 칸 설명의 예고대로 다시 삼각화(보기·탭·초점 그대로), 보이기·밀도·단면·분해·거르기는 같은 자리', async () => {
    await ready();
    const bad: string[] = [];
    const did: string[] = [];
    /** 칸에 초점 → 값 → 사건 → 기다림, 상태·초점 견줌(allow = 그 칸이 바꾸는 같은 자리) */
    const change = async (what: string, el: HTMLInputElement | HTMLSelectElement | null, value: string | null, type: 'change' | 'input' | 'click', allow: (keyof Snap)[], wait?: () => boolean): Promise<void> => {
      if (!el) return void bad.push(`${what}: 칸 없음`);
      const cam0 = await camStill();
      el.focus();
      const label = el.getAttribute('aria-label');
      const a = snap();
      if (type === 'click') el.click();
      else {
        if (value !== null) el.value = value;
        el.dispatchEvent(new Event(type, { bubbles: true }));
      }
      if (wait) await until(`${what}: 끝나지 않음`, wait);
      await settle();
      const d = diff(a, snap(), allow);
      const on = document.activeElement as HTMLElement | null;
      if (!on || on.localName !== el.localName || on.getAttribute('aria-label') !== label) d.push(`초점 ${nameOf(on)}`);
      if (camNow() !== cam0) d.push('카메라 자리');
      if (d.length) bad.push(`${what}: ${d.join(', ')}`);
      else did.push(what);
    };
    const sel = (label: string): HTMLSelectElement | null => document.querySelector<HTMLSelectElement>(`dialog select[aria-label="${label}"]`);
    // 표시 설정(모달): 길이 단위·소수 자리 = 같은 자리 표시, 곡면 품질 = 예고(칸 설명) 있는 다시 삼각화
    app.showDisplaySettings();
    await settle();
    const q = sel('곡면 품질');
    const note = q?.getAttribute('aria-describedby') ? document.getElementById(q.getAttribute('aria-describedby')!)?.textContent ?? '' : '';
    if (!note.includes(QUALITY_NOTICE)) bad.push(`곡면 품질 칸 설명에 예고 없음: ${note}`);
    const unit0 = sel('길이 단위')?.value ?? 'file';
    const dec0 = sel('소수 자리')?.value ?? '2';
    await change('길이 단위', sel('길이 단위'), 'mm', 'change', []);
    await change('소수 자리', sel('소수 자리'), '4', 'change', []);
    const doc0 = app.doc;
    await change('곡면 품질', sel('곡면 품질'), 'fine', 'change', ['문서'], () => !app.loading && inner.source?.quality === 'fine');
    if (app.doc === doc0) bad.push('곡면 품질: 다시 삼각화하지 않음(예고와 다름)');
    await change('길이 단위 되돌림', sel('길이 단위'), unit0, 'change', []);
    await change('소수 자리 되돌림', sel('소수 자리'), dec0, 'change', []);
    await change('곡면 품질 되돌림', sel('곡면 품질'), 'normal', 'change', ['문서'], () => !app.loading && inner.source?.quality === 'normal');
    closeDialog();
    await settle();
    // 그림 저장: 크기·바탕·덧그림 = 고른 값만(「저장」이 실행)
    app.showImageDialog();
    await until('그림 저장 상자', () => !!document.querySelector('dialog select'));
    await settle();
    for (const [label, v] of [
      ['크기', '2'],
      ['바탕', 'transparent'],
      ['덧그림', 'off'],
    ] as const)
      await change(`그림 저장 ${label}`, sel(label), v, 'change', []);
    closeDialog();
    await settle();
    // 속성 탭: 재질 고르기·밀도 칸 = 같은 탭 질량 값(다시 그린 뒤 초점이 같은 칸으로)
    inner.panel.setTab('props');
    await settle();
    const mat = (): HTMLSelectElement | null => root.querySelector<HTMLSelectElement>('.panel select[aria-label="재질(밀도가 없는 부품)"]');
    await change('재질 고르기', mat(), mat()?.options[2]?.value ?? null, 'change', []);
    await change('밀도 직접 입력', root.querySelector<HTMLInputElement>('.panel input[aria-label="밀도 직접 입력(g/cm³)"]'), '2.5', 'change', []);
    await change('재질 되돌림', mat(), '', 'change', []);
    // 보이기 상자(제품 탭 아래 부품별 보이기 표·레이어·PMI) = 그 그림, 누름(Space와 같음) 둘로 되돌림
    for (const [tab, what, at] of [
      ['tree', '부품별 보이기', '.panel .vgrid[aria-label="부품별 보이기"] input[type=checkbox]'],
      ['layers', '레이어 보이기', '.panel input[type=checkbox]'],
      ['pmi', 'PMI 보이기', '.panel input[type=checkbox]'],
    ] as const) {
      inner.panel.setTab(tab);
      await settle();
      const cb = (): HTMLInputElement | null => [...root.querySelectorAll<HTMLInputElement>(at)].find((x) => !x.closest('[hidden]')) ?? null;
      await change(`${what} 끔`, cb(), null, 'click', []);
      await change(`${what} 켬`, cb(), null, 'click', []);
    }
    // 단면 밀대·숫자 칸, 분해 밀대 = 그 그림
    inner.panel.setTab('tree');
    app.setSectionAxis('z');
    await until('단면 막대', () => !!root.querySelector<HTMLElement>('.section-bar') && !root.querySelector<HTMLElement>('.section-bar')!.hidden);
    await settle();
    await change('단면 위치 밀대', root.querySelector<HTMLInputElement>('.section-slider'), '700', 'input', ['단면']);
    await change('단면 위치 숫자 칸', root.querySelector<HTMLInputElement>('.section-num'), '0', 'change', ['단면']);
    app.setSectionAxis(null);
    app.toggleExplode(true);
    await until('분해 막대', () => !!root.querySelector('.explode-modes'));
    await settle();
    await change('분해 정도 밀대', root.querySelector<HTMLInputElement>('.explode-slider'), '30', 'input', ['분해']);
    app.toggleExplode(false);
    await settle();
    // 나무 거르기: 친 글로 거른 목록만(칸 초점 그대로)
    await change('나무 거르기', root.querySelector<HTMLInputElement>('.tree-filter'), '블록', 'input', [], () => app.doc?.treeFilter === '블록');
    await change('나무 거르기 지움', root.querySelector<HTMLInputElement>('.tree-filter'), '', 'input', [], () => app.doc?.treeFilter === '');
    expect([did.length, bad], `${did.join(' · ')}\n${bad.join('\n')}`).toEqual([23, []]);
  }, 60_000);
});
