// @vitest-environment jsdom
/**
 * 334차(WCAG 1.3.5 입력 목적 식별 — AA, NC 323차와 같은 주제 — 재발 막기): 손 떨림·한 손·운동 장애 사용자는 휴대폰에서 숫자 칸에 글자 자판이 뜨거나,
 * 브라우저 자동 완성 목록이 칸을 덮거나, 이름·찾기 칸이 저절로 대문자·자동 고침으로 바뀌면 다시 고치느라 힘이 든다 — 칸마다 type·inputmode·autocomplete·
 * spellcheck·autocapitalize·autocorrect·enterkeyhint가 그 칸이 받는 값에 맞는지.
 * - 소스 글: 칸을 만드는 자리 12(SITES — 자판 있는 칸 4: search 1·number 2·text 1, 자판 없는 칸 8: file 2·range 2·checkbox 4), textarea·contenteditable을 만드는 자리 0,
 *   src의 autocomplete 값은 off뿐(사용자 정보 토큰 0).
 * - 실제 앱(StepApp — jsdom, 실제 코어·가짜 WebGL2, 해석은 가짜 Worker가 같은 해석 함수로 — help333 꼴): 예제를 열고 패널 탭 다섯·표시 설정·그림 저장 대화 상자·
 *   단면·분해·측정 막대에서 앱의 input·textarea·contenteditable을 모두 모아, 자판 있는 칸은 칸 표(FIELDS — README 개발 334차 표)대로인지와 받는 값 갈래 판정
 *   ((나) 사용자 정보 칸 0 — 1.3.5 지킴, (다) 음수 칸은 decimal·numeric 아님·0 이상 소수 칸은 decimal, (라) 글자를 받는 칸은 자동 대문자·자동 고침·맞춤법 끔,
 *   (마) id·name이 있는 칸(브라우저가 그 열쇠로 앞선 값을 남겨 목록을 띄움)은 autocomplete off)을, 자판 없는 칸은 type이 file·range·checkbox인지를 본다
 *   (어긴 것 목록 전체를 메시지로). 334차 고침: 단면 위치 숫자 칸(id section-pos — 241차 고정)에 autocomplete off — 고치기 전 이 시험이 (마)로 실패.
 * - 판단 거리(표에만): enterkeyhint(거르기는 search라 Enter가 이미 「검색」, 단면 위치·밀도는 change로 걸림), 밀도 칸 autocomplete(id·name 없음 — 목록 열쇠 없음).
 * 셈 밖: 코어(.viewer-host — 칸 0), site-kit(언어 메뉴), 개발 하네스.
 * ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저. 13번: 기다림은 마감 안 DOM 조용함뿐. 18·19번: 파일 끝에 전역·가짜를 되돌리고
 * 앱 시계는 setupFiles(tests/file-end-timers.ts)가 비운다. 12·17번: src 전체(.ts)를 소스 글로 읽는다.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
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
import { fastApp } from './idle';

const ROOT = join(__dirname, '../..');
const read = (f: string): string => readFileSync(join(ROOT, f), 'utf8');
/** dir 아래 .ts 전부(저장소 기준 경로, 이름 차례) */
function tsFiles(dir: string): string[] {
  return readdirSync(join(ROOT, dir))
    .sort()
    .flatMap((f) => (statSync(join(ROOT, dir, f)).isDirectory() ? tsFiles(`${dir}/${f}`) : f.endsWith('.ts') ? [`${dir}/${f}`] : []));
}

// ───────────────────────── 칸 표(README 개발 334차) ─────────────────────────

