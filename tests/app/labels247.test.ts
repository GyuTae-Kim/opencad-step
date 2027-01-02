// @vitest-environment jsdom
/**
 * 247차(WCAG 3.3.2 Labels or Instructions — 재발 막기): 사용자가 값을 넣는 칸(input·select·textarea·contenteditable·밀대·라디오 묶음·확인 칸)마다
 * 보이는 이름표나 안내가 있어야 한다(리드가 적어 둔 기준). (가) 칸 곁에 보이는 이름표(label·칸 앞 글·묶음 제목) 또는 늘 보이는 단위·값 글이면 통과 —
 * 자리 글(placeholder)만이면 실패(치면 사라짐), aria-label만 있고 화면에 글이 없으면 실패(돋보기 아이콘 찾기 칸은 근거와 함께 통과).
 * (나) 받는 꼴(범위·단위·형식)이 정해진 칸은 넣기 전에 알 수 있어야 함(보이는 글·title·aria-describedby — 242차 오류 글은 넣은 뒤라 근거 아님).
 * (다) 꼭 넣어야 하는 칸은 그것이 보임 — 이 앱에는 없다(required·aria-required 0).
 * - 감사 표(ROWS — README 개발 절 247차 문단·.runtime/r247 표): 리드 grep 꼴(`h('input'|'select'|'textarea'`·`createElement('input'…)`·`contenteditable`)의 src 줄 16
 *   (칸 13 + 화면에 보이지 않는 코드용 선택자 3)과 같다 — 새 줄이면 칸 갈래·근거·판정을 표에 적어야 통과, 없어진 줄도 실패. 줄마다 근거 원문.
 *   242차 inputerror242의 칸 표 13·241차 labelname241의 옆 이름표(BESIDE)·이름표 없음(BARE) 갈래와 같은지 그 시험 글도 읽어 견준다. placeholder 5줄, radiogroup 4자리.
 * - 실제 칸(jsdom — 앱 틀·패널 네 탭·분해 막대·단면 막대·그림 저장 본문): 그린 칸마다 표 줄 하나에 들고, 근거 글 칸이 보이는 글을 품으며,
 *   styles.css의 display:none 규칙(모든 미디어)이 그 글을 숨기면 그것은 표가 적은 휴대폰 규칙뿐이고 늘 보이는 근거가 하나 남는다. (나) 받는 꼴 안내, (다) required 0.
 * - 247차 결과: 실패 0(고친 것 0 — src 그대로). 근거가 약한 것(보고): 단면 밀대는 제 이름표가 없고 같은 값을 나르는 숫자 칸의 이름표·단위(곁 값 글)로 통과.
 * src·styles.css·두 시험 글을 소스 글로 읽는다(ci-guard 12번 — 칸·근거 줄을 바꾸면 이 시험도).
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { GroupInfo, SectionState, Viewer3d } from 'opencad-viewer3d';
import { stepToScene, type StepMeta } from '../../src/scene';
import { createDoc, type PanelTab, type StepDoc } from '../../src/app/doc';
import type { ParseResult } from '../../src/app/protocol';
import { Panel, type PanelHost } from '../../src/app/panel';
import * as TV from '../../src/app/treeview';
import * as PV from '../../src/app/panelview';
import * as PHYS from '../../src/app/propsview';
import { infoView } from '../../src/app/infoview';
import { pmiView } from '../../src/app/pmiview';
import { Fmt } from '../../src/app/display';
import { h, icon } from '../../src/app/dom';
import { SectionBar } from '../../src/app/sectionbar';
import { ExplodeControls, type DistField } from '../../src/app/explodebar';
import { imageDialogBody } from '../../src/app/imagedlg';
import { StepApp } from '../../src/app/app';
import { cube, stepString, StepText } from '../stepText';

const ROOT = join(__dirname, '../..');
const read = (p: string): string => readFileSync(join(ROOT, p), 'utf8');
const noop = (): void => {};

/** src 아래 파일 전부(`git grep -- src`와 같은 판 — .ts·.css, 저장소 기준 경로, 이름 차례) */
function files(dir: string): string[] {
  return readdirSync(join(ROOT, dir))
    .sort()
    .flatMap((f) => (statSync(join(ROOT, dir, f)).isDirectory() ? files(`${dir}/${f}`) : [`${dir}/${f}`]));
}
const SRC: [file: string, text: string][] = files('src').map((f) => [f, read(f)]);
const textOf = (file: string): string => SRC.find(([f]) => f === file)?.[1] ?? '';
/** 리드 grep 꼴(`git grep -n -E "h\('(input|select|textarea)'|createElement\('(input|select|textarea)'\)|contenteditable" -- src`) — 줄마다 */
const LEAD = /h\('(?:input|select|textarea)'|createElement\('(?:input|select|textarea)'\)|contenteditable/;
const leadLines = (src: [string, string][]): [file: string, line: string][] =>
  src.flatMap(([f, t]) => t.split('\n').filter((l) => LEAD.test(l)).map((l): [string, string] => [f, l]));

const APP = 'src/app/app.ts';
const CMP = 'src/app/compareview.ts';
const INFO = 'src/app/infoview.ts';
const DIALOG = 'src/app/dialog.ts';
const DOM = 'src/app/dom.ts';
const EBAR = 'src/app/explodebar.ts';
const FTEXT = 'src/app/fulltext.ts';
const ETOOL = 'src/app/explodetool.ts';
const I18N = 'src/app/i18n.ts';
const PANEL = 'src/app/panel.ts';
const PVIEW = 'src/app/panelview.ts';
const PMI = 'src/app/pmiview.ts';
const HOLES = 'src/app/holesview.ts';
const PROPS = 'src/app/propsview.ts';
const SECT = 'src/app/sectionbar.ts';
const TREE = 'src/app/treeview.ts';

// ───────────────────────── 감사 표 ─────────────────────────

/** pass 통과 · none 셈 밖(칸 아님·숨은 칸·받는 꼴 없음·꼭 넣을 칸 아님) — 실패(fail)는 0 */
type Mark = 'pass' | 'fail' | 'none';
/** 근거 갈래: label 감싼 이름표 글 · beside 칸 앞·옆 글 · value 곁 값 글(같은 값 칸의 이름표·단위) · icon 돋보기 찾기 칸 · out 셈 밖 */
type Basis = 'label' | 'beside' | 'value' | 'icon' | 'out';
interface Row {
  id: string;
  /** 자리(파일:줄 — 247차 main) */
  at: string;
  file: string;
  /** 그 줄이 품는 원문(리드 grep 줄을 가려냄) */
  line: string;
  /** 칸 갈래 */
  kind: string;
  /** 보이는 이름표(무엇) */
  seen: string;
  /** 받는 꼴 안내(무엇) */
  form: string;
  ga: Mark;
  na: Mark;
  da: Mark;
  basis: Basis;
  /** 242차 inputerror242 칸 표 꼴(칸이 아닌 줄은 없음) */
  site242?: string;
  /** 그린 칸을 가리는 선택자(코드 줄은 없음) */
  sel?: string;
  /** 그리지 않는 칸(고를 때 만듦) */
  undrawn?: true;
  /** 근거 글 칸(그린 칸에서) */
  find?: (el: Element) => (Element | null | undefined)[];
  /** 근거 글을 숨겨도 되는 휴대폰 규칙 선택자(그때도 늘 보이는 근거가 남음) */
  phone?: string[];
  /** 근거 원문(글은 그대로 품는지, 정규식은 맞는지) */
  proof: [file: string, p: string | RegExp][];
}
const ROWS: Row[] = [
  {
    id: 'F1',
    at: 'app.ts:358',
    file: APP,
    line: "this.fileInput = h('input', { type: 'file'",
    kind: '숨은 파일 칸 input[file](파일 열기)',
    seen: '— hidden·aria-hidden·tabindex −1(「열기」·「파일 열기」 단추가 엶)',
    form: 'accept(STEP 꼴 — 고르기 창)',
    ga: 'none',
    na: 'none',
    da: 'none',
    basis: 'out',
    site242: 'src/app/app.ts input[file]',
    sel: 'input[type=file]:not(.explode-file)',
    proof: [
      [APP, "hidden: true, 'aria-hidden': 'true', tabindex: '-1' });"],
      [APP, "iconButton('open', '열기'"],
    ],
  },
  {
    id: 'F2',
    at: 'app.ts:508',
    file: APP,
    line: "this.explodeSlider = h('input', { type: 'range', class: 'explode-slider'",
    kind: '밀대 input.explode-slider[range] 0~100(분해 정도)',
    seen: '칸 앞 글 「분해」(.explode-label) + 칸 뒤 값 글 「0%」(.explode-val) — 휴대폰은 「분해」를 숨기고 값 글(단위 %)이 남음',
    form: '밀대 끝 0~100(min·max), 값 글 %',
    ga: 'pass',
    na: 'pass',
    da: 'none',
    basis: 'beside',
    site242: 'src/app/app.ts input.explode-slider[range]',
    sel: 'input.explode-slider',
    find: (el) => [el.parentElement?.querySelector(':scope > .explode-label'), el.parentElement?.querySelector(':scope > .explode-val')],
    phone: ['.explode-label'],
    proof: [
      [APP, /h\('span', \{ class: 'explode-label' \}, '분해'\),\s*this\.explodeSlider,\s*this\.explodeValue,/],
      [APP, "this.explodeValue = h('span', { class: 'explode-val' }, '0%');"],
      [APP, "const pct = `${Math.round(t * 100)}%`;"],
    ],
  },
  {
    id: 'F3',
    at: 'dialog.ts:85',
    file: DIALOG,
    line: "const sel = h('select', { class: 'dlg-select'",
    kind: '고르기 select.dlg-select(selectRow — 표시 설정 셋·그림 저장 셋·속성 탭 재질)',
    seen: '감싼 label.dlg-row 안 span.dlg-label(이름 글 — aria-label과 같은 원문)',
    form: '목록 안 값만(받는 꼴 없음), 밑 안내는 aria-describedby(174차)',
    ga: 'pass',
    na: 'none',
    da: 'none',
    basis: 'label',
    site242: 'src/app/dialog.ts select.dlg-select[select]',
    sel: 'select.dlg-select',
    find: (el) => [el.closest('label.dlg-row')?.querySelector(':scope > .dlg-label')],
    proof: [[DIALOG, "return h('label', { class: 'dlg-row' }, h('span', { class: 'dlg-label' }, label), sel, hint ? h('span', { class: 'dlg-hint', id }, hint) : null);"]],
  },
  {
    id: 'F4',
    at: 'dom.ts:90',
    file: DOM,
    line: "to.matches('input, textarea, select, [contenteditable]')",
    kind: '(칸 아님) 알림을 닫을 때 초점 돌려줄 자리를 거르는 선택자',
    seen: '—',
    form: '—',
    ga: 'none',
    na: 'none',
    da: 'none',
    basis: 'out',
    proof: [],
  },
  {
    id: 'F5',
    at: 'explodebar.ts:256',
    file: EBAR,
    line: "this.distInput = h('input', {",
    kind: '글 칸 input.explode-num[text](분해 거리 — 끈 뒤·끌지 않고 연 빈 칸)',
    seen: '감싼 label.explode-distance 안 칸 앞 글 「옮긴 거리」·「옮길 거리」(.explode-distance-key) + 칸 뒤 단위 「mm」(.explode-unit)',
    form: 'title(「수를 쳐 넣고 Enter…」·「가로; 세로 두 수」·「ΔX; ΔY; ΔZ 세 수」) + 이름(「(가로; 세로)」·「(ΔX; ΔY; ΔZ)」) + 보이는 단위',
    ga: 'pass',
    na: 'pass',
    da: 'none',
    basis: 'label',
    site242: 'src/app/explodebar.ts input.explode-num[text]',
    sel: 'input.explode-num',
    find: (el) => {
      const l = el.closest('label.explode-distance');
      return [l?.querySelector(':scope > .explode-distance-key'), l?.querySelector(':scope > .explode-unit')];
    },
    proof: [
      [EBAR, "this.distSeg = h('label', { class: 'explode-distance', hidden: true }, this.distKey, this.distInput, this.distUnit, this.distError);"],
      [EBAR, "const DIST_LABELS = { drag: '옮긴 거리', fresh: '옮길 거리' } as const;"],
      [EBAR, 'if (this.distInput.title !== title) this.distInput.title = title;'],
    ],
  },
  {
    id: 'F6',
    at: 'explodetool.ts:522',
    file: ETOOL,
    line: "i = this.input = h('input', { type: 'file'",
    kind: '숨은 파일 칸 input.explode-file[file](손질 불러오기 — 고를 때 만듦)',
    seen: '— hidden·aria-hidden·tabindex −1(「손질 불러오기…」 메뉴 항목이 엶)',
    form: 'accept JSON',
    ga: 'none',
    na: 'none',
    da: 'none',
    basis: 'out',
    site242: 'src/app/explodetool.ts input.explode-file[file]',
    sel: 'input.explode-file',
    undrawn: true,
    proof: [
      [ETOOL, "hidden: true, 'aria-hidden': 'true', tabindex: '-1', class: 'explode-file' });"],
      [EBAR, "{ label: '손질 불러오기…', run: () => tweak.pickFile?.() },"],
    ],
  },
  {
    id: 'F7',
    at: 'i18n.ts:45',
    file: I18N,
    line: "const SKIP = '[data-static-languages]",
    kind: '(칸 아님) 번역층이 건너뛸 선택자',
    seen: '—',
    form: '—',
    ga: 'none',
    na: 'none',
    da: 'none',
    basis: 'out',
    proof: [],
  },
  {
    id: 'F8',
    at: 'i18n.ts:102',
    file: I18N,
    line: "if (skipped(node)) { if (node.matches('input, textarea, canvas, [contenteditable]')",
    kind: '(칸 아님) 번역층이 속성만 옮길 칸 선택자',
    seen: '—',
    form: '—',
    ga: 'none',
    na: 'none',
    da: 'none',
    basis: 'out',
    proof: [],
  },
  {
    id: 'F9',
    at: 'panel.ts:363',
    file: PANEL,
    line: "const input = h('input', {",
    kind: '찾기 칸 input.tree-filter[search](이름 거르기)',
    seen: '감싼 label.tree-search 안 늘 보이는 돋보기 아이콘 + 바로 위 묶음 제목 「모델 트리」 + 자리 글(치면 사라짐 — aria-label과 같은 글). 보이는 이름표 글은 없음 — 돋보기 찾기 칸(근거)',
    form: '어떤 글도 받음(받는 꼴 없음 — 빈 칸 = 거르지 않음, Esc = 지움)',
    ga: 'pass',
    na: 'none',
    da: 'none',
    basis: 'icon',
    site242: 'src/app/panel.ts input.tree-filter[search]',
    sel: 'input.tree-filter',
    find: (el) => [el.closest('label.tree-search')?.querySelector(':scope > svg.icon'), el.closest('section.prop-group')?.querySelector(':scope > h2')],
    proof: [
      // 505차: 감싼 label은 그대로, 그 밖을 search 랜드마크(div[role=search] — label은 역할을 못 받음)가 감쌈
      [PANEL, "const search = h('div', { class: 'tree-find', role: 'search' }, h('label', { class: 'tree-search' }, icon('search', 15), input));"],
      [PANEL, "this.body.append(section('모델 트리', search, filterInfo, tools, this.tree?.el ?? null, more));"],
      [PANEL, /placeholder: tip,\s*'aria-label': tip,/],
    ],
  },
  {
    id: 'F10',
    at: 'panelview.ts:109',
    file: PVIEW,
    line: "const cb = h('input', { type: 'checkbox', 'aria-label': `${nm} 레이어 보이기` });",
    kind: '확인 칸 input[checkbox](레이어 보이기)',
    seen: '같은 줄 이름 단추(레이어 이름 — .link-btn) + 표 머리 「레이어」(감싼 label.cb-hit는 칸만 — 44px 누를 자리)',
    form: '켬·끔',
    ga: 'pass',
    na: 'none',
    da: 'none',
    basis: 'beside',
    site242: 'src/app/panelview.ts input[checkbox]',
    sel: 'tr .cb-hit > input[type=checkbox]',
    find: (el) => [el.closest('tr')?.querySelector('.link-btn')],
    proof: [
      [PVIEW, "const cbHit = (cb: HTMLInputElement): HTMLElement => h('label', { class: 'cb-hit' }, cb);"],
      [PVIEW, "h('td', {}, h('span', { class: 'check' }, cbHit(cb), nameBtn,"],
      [PVIEW, "h('th', {}, '레이어')"],
    ],
  },
  {
    id: 'F11',
    at: 'pmiview.ts:140',
    file: PMI,
    line: "const all = h('input', { type: 'checkbox' });",
    kind: '확인 칸 input[checkbox](표현 PMI 모두 보이기)',
    seen: '감싼 label.all-check 안 「표현 PMI 보이기」',
    form: '켬·끔(섞임)',
    ga: 'pass',
    na: 'none',
    da: 'none',
    basis: 'label',
    site242: 'src/app/pmiview.ts input[checkbox]',
    sel: 'label.all-check > input[type=checkbox]',
    find: (el) => [el.parentElement?.querySelector(':scope > span')],
    proof: [[PMI, "h('label', { class: 'check all-check' }, all, h('span', {}, '표현 PMI 보이기'))"]],
  },
  {
    id: 'F19',
    at: 'holesview.ts:606',
    file: HOLES,
    line: "const cb = h('input', { type: 'checkbox' });",
    kind: '확인 칸 input[checkbox](3D에 구멍 번호 표시 — 560차)',
    seen: '감싼 label.check 안 「3D에 구멍 번호 표시」, 켜면 바로 아래 안내 글',
    form: '켬·끔',
    ga: 'pass',
    na: 'none',
    da: 'none',
    basis: 'label',
    site242: 'src/app/holesview.ts input[checkbox]',
    sel: 'section.prop-group > label.check:not(.all-check) > input[type=checkbox]',
    undrawn: true,
    find: (el) => [el.parentElement?.querySelector(':scope > span')],
    proof: [[HOLES, "h('label', { class: 'check' }, cb, h('span', {}, '3D에 구멍 번호 표시'))"]],
  },
  {
    id: 'F12',
    at: 'pmiview.ts:158',
    file: PMI,
    line: "const cb = h('input', { type: 'checkbox', 'aria-label': `${label} 보이기`, 'data-i18n-ui': '' });",
    kind: '확인 칸 input[checkbox](표현 PMI 줄 보이기)',
    seen: '같은 줄 이름 단추(PMI 이름·종류 — .link-btn) + 표 머리 「주석」',
    form: '켬·끔',
    ga: 'pass',
    na: 'none',
    da: 'none',
    basis: 'beside',
    site242: 'src/app/pmiview.ts input[checkbox]',
    sel: '[role=row] .cb-hit > input[type=checkbox]',
    find: (el) => [el.closest('[role=row]')?.querySelector('.link-btn')],
    proof: [
      [PMI, "h('span', { class: 'check', role: 'cell' }, h('label', { class: 'cb-hit' }, cb), nameBtn)"],
      [PMI, "['주석', '평면·종류']"],
    ],
  },
  {
    id: 'F13',
    at: 'propsview.ts:141',
    file: PROPS,
    line: "const inp = h('input', { type: 'number', class: 'dlg-input'",
    kind: '숫자 칸 input.dlg-input[number](밀도 직접 입력)',
    seen: '감싼 label.dlg-row 안 span.dlg-label 「밀도 직접 입력(g/cm³)」 + 자리 글 「g/cm³」(이름표가 이미 단위를 품음 — 덧붙임)',
    form: '보이는 이름표의 단위 g/cm³, type=number·min 0.01(= step — 248차: 0은 받지 않아 min 0에서 받는 값으로, 밀도라 0보다 큰 수 — 뜻으로 뚜렷)',
    ga: 'pass',
    na: 'pass',
    da: 'none',
    basis: 'label',
    site242: 'src/app/propsview.ts input.dlg-input[number]',
    sel: 'input.dlg-input',
    find: (el) => [el.closest('label.dlg-row')?.querySelector(':scope > .dlg-label')],
    proof: [[PROPS, "const custom = h('label', { class: 'dlg-row' }, h('span', { class: 'dlg-label' }, '밀도 직접 입력(g/cm³)'), inp);"]],
  },
  {
    id: 'F14',
    at: 'sectionbar.ts:45',
    file: SECT,
    line: "this.slider = h('input', { type: 'range', class: 'section-slider'",
    kind: '밀대 input.section-slider[range] 0~1000(단면 위치)',
    seen: '제 이름표는 없음(241차 BARE) — 같은 값을 나르는 숫자 칸 묶음(.section-val)의 이름표 「X =」·「위치」 + 단위 「mm」이 밀대 바로 뒤(「X = 10 mm」 — 밀대 aria-valuetext와 같은 글). 휴대폰은 이름표를 숨기고 단위·축 단추가 남음',
    form: '밀대 끝(장면 안 0~1000), 값은 곁 숫자 칸',
    ga: 'pass',
    na: 'pass',
    da: 'none',
    basis: 'value',
    site242: 'src/app/sectionbar.ts input.section-slider[range]',
    sel: 'input.section-slider',
    find: (el) => {
      const v = el.parentElement?.querySelector(':scope > .section-val');
      return [v?.querySelector(':scope > .section-lbl'), v?.querySelector(':scope > .section-unit')];
    },
    phone: ['.section-lbl'],
    proof: [
      [SECT, "const value = h('span', { class: 'section-val' }, this.label, this.num, this.unit);"],
      [SECT, /icon\('section', 16\), axes, this\.faceTag, this\.slider, value, this\.flipBtn, props, add, dxf, close\)/],
      [SECT, "this.slider.setAttribute('aria-valuetext',"],
    ],
  },
  {
    id: 'F15',
    at: 'sectionbar.ts:52',
    file: SECT,
    line: "this.num = h('input', { type: 'number', class: 'section-num'",
    kind: '숫자 칸 input.section-num[number](단면 위치 숫자)',
    seen: '칸 앞 이름표 「X =」·「위치」(.section-lbl — 축 단면은 aria-labelledby 241차) + 칸 뒤 단위 「mm」(.section-unit — aria-describedby 174차). 휴대폰은 이름표를 숨기고 단위·축 단추가 남음',
    form: '보이는 단위 + 설명 이음, type=number(유한한 수 — 범위 밖도 받음)',
    ga: 'pass',
    na: 'pass',
    da: 'none',
    basis: 'beside',
    site242: 'src/app/sectionbar.ts input.section-num[number]',
    sel: 'input.section-num',
    find: (el) => [el.parentElement?.querySelector(':scope > .section-lbl'), el.parentElement?.querySelector(':scope > .section-unit')],
    phone: ['.section-lbl'],
    proof: [
      [SECT, "'aria-describedby': 'section-unit'"],
      [SECT, "this.unit = h('span', { class: 'section-unit', id: 'section-unit' });"],
      [SECT, 'this.unit.textContent = f.unit;'],
    ],
  },
  {
    id: 'F16',
    at: 'treeview.ts:556',
    file: TREE,
    line: "const cb = h('input', { type: 'checkbox', 'aria-label': `${isolateText(g.name)} 보이기` });",
    kind: '확인 칸 input[checkbox](부품별 보이기)',
    seen: '감싼 label.check 안 부품 이름(파일 글) + 표 머리 「부품」·묶음 제목 「부품별 보이기」',
    form: '켬·끔',
    ga: 'pass',
    na: 'none',
    da: 'none',
    basis: 'label',
    site242: 'src/app/treeview.ts input[checkbox]',
    sel: 'label.check[role=cell] > input[type=checkbox]',
    find: (el) => [el.parentElement?.querySelector(':scope > .ftext')],
    proof: [
      [TREE, "h('label', { class: 'check', role: 'cell' }, cb, fileSpan(g.name, '', g.name)),"],
      [PANEL, "this.body.append(section('부품별 보이기', g.el));"],
    ],
  },
  // 파일 주소로 열기(openurl): 시작 화면 「주소로 열기」 상자의 주소 칸(눌러 열 때 만듦 — 그린 화면 밖)
  {
    id: 'F17',
    at: 'app.ts showOpenAddress',
    file: APP,
    line: "const input = h('input', { type: 'url', class: 'dlg-input'",
    kind: '주소 칸 input.dlg-input[url](파일 주소로 열기)',
    seen: '감싼 label.dlg-row 안 span.dlg-label 「파일 주소」 + 밑 안내 「GitHub 파일 주소도 됩니다.」',
    form: '안내 글(aria-describedby — GitHub 파일 쪽 주소도 받음) + 자리 글 「https://」(덧붙임), 받지 않는 주소는 aria-invalid·까닭 글 설명 이음',
    ga: 'pass',
    na: 'pass',
    da: 'none',
    basis: 'label',
    site242: 'src/app/app.ts input.dlg-input[url]',
    sel: 'input.dlg-input[type=url]',
    undrawn: true,
    find: (el) => [el.closest('label.dlg-row')?.querySelector(':scope > .dlg-label'), document.getElementById(el.getAttribute('aria-describedby') ?? '')],
    proof: [
      [APP, "h('label', { class: 'dlg-row dlg-field' }, h('span', { class: 'dlg-label' }, '파일 주소'), input),"],
      [APP, "h('span', { class: 'dlg-hint', id: hintId }, 'GitHub 파일 주소도 됩니다.'),"],
    ],
  },
  {
    id: 'F18',
    at: 'fulltext.ts fullText',
    file: FTEXT,
    line: "const box = h('textarea', { class: 'dlg-input full-text', readonly: true",
    kind: '(값을 넣지 않음) 「전체 값 보기」가 여는 읽기 전용 글 칸(512차)',
    seen: '같은 줄 이름 칸(속성 이름·파일 머리 이름 — 글 칸 이름 「… 전체 값」이 그 글을 품음)',
    form: '읽기 전용 — 고르고 복사만',
    ga: 'none',
    na: 'none',
    da: 'none',
    basis: 'out',
    site242: 'src/app/fulltext.ts textarea[textarea]',
    proof: [[FTEXT, "'aria-label': `${name} 전체 값`"]],
  },
  // 566차: 앞 판과 견주기 — 「보일 것」 상자(견준 뒤에만 그림 — 그린 화면 밖)와 앞 판 고르기 창(누를 때 만듦)
  {
    id: 'F20',
    at: 'compareview.ts renderRows',
    file: CMP,
    line: "const cb = h('input', { type: 'checkbox' });",
    kind: '확인 칸 input[checkbox](견주기의 보일 갈래)',
    seen: '감싼 label.cmp-opt 안 갈래 이름(「더해짐」…)과 수 + 묶음 제목 「보일 것」',
    form: '켬·끔',
    ga: 'pass',
    na: 'none',
    da: 'none',
    basis: 'label',
    site242: 'src/app/compareview.ts input[checkbox]',
    sel: 'label.cmp-opt > input[type=checkbox]',
    undrawn: true,
    find: (el) => [el.parentElement?.querySelector(':scope > span:not(.cmp-key)')],
    proof: [[CMP, "h('label', { class: 'cmp-opt' }, cb, key(kind), h('span', {}, label), h('span', { class: 'cmp-n' }, fmtCount(n)))"]],
  },
  {
    id: 'F21',
    at: 'infoview.ts pickFile',
    file: INFO,
    line: "const input = h('input', { type: 'file'",
    kind: '숨은 파일 칸 input[file](앞 판 고르기 — 누를 때 만듦)',
    seen: '— hidden·aria-hidden·tabindex −1(「앞 판과 견주기…」·「다른 파일 고르기…」 단추가 엶)',
    form: 'accept(STEP 꼴 — 고르기 창)',
    ga: 'none',
    na: 'none',
    da: 'none',
    basis: 'out',
    site242: 'src/app/infoview.ts input[file]',
    undrawn: true,
    proof: [
      [INFO, "hidden: true, 'aria-hidden': 'true', tabindex: '-1' });"],
      [INFO, "'앞 판과 견주기…');"],
    ],
  },
  // 575차: 단면을 이어야 나와 이 틀에는 그리지 않는다(cutlist574가 그린다)
  {
    id: 'F22',
    at: 'cutlist.ts turnRow',
    file: 'src/app/cutlist.ts',
    line: "const num = h('input', { type: 'number', class: 'dlg-input cut-at'",
    kind: '숫자 칸 input.dlg-input.cut-at[number](이은 단면의 꺾는 자리)',
    seen: '감싼 label.cut-bend 안 「꺾는 자리 1: X =」과 칸 뒤 단위 「mm」',
    form: '보이는 단위, 이웃한 꺾는 자리 사이의 수(넘으면 까닭 글이 말함)',
    ga: 'pass',
    na: 'pass',
    da: 'none',
    basis: 'label',
    site242: 'src/app/cutlist.ts input[number]',
    sel: 'label.cut-bend > input[type=number]',
    undrawn: true,
    find: (el) => [el.parentElement?.querySelector(':scope > span')],
    proof: [['src/app/cutlist.ts', "h('label', { class: 'cut-bend' }, h('span', {}, label), num, unit)"]],
  },
  // 588차: 판금 전개도의 대화 상자를 열어야 나와 이 틀에는 그리지 않는다(flat588이 그린다)
  {
    id: 'F25',
    at: 'flatview.ts field',
    file: 'src/app/flatview.ts',
    line: "const num = h('input', { type: 'number', class: 'dlg-input flat-num'",
    kind: '숫자 칸 input.dlg-input.flat-num[number](K 값, 굽힘 표의 펼친 길이 · 공제값)',
    seen: '감싼 label.dlg-row 안 「K 값」, 표의 칸은 열 머리 「펼친 길이 (mm)」 · 「공제값 (mm)」',
    form: 'K는 0 ~ 1, 길이는 0보다 큰 수(아니면 까닭 글이 말함), 비우면 K로 셈',
    ga: 'pass',
    na: 'pass',
    da: 'none',
    basis: 'label',
    site242: 'src/app/flatview.ts input[number]',
    sel: 'input.flat-num',
    undrawn: true,
    find: (el) => [el.parentElement?.querySelector(':scope > span')],
    proof: [['src/app/flatview.ts', "h('label', { class: 'dlg-row' }, h('span', { class: 'dlg-label' }, 'K 값'), kField,"]],
  },
  // 591차: 끼움을 찾아야 나와 이 틀에는 그리지 않는다(fitsview591이 그린다)
  {
    id: 'F28',
    at: 'findgroup.ts limitField',
    file: 'src/app/findgroup.ts',
    line: "const num = h('input', { type: 'number', class: 'dlg-input', step: 'any'",
    kind: '숫자 칸 input.dlg-input[number](끼움 표와 체결 부품 표의 한계 셋씩)',
    seen: '감싼 label.fit-field 안 「틈 최소 (mm)」 · 「틈 최대 (mm)」 · 「어긋남 최대 (mm)」 · 「나사 구멍에 물린 길이 최소(지름의 배)」 · 「너트 밖으로 나온 길이 최소 (mm)」 · 「너트 밖으로 나온 길이 최대 (mm)」',
    form: '수(아니면 까닭 글이 말함), 비우면 가리지 않음',
    ga: 'pass',
    na: 'pass',
    da: 'none',
    basis: 'label',
    site242: 'src/app/findgroup.ts input.dlg-input[number]',
    sel: '.fit-field input',
    undrawn: true,
    find: (el) => [el.parentElement?.querySelector(':scope > span')],
    proof: [['src/app/findgroup.ts', "return h('label', { class: 'fit-field' }, h('span', {}, h('span', {}, label), tail), num);"]],
  },
  {
    id: 'F29',
    at: 'fitsview.ts only',
    file: 'src/app/fitsview.ts',
    line: "const only = h('input', { type: 'checkbox' });",
    kind: '확인 칸 input[checkbox](한계를 벗어난 것만 보기)',
    seen: '감싼 label.check 안 「한계를 벗어난 것만 보기」',
    form: '켬·끔',
    ga: 'pass',
    na: 'none',
    da: 'none',
    basis: 'label',
    site242: 'src/app/fitsview.ts input[checkbox]',
    sel: '.fit-limits ~ label.check input',
    undrawn: true,
    find: (el) => [el.parentElement?.querySelector(':scope > span')],
    proof: [['src/app/fitsview.ts', "const onlyRow = h('label', { class: 'check' }, only, h('span', {}, '한계를 벗어난 것만 보기'));"]],
  },
  // 602차: 굽힌 관을 찾아야 나와 이 틀에는 그리지 않는다(bendview602가 그린다)
  {
    id: 'F51',
    at: 'bendview.ts check',
    file: 'src/app/bendview.ts',
    line: "const box = h('input', { type: 'checkbox' });",
    kind: '확인 칸 input[checkbox](3D에 번호 보이기 · 뒤 끝에서부터 읽기 · 첫 끝에서 재기)',
    seen: '감싼 label.check 안 「3D에 꺾인 점의 번호 보이기」 · 「뒤 끝에서부터 읽기」 · 「XYZ를 첫 끝에서 재기(첫 곧은 데가 +X, 첫 굽힘이 +Y 쪽)」',
    form: '켬·끔',
    ga: 'pass',
    na: 'none',
    da: 'none',
    basis: 'label',
    site242: 'src/app/bendview.ts input[checkbox]',
    sel: '.bend-open label.check input',
    undrawn: true,
    find: (el) => [el.parentElement?.querySelector(':scope > span')],
    proof: [['src/app/bendview.ts', "return h('label', { class: 'check' }, box, span(label));"]],
  },
  // 629차: O링 자리를 찾아야 나와 이 틀에는 그리지 않는다(oringview629가 그린다)
  {
    id: 'F113',
    at: 'oringpane.ts check',
    file: 'src/app/oringpane.ts',
    line: "const box = h('input', { type: 'checkbox', 'data-key': label });",
    kind: '확인 칸 input[checkbox](축과 구멍이 한쪽으로 쏠릴 수 있음 · O링 자리로 셈하기)',
    seen: '감싼 label.check 안 「축과 구멍이 한쪽으로 쏠릴 수 있음」 · 「O링 자리로 셈하기」',
    form: '켬·끔',
    ga: 'pass',
    na: 'none',
    da: 'none',
    basis: 'label',
    site242: 'src/app/oringpane.ts input[checkbox]',
    sel: '.bend-open label.check input',
    undrawn: true,
    find: (el) => [el.parentElement?.querySelector(':scope > span')],
    proof: [['src/app/oringpane.ts', "return h('label', { class: 'check' }, box, span(label));"]],
  },
  {
    id: 'F114',
    at: 'oringpane.ts tol',
    file: 'src/app/oringpane.ts',
    line: "const box = h('input', { type: 'text', class: 'dlg-input', autocomplete: 'off', spellcheck: 'false', placeholder: '±0.05', value: tolText(set.tol[key]), 'data-key': `${x.key} tol ${key}` }) as HTMLInputElement;",
    kind: '글 칸 input.dlg-input[text](O링 자리의 공차 여섯)',
    seen: '감싼 label.fit-field 안 「홈 바닥의 지름」 · 「구멍 지름」 · 「홈의 너비」 …와 단위',
    form: '±0.05 · +0.05/0 · H7',
    ga: 'pass',
    na: 'none',
    da: 'none',
    basis: 'label',
    site242: 'src/app/oringpane.ts input.dlg-input[text]',
    sel: '.bend-open .fit-field input[type=text]',
    undrawn: true,
    find: (el) => [el.parentElement?.querySelector(':scope > span')],
    proof: [['src/app/oringpane.ts', "return h('label', { class: 'fit-field' }, h('span', {}, span(SIZE_NAME[g.kind][key]), unit), box);"]],
  },
  // 611차: 용접 토치를 열어야 나와 이 틀에는 그리지 않는다(torchview611이 그린다)
  {
    id: 'F82',
    at: 'torchview.ts check',
    file: 'src/app/torchview.ts',
    line: "const box = h('input', { type: 'checkbox' });",
    kind: '확인 칸 input[checkbox](끝까지 댈 수 없는 것만 보기 · 댈 수 있는 구간과 없는 구간을 3D에 색으로 보이기)',
    seen: '감싼 label.check 안 「끝까지 댈 수 없는 것만 보기」 · 「댈 수 있는 구간과 없는 구간을 3D에 색으로 보이기」',
    form: '켬·끔',
    ga: 'pass',
    na: 'none',
    da: 'none',
    basis: 'label',
    site242: 'src/app/torchview.ts input[checkbox]',
    sel: '.torch label.check input',
    undrawn: true,
    find: (el) => [el.parentElement?.querySelector(':scope > span')],
    proof: [['src/app/torchview.ts', "return h('label', { class: 'check' }, box, span(label));"]],
  },
  // 603차: 용접할 이음을 찾아야 나와 이 틀에는 그리지 않는다(weldview603이 그린다)
  {
    id: 'F56',
    at: 'weldview.ts check',
    file: 'src/app/weldview.ts',
    line: "const box = h('input', { type: 'checkbox' });",
    kind: '확인 칸 input[checkbox](줄마다의 「용접함」 · 3D에 이음의 번호와 선 보이기)',
    seen: '감싼 label.check 안 「용접함」(이름은 「이음 3: 용접함」 — 보이는 글을 품는다) · 「3D에 이음의 번호와 선 보이기」',
    form: '켬·끔',
    ga: 'pass',
    na: 'none',
    da: 'none',
    basis: 'label',
    site242: 'src/app/weldview.ts input[checkbox]',
    sel: '.weld-set label.check input',
    undrawn: true,
    find: (el) => [el.parentElement?.querySelector(':scope > span')],
    proof: [['src/app/weldview.ts', "return h('label', { class: 'check' }, box, span(label));"]],
  },
  // 605차: 3D 프린트 표를 찾아야 나와 이 틀에는 그리지 않는다(printview605가 그린다)
  {
    id: 'F59',
    at: 'printview.ts aim',
    file: 'src/app/printview.ts',
    line: "const aim = h('select', { class: 'dlg-select' }, ...(Object.keys(AIM) as Aim[]).map((k) => h('option', { value: k }, AIM[k]))) as HTMLSelectElement;",
    kind: '고르기 칸 select(3D 프린트 표에서 앞세울 것)',
    seen: '감싼 label 안 「앞세울 것」',
    form: '정해진 보기 가운데',
    ga: 'pass',
    na: 'none',
    da: 'none',
    basis: 'label',
    site242: 'src/app/printview.ts select.dlg-select[select]',
    sel: '.print-aim select',
    undrawn: true,
    find: (el) => [el.parentElement?.querySelector(':scope > span')],
    proof: [['src/app/printview.ts', "h('label', { class: 'fit-field print-aim' }, span('앞세울 것'), aim)"]],
  },
  // 605차: 앞 판을 골라야 나온다(millwas — 앞 판 칸)
  {
    id: 'F60',
    at: 'millview.ts only',
    file: 'src/app/millview.ts',
    line: "const only = h('input', { type: 'checkbox' });",
    kind: '확인 칸 input[checkbox](깎기 표에서 앞 판과 달라진 것만 보기)',
    seen: '감싼 label.check 안 「달라진 것만 보기」',
    form: '켬·끔',
    ga: 'pass',
    na: 'none',
    da: 'none',
    basis: 'label',
    site242: 'src/app/millview.ts input[checkbox]',
    sel: '.mill-only input',
    undrawn: true,
    find: (el) => [el.parentElement?.querySelector(':scope > span')],
    proof: [['src/app/millview.ts', "h('label', { class: 'check mill-only' }, only, span('달라진 것만 보기'))"]],
  },
  // 608차: 대화 상자를 열어야 나와 이 틀에는 그리지 않는다(drillview608이 그린다)
  {
    id: 'F68',
    at: 'drillview.ts field',
    file: 'src/app/drillview.ts',
    line: "const el = h('input', { type: 'number', class: 'dlg-input', step: 'any', min: '0', inputmode: 'decimal', autocomplete: 'off', value: text(), 'aria-label': name, 'data-i18n-ui': '' });",
    kind: '수 칸 input[number](드릴 프로그램의 높이 · 공구 · 나사 깊이)',
    seen: '감싼 label.fit-field 안 이름과 단위',
    form: '단위와 0 이상',
    ga: 'pass',
    na: 'none',
    da: 'none',
    basis: 'label',
    site242: 'src/app/drillview.ts input.dlg-input[number]',
    sel: '.drill .fit-field input',
    undrawn: true,
    find: (el) => [el.closest('label')],
    proof: [['src/app/drillview.ts', "h('label', { class: 'fit-field' }, h('span', {}, span(label), tail), el)"]],
  },
  {
    id: 'F69',
    at: 'drillview.ts flag',
    file: 'src/app/drillview.ts',
    line: "const el = h('input', { type: 'checkbox' });",
    kind: '확인 칸 input[checkbox](센터 · 절삭유 · M29)',
    seen: '감싼 label.check 안 글',
    form: '없음',
    ga: 'pass',
    na: 'none',
    da: 'none',
    basis: 'label',
    site242: 'src/app/drillview.ts input[checkbox]',
    sel: '.drill .check input',
    undrawn: true,
    find: (el) => [el.closest('label')],
    proof: [['src/app/drillview.ts', "h('label', { class: 'check nest-flip' }, el, span(label))"]],
  },
  {
    id: 'F70',
    at: 'drillview.ts on',
    file: 'src/app/drillview.ts',
    line: "const on = h('input', { type: 'checkbox' });",
    kind: '확인 칸 input[checkbox](넣을 구멍의 규격)',
    seen: '감싼 label.set-row 안 규격의 글자와 지름 · 깊이',
    form: '없음',
    ga: 'pass',
    na: 'none',
    da: 'none',
    basis: 'label',
    site242: 'src/app/drillview.ts input[checkbox]',
    sel: '.drill-holes input[type=checkbox]',
    undrawn: true,
    find: (el) => [el.closest('label')],
    proof: [['src/app/drillview.ts', "h('label', { class: 'set-row' }, on, h('span', { class: 'set-no num' }, key)"]],
  },
  // 607차: 대화 상자를 열어야 나와 이 틀에는 그리지 않는다(foldview607이 그린다)
  {
    id: 'F67',
    at: 'foldview.ts field',
    file: 'src/app/foldview.ts',
    line: "const el = h('input', { type: 'number', class: 'dlg-input', step: 'any', min: '0', inputmode: 'decimal', autocomplete: 'off', value: text(), 'aria-label': label });",
    kind: '수 칸 input[number](접는 차례의 공구)',
    seen: '감싼 label.fit-field 안 이름과 단위',
    form: '단위와 0 이상',
    ga: 'pass',
    na: 'none',
    da: 'none',
    basis: 'label',
    site242: 'src/app/foldview.ts input.dlg-input[number]',
    sel: '.fold .fit-field input',
    undrawn: true,
    find: (el) => [el.closest('label')],
    proof: [['src/app/foldview.ts', "h('label', { class: 'fit-field' }, h('span', {}, span(label), tail), el)"]],
  },
  // 606차: 대화 상자를 열어야 나와 이 틀에는 그리지 않는다(nestview606이 그린다)
  {
    id: 'F61',
    at: 'nestview.ts field',
    file: 'src/app/nestview.ts',
    line: "const el = h('input', { type: 'number', class: 'dlg-input', step: 'any', min: '0', inputmode: 'decimal', autocomplete: 'off', value: show(), 'aria-label': name });",
    kind: '수 칸 input[number](원판에 앉히기의 값)',
    seen: '감싼 label.fit-field 안 이름과 단위',
    form: '단위와 0 이상',
    ga: 'pass',
    na: 'none',
    da: 'none',
    basis: 'label',
    site242: 'src/app/nestview.ts input.dlg-input[number]',
    sel: '.nest .fit-field input',
    undrawn: true,
    find: (el) => [el.closest('label, .nest-tools')],
    proof: [['src/app/nestview.ts', "h('label', { class: 'fit-field' }, h('span', {}, span(label), tail), el)"]],
  },
  {
    id: 'F62',
    at: 'nestview.ts flip',
    file: 'src/app/nestview.ts',
    line: "const flip = h('input', { type: 'checkbox' });",
    kind: '확인 칸 input[checkbox](뒤집어 놓아도 되는지)',
    seen: '감싼 label.check 안 「뒤집어 놓아도 됨(두 면이 같은 재료)」',
    form: '켬·끔',
    ga: 'pass',
    na: 'none',
    da: 'none',
    basis: 'label',
    site242: 'src/app/nestview.ts input[checkbox]',
    sel: '.nest-flip input',
    undrawn: true,
    find: (el) => [el.closest('label, .nest-tools')],
    proof: [['src/app/nestview.ts', "h('label', { class: 'check nest-flip' }, flip, span('뒤집어 놓아도 됨(두 면이 같은 재료)'))"]],
  },
  {
    id: 'F63',
    at: 'nestview.ts on',
    file: 'src/app/nestview.ts',
    line: "const on = h('input', { type: 'checkbox' });",
    kind: '확인 칸 input[checkbox](앉힐 부품)',
    seen: '감싼 label.set-row 안 번호와 이름',
    form: '켬·끔',
    ga: 'pass',
    na: 'none',
    da: 'none',
    basis: 'label',
    site242: 'src/app/nestview.ts input[checkbox]',
    sel: '.nest-parts .set-row input',
    undrawn: true,
    find: (el) => [el.closest('label, .nest-tools')],
    proof: [['src/app/nestview.ts', "h('label', { class: 'set-row' }, on, h('span', { class: 'set-no num' }, k.label)"]],
  },
  {
    id: 'F64',
    at: 'nestview.ts turn',
    file: 'src/app/nestview.ts',
    line: "const turn = h('input', { type: 'checkbox' });",
    kind: '확인 칸 input[checkbox](결에 직각으로)',
    seen: '감싼 label.check 안 「결에 직각으로」',
    form: '켬·끔',
    ga: 'pass',
    na: 'none',
    da: 'none',
    basis: 'label',
    site242: 'src/app/nestview.ts input[checkbox]',
    sel: '.nest-across input',
    undrawn: true,
    find: (el) => [el.closest('label, .nest-tools')],
    proof: [['src/app/nestview.ts', "h('label', { class: 'check nest-across' }, turn, span('결에 직각으로'))"]],
  },
  {
    id: 'F65',
    at: 'nestview.ts pick',
    file: 'src/app/nestview.ts',
    line: "const pick = h('select', { class: 'dlg-select', 'aria-label': '옮길 부품', 'data-act': 'pick' }) as HTMLSelectElement;",
    kind: '고르기 칸 select(배치에서 옮길 부품)',
    seen: '「배치 고치기」 묶음의 첫 칸, 보기마다 번호와 이름과 자리',
    form: '정해진 보기 가운데',
    ga: 'pass',
    na: 'none',
    da: 'none',
    basis: 'label',
    site242: 'src/app/nestview.ts select.dlg-select[select]',
    sel: '.nest-row select',
    undrawn: true,
    find: (el) => [el.closest('label, .nest-tools')],
    proof: [['src/app/nestview.ts', "h('div', { class: 'nest-row' }, pick,"]],
  },
  {
    id: 'F66',
    at: 'nestview.ts step',
    file: 'src/app/nestview.ts',
    line: "const step = h('input', { type: 'number', class: 'dlg-input flat-num', step: 'any', min: '0', value: fieldNum(shown(memory.step), 4), autocomplete: 'off', 'aria-label': '한 번에 옮기는 거리', 'data-act': 'step' });",
    kind: '수 칸 input[number](한 번에 옮기는 거리)',
    seen: '감싼 label.fit-field 안 「한 번에 옮기는 거리」와 단위',
    form: '단위와 0보다 큰 수',
    ga: 'pass',
    na: 'none',
    da: 'none',
    basis: 'label',
    site242: 'src/app/nestview.ts input[number]',
    sel: '.nest-step input',
    undrawn: true,
    find: (el) => [el.closest('label, .nest-tools')],
    proof: [['src/app/nestview.ts', "h('label', { class: 'fit-field nest-step' }, span('한 번에 옮기는 거리'), step, f.unit)"]],
  },
  // 604차: 깎기 표를 찾아야 나와 이 틀에는 그리지 않는다(millview604가 그린다)
  {
    id: 'F58',
    at: 'millview.ts tint',
    file: 'src/app/millview.ts',
    line: "const tint = h('input', { type: 'checkbox' });",
    kind: '확인 칸 input[checkbox](3D에 깎는 방향의 색과 화살 보이기)',
    seen: '감싼 label.check 안 「3D에 깎는 방향의 색과 화살 보이기」',
    form: '켬·끔',
    ga: 'pass',
    na: 'none',
    da: 'none',
    basis: 'label',
    site242: 'src/app/millview.ts input[checkbox]',
    sel: '.mill-tint input',
    undrawn: true,
    find: (el) => [el.parentElement?.querySelector(':scope > span')],
    proof: [['src/app/millview.ts', "h('label', { class: 'check mill-tint' }, tint, span('3D에 깎는 방향의 색과 화살 보이기'))"]],
  },
  {
    id: 'F57',
    at: 'weldview.ts where',
    file: 'src/app/weldview.ts',
    line: "const select = h('select', { class: 'dlg-select' }, ...some.map((w) => h('option', { value: w }, WHERE[w]))) as HTMLSelectElement;",
    kind: '고르기 칸 select(용접할 쪽)',
    seen: '감싼 label.fit-field 안 「용접할 쪽」',
    form: '정한 것 가운데 고르기',
    ga: 'pass',
    na: 'none',
    da: 'none',
    basis: 'label',
    site242: 'src/app/weldview.ts select.dlg-select[select]',
    sel: '.fit-limits .fit-field select',
    undrawn: true,
    find: (el) => [el.parentElement?.querySelector(':scope > span')],
    proof: [['src/app/weldview.ts', "h('label', { class: 'fit-field' }, span('용접할 쪽'), select)"]],
  },
  // 620차: 볼트 종류 줄이기와 이어 움직이기를 열어야 나와 이 틀에는 그리지 않는다(boltlenview618 · linkview620이 그린다)
  {
    id: 'F102',
    at: 'boltlenview.ts tooled',
    file: 'src/app/boltlenview.ts',
    line: "const box = h('input', { type: 'checkbox', 'data-tooled': '' });",
    kind: '확인 칸 input[checkbox](공구까지 함께 보기)',
    seen: '감싼 label.check 안 「바꾸면 공구가 나빠지는 길이는 빼고 고르기」',
    form: '켬·끔',
    ga: 'pass',
    na: 'none',
    da: 'none',
    basis: 'label',
    site242: 'src/app/boltlenview.ts input[checkbox]',
    sel: '.len [data-tooled]',
    undrawn: true,
    find: (el) => [el.parentElement?.querySelector(':scope > span')],
    proof: [['src/app/boltlenview.ts', "h('label', { class: 'check' }, box, span('바꾸면 공구가 나빠지는 길이는 빼고 고르기'))"]],
  },
  {
    id: 'F103',
    at: 'linkview.ts check',
    file: 'src/app/linkview.ts',
    line: "const c = h('input', { type: 'checkbox', 'data-link': key }) as HTMLInputElement;",
    kind: '확인 칸 input[checkbox](이음 · 가만히 있는 부품)',
    seen: '감싼 label.check 안 지름과 부품의 이름들',
    form: '켬·끔',
    ga: 'pass',
    na: 'none',
    da: 'none',
    basis: 'label',
    site242: 'src/app/linkview.ts input[checkbox]',
    sel: '.links label.check input',
    undrawn: true,
    find: (el) => [el.parentElement?.querySelector(':scope > span')],
    proof: [['src/app/linkview.ts', "h('label', { class: 'check' }, box, h('span', {},"], ['src/app/linkview.ts', "h('label', { class: 'check' }, this.check(`g${i}`,"]],
  },
  {
    id: 'F104',
    at: 'linkview.ts select',
    file: 'src/app/linkview.ts',
    line: "const s = h('select', { class: 'dlg-select', 'data-link': key, 'aria-label': label }, ...list.map(([v, text]) => h('option', { value: v }, text))) as HTMLSelectElement;",
    kind: '고르기 칸 select(이음의 종류)',
    seen: '이음의 번호와 부품 이름이 바로 위 줄에, 이름표는 「이음 1의 종류」',
    form: '목록에서만',
    ga: 'pass',
    na: 'none',
    da: 'none',
    basis: 'beside',
    site242: 'src/app/linkview.ts select.dlg-select[select]',
    sel: '.links select',
    undrawn: true,
    find: (el) => [el.parentElement?.querySelector('label span')],
    proof: [['src/app/linkview.ts', '`이음 ${fmtCount(ties.indexOf(t) + 1)}의 종류`']],
  },
  // 619차: 손이 끼일 데를 열어야 나와 이 틀에는 그리지 않는다(pinchview619가 그린다)
  {
    id: 'F100',
    at: 'pinchview.ts name',
    file: 'src/app/pinchview.ts',
    line: "const name = h('input', { type: 'text', class: 'dlg-input', value: own ? '' : p.name, placeholder: own ? p.name : '', autocomplete: 'off', maxlength: '40' });",
    kind: '글 칸 input[text](볼 몸의 이름)',
    seen: '감싼 label.fit-field 안 「볼 몸」',
    form: '아무 글이나 · 40자까지',
    ga: 'pass',
    na: 'none',
    da: 'none',
    basis: 'label',
    site242: 'src/app/pinchview.ts input.dlg-input[text]',
    sel: '.pinch-size label.fit-field input',
    undrawn: true,
    find: (el) => [el.parentElement?.querySelector(':scope > span')],
    proof: [['src/app/pinchview.ts', "h('label', { class: 'fit-field' }, h('span', {}, '볼 몸'), name)"]],
  },
  {
    id: 'F101',
    at: 'pinchview.ts outer',
    file: 'src/app/pinchview.ts',
    line: "const outer = h('input', { type: 'checkbox' });",
    kind: '확인 칸 input[checkbox](밖에서 들어올 수 있는 데만 보기)',
    seen: '감싼 label.check 안 「밖에서 들어올 수 있는 데만 보기」',
    form: '켬·끔',
    ga: 'pass',
    na: 'none',
    da: 'none',
    basis: 'label',
    site242: 'src/app/pinchview.ts input[checkbox]',
    sel: '.pinch label.check input',
    undrawn: true,
    find: (el) => [el.parentElement?.querySelector(':scope > span')],
    proof: [['src/app/pinchview.ts', "h('label', { class: 'check' }, outer, span('밖에서 들어올 수 있는 데만 보기'))"]],
  },
  // 618차: 볼트 종류 줄이기를 열어야 나와 이 틀에는 그리지 않는다(boltlenview618이 그린다)
  {
    id: 'F98',
    at: 'boltlenview.ts buyField',
    file: 'src/app/boltlenview.ts',
    line: "const input = h('input', { type: 'text', class: 'dlg-input', value: this.texts[i]!, autocomplete: 'off', spellcheck: 'false', 'data-buy': String(i) });",
    kind: '글 칸 input[text](살 수 있는 길이들)',
    seen: '감싼 label.fit-field 안 「살 수 있는 길이 (mm)」',
    form: '수를 띄어 적음. 읽지 못한 토막은 칸 밑에 적고 셈하지 않음',
    ga: 'pass',
    na: 'none',
    da: 'none',
    basis: 'label',
    site242: 'src/app/boltlenview.ts input.dlg-input[text]',
    sel: '.len-group label.fit-field input',
    undrawn: true,
    find: (el) => [el.parentElement?.querySelector(':scope > span')],
    proof: [['src/app/boltlenview.ts', "h('label', { class: 'fit-field' }, h('span', {}, span('살 수 있는 길이'), f.unit ? ` (${f.unit})` : ''), input)"]],
  },
  {
    id: 'F99',
    at: 'boltlenview.ts keep',
    file: 'src/app/boltlenview.ts',
    line: "const box = h('input', { type: 'checkbox', 'data-keep': id });",
    kind: '확인 칸 input[checkbox](바꾸지 않을 볼트)',
    seen: '감싼 label.check 안 「바꾸지 않음」(이름표에는 번호를 더함)',
    form: '켬·끔',
    ga: 'pass',
    na: 'none',
    da: 'none',
    basis: 'label',
    site242: 'src/app/boltlenview.ts input[checkbox]',
    sel: '.len label.len-keep input',
    undrawn: true,
    find: (el) => [el.parentElement?.querySelector(':scope > span')],
    proof: [['src/app/boltlenview.ts', "box, span('바꾸지 않음')));"]],
  },
  // 617차: 전에 만든 부품 찾기를 열어야 나와 이 틀에는 그리지 않는다(madeview617이 그린다)
  {
    id: 'F97',
    at: 'madeview.ts keep',
    file: 'src/app/madeview.ts',
    line: "const keep = h('input', { type: 'checkbox' }) as HTMLInputElement;",
    kind: '확인 칸 input[checkbox](읽은 요약을 이 브라우저에 남기기)',
    seen: '감싼 label.check 안의 글',
    form: '켬·끔',
    ga: 'pass',
    na: 'none',
    da: 'none',
    basis: 'label',
    site242: 'src/app/madeview.ts input[checkbox]',
    sel: '.made label.check input',
    undrawn: true,
    find: (el) => [el.parentElement?.querySelector(':scope > span')],
    proof: [['src/app/madeview.ts', "h('label', { class: 'check' }, keep, span('읽은 요약을 이 브라우저에 남기기(다음에 빨리 찾음)')),"]],
  },
  // 616차: 빼는 차례를 찾아야 나와 이 틀에는 그리지 않는다(pullview616이 그린다)
  {
    id: 'F96',
    at: 'pullview.ts flip',
    file: 'src/app/pullview.ts',
    line: "const flip = h('input', { type: 'checkbox' }) as HTMLInputElement;",
    kind: '확인 칸 input[checkbox](조립 차례로 보기)',
    seen: '감싼 label.check 안의 글',
    form: '켬·끔',
    ga: 'pass',
    na: 'none',
    da: 'none',
    basis: 'label',
    site242: 'src/app/pullview.ts input[checkbox]',
    sel: '.lift .move-bar + label.check input',
    undrawn: true,
    find: (el) => [el.parentElement?.querySelector(':scope > span')],
    proof: [['src/app/pullview.ts', "h('label', { class: 'check' }, flip, span('조립 차례로 보기')),"]],
  },
  // 615차: 칠할 넓이를 열어야 나와 이 틀에는 그리지 않는다(coatview615가 그린다)
  {
    id: 'F95',
    at: 'coatview.ts box',
    file: 'src/app/coatview.ts',
    line: "const box = h('input', { type: 'checkbox', ...(own ? { 'aria-label': own } : {}) }) as HTMLInputElement;",
    kind: '확인 칸 input[checkbox](가릴 것 · 가리기 · 칠하기 · 나사로 정하기 · 3D의 색 · 견적에 쓰기)',
    seen: '감싼 label.check 안의 글, 줄마다의 것은 이름에 그 줄의 번호까지',
    form: '켬·끔',
    ga: 'pass',
    na: 'none',
    da: 'none',
    basis: 'label',
    site242: 'src/app/coatview.ts input[checkbox]',
    sel: '.lift [role=listitem] label.check input',
    undrawn: true,
    find: (el) => [el.parentElement?.querySelector(':scope > span')],
    proof: [['src/app/coatview.ts', "return h('label', { class: 'check' }, box, span(label));"]],
  },
  // 614차: 상자에 담기를 열어야 나와 이 틀에는 그리지 않는다(packview614가 그린다)
  {
    id: 'F94',
    at: 'packview.ts box',
    file: 'src/app/packview.ts',
    line: "const box = h('input', { type: 'checkbox', 'aria-label': own }) as HTMLInputElement;",
    kind: '확인 칸 input[checkbox](눕혀도 됨 · 위에 얹어도 됨)',
    seen: '감싼 label.check 안 「눕혀도 됨」 · 「위에 얹어도 됨」, 이름에는 그 줄의 번호까지',
    form: '켬·끔',
    ga: 'pass',
    na: 'none',
    da: 'none',
    basis: 'label',
    site242: 'src/app/packview.ts input[checkbox]',
    sel: '.lift [role=listitem] label.check input',
    undrawn: true,
    find: (el) => [el.parentElement?.querySelector(':scope > span')],
    proof: [['src/app/packview.ts', "return h('label', { class: 'check' }, box, span(label));"]],
  },
  // 610차: 들어 올릴 때를 열어야 나와 이 틀에는 그리지 않는다(liftview610이 그린다)
  {
    id: 'F81',
    at: 'liftview.ts ghost',
    file: 'src/app/liftview.ts',
    line: "const ghost = h('input', { type: 'checkbox' }) as HTMLInputElement;",
    kind: '확인 칸 input[checkbox](매달린 자세를 3D에 겹쳐 보기)',
    seen: '감싼 label.check 안 「매달린 자세를 3D에 겹쳐 보기」',
    form: '켬·끔',
    ga: 'pass',
    na: 'none',
    da: 'none',
    basis: 'label',
    site242: 'src/app/liftview.ts input[checkbox]',
    sel: '.lift label.check input',
    undrawn: true,
    find: (el) => [el.parentElement?.querySelector(':scope > span')],
    proof: [['src/app/liftview.ts', "h('label', { class: 'check' }, ghost, span('매달린 자세를 3D에 겹쳐 보기')),"]],
  },
  // 613차: 여러 공구를 견주기를 펼쳐야 나와 이 틀에는 그리지 않는다(wrenchview609가 그린다)
  {
    id: 'F90',
    at: 'wrenchtries.ts name',
    file: 'src/app/wrenchtries.ts',
    line: "const name = h('input', { type: 'text', class: 'dlg-input', maxlength: '60', autocomplete: 'off' });",
    kind: '글 칸 input[text](제 공구의 이름)',
    seen: '감싼 label.fit-field 안 「제 공구의 이름」',
    form: '60자까지. 비었으면 까닭을 적고 남기지 않음',
    ga: 'pass',
    na: 'none',
    da: 'none',
    basis: 'label',
    site242: 'src/app/wrenchtries.ts input.dlg-input[text]',
    sel: '.wrench-own label.fit-field input',
    undrawn: true,
    find: (el) => [el.parentElement?.querySelector(':scope > span')],
    proof: [['src/app/wrenchtries.ts', "h('label', { class: 'fit-field' }, span('제 공구의 이름'), name)"]],
  },
  {
    id: 'F91',
    at: 'wrenchtries.ts pick',
    file: 'src/app/wrenchtries.ts',
    line: "const pick = h('select', { class: 'dlg-select' });",
    kind: '고르기 select(어느 공구로 남길지)',
    seen: '감싼 label.fit-field 안 「어느 공구」',
    form: '고르기',
    ga: 'pass',
    na: 'none',
    da: 'none',
    basis: 'label',
    site242: 'src/app/wrenchtries.ts select.dlg-select[select]',
    sel: '.wrench-own label.fit-field select',
    undrawn: true,
    find: (el) => [el.parentElement?.querySelector(':scope > span')],
    proof: [['src/app/wrenchtries.ts', "h('label', { class: 'fit-field' }, span('어느 공구'), pick)"]],
  },
  // 609차: 조일 공구를 열어야 나와 이 틀에는 그리지 않는다(wrenchview609가 그린다)
  {
    id: 'F80',
    at: 'wrenchview.ts only',
    file: 'src/app/wrenchview.ts',
    line: "const only = h('input', { type: 'checkbox' });",
    kind: '확인 칸 input[checkbox](바로 조일 수 없는 것만 보기)',
    seen: '감싼 label.check 안 「바로 조일 수 없는 것만 보기」',
    form: '켬·끔',
    ga: 'pass',
    na: 'none',
    da: 'none',
    basis: 'label',
    site242: 'src/app/wrenchview.ts input[checkbox]',
    sel: '.wrench label.check input',
    undrawn: true,
    find: (el) => [el.parentElement?.querySelector(':scope > span')],
    proof: [['src/app/wrenchview.ts', "h('label', { class: 'check' }, only, span('바로 조일 수 없는 것만 보기')),"]],
  },
  // 593차: 체결 부품을 찾아야 나와 이 틀에는 그리지 않는다(fastview593이 그린다)
  {
    id: 'F32',
    at: 'fastview.ts only',
    file: 'src/app/fastview.ts',
    line: "const only = h('input', { type: 'checkbox' });",
    kind: '확인 칸 input[checkbox](살펴볼 것만 보기)',
    seen: '감싼 label.check 안 「살펴볼 것만 보기」',
    form: '켬·끔',
    ga: 'pass',
    na: 'none',
    da: 'none',
    basis: 'label',
    site242: 'src/app/fastview.ts input[checkbox]',
    sel: '.fit-limits ~ label.check input',
    undrawn: true,
    find: (el) => [el.parentElement?.querySelector(':scope > span')],
    proof: [['src/app/fastview.ts', "h('label', { class: 'check' }, only, span('살펴볼 것만 보기')),"]],
  },
  // 596차: 두께와 구배를 열어야 나와 이 틀에는 그리지 않는다(moldview596이 그린다)
  {
    id: 'F35',
    at: 'moldview.ts select',
    file: 'src/app/moldview.ts',
    line: "const s = h('select', { class: 'dlg-select' }, ...list.map(",
    kind: '고르기 칸 select.dlg-select(재는 것 · 재는 법 · 빼는 방향)',
    seen: '감싼 label.fit-field 안 「재는 것」 · 「재는 법」 · 「빼는 방향」',
    form: '정한 것 가운데 고르기',
    ga: 'pass',
    na: 'none',
    da: 'none',
    basis: 'label',
    site242: 'src/app/moldview.ts select.dlg-select[select]',
    sel: '.mold .fit-field select',
    undrawn: true,
    find: (el) => [el.parentElement?.querySelector(':scope > span')],
    proof: [['src/app/moldview.ts', "return h('label', { class: 'fit-field' }, h('span', {}, label), s);"]],
  },
  // 597차: 움직여 보기를 열어야 나와 이 틀에는 그리지 않는다(moveview597이 그린다)
  {
    id: 'F36',
    at: 'moveview.ts select',
    file: 'src/app/moveview.ts',
    line: "const s = h('select', { class: 'dlg-select' }, ...list.map(([v, text]) => h('option', { value: v }, text))) as HTMLSelectElement;",
    kind: '고르기 칸 select.dlg-select(움직임 · 축)',
    seen: '감싼 label.fit-field 안 「움직임」 · 「도는 축」',
    form: '정한 것 가운데 고르기',
    ga: 'pass',
    na: 'none',
    da: 'none',
    basis: 'label',
    site242: 'src/app/moveview.ts select.dlg-select[select]',
    sel: '.move .fit-field select',
    undrawn: true,
    find: (el) => [el.parentElement?.querySelector(':scope > span')],
    proof: [['src/app/moveview.ts', "return h('label', { class: 'fit-field' }, h('span', {}, label), s);"]],
  },
  {
    id: 'F37',
    at: 'moveview.ts range',
    file: 'src/app/moveview.ts',
    line: "const range = h('input', { type: 'range', class: 'move-slider',",
    kind: '막대 input[range](움직이는 막대)',
    seen: '바로 위 값 칸의 이름표 「돌린 각 (°)」 · 「민 길이 (mm)」',
    form: '범위 안의 값',
    ga: 'pass',
    na: 'none',
    da: 'none',
    basis: 'beside',
    site242: 'src/app/moveview.ts input.move-slider[range]',
    sel: '.move-slider',
    undrawn: true,
    find: (el) => [el.parentElement?.querySelector('.move-num > span')],
    proof: [['src/app/moveview.ts', "'aria-label': turn ? '돌린 각' : '민 길이' }) as HTMLInputElement;"]],
  },
  {
    id: 'F38',
    at: 'moveview.ts num',
    file: 'src/app/moveview.ts',
    line: "const num = h('input', { type: 'number', class: 'dlg-input', step: 'any', autocomplete: 'off' }) as HTMLInputElement;",
    kind: '숫자 칸 input[number](지금 각 · 길이)',
    seen: '감싼 label.move-num 안 「돌린 각 (°)」 · 「민 길이 (mm)」',
    form: '수. 범위 밖이면 가장 가까운 끝',
    ga: 'pass',
    na: 'none',
    da: 'none',
    basis: 'label',
    site242: 'src/app/moveview.ts input.dlg-input[number]',
    sel: '.move-num input',
    undrawn: true,
    find: (el) => [el.parentElement?.querySelector(':scope > span')],
    proof: [['src/app/moveview.ts', 'num.value = this.entry(this.now);']],
  },
  {
    id: 'F39',
    at: 'moveview.ts box',
    file: 'src/app/moveview.ts',
    line: "const box = h('input', { type: 'checkbox' }) as HTMLInputElement;",
    kind: '확인 칸 input[checkbox](함께 움직일 부품)',
    seen: '감싼 label.check 안 부품의 이름과 까닭',
    form: '켬',
    ga: 'pass',
    na: 'none',
    da: 'none',
    basis: 'label',
    site242: 'src/app/moveview.ts input[checkbox]',
    sel: '.move-with .check input',
    undrawn: true,
    find: (el) => [el.parentElement?.querySelector(':scope > span')],
    proof: [['src/app/moveview.ts', "return [h('label', { class: 'check' }, box, h('span', {}, placeName(this.d, id)),"]],
  },
  // 599차: 공차 쌓기를 열어야 나와 이 틀에는 그리지 않는다(stackview599가 그린다)
  {
    id: 'F44',
    at: 'stackview.ts input',
    file: 'src/app/stackview.ts',
    line: "const x = h('input', { type: 'text', class: 'dlg-input', value, autocomplete: 'off', spellcheck: 'false', ...(hint ? { placeholder: hint } : {}), ...(full ? { 'aria-label': full } : {}) }) as HTMLInputElement;",
    kind: '글 칸 input.dlg-input[text](공차 · 잰 값 · 요구하는 틈)',
    seen: '감싼 label.fit-field 안 「공차」 · 「잰 값」 · 「요구하는 틈 최소」 …',
    form: '공차는 ±0.1 꼴(아니면 칸 밑에 세 꼴을 적은 까닭)',
    ga: 'pass',
    na: 'none',
    da: 'none',
    basis: 'label',
    site242: 'src/app/stackview.ts input.dlg-input[text]',
    sel: '.stk .fit-field input',
    undrawn: true,
    find: (el) => [el.parentElement?.querySelector(':scope > span')],
    proof: [['src/app/stackview.ts', "return h('label', { class: 'fit-field' }, h('span', {}, label), x);"]],
  },
  {
    id: 'F45',
    at: 'stackview.ts way',
    file: 'src/app/stackview.ts',
    line: "const way = h('select', { class: 'dlg-select' }, ...([['auto', '평면에 수직'], ['out', '평면에 수직 · 바깥 길이'], ['x', 'X'], ['y', 'Y'], ['z', 'Z']] as const).map(([v, text]) => h('option', { value: v }, text))) as HTMLSelectElement;",
    kind: '고르기 칸 select.dlg-select(틈을 재는 방향)',
    seen: '감싼 label.fit-field 안 「틈을 재는 방향」',
    form: '정한 것 가운데 고르기',
    ga: 'pass',
    na: 'none',
    da: 'none',
    basis: 'label',
    site242: 'src/app/stackview.ts select.dlg-select[select]',
    sel: '.stk .fit-field select',
    undrawn: true,
    find: (el) => [el.parentElement?.querySelector(':scope > span')],
    proof: [['src/app/stackview.ts', "h('span', {}, '틈을 재는 방향'), way)"]],
  },
  {
    id: 'F46',
    at: 'stackview.ts check',
    file: 'src/app/stackview.ts',
    line: "const box = h('input', { type: 'checkbox' }) as HTMLInputElement;",
    kind: '확인 칸 input[checkbox](제곱합도 보기 · 곧게 잰 거리에 붙은 공차)',
    seen: '감싼 label.check 안의 글',
    form: '켬',
    ga: 'pass',
    na: 'none',
    da: 'none',
    basis: 'label',
    site242: 'src/app/stackview.ts input[checkbox]',
    sel: '.stk .check input',
    undrawn: true,
    find: (el) => [el.parentElement?.querySelector(':scope > span')],
    proof: [['src/app/stackview.ts', "return h('label', { class: 'check' }, box, h('span', {}, ...head, h('span', {}, text)));"]],
  },
  // 624차: 직접 넣은 줄의 이름, 파일의 치수와 형상 가운데 셈할 값(stackview599가 그린다)
  {
    id: 'F624',
    at: 'stackview.ts extra',
    file: 'src/app/stackview.ts',
    line: "const name = h('input', { type: 'text', class: 'dlg-input', value: x.name, autocomplete: 'off',",
    kind: '글 칸 input.dlg-input[text](직접 넣은 줄의 이름)',
    seen: '감싼 label.fit-field 안 「+1 이름」',
    form: '아무 글',
    ga: 'pass',
    na: 'none',
    da: 'none',
    basis: 'label',
    site242: 'src/app/stackview.ts input.dlg-input[text]',
    sel: '.stk [data-extra] .prop-row input',
    undrawn: true,
    find: (el) => [el.parentElement?.querySelector(':scope > span')],
    proof: [['src/app/stackview.ts', "h('span', {}, h('b', { class: 'num' }, no), ' ', h('span', {}, '이름')), name)"]],
  },
  {
    id: 'F625',
    at: 'stackview.ts which',
    file: 'src/app/stackview.ts',
    line: "const pick = h('select', { class: 'dlg-select', 'aria-label': `치수 ${no}의 공칭` },",
    kind: '고르기 칸 select.dlg-select(파일과 형상 가운데 셈할 값)',
    seen: '감싼 label.fit-field 안 「파일의 치수와 형상이 다릅니다. 셈할 값」',
    form: '정한 것 가운데 고르기',
    ga: 'pass',
    na: 'none',
    da: 'none',
    basis: 'label',
    site242: 'src/app/stackview.ts select.dlg-select[select]',
    sel: '.stk .fit-field select',
    undrawn: true,
    find: (el) => [el.parentElement?.querySelector(':scope > span')],
    proof: [['src/app/stackview.ts', "h('span', {}, '파일의 치수와 형상이 다릅니다. 셈할 값'), pick)"]],
  },
  // 600차: 기억할 사슬의 이름, 3D에 화살표 보이기, 검사표의 시료(stackview600이 그린다)
  {
    id: 'F53',
    at: 'stackview.ts name',
    file: 'src/app/stackview.ts',
    line: "const x = h('input', { type: 'text', class: 'dlg-input', value: this.name1, autocomplete: 'off', spellcheck: 'false' }) as HTMLInputElement;",
    kind: '글 칸 input.dlg-input[text](기억할 사슬의 이름)',
    seen: '감싼 label.fit-field 안 「사슬 이름」',
    form: '아무 글(비면 칸 밑에 까닭)',
    ga: 'pass',
    na: 'none',
    da: 'none',
    basis: 'label',
    site242: 'src/app/stackview.ts input.dlg-input[text]',
    sel: '.stk .fit-field input',
    undrawn: true,
    find: (el) => [el.parentElement?.querySelector(':scope > span')],
    proof: [['src/app/stackview.ts', "h('span', {}, '사슬 이름'), x)"]],
  },
  {
    id: 'F54',
    at: 'stackview.ts tags',
    file: 'src/app/stackview.ts',
    line: "const tags = h('input', { type: 'checkbox' }) as HTMLInputElement;",
    kind: '확인 칸 input[checkbox](3D에 화살표 보이기)',
    seen: '감싼 label.check 안 「3D에 화살표 보이기」',
    form: '켬',
    ga: 'pass',
    na: 'none',
    da: 'none',
    basis: 'label',
    site242: 'src/app/stackview.ts input[checkbox]',
    sel: '.stk .check input',
    undrawn: true,
    find: (el) => [el.parentElement?.querySelector(':scope > span')],
    proof: [['src/app/stackview.ts', "tags, h('span', {}, '3D에 화살표 보이기'))"]],
  },
  {
    id: 'F55',
    at: 'stackview.ts sample',
    file: 'src/app/stackview.ts',
    line: "const pick = h('select', { class: 'dlg-select' }, ...this.samples.map((n, i) => h('option', { value: String(i) }, `#${i + 1}${n ? ` ${n}` : ''}`))) as HTMLSelectElement;",
    kind: '고르기 칸 select.dlg-select(검사표의 시료)',
    seen: '감싼 label.fit-field 안 「시료」',
    form: '있는 것 가운데 고르기',
    ga: 'pass',
    na: 'none',
    da: 'none',
    basis: 'label',
    site242: 'src/app/stackview.ts select.dlg-select[select]',
    sel: '.stk .fit-field select',
    undrawn: true,
    find: (el) => [el.parentElement?.querySelector(':scope > span')],
    proof: [['src/app/stackview.ts', "h('span', {}, '시료'), pick)"]],
  },
  // 598차: 검사표를 열어야 나와 이 틀에는 그리지 않는다(inspectview598이 그린다)
  {
    id: 'F40',
    at: 'inspectview.ts input',
    file: 'src/app/inspectview.ts',
    line: "return h('input', { type: 'text', class: 'dlg-input', value, autocomplete: 'off', spellcheck: 'false', ...more });",
    kind: '글 칸 input.dlg-input[text](공차 · 잰 값 · 시료와 표의 이름 · 공칭)',
    seen: '감싼 label.fit-field 안 「공차 (mm)」 · 「잰 값 (mm)」 …',
    form: '공차는 ±0.1 꼴(아니면 칸 밑에 다섯 꼴을 적은 까닭)',
    ga: 'pass',
    na: 'none',
    da: 'none',
    basis: 'label',
    site242: 'src/app/inspectview.ts input.dlg-input[text]',
    sel: '.insp .fit-field input',
    undrawn: true,
    find: (el) => [el.parentElement?.querySelector(':scope > span')],
    proof: [['src/app/inspectview.ts', "return h('label', { class: 'fit-field' }, h('span', {}, h('span', {}, label), tail), x);"]],
  },
  {
    id: 'F41',
    at: 'inspectview.ts select',
    file: 'src/app/inspectview.ts',
    line: "const s = h('select', { class: 'dlg-select' }, ...list.map(([v, text]) => h('option', { value: v }, text)));",
    kind: '고르기 칸 select.dlg-select(시료 · 그림 놓기)',
    seen: '감싼 label.fit-field 안 「값을 적을 시료」 · 「그림 놓기」',
    form: '정한 것 가운데 고르기',
    ga: 'pass',
    na: 'none',
    da: 'none',
    basis: 'label',
    site242: 'src/app/inspectview.ts select.dlg-select[select]',
    sel: '.insp .fit-field select',
    undrawn: true,
    find: (el) => [el.parentElement?.querySelector(':scope > span')],
    proof: [['src/app/inspectview.ts', "this.field('값을 적을 시료', pick)"]],
  },
  {
    id: 'F42',
    at: 'inspectview.ts general',
    file: 'src/app/inspectview.ts',
    line: "const box = h('textarea', { class: 'dlg-input insp-general', rows: '4', spellcheck: 'false', placeholder: '0.5 6 0.1\\n6 30 0.2\\n30 120 0.3', 'aria-label': '일반 공차의 표' });",
    kind: '글 칸 textarea(일반 공차의 표)',
    seen: '접이 칸의 제목 「일반 공차」와 바로 위의 안내 줄',
    form: '한 줄에 초과 · 이하 · ± 값(안내 줄에)',
    ga: 'pass',
    na: 'none',
    da: 'none',
    basis: 'beside',
    site242: 'src/app/inspectview.ts textarea[textarea]',
    sel: '.insp-general',
    undrawn: true,
    find: (el) => [el.parentElement?.querySelector(':scope > summary')],
    proof: [['src/app/inspectview.ts', '한 줄에 초과, 이하, ± 값을 적으십시오.']],
  },
  {
    id: 'F43',
    at: 'inspectview.ts tags',
    file: 'src/app/inspectview.ts',
    line: "const tags = h('input', { type: 'checkbox' });",
    kind: '확인 칸 input[checkbox](3D에 번호 보이기)',
    seen: '감싼 label.check 안 「3D에 번호 보이기」',
    form: '켬',
    ga: 'pass',
    na: 'none',
    da: 'none',
    basis: 'label',
    site242: 'src/app/inspectview.ts input[checkbox]',
    sel: '.insp .check input',
    undrawn: true,
    find: (el) => [el.parentElement?.querySelector(':scope > span')],
    proof: [['src/app/inspectview.ts', "h('label', { class: 'check' }, tags, h('span', {}, '3D에 번호 보이기'))"]],
  },
  // 592차: 가공 견적의 대화 상자를 열어야 나와 이 틀에는 그리지 않는다(quoteview592가 그린다)
  {
    id: 'F30',
    at: 'quoteview.ts field',
    file: 'src/app/quoteview.ts',
    line: "const num = h('input', { type: 'number', class: 'dlg-input', step: 'any', min: '0'",
    kind: '숫자 칸 input.dlg-input[number](가공 견적의 값 다섯과 여유)',
    seen: '감싼 label.fit-field 안 「소재 1 kg」 · 「자르는 길이 1 m」 · 「구멍 1개」 · 「굽힘 1곳」 · 「부품 1개」 · 「여유(한쪽) (mm)」',
    form: '0 이상의 수(아니면 까닭 글이 말함), 비우면 「값 없음」',
    ga: 'pass',
    na: 'pass',
    da: 'none',
    basis: 'label',
    site242: 'src/app/quoteview.ts input.dlg-input[number]',
    sel: '.quote .fit-field input',
    undrawn: true,
    find: (el) => [el.parentElement?.querySelector(':scope > span')],
    proof: [['src/app/quoteview.ts', "return h('label', { class: 'fit-field' }, h('span', {}, h('span', {}, label), tail), num);"]],
  },
  {
    id: 'F31',
    at: 'quoteview.ts line',
    file: 'src/app/quoteview.ts',
    line: "const cb = h('input', { type: 'checkbox' });",
    kind: '확인 칸 input[checkbox](견적에 넣을 부품)',
    seen: '감싼 label.set-row 안 번호 · 이름 · 개수',
    form: '켬·끔',
    ga: 'pass',
    na: 'none',
    da: 'none',
    basis: 'label',
    site242: 'src/app/quoteview.ts input[checkbox]',
    sel: '.quote .set-row input',
    undrawn: true,
    find: (el) => [el.parentElement?.querySelector('.set-name')],
    proof: [['src/app/quoteview.ts', "h('label', { class: 'set-row' }, cb, h('span', { class: 'set-no num' }, String(r.no)),"]],
  },
  // 590차: 부품 도면 한 벌의 대화 상자를 열어야 나와 이 틀에는 그리지 않는다(drawset590이 그린다)
  {
    id: 'F26',
    at: 'drawset.ts line',
    file: 'src/app/drawset.ts',
    line: "const cb = h('input', { type: 'checkbox' });",
    kind: '확인 칸 input[checkbox](도면을 그릴 부품)',
    seen: '감싼 label.set-row 안 부품의 번호 · 이름 · 개수',
    form: '켬·끔',
    ga: 'pass',
    na: 'none',
    da: 'none',
    basis: 'label',
    site242: 'src/app/drawset.ts input[checkbox]',
    sel: 'label.set-row > input[type=checkbox]',
    undrawn: true,
    find: (el) => [el.parentElement?.querySelector(':scope > .set-name')],
    proof: [['src/app/drawset.ts', "h('label', { class: 'set-row' }, cb, h('span', { class: 'set-no num' }, no),"]],
  },
  {
    id: 'F27',
    at: 'drawset.ts find',
    file: 'src/app/drawset.ts',
    line: "const find = h('input', { type: 'search', class: 'dlg-input'",
    kind: '찾기 칸 input.dlg-input[search](부품 찾기)',
    seen: '감싼 label.dlg-row 안 「이름·번호로 찾기」',
    form: '어떤 글도 받음(받는 꼴 없음 — 빈 칸 = 모두)',
    ga: 'pass',
    na: 'none',
    da: 'none',
    basis: 'label',
    site242: 'src/app/drawset.ts input.dlg-input[search]',
    sel: '.set-pick input[type=search]',
    undrawn: true,
    find: (el) => [el.parentElement?.querySelector(':scope > span')],
    proof: [['src/app/drawset.ts', "h('label', { class: 'dlg-row' }, h('span', { class: 'dlg-label' }, '이름·번호로 찾기'), find)"]],
  },
  // 578차: 단면을 더해야 나와 이 틀에는 그리지 않는다(cutlist574가 그린다)
  {
    id: 'F23',
    at: 'cutlist.ts halfRow',
    file: 'src/app/cutlist.ts',
    line: "const sel = h('select', { class: 'dlg-select cut-half'",
    kind: '고르기 칸 select.dlg-select.cut-half(단면마다 온단면 · 반단면)',
    seen: '고른 값이 곧 그리는 법의 이름(「온단면」 · 「반단면 — 오른쪽을 자름」)이고 바로 위에 그 단면의 이름 「A–A」',
    form: '목록에서만 고름',
    ga: 'pass',
    na: 'none',
    da: 'none',
    basis: 'value',
    site242: 'src/app/cutlist.ts select[select]',
    sel: 'select.cut-half',
    undrawn: true,
    find: (el) => [el.closest('li')?.querySelector(':scope > b')],
    proof: [['src/app/cutlist.ts', "['full', '온단면', null],"]],
  },
  // 628차: 여러 가닥의 배선을 열어야 나와 이 틀에는 그리지 않는다(wiresview628이 그린다)
  {
    id: 'F107',
    at: 'wiresview.ts tag',
    file: 'src/app/wiresview.ts',
    line: "const input = h('input', { type: 'text', class: 'dlg-input', value: t.tag,",
    kind: '글 칸 input.dlg-input[text](끝의 이름)',
    seen: '감싼 label.fit-field 안 줄의 이름과 어느 끝인지, 부품의 이름',
    form: '비우지 못함(어떤 글도 받음)',
    ga: 'pass',
    na: 'none',
    da: 'none',
    basis: 'label',
    site242: 'src/app/wiresview.ts input.dlg-input[text]',
    sel: '.hose-wires label.fit-field > input[type=text]',
    undrawn: true,
    find: (el) => [el.parentElement?.querySelector(':scope > span')],
    proof: [['src/app/wiresview.ts', "return h('label', { class: 'fit-field' }, h('span', {}, span(host.title(a.run))"]],
  },
  {
    id: 'F108',
    at: 'wiresview.ts adder',
    file: 'src/app/wiresview.ts',
    line: "const text = (label: string, more: Record<string, string> = {}): HTMLInputElement => h('input', { type: 'text', class: 'dlg-input',",
    kind: '글 칸 input.dlg-input[text](더할 가닥의 이름 · 지름 · 굽힘 반지름)',
    seen: '감싼 label.fit-field 안 「이름」 · 「바깥 지름」 · 「굽힘 반지름」',
    form: '지름과 반지름은 0보다 큰 수(비워도 됨)',
    ga: 'pass',
    na: 'none',
    da: 'none',
    basis: 'label',
    site242: 'src/app/wiresview.ts input.dlg-input[text]',
    sel: '.hose-wires [role=group] label.fit-field > input[type=text]',
    undrawn: true,
    find: (el) => [el.parentElement?.querySelector(':scope > span')],
    proof: [['src/app/wiresview.ts', "cell('이름', name), cell('바깥 지름', od), cell('굽힘 반지름', bend)"]],
  },
  {
    id: 'F109',
    at: 'wiresview.ts table',
    file: 'src/app/wiresview.ts',
    line: "const box = h('textarea', { class: 'dlg-input insp-general', rows: '5',",
    kind: '글 칸 textarea(가닥의 표)',
    seen: '바로 위의 제목 「가닥의 표」와 바로 밑의 안내 줄',
    form: '한 줄에 한 가닥씩 이름; 첫 끝; 뒤 끝; 바깥 지름; 굽힘 반지름(안내 줄에)',
    ga: 'pass',
    na: 'none',
    da: 'none',
    basis: 'beside',
    site242: 'src/app/wiresview.ts textarea[textarea]',
    sel: '.hose-wires .insp-general',
    undrawn: true,
    find: (el) => [el.previousElementSibling],
    proof: [['src/app/wiresview.ts', "한 줄에 한 가닥씩 이름; 첫 끝; 뒤 끝; 바깥 지름; 굽힘 반지름을 적습니다."]],
  },
  // 626차: 호스와 케이블을 열어야 나와 이 틀에는 그리지 않는다(hoseview626이 그린다)
  {
    id: 'F105',
    at: 'hoseview.ts name',
    file: 'src/app/hoseview.ts',
    line: "const name = h('input', { type: 'text', class: 'dlg-input', value: r.name,",
    kind: '글 칸 input.dlg-input[text](줄의 이름)',
    seen: '감싼 label.fit-field 안 「줄의 이름」',
    form: '어떤 글도 받음(비우면 「줄 1」)',
    ga: 'pass',
    na: 'none',
    da: 'none',
    basis: 'label',
    site242: 'src/app/hoseview.ts input.dlg-input[text]',
    sel: '[data-hose] label.fit-field > input[type=text]',
    undrawn: true,
    find: (el) => [el.parentElement?.querySelector(':scope > span')],
    proof: [['src/app/hoseview.ts', "h('label', { class: 'fit-field' }, span('줄의 이름'), name)"]],
  },
  // 626차: 밖에서 보이지 않는 부품을 찾아야 나온다(scrubview625가 그린다)
  {
    id: 'F106',
    at: 'scrubview.ts hidden',
    file: 'src/app/scrubview.ts',
    line: "const box = h('input', { type: 'checkbox' });",
    kind: '확인 칸 input[checkbox](보이지 않는 부품을 뺄지)',
    seen: '감싼 label.set-row 안 부품의 이름과 까닭',
    form: '켬·끔',
    ga: 'pass',
    na: 'none',
    da: 'none',
    basis: 'label',
    site242: 'src/app/scrubview.ts input[checkbox]',
    sel: '.scrub-seen label.set-row > input',
    undrawn: true,
    find: (el) => [el.parentElement?.querySelector(':scope > .set-name')],
    proof: [['src/app/scrubview.ts', "h('label', { class: 'set-row' }, box,"]],
  },
  // 625차: 대화 상자를 열어야 나와 이 틀에는 그리지 않는다(scrubview625가 그린다)
  {
    id: 'F102',
    at: 'scrubview.ts title',
    file: 'src/app/scrubview.ts',
    line: "const title = h('input', { type: 'text', class: 'dlg-input', value: memory.title",
    kind: '글 칸 input.dlg-input[text](새 조립의 이름)',
    seen: '감싼 label.dlg-row 안 「새 조립의 이름」과 밑의 안내(aria-describedby)',
    form: '어떤 글도 받음(비우면 assembly)',
    ga: 'pass',
    na: 'none',
    da: 'none',
    basis: 'label',
    site242: 'src/app/scrubview.ts input.dlg-input[text]',
    sel: 'label.dlg-row > input[aria-describedby=scrub-title-hint]',
    undrawn: true,
    find: (el) => [el.parentElement?.querySelector(':scope > .dlg-label')],
    proof: [['src/app/scrubview.ts', "h('label', { class: 'dlg-row' }, h('span', { class: 'dlg-label' }, '새 조립의 이름'), title,"]],
  },
  // 587차: 조립 차례의 목록을 열어야 나와 이 틀에는 그리지 않는다(order587이 그린다)
  {
    id: 'F24',
    at: 'stepview.ts row',
    file: 'src/app/stepview.ts',
    line: "const note = h('input', { type: 'text', class: 'dlg-input steps-note'",
    kind: '글 칸 input.dlg-input.steps-note[text](조립 단계마다 할 일)',
    seen: '감싼 label.steps-todo 안 「할 일」',
    form: '어떤 글도 받음',
    ga: 'pass',
    na: 'none',
    da: 'none',
    basis: 'label',
    site242: 'src/app/stepview.ts input[text]',
    sel: 'label.steps-todo > input[type=text]',
    undrawn: true,
    find: (el) => [el.parentElement?.querySelector(':scope > span')],
    proof: [['src/app/stepview.ts', "h('label', { class: 'steps-todo' }, h('span', {}, '할 일'), note)"]],
  },
];