/** 칸을 만드는 자리(파일 → type 차례). 새 칸을 만들면 여기와 아래 FIELDS(자판 있는 칸)·KEYLESS(자판 없는 칸)에 받는 값·속성을 적어야 통과 */
const SITES: Record<string, string[]> = {
  // 파일 주소로 열기(openurl): 「주소로 열기」 상자의 주소 칸(url)
  'src/app/app.ts': ['file', 'range', 'url'],
  // 575차: 이은 단면의 꺾는 자리(음수를 받아 inputmode 없음 · autocomplete off — 단면 위치 칸과 같음). 단면을 이어야 나와 아래 FIELDS(그린 칸)에는 없다 — 그린 모습은 cutlist574가 본다
  'src/app/cutlist.ts': ['number'],
  // 588차: 판금 전개도의 세 갈래 숫자 칸(K 값 · 펼친 길이 · 공제값 — 한 자리에서 만든다, 음수 공제값도 받아 inputmode 없음 · autocomplete off). 대화 상자를 열어야 나와 아래 FIELDS에는 없다 — flat588이 본다
  'src/app/flatview.ts': ['number'],
  // 590차: 부품 도면 한 벌의 부품 상자와 찾기 칸(거르기 칸과 같은 속성). 대화 상자를 열어야 나와 아래 FIELDS에는 없다 — drawset590이 본다
  'src/app/drawset.ts': ['checkbox', 'search'],
  // 591차: 끼움 표의 한계 칸(음수도 받아 inputmode를 두지 않는다)과 벗어난 것만 보는 상자. 끼움을 찾아야 나와 아래 FIELDS에는 없다 — fitsview591이 본다
  // 593차: 끼움 표와 체결 부품 표가 나눠 쓰는 한계 칸(findgroup.ts), 살펴볼 것만 보기
  'src/app/fastview.ts': ['checkbox'],
  // 609차: 조일 공구의 켜고 끄는 상자 하나(wrenchview609가 본다). 치수의 칸은 findgroup.ts의 것
  'src/app/wrenchview.ts': ['checkbox'],
  // 618차: 볼트 종류 줄이기 — 살 수 있는 길이들의 글 칸과 「바꾸지 않음」 상자(boltlenview618이 본다)
  'src/app/boltlenview.ts': ['checkbox', 'text', 'checkbox'],
  // 620차: 이어 움직이기 — 이음과 가만히 있는 부품의 상자(linkview620이 본다). 위의 둘째 상자는 공구까지 함께 보기
  'src/app/linkview.ts': ['checkbox'],
  // 619차: 손이 끼일 데 — 볼 몸의 이름 칸과 「밖에서 들어올 수 있는 데만 보기」 상자(pinchview619가 본다)
  'src/app/pinchview.ts': ['text', 'checkbox'],
  // 611차: 용접 토치의 상자(두 자리가 한 함수)
  'src/app/torchview.ts': ['checkbox'],
  // 614차: 상자에 담기의 켜고 끄는 상자(줄마다 둘 — packview614가 본다)
  'src/app/packview.ts': ['checkbox'],
  // 615차: 칠할 넓이의 켜고 끄는 상자(coatview615가 본다)
  'src/app/coatview.ts': ['checkbox'],
  // 616차: 빼는 차례를 조립 차례로 뒤집어 보는 상자(pullview616이 본다)
  'src/app/pullview.ts': ['checkbox'],
  // 617차: 읽은 요약을 남길지의 상자(madeview617이 본다)
  'src/app/madeview.ts': ['checkbox'],
  // 626차: 호스와 케이블의 줄 이름(글 — 받지 않는 글이 없다). 수의 칸은 findgroup.ts의 것(hoseview626이 본다)
  'src/app/hoseview.ts': ['text'],
  // 629차: O링 자리의 상자 둘을 만드는 자리 하나와 공차(글 — ±0.05 · H7). 찾아야 나온다: oringview629가 본다
  'src/app/oringpane.ts': ['checkbox', 'text'],
  // 628차: 여러 가닥의 배선 — 끝의 이름, 가닥의 표, 더할 가닥의 칸(wiresview628이 본다)
  'src/app/wiresview.ts': ['text', 'textarea', 'text'],
  // 610차: 들어 올릴 때의 켜고 끄는 상자 하나(liftview610이 본다). 수의 칸은 findgroup.ts의 것
  'src/app/liftview.ts': ['checkbox'],
  'src/app/findgroup.ts': ['number'],
  // 602차: 벤딩 표의 켜고 끄는 상자 셋을 만드는 자리 하나(bendview602가 본다). 늘어남 · 스프링백 · 척이 무는 길이는 findgroup.ts의 칸이다
  'src/app/bendview.ts': ['checkbox'],
  // 603차: 용접 표의 켜고 끄는 상자를 만드는 자리 하나(weldview603이 본다). 길이 칸은 findgroup.ts의 것
  'src/app/weldview.ts': ['checkbox'],
  // 604차: 깎기 표의 「3D에 깎는 방향의 색과 화살 보이기」(millview604가 본다)
  // 605차: 앞 판에서 달라진 것만 보기도(1 → 2)
  'src/app/millview.ts': ['checkbox', 'checkbox'],
  'src/app/fitsview.ts': ['checkbox'],
  // 592차: 가공 견적의 부품 상자와 값 칸(0 이상 — inputmode decimal · autocomplete off). 대화 상자를 열어야 나와 아래 FIELDS에는 없다 — quoteview592가 본다
  'src/app/quoteview.ts': ['checkbox', 'number'],
  // 606차: 원판에 앉히기의 값 칸 하나(모두 0 이상 — inputmode decimal)와 배치에서 옮기는 거리, 켜고 끄는 상자 셋. 대화 상자를 열어야 나온다 — nestview606이 본다
  'src/app/nestview.ts': ['number', 'checkbox', 'checkbox', 'checkbox', 'number'],
  // 607차: 접는 차례의 값 칸 하나(모두 0보다 큼 — inputmode decimal). 대화 상자를 열어야 나온다 — foldview607이 본다
  'src/app/foldview.ts': ['number'],
  // 608차: 드릴 프로그램의 수 칸 하나(높이 · 공구 · 나사 깊이가 나눠 씀 — inputmode decimal)와 확인 칸 둘. 대화 상자를 열어야 나온다 — drillview608이 본다
  'src/app/drillview.ts': ['number', 'checkbox', 'checkbox'],
  // 587차: 조립 차례의 단계마다 할 일(글 — 받지 않는 글이 없다, autocomplete off). 목록을 열어야 나와 아래 FIELDS에는 없다 — order587이 본다
  'src/app/stepview.ts': ['text'],
  // 625차: 정보를 지운 STEP의 새 조립 이름(글 — 받지 않는 글이 없다, autocomplete off). 대화 상자를 열어야 나온다 — scrubview625가 본다
  // 626차: 밖에서 보이지 않는 부품을 뺄지의 상자
  'src/app/scrubview.ts': ['text', 'checkbox'],
  'src/app/explodebar.ts': ['text'],
  'src/app/explodetool.ts': ['file'],
  // 512차: 「전체 값 보기」가 여는 읽기 전용 글 칸(자판 없음 — KEYLESS)
  'src/app/fulltext.ts': ['textarea'],
  // 560차: 「3D에 구멍 번호 표시」 상자(자판 없음 — KEYLESS)
  'src/app/compareview.ts': ['checkbox'],
  'src/app/infoview.ts': ['file'],
  'src/app/holesview.ts': ['checkbox'],
  'src/app/panel.ts': ['search'],
  'src/app/panelview.ts': ['checkbox'],
  'src/app/pmiview.ts': ['checkbox', 'checkbox'],
  'src/app/propsview.ts': ['number'],
  'src/app/sectionbar.ts': ['range', 'number'],
  // 597차: 움직여 보기의 막대와 지금 값, 함께 움직일 부품
  'src/app/moveview.ts': ['range', 'number', 'checkbox'],
  // 598차: 검사표의 글 칸(공차 · 잰 값 · 이름), 일반 공차의 표, 3D에 번호 보이기
  'src/app/inspectview.ts': ['text', 'textarea', 'checkbox'],
  // 599차: 공차 쌓기의 글 칸(공차 · 잰 값 · 요구하는 틈), 제곱합 · 곧게 잰 거리 상자. 600차: 3D에 화살표 보이기, 기억할 사슬의 이름
  // 613차: 제 공구의 이름
  'src/app/wrenchtries.ts': ['text'],
  'src/app/stackview.ts': ['text', 'checkbox', 'text', 'checkbox', 'text'],
  'src/app/treeview.ts': ['checkbox'],
};