/** placeholder 줄(`git grep -n placeholder -- src` — 5줄) */
const PLACEHOLDERS: [file: string, line: string, what: string][] = [
  [I18N, "for (const name of ['title','aria-label','aria-description','placeholder','alt'])", '번역층이 옮기는 속성 목록(칸 아님)'],
  [I18N, "attributeFilter:['title','aria-label','aria-description','placeholder','alt','href']", '번역층이 지켜보는 속성(칸 아님)'],
  [PANEL, 'placeholder: tip,', 'F9 이름 거르기 — 돋보기·묶음 제목과 함께(자리 글만이 아님)'],
  [PROPS, "placeholder: 'g/cm³' })", 'F13 밀도 — 보이는 이름표가 단위를 이미 품음(덧붙임)'],
  [APP, "placeholder: 'https://'", 'F17 파일 주소 — 보이는 이름표·안내 글이 따로(자리 글만이 아님)'],
  ['src/app/inspectview.ts', "{ placeholder: '±0.1',", 'F40 검사표의 공차 — 보이는 이름표가 따로(적는 꼴을 덧붙임)'],
  ['src/app/inspectview.ts', "placeholder: '0.5 6 0.1", 'F42 일반 공차의 표 — 접이 칸의 제목과 안내 줄이 따로(적는 꼴을 덧붙임)'],
  ['src/app/wiresview.ts', "placeholder: 'W1; E1; E2; 1.8; 10", 'F109 가닥의 표 — 제목과 안내 줄이 따로(적는 꼴을 덧붙임, 628차)'],
  ['src/app/oringpane.ts', "placeholder: '±0.05',", 'F114 O링 자리의 공차 — 보이는 이름표가 따로(적는 꼴을 덧붙임, 629차)'],
  ['src/app/oringpane.ts', 'box.placeholder = f.num(', 'O링의 안지름과 굵기(findgroup.ts의 칸) — 보이는 이름표가 따로(비우면 쓰는 그린 크기를 덧붙임, 629차)'],
  ['src/app/stackview.ts', '{ placeholder: hint }', 'F44 공차 쌓기의 공차 — 보이는 이름표가 따로(적는 꼴 ±0.1을 덧붙임)'],
  ['src/app/pinchview.ts', "placeholder: own ? p.name : ''", 'F100 볼 몸의 이름 — 보이는 이름표가 따로(비우면 쓰는 이름을 덧붙임, 619차)'],
  ['src/app/quoteview.ts', "placeholder: tail ? '0' : NONE", 'F30 가공 견적의 값 — 보이는 이름표가 따로(비우면 무엇인지 덧붙임)'],
  ['src/app/styles.css', 'input::placeholder {', '자리 글 색(대비 — 칸 아님)'],
  ['src/app/styles.css', '.tree-filter::placeholder {', '542차: 이름 거르기 자리 글 크기(손가락 기기 — 칸 아님)'],
];

// ───────────────────────── 스타일시트(display:none 규칙 — 미디어와 함께) ─────────────────────────

interface Rule {
  sel: string;
  body: string;
  /** 둘러싼 @규칙 머리(없으면 '') */
  media: string;
}
/** 규칙 목록(주석 뺌 — 중첩 @media 안 규칙은 그 머리를 media로) */
function cssRules(css: string): Rule[] {
  const t = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out: Rule[] = [];
  const stack: { pre: string; at: number }[] = [];
  let last = 0;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (c === '{') {
      stack.push({ pre: t.slice(last, i).trim(), at: i + 1 });
      last = i + 1;
    } else if (c === '}') {
      const b = stack.pop();
      if (b && !b.pre.startsWith('@')) out.push({ sel: b.pre, body: t.slice(b.at, i), media: stack.map((s) => s.pre).join(' ') });
      last = i + 1;
    } else if (c === ';' && !stack.length) last = i + 1;
  }
  return out;
}
/** 쉼표로 가른 선택자(괄호 안 쉼표는 그대로) */
function splitSel(s: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = '';
  for (const ch of s) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === ',' && !depth) {
      out.push(cur.trim());
      cur = '';
    } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}
interface Hider {
  sel: string;
  media: string;
}
const hidersOf = (rules: Rule[]): Hider[] =>
  rules.filter((r) => /display:\s*none/.test(r.body)).flatMap((r) => splitSel(r.sel).filter((s) => !s.includes('::')).map((sel) => ({ sel, media: r.media })));