/** 표 칸 차례: type 다음 이 속성들, 끝은 브라우저 앞선 값 목록 열쇠(id·name — 있으면 'id'·'name', 없으면 '-') */
const ATTRS = ['inputmode', 'autocomplete', 'spellcheck', 'autocapitalize', 'autocorrect', 'enterkeyhint'] as const;
/** 자판 있는 칸: 받는 값(minus — 음수, letters — 글자·기호)과 지금 꼴 */
const FIELDS: Record<string, { value: string; minus?: boolean; letters?: boolean; row: (string | null)[] }> = {
  '모델 트리 거르기': { value: '찾기 글 — 부품·자리 이름·제품 번호(글자·수·기호, M6x20·g1)', minus: true, letters: true, row: ['search', null, 'off', 'false', 'off', 'off', null, '-'] },
  '단면 위치(숫자)': { value: '축 좌표 — 음수·소수(123차, 표시 단위)', minus: true, row: ['number', null, 'off', null, null, null, null, 'id'] },
  // 478차: id explode-num-N(이름이 칸 자신 · 단위 글을 aria-labelledby로 가리킴 — unitname478) — 앞선 값 목록 열쇠가 생겼지만 autocomplete off((마) 그대로)
  '분해 거리': { value: '거리 — 음수(반대쪽)·소수·단위 글(10 mm)·쌍반점 성분', minus: true, letters: true, row: ['text', 'text', 'off', 'false', 'off', 'off', 'done', 'id'] },
  '밀도 직접 입력(g/cm³)': { value: '0보다 큰 소수(g/cm³)', row: ['number', 'decimal', null, null, null, null, null, '-'] },
  // 파일 주소로 열기(openurl): 주소 자판(type url — 사양), 사용자 자신의 정보가 아니라 autocomplete off(1.3.5 토큰 없음), 글자 칸 꼴(자동 대문자·고침·맞춤법 끔)
  '파일 주소': { value: '파일 주소 — https 주소·GitHub 파일 쪽 주소·같은 사이트 상대 경로(글자·기호)', letters: true, row: ['url', 'url', 'off', 'false', 'off', 'off', 'go', '-'] },
};
/** 받는 값이 주소지만 사용자 자신의 정보가 아닌 칸(type url — 판정 (나)의 사용자 정보 칸에서 뺌): 파일 주소로 열기의 공개 파일 주소 */
const NOT_PERSONAL_URL = new Set(['파일 주소']);
/** 자판 없는 칸 type(셈만 — 숨은 파일 고르기·밀대·보이기 상자·읽기 전용 글 칸 512차) */
const KEYLESS = ['checkbox', 'file', 'range', 'textarea'];
/** 사용자 자신에 관한 정보의 autocomplete 토큰(HTML 자동 완성 — 1.3.5가 가리키는 목록) */
const PERSONAL =
  /^(?:name|honorific-prefix|given-name|additional-name|family-name|honorific-suffix|nickname|username|new-password|current-password|one-time-code|organization-title|organization|street-address|address-line[1-3]|address-level[1-4]|country|country-name|postal-code|cc-[a-z-]+|transaction-[a-z]+|language|bday(?:-[a-z]+)?|sex|url|photo|tel(?:-[a-z-]+)?|email|impp)$/;

/** 어긴 것 목록을 한 번에(비어야 통과) */
const none = (bad: string[]): void => expect(bad, `어긴 것 ${bad.length}:\n${bad.join('\n')}`).toEqual([]);

describe('334차 칸을 만드는 자리(소스 글)', () => {
  it('칸을 만드는 자리 73(자판 있는 칸 28 — search 2·number 11·text 14·url 1, 자판 없는 칸으로 세는 45 — file 3·range 3·checkbox 36·textarea 3), contenteditable을 만드는 자리 0, autocomplete 값은 off뿐', () => {
    const sites: Record<string, string[]> = {};
    const editable: string[] = [];
    const auto = new Set<string>();
    for (const f of tsFiles('src')) {
      const t = read(f);
      for (const m of t.matchAll(/(?:\bh\(|createElement\()\s*'(input|textarea)'/g))
        (sites[f] ??= []).push(m[1] === 'textarea' ? 'textarea' : (/type:\s*'(\w+)'/.exec(t.slice(m.index, m.index + 400))?.[1] ?? '(type 없음)'));
      for (const m of t.matchAll(/setAttribute\(\s*'contenteditable'|\.contentEditable\s*=|'contenteditable'\s*:|\bcontenteditable\s*:/gi)) editable.push(`${f}:${t.slice(0, m.index).split('\n').length}`);
      for (const m of t.matchAll(/\bautocomplete:\s*'([^']*)'/g)) auto.add(m[1]!);
    }
    const all = Object.values(sites).flat();
    const keyed = all.filter((t) => !KEYLESS.includes(t));
    expect([sites, all.length, keyed.length, editable, [...auto]]).toEqual([SITES, 73, 28, [], ['off']]);
    // 표: 자판 있는 칸 여섯 가운데 이 앱에 그리는 다섯이 FIELDS 다섯(파일 주소로 열기 +1, 575차 꺾는 자리 칸은 위 까닭으로 뺌), 사용자 정보 칸 0 — inputmode 값 url은 PERSONAL 토큰 꼴이라 autocomplete 칸만 본다
    expect([Object.keys(FIELDS).length, Object.values(FIELDS).filter((f) => f.row[2] && PERSONAL.test(f.row[2])).length]).toEqual([5, 0]);
  });
});

// ───────────────────────── 실제 앱 ─────────────────────────

/** 해석 워커 대신(같은 해석 함수 — help333 꼴) */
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
let fast: ReturnType<typeof fastApp>;
/** 앱이 할 일이 없을 때까지(idle.ts) */
const settle = (): Promise<void> => fast.settle();
/** 넓은 화면 마우스(앱이 듣는 질의 — 모두 아님) */
function fakeMatchMedia(media: string): unknown {
  return { media, matches: false, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {} };
}

/** 자판이 뜨는 칸인지(textarea·contenteditable·글 꼴 input) */
const keyboard = (el: HTMLElement): boolean => !(el instanceof HTMLInputElement) || !['checkbox', 'radio', 'file', 'range', 'color', 'button', 'submit', 'reset', 'image', 'hidden'].includes(el.type);
/** 칸 표 이름 */
function nameOf(el: HTMLElement): string {
  if (el.matches('input.tree-filter')) return '모델 트리 거르기';
  if (el.matches('input.section-num')) return '단면 위치(숫자)';
  if (el.matches('input.explode-num')) return '분해 거리';
  // 파일 주소로 열기(openurl): 감싼 이름표(label.dlg-row > .dlg-label)로 이름을 받는 대화 칸도
  if (el.matches('input.dlg-input')) return el.getAttribute('aria-label') ?? el.closest('label.dlg-row')?.querySelector(':scope > .dlg-label')?.textContent ?? '(이름 없는 대화 칸)';
  return `${el.tagName.toLowerCase()}${el instanceof HTMLInputElement ? `[${el.type}]` : ''}.${el.className || '-'}`;
}
/** 칸 꼴 한 줄(FIELDS row 차례) */
function rowOf(el: HTMLElement): (string | null)[] {
  const type = el instanceof HTMLInputElement ? el.type : el.tagName.toLowerCase();
  return [type, ...ATTRS.map((a) => el.getAttribute(a)), el.id ? 'id' : el.getAttribute('name') ? 'name' : '-'];
}
/** 받는 값 갈래 판정(어긴 것 글) */
function judge(name: string, el: HTMLElement): string[] {
  const f = FIELDS[name];
  if (!f) return [`${name}: 칸 표에 없는 자판 칸 — 받는 값과 속성을 FIELDS·README 표에`];
  const out: string[] = [];
  const at = (a: string): string | null => el.getAttribute(a);
  const type = el instanceof HTMLInputElement ? el.type : el.tagName.toLowerCase();
  // (나) 1.3.5: 사용자 자신에 관한 정보 칸은 없다 — 생기면 알맞은 토큰을 표에(지금은 그 칸이 없어 지킴)
  const tokens = (at('autocomplete') ?? '').split(/\s+/).filter(Boolean);
  if (tokens.some((t) => PERSONAL.test(t)) || ['email', 'tel', 'password', 'url'].filter((t) => !(t === 'url' && NOT_PERSONAL_URL.has(name))).includes(type)) out.push(`${name}: 사용자 정보 칸(${type} · ${tokens.join(' ')}) — 표에 없다`);
  // (다) 숫자 자판: iOS 소수·숫자 자판에는 「−」·글자·쌍반점이 없다
  const mode = at('inputmode');
  if (f.minus && (mode === 'decimal' || mode === 'numeric')) out.push(`${name}: 음수를 받는데 inputmode ${mode}`);
  if (type === 'number' && !f.minus && mode !== 'decimal') out.push(`${name}: 0보다 큰 소수 칸인데 inputmode ${mode}(decimal이어야 — 손가락 기기 소수 자판)`);
  if (type === 'number' && f.letters) out.push(`${name}: 글자(단위·이름)를 받는데 type number`);
  // (라) 글자를 받는 칸: 자동 대문자·자동 고침(Safari — spellcheck는 밑줄만)·맞춤법 끔
  if (f.letters) {
    if (at('autocapitalize') !== 'off') out.push(`${name}: 자동 대문자가 켜짐(「g1」 → 「G1」)`);
    if (at('autocorrect') !== 'off') out.push(`${name}: 자동 고침이 켜짐(이름·번호·단위가 다른 낱말로)`);
    if (at('spellcheck') !== 'false') out.push(`${name}: 맞춤법 검사가 켜짐`);
  }
  // (마) id·name이 있으면 브라우저가 그 열쇠로 친 값을 남겨 다음 초점에 앞선 값 목록이 칸 밑(3D 보기·패널)을 덮는다
  const key = el.id || at('name');
  if (key && at('autocomplete') !== 'off') out.push(`${name}: 목록 열쇠(${el.id ? `id ${el.id}` : `name ${key}`})가 있는데 autocomplete="off"가 없음 — 앞선 값 목록이 칸 밑을 덮을 수 있음`);
  return out;
}

describe('334차 실제 앱: 화면마다 앱의 칸을 모두 모아 받는 값에 맞는 자판·자동 완성·자동 고침 속성인지', () => {
  let root: HTMLElement;
  let app: StepApp;
  const saved = { worker: g.Worker, getContext: HTMLCanvasElement.prototype.getContext, rect: Element.prototype.getBoundingClientRect, ro: g.ResizeObserver, mm: g.matchMedia };
  const inner = (): { panel: { setTab(t: PanelTab): void } } => app as unknown as { panel: { setTab(t: PanelTab): void } };

  beforeAll(async () => {
    fast = fastApp();
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(help333과 같은 목록)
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
    fast.restore();
  });

  it('패널 탭 다섯·표시 설정·그림 저장·단면·분해·측정 화면의 칸이 칸 표대로, 받는 값 갈래 판정에 어긴 것 0', async () => {
    const bad: string[] = [];
    /** 자판 있는 칸 이름 → 꼴 한 줄 */
    const table = new Map<string, (string | null)[]>();
    /** 자판 없는 칸 type */
    const keyless = new Set<string>();
    /** 화면마다 모은 칸 수 */
    const counts: Record<string, number> = {};
    let core = 0;
    const look = (screen: string): void => {
      const els = [...document.querySelectorAll<HTMLElement>('input, textarea, [contenteditable]:not([contenteditable="false"])')];
      counts[screen] = els.length;
      for (const el of els) {
        if (el.closest('.viewer-host')) {
          core++;
          continue;
        }
        if (!keyboard(el)) {
          const t = (el as HTMLInputElement).type;
          if (!KEYLESS.includes(t)) bad.push(`${screen}: 자판 없는 칸 표에 없는 type ${t}(${nameOf(el)})`);
          keyless.add(t);
          continue;
        }
        const name = nameOf(el);
        const row = rowOf(el);
        const prev = table.get(name);
        if (prev && JSON.stringify(prev) !== JSON.stringify(row)) bad.push(`${screen} ${name}: 화면마다 꼴이 다름 ${JSON.stringify(prev)} → ${JSON.stringify(row)}`);
        if (!prev) bad.push(...judge(name, el).map((s) => `${screen} ${s}`));
        table.set(name, row);
      }
    };

    // 패널 탭 다섯(모델 트리 거르기·부품별 보이기·속성 밀도·PMI·레이어·정보)
    for (const tab of ['tree', 'props', 'pmi', 'layers', 'info'] as PanelTab[]) {
      inner().panel.setTab(tab);
      await settle();
      look(`패널 ${tab}`);
    }
    inner().panel.setTab('tree');
    await settle();

    // 대화 상자(표시 설정·그림 저장 — 고르기 칸뿐, 글 칸 0)
    app.showDisplaySettings();
    await settle();
    look('표시 설정');
    closeDialog();
    app.showImageDialog();
    await settle();
    look('그림 저장');
    closeDialog();
    await settle();
    // 파일 주소로 열기(openurl): 시작 화면 「주소로 열기」 상자(주소 칸 하나)
    app.showOpenAddress();
    await settle();
    look('주소로 열기');
    closeDialog();
    await settle();

    // 단면(밀대·위치 숫자 칸)
    app.setSectionAxis('z');
    await settle();
    look('단면');
    app.setSectionAxis(null);
    await settle();

    // 분해(정도 밀대·거리 칸)
    app.toggleExplode(true);
    await settle();
    look('분해');
    app.toggleExplode(false);
    await settle();

    // 측정(종류 라디오·누름 단추뿐 — 글 칸 0)
    app.toggleMeasure(true);
    await settle();
    look('측정');
    app.toggleMeasure(false);
    await settle();

    const want = Object.fromEntries(Object.entries(FIELDS).map(([n, f]) => [n, f.row]));
    const missing = Object.keys(FIELDS).filter((n) => !table.has(n));
    if (missing.length) bad.push(`화면에서 만나지 못한 칸: ${missing.join('·')}`);
    expect({ table: Object.fromEntries(table), keyless: [...keyless].sort(), core, bad }, `화면마다 칸 수 ${JSON.stringify(counts)}`).toEqual({
      table: want,
      keyless: ['checkbox', 'file', 'range'],
      core: 0,
      bad: [],
    });
    none(bad);
  }, 30_000);
});