const HIDERS = hidersOf(cssRules(read('src/app/styles.css')));
const PHONE = 'max-width: 759.98px';
/** jsdom이 읽지 못한 선택자(:has 등 — 근거 칸 갈래 이름이 들지 않아야 함) */
const skipped = new Set<string>();
const matchesSafe = (el: Element, sel: string): boolean => {
  try {
    return el.matches(sel);
  } catch {
    skipped.add(sel);
    return false;
  }
};
/** el(과 stop 밑 조상)을 숨기는 규칙(display:none·.sr-only) */
function hiddenBy(el: Element, stop: Element | null, hiders: Hider[] = HIDERS): Hider[] {
  const out: Hider[] = [];
  for (let n: Element | null = el; n && n !== stop; n = n.parentElement) {
    for (const x of hiders) if (matchesSafe(n, x.sel)) out.push(x);
    if (n.matches('.sr-only')) out.push({ sel: '.sr-only', media: '' });
  }
  return out;
}
/** 두 마디의 가장 가까운 공통 조상 */
function common(a: Element, b: Element): Element | null {
  const up = new Set<Element>();
  for (let n: Element | null = b; n; n = n.parentElement) up.add(n);
  for (let n: Element | null = a; n; n = n.parentElement) if (up.has(n)) return n;
  return null;
}

// ───────────────────────── 보이는 글 ─────────────────────────

/** 보이는 글에서 빼는 것(아이콘·aria-hidden·숨은 글·숨긴 칸·입력 칸 값 — 241차 labelname241과 같은 꼴) */
const UNSEEN = 'svg, input, select, textarea, [aria-hidden="true"], [hidden], .sr-only';
function seenText(n: Node): string {
  if (n.nodeType === Node.TEXT_NODE) return n.nodeValue ?? '';
  if (!(n instanceof Element) || n.matches(UNSEEN)) return '';
  return [...n.childNodes].map(seenText).join('');
}
const plain = (s: string): string => s.replace(/\p{Cf}/gu, '').replace(/\s+/g, ' ').trim();
const SEARCH = icon('search', 15).innerHTML;
/** 근거 칸의 보이는 글(돋보기 아이콘이면 「⌕」) */
const basisText = (e: Element): string =>
  e instanceof SVGElement ? (e.classList.contains('icon') && e.innerHTML === SEARCH ? '⌕' : '') : plain([...e.childNodes].map(seenText).join(''));
const tagOf = (el: Element): string => `${el.localName}${[...el.classList].map((c) => `.${c}`).join('')}${el instanceof HTMLInputElement ? `[${el.type}]` : ''}`;

interface Cell {
  el: Element;
  row: Row;
  /** 근거 칸 글(차례대로) */
  texts: string[];
  /** 근거 칸이 없음·글이 빔·허락 밖 규칙이 숨김 — 까닭 */
  bad: string[];
  /** 모든 너비에서 보이는 근거 칸 수 */
  always: number;
  /** 근거를 숨긴 휴대폰 규칙(허락된 것) */
  phone: string[];
}
/** 그린 칸 감사: 칸마다 표 줄 하나, 근거 칸이 보이는 글을 품고 허락 밖 규칙이 숨기지 않으며 늘 보이는 근거가 하나 남는다 */
function audit(root: ParentNode, hiders: Hider[] = HIDERS): { cells: Cell[]; unknown: string[] } {
  const cells: Cell[] = [];
  const unknown: string[] = [];
  for (const el of root.querySelectorAll('input, select, textarea, [contenteditable]')) {
    const rows = ROWS.filter((r) => r.sel && el.matches(r.sel));
    if (rows.length !== 1) {
      unknown.push(`${tagOf(el)} ×${rows.length}`);
      continue;
    }
    const row = rows[0]!;
    const cell: Cell = { el, row, texts: [], bad: [], always: 0, phone: [] };
    cells.push(cell);
    if (row.basis === 'out') {
      // 숨은 파일 칸: 숨김·화면 읽기 밖·Tab 밖(단추가 엶)
      if (!((el as HTMLElement).hidden && el.getAttribute('aria-hidden') === 'true' && el.getAttribute('tabindex') === '-1')) cell.bad.push('숨은 칸이 아님');
      continue;
    }
    for (const e of row.find!(el)) {
      if (!e) {
        cell.bad.push('근거 칸 없음');
        continue;
      }
      const text = basisText(e);
      cell.texts.push(text);
      if (!text) cell.bad.push(`${tagOf(e)} 글 없음`);
      const by = hiddenBy(e, common(e, el), hiders);
      const off = by.filter((x) => !(row.phone?.includes(x.sel) && x.media.includes(PHONE)));
      if (off.length) cell.bad.push(`${tagOf(e)} 숨김 ${off.map((x) => `${x.media} ${x.sel}`.trim()).join(' / ')}`);
      if (!by.length) cell.always++;
      else cell.phone.push(...by.map((x) => x.sel));
    }
    if (!cell.always) cell.bad.push('늘 보이는 근거 없음');
  }
  return { cells, unknown };
}

// ───────────────────────── 모형·앱 틀(241차 labelname241 꼴) ─────────────────────────

function model(): Uint8Array {
  const w = new StepText();
  const mm = w.context('mm');
  const root = w.product('asm', [w.ax2([0, 0, 0])], mm, 'SHAPE_REPRESENTATION');
  const a = cube(w, 10, [0, 0, 0], '');
  const b = cube(w, 10, [20, 0, 0], '');
  const app = w.add('APPLICATION_CONTEXT', `'mechanical design'`);
  const pc = w.add('PRODUCT_CONTEXT', `'',#${app},'mechanical'`);
  const prod = w.add('PRODUCT', `'','','',(#${pc})`);
  const form = w.add('PRODUCT_DEFINITION_FORMATION', `'','',#${prod}`);
  const pdc = w.add('PRODUCT_DEFINITION_CONTEXT', `'part definition',#${app},'design'`);
  const pd = w.add('PRODUCT_DEFINITION', `'','',#${form},#${pdc}`);
  const pds = w.add('PRODUCT_DEFINITION_SHAPE', `'','',#${pd}`);
  const origin = w.ax2([0, 0, 0]);
  const rep = w.add('ADVANCED_BREP_SHAPE_REPRESENTATION', `'',(#${a.solid},#${b.solid},#${origin}),#${mm}`);
  w.add('SHAPE_DEFINITION_REPRESENTATION', `#${pds},#${rep}`);
  w.place(root, { pd, rep, origin }, w.ax2([0, 0, 0]), '');
  w.place(root, w.product(stepString('블록'), [cube(w, 10, [40, 0, 0], '').solid], mm), w.ax2([0, 0, 0]), '');
  w.textProperty(pd, '', '', 'ACME', mm);
  w.add('PRESENTATION_LAYER_ASSIGNMENT', `'','',(#${a.solid})`);
  w.add('PRESENTATION_LAYER_ASSIGNMENT', `'L1','',(#${b.solid})`);
  return w.bytes('');
}
const BYTES = model();
const SCENE = stepToScene(BYTES, { name: 'a.stp' });
const META = SCENE.meta as unknown as StepMeta;
const GROUPS: GroupInfo[] = [...new Set(SCENE.meshes.map((m) => m.group ?? ''))].map((name) => ({ name, visible: true, count: SCENE.meshes.filter((m) => m.group === name).length }));
const KEY = `0/${META.products[0]!.children.findIndex((n) => n.name !== '블록')}`;

function stepDoc(): StepDoc {
  const d = createDoc('a.stp', BYTES.length, { scene: SCENE, ms: 1 });
  d.density = 7850;
  d.selKey = KEY;
  d.expanded = new Set(['0', KEY]);
  return d;
}
/** PMI 탭: 이름 없는 표현 PMI 하나(모두 보이기·줄 보이기 상자), 의미 PMI 하나, 저장된 보기 하나(241차 labelname241 꼴) */
const PMI_META = {
  products: [],
  pmi: {
    presentations: [{ id: 'pmi1', name: '', type: 'ANNOTATION_OCCURRENCE', stepId: 21 }],
    semantic: [{ kind: 'dimension', type: 'DIMENSIONAL_SIZE', name: 'D1', value: '10', stepId: 22, faces: [7] }],
    views: [{ id: 23, name: 'V1', target: [0, 0, 0], dir: [0, 0, 1], up: [0, 1, 0], distance: 10, projection: 'orthographic', height: 10 }],
  },
};
const pmiDoc = (): StepDoc => createDoc('p.stp', 1, { scene: { meshes: [], lines: [], meta: PMI_META }, ms: 1 } as unknown as ParseResult);

function panelOf(d: StepDoc, tab: PanelTab): HTMLElement {
  const t: Record<string, unknown> = { measuring: false, measureKind: 'points', touch: false, multiPick: false, fmt: new Fmt('mm'), isVisible: () => true, groups: () => GROUPS, setDensity: (v: number | null) => (d.density = v) };
  const host = new Proxy(t, { get: (o, k) => (k in o ? o[k as string] : () => {}) }) as unknown as PanelHost;
  const p = Object.assign(new Panel(host), { phys: PHYS, kit: { ...TV, ...PV, infoView, pmiView } });
  p.show(d);
  p.setTab(tab);
  return p.el;
}
const SNAP = { snapshotSize: ({ scale = 1 }: { scale?: number } = {}) => ({ width: 800 * scale, height: 600 * scale, scale }) } as unknown as Pick<Viewer3d, 'snapshotSize'>;
const X_SECTION = { normal: [1, 0, 0], offset: 10, axis: 'x', dir: [1, 0, 0], flip: false, position: 10, min: 0, max: 20, t: 0.5 } as unknown as SectionState;

/** 앱 틀(분해 밀대·숨은 열기 칸) + 분해 거리 칸 넷 + 단면 막대(X) + 패널 네 탭 + 그림 저장 본문 */
function frame(): HTMLElement {
  const root = h('div', { id: 'app' });
  document.body.append(root);
  new StepApp(root);
  const extra = h('div', { class: 'extra' });
  root.append(extra);
  // 분해 갈래·거리 칸(뷰어 조각 — 앱이 분해 막대 안에 끼운다): 끈 뒤(옮긴 거리)
  const bound: { f?: DistField } = {};
  const explode = new ExplodeControls(noop, noop, { bind: (f) => (bound.f = f) });
  root.querySelector('.explode-opts')!.append(...explode.els);
  bound.f!.show({ value: '12', unit: 'mm', axis: 'x', live: false });
  // 끌지 않고 연 빈 칸 셋(축 하나·화면 평면·사방 — 옮길 거리)
  for (const axis of ['x', 'sp', 'free'] as const) {
    const more: { f?: DistField } = {};
    const c = new ExplodeControls(noop, noop, { bind: (f) => (more.f = f) });
    more.f!.show({ value: '', unit: 'mm', axis, live: false, fresh: true });
    extra.append(c.els[3]!.querySelector('.explode-distance')!);
  }
  const bar = new SectionBar({ viewerRef: null, fmt: new Fmt('mm'), hasDoc: true, setSectionAxis: noop, toast: noop });
  extra.append(bar.el);
  bar.sync(X_SECTION);
  for (const tab of ['tree', 'props', 'layers'] as PanelTab[]) extra.append(panelOf(stepDoc(), tab));
  extra.append(panelOf(pmiDoc(), 'pmi'));
  extra.append(...imageDialogBody(SNAP, { scale: 1, transparent: false, overlays: true }, noop));
  return root;
}

afterEach(() => {
  document.body.innerHTML = '';
});

// ───────────────────────── 시험 ─────────────────────────

describe('247차: 입력 칸 감사 표(소스 글)', () => {
  it('리드 grep 꼴 src 줄이 표 줄과 하나씩 맞고(새 줄이면 표에, 없어진 줄도 실패), 어기는 판정·꼭 넣을 칸이 없고 근거 원문이 그대로다', () => {
    const lines = leadLines(SRC);
    const got = lines.map(([f, l]) => {
      const rs = ROWS.filter((r) => r.file === f && l.includes(r.line));
      return rs.length === 1 ? rs[0]!.id : `${f}: ${l.trim()} ×${rs.length}`;
    });
    expect(got.sort()).toEqual(ROWS.map((r) => r.id).sort());
    // (가)·(나) 어기는 칸 없음, (다) 꼭 넣을 칸 없음
    expect(ROWS.filter((r) => [r.ga, r.na].includes('fail') || r.da !== 'none').map((r) => r.id)).toEqual([]);
    for (const r of ROWS) {
      expect(r.na === 'pass' ? r.ga : 'pass', `${r.id} 받는 꼴 안내가 있는 칸은 보이는 이름표도`).toBe('pass');
      if (r.basis !== 'out') expect([r.sel, r.find, r.site242].every(Boolean), r.id).toBe(true);
      for (const [file, p] of r.proof) {
        if (typeof p === 'string') expect(textOf(file), `${r.id} ${file}`).toContain(p);
        else expect(textOf(file), `${r.id} ${file}`).toMatch(p);
      }
    }
  });

  it('242차 inputerror242 칸 표·241차 labelname241 옆 이름표·이름표 없음 갈래와 같고, placeholder 13줄·required 0·라디오 묶음 4자리', () => {
    // 242차 칸 표(그 시험 글을 읽어)
    const t242 = read('tests/app/inputerror242.test.ts');
    const at = t242.indexOf('const TABLE:');
    const table242 = [...t242.slice(at, t242.indexOf('\n];', at)).matchAll(/\['(src\/app\/[^']+)', '(\w+)'/g)].map((m) => m[1]!).sort();
    expect(ROWS.flatMap((r) => (r.site242 ? [r.site242] : [])).sort()).toEqual(table242);
    // 241차 갈래(그 시험 글을 읽어): 옆 이름표 BESIDE 셋 · 이름표 없음 BARE 둘
    const t241 = read('tests/app/labelname241.test.ts');
    const block = (name: string): string[] => {
      const i = t241.indexOf(`const ${name}:`);
      return [...t241.slice(i, t241.indexOf('\n];', i)).matchAll(/^\s*\['([^']+)',/gm)].map((m) => m[1]!);
    };
    expect(block('BESIDE')).toEqual(['.explode-slider', '.section-num', '.cb-hit > input[type=checkbox]']);
    expect(block('BARE')).toEqual(['.section-slider', 'input[type=file]']);
    // placeholder 줄 5(칸에 단 것 둘 — 둘 다 자리 글만이 아님)
    const ph = SRC.flatMap(([f, t]) => t.split('\n').filter((l) => /placeholder/.test(l)).map((l) => `${f} ${PLACEHOLDERS.filter(([pf, pl]) => pf === f && l.includes(pl)).length}`));
    expect(ph).toEqual(PLACEHOLDERS.map(([f]) => `${f} 1`).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)));
    // (다) 꼭 넣어야 하는 칸 0
    expect(SRC.filter(([, t]) => /\brequired\b|aria-required/i.test(t)).map(([f]) => f)).toEqual([]);
    // 리드 grep 밖 값을 고르는 ARIA 칸: 라디오 묶음 넷(측정 종류·분해 방식·분해 방향·단면 축 — 단추마다 보이는 글, 아래 jsdom it), 다른 값 역할 0
    const roles = SRC.flatMap(([f, t]) => [...t.matchAll(/role: '(radiogroup|slider|switch|checkbox|spinbutton|textbox|combobox|searchbox|listbox|menuitemcheckbox|menuitemradio)'/g)].map((m) => `${f} ${m[1]}`));
    expect(roles).toEqual([`${APP} radiogroup`, `${EBAR} radiogroup`, `${EBAR} radiogroup`, `${SECT} radiogroup`]);
  });
});

describe('247차: 그린 칸마다 보이는 이름표·안내(jsdom — 앱 틀·패널·분해·단면·그림 저장)', () => {
  it('(가) 그린 칸은 모두 표 줄 하나에 들고, 근거 칸이 보이는 글을 품으며 숨기는 규칙은 표가 적은 휴대폰 규칙뿐(늘 보이는 근거가 남음) — 241차 갈래와 같고 라디오 단추는 글이 있다', () => {
    const root = frame();
    const { cells, unknown } = audit(root);
    expect(unknown).toEqual([]);
    expect(cells.filter((c) => c.bad.length).map((c) => `${c.row.id} ${tagOf(c.el)} ${c.bad.join(' · ')}`)).toEqual([]);
    // 그리는 칸은 모두 그려졌다(고를 때 만드는 손질 파일 칸만 빼고)
    expect([...new Set(cells.map((c) => c.row.id))].sort()).toEqual(ROWS.filter((r) => r.sel && !r.undrawn).map((r) => r.id).sort());
    // 근거 글(줄마다 — 파일 글이 드는 확인 칸 줄은 빼고)
    const said = (id: string): string[] => [...new Set(cells.filter((c) => c.row.id === id).map((c) => c.texts.join(' · ')))].sort();
    expect(said('F2')).toEqual(['분해 · 0%']);
    expect(said('F3')).toEqual(['덧그림', '바탕', '재질(밀도가 없는 부품)', '크기']);
    expect(said('F5')).toEqual(['옮긴 거리 · mm', '옮길 거리 · mm']);
    expect(said('F9')).toEqual(['⌕ · 모델 트리']);
    expect(said('F11')).toEqual(['표현 PMI 보이기']);
    expect(said('F12')).toEqual(['주석']);
    expect(said('F13')).toEqual(['밀도 직접 입력(g/cm³)']);
    expect(said('F14')).toEqual(['X = · mm']);
    expect(said('F15')).toEqual(['X = · mm']);
    expect(said('F16')).toContain('블록');
    expect(said('F10')).toContain('L1');
    // 휴대폰 규칙이 숨기는 근거(분해 「분해」·단면 「X =」)는 표가 적은 것 그대로이고 그 규칙이 스타일시트에 있다(낡은 허락 없음)
    for (const r of ROWS.filter((x) => x.phone)) {
      expect([...new Set(cells.filter((c) => c.row === r).flatMap((c) => c.phone))], r.id).toEqual(r.phone);
      for (const s of r.phone!) expect(HIDERS.some((x) => x.sel === s && x.media.includes(PHONE)), `${r.id} ${s}`).toBe(true);
    }
    // jsdom이 읽지 못한 숨김 선택자에 근거 칸 갈래 이름이 들지 않음
    const BASIS_CLS = /\.(explode-label|explode-val|explode-distance-key|explode-unit|dlg-label|dlg-row|tree-search|prop-group|link-btn|all-check|check|cb-hit|ftext|section-val|section-lbl|section-unit|icon)\b/;
    expect([...skipped].filter((s) => BASIS_CLS.test(s))).toEqual([]);
    // 241차 갈래와 같다: 옆 이름표(BESIDE) = 칸 앞·옆 글, 이름표 없음(BARE) = 곁 값 글·숨은 파일 칸
    const beside = ['.explode-slider', '.section-num', '.cb-hit > input[type=checkbox]'];
    const bare = ['.section-slider', 'input[type=file]'];
    for (const c of cells) {
      expect(beside.some((s) => c.el.matches(s)), `${c.row.id} BESIDE`).toBe(c.row.basis === 'beside');
      expect(bare.some((s) => c.el.matches(s)), `${c.row.id} BARE`).toBe(c.row.basis === 'value' || c.row.basis === 'out');
    }
    // 자리 글을 단 칸은 둘(이름 거르기·밀도) — 둘 다 자리 글 밖의 근거가 있다(자리 글만인 칸 0)
    const ph = [...root.querySelectorAll('[placeholder]')];
    expect(ph.map((e) => cells.find((c) => c.el === e)?.row.id)).toEqual(['F9', 'F13']);
    // 라디오 묶음(측정 종류·분해 방식·분해 방향·단면 축)의 단추마다 보이는 글
    const radios = [...root.querySelectorAll('[role=radio]')];
    expect(radios.length).toBeGreaterThan(8);
    expect(radios.filter((b) => !plain(seenText(b))).map(tagOf)).toEqual([]);
  });

  it('(나) 받는 꼴이 정해진 칸은 넣기 전에 안내가 있고(단위·title·설명 이음·밀대 끝), 받는 꼴이 없는 칸에는 숨은 제약이 없으며, (다) required 0', () => {
    const root = frame();
    const { cells } = audit(root);
    const of = (id: string): HTMLInputElement[] => cells.filter((c) => c.row.id === id).map((c) => c.el as HTMLInputElement);
    // 분해 밀대: 끝 0~100, 값 글 %
    const [es] = of('F2');
    expect([es!.min, es!.max, es!.step]).toEqual(['0', '100', '1']);
    expect(root.querySelector('.explode-val')!.textContent).toMatch(/^\d+%$/);
    // 분해 거리 칸 넷: 받는 꼴은 title(Enter·수)과 이름(화면 평면·사방은 성분 꼴), 보이는 단위
    const dist = of('F5');
    expect(dist).toHaveLength(4);
    for (const d of dist) expect(d.title).toMatch(/수를 쳐 넣고 Enter/);
    expect(dist.map((d) => d.getAttribute('aria-label')).sort()).toEqual(['옮긴 거리(숫자)', '옮길 거리(ΔX; ΔY; ΔZ)', '옮길 거리(가로; 세로)', '옮길 거리(숫자)']);
    expect(dist.some((d) => d.title.includes('ΔX; ΔY; ΔZ 세 수'))).toBe(true);
    expect(dist.some((d) => d.title.includes('가로; 세로 두 수'))).toBe(true);
    // 밀도: 보이는 이름표에 단위, 수 칸, 248차: min은 받는 값 가운데 가장 작은 간격 값(전에는 0 — 0은 받지 않음, remain248)
    const [den] = of('F13');
    expect([den!.type, den!.min, den!.closest('label')!.querySelector('.dlg-label')!.textContent]).toEqual(['number', '0.01', '밀도 직접 입력(g/cm³)']);
    // 단면 숫자 칸: 설명 이음이 보이는 단위 칸을 가리킴(숨김 아님), 밀대 값 글 = 이름표 + 숫자 칸 값 + 단위
    const [num] = of('F15');
    const unit = document.getElementById(num!.getAttribute('aria-describedby')!)!;
    expect([num!.type, unit.className, unit.textContent, unit.hidden]).toEqual(['number', 'section-unit', 'mm', false]);
    const [ss] = of('F14');
    expect([ss!.min, ss!.max]).toEqual(['0', '1000']);
    expect(ss!.getAttribute('aria-valuetext')).toBe(`${root.querySelector('.section-lbl')!.textContent} ${num!.value} ${unit.textContent}`);
    // 받는 꼴이 없는 칸(고르기·확인 칸·이름 거르기)에는 숨은 제약 속성이 없다(넣기 전에 알 길 없는 꼴)
    for (const c of cells.filter((x) => x.row.na === 'none'))
      expect(['pattern', 'min', 'max', 'minlength', 'maxlength'].filter((a) => c.el.hasAttribute(a)), `${c.row.id} ${tagOf(c.el)}`).toEqual([]);
    // (다) 꼭 넣어야 하는 칸 0
    expect(root.querySelectorAll('[required], [aria-required]').length).toBe(0);
  });

  it('셈이 헛돌지 않는다 — 리드 grep 꼴·스타일시트 미디어·감사(표 밖 칸·자리 글만·숨긴 근거)를 잡는다', () => {
    expect(leadLines([['a.ts', "h('input', {\nh('button', {\ndocument.createElement('textarea')\n<div contenteditable>\nmatches('input')"]]).map(([, l]) => l)).toEqual([
      "h('input', {",
      "document.createElement('textarea')",
      '<div contenteditable>',
    ]);
    const hs = hidersOf(cssRules('/* .x { display: none } */ .a{display:none} @media (max-width: 759.98px) { .b, .c > :is(.d, .e) { display: none } } .f { color: red }'));
    expect(hs).toEqual([
      { sel: '.a', media: '' },
      { sel: '.b', media: '@media (max-width: 759.98px)' },
      { sel: '.c > :is(.d, .e)', media: '@media (max-width: 759.98px)' },
    ]);
    // 표 밖 칸·자리 글만인 칸(이름 거르기 꼴인데 돋보기 없음)·휴대폰 밖에서 숨긴 값 글
    document.body.innerHTML = [
      '<input class="new-field" aria-label="새 칸">',
      '<section class="prop-group"><h2>모델 트리</h2><label class="tree-search"><input type="search" class="tree-filter" placeholder="거르기" aria-label="거르기"></label></section>',
      '<div><span class="explode-label">분해</span><input type="range" class="explode-slider"><span class="explode-val">0%</span></div>',
    ].join('');
    const got = audit(document.body, [
      { sel: '.explode-label', media: `@media (${PHONE})` },
      { sel: '.explode-val', media: '@media print' },
    ]);
    expect(got.unknown).toEqual(['input.new-field[text] ×0']);
    expect(got.cells.map((c) => `${c.row.id} ${c.bad.join(' · ')}`)).toEqual(['F9 근거 칸 없음', 'F2 span.explode-val 숨김 @media print .explode-val · 늘 보이는 근거 없음']);
    // 휴대폰 규칙이 숨긴 근거는 허락(표가 적은 것)이고 늘 보이는 값 글이 남으면 통과
    document.body.innerHTML = '<div><span class="explode-label">분해</span><input type="range" class="explode-slider"><span class="explode-val">0%</span></div>';
    const ok = audit(document.body, [{ sel: '.explode-label', media: `@media (${PHONE})` }]);
    expect(ok.cells.map((c) => [c.row.id, c.bad, c.always, c.phone])).toEqual([['F2', [], 1, ['.explode-label']]]);
  });
});
