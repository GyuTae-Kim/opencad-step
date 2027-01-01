// @vitest-environment jsdom
/**
 * 353차 (A) 숫자 표시 일관성(공통 기준 NC 342 — 재발 막기). 같은 값이 화면 곳곳(패널 탭 글·본문 머리·나무 줄 말풍선·칩·속성·아래 띠·
 * 상태 막대·연 뒤 알림)에서 ① 같은 꼴, ② 「-0」 0, ③ 지수 꼴 0, ④ 한 화면 안 자릿수 구분 꼴 하나(천 넘는 셈 수는 모두 「1,008」),
 * ⑤ 길이 단위(mm·in)마다 설정 소수 자리 안인지 본다.
 * 353차에 고친 것: 날 셈 수(`${n}`)를 쓰던 24자리(14줄)를 이미 있는 셈 수 도우미 fmtCount로(패널 탭 「레이어 N」·「정보 (경고 N)」, 연 뒤 알림 「해석기 경고 N개」,
 * 여러 개 고르기 이름표 「바디 N개」·「부품 N개 · 바디 N개」, 나무 줄 말풍선 「형상 N개」·「선 형상 N개」·칩 「×N」·「N번 놓였습니다」,
 * 속성 「놓인 수 ×N」, PMI 「이어진 면 수」 칩·보기 단추 「PMI N개」, 분해 손질 알림 아홉 자리) — 새 도우미·새 원문 0.
 * 화면은 jsdom 앱 패널(Panel)과 뷰어 조각 목록 모듈을 그대로(biglist349 꼴), 큰 문서는 시험 안 자료(파일 픽스처 0). 언어 둘(ko·en) — de 「1.008」은 README 표에만.
 * 소스 글: src/app의 셈 수 틀 자리(셈 낱말 앞·「×」 뒤·`.length` 자리)마다 fmtCount를 거치거나 아래 둔 표(RAW_OK — 까닭)에 있어야 한다.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDoc, createVisibility, docStatus, multiLabel, type DocLayer, type DocPmi, type StepDoc } from '../../src/app/doc';
import { DEFAULT_DISPLAY, Fmt, keepTiny, setScreenLanguage, type UnitChoice } from '../../src/app/display';
import { fmtCount, fmtNum } from '../../src/app/format';
import { openNotice } from '../../src/app/opennotice';
import { Panel, type PanelHost } from '../../src/app/panel';
import { inertiaText, massText } from '../../src/app/physics';
import type { ParseResult } from '../../src/app/protocol';
import * as INFO from '../../src/app/infoview';
import * as PMI from '../../src/app/pmiview';
import * as PROPS from '../../src/app/propsview';
import * as PV from '../../src/app/panelview';
import * as TV from '../../src/app/treeview';

const ROOT = join(__dirname, '../..');
const read = (f: string): string => readFileSync(join(ROOT, f), 'utf8');
/** 천을 넘는 셈 수(레이어·경고·형상·놓인 수·면·PMI) */
const N = 1008;
const VIEW = 280;
const TREE_TOP = 120;
const LANGS: [lang: string, locale: string][] = [
  ['ko', 'ko-KR'],
  ['en', 'en'],
];

/** 큰 문서: 뿌리 → 부품 A(형상 N개, 모형에 N번 놓임)·B, 레이어 N개, 경고 N개, 의미 PMI 하나(이어진 면 N개), 저장된 보기 하나(PMI N개), 범위에 -0.0004·1e-7·±1.2e21 */
function bigDoc(n = N): StepDoc {
  const A = { name: 'A', productId: 'A', meshIds: Array.from({ length: n }, (_, i) => `m${i}`), children: [] };
  const B = { name: 'B', productId: 'B', meshIds: ['b0'], children: [] };
  const warnings = Array.from({ length: n }, (_, i) => `지원하지 않는 개체 X_${i} 1개`);
  const d = createDoc('big.stp', 1234567, {
    scene: {
      units: 'mm',
      meshes: [],
      lines: [],
      warnings,
      bounds: { min: [-0.0004, 1e-7, -1.2e21], max: [0.0004, 2e-7, 1.2e21] },
      meta: {
        products: [{ name: 'asm', productId: 'asm', meshIds: [], children: [A, B] }],
        productCounts: [
          { name: 'A', productId: 'A', instances: n },
          { name: 'B', productId: 'B', instances: 1 },
        ],
        entityCount: 12345,
      },
    },
    ms: 1,
  } as unknown as ParseResult);
  const w = d as unknown as { layers: DocLayer[]; pmi: DocPmi; vis: StepDoc['vis'] };
  w.layers = Array.from({ length: n }, (_, i) => ({ name: `layer_${i}`, description: '', visible: true, itemIds: [] }));
  w.pmi = {
    presentations: [{ id: 'pmi-0', name: 'note', type: 'ANNOTATION_CURVE_OCCURRENCE', stepId: 10 }],
    semantic: [{ kind: 'dimension', type: 'DIMENSIONAL_SIZE', name: 'dim', value: '1 mm', stepId: 20, faces: Array.from({ length: n }, (_, i) => i) }],
    views: [{ id: 30, name: 'view', target: [0, 0, 0], dir: [0, 0, 1], up: [0, 1, 0], distance: 10, projection: 'perspective', height: 0, pmiIds: Array.from({ length: n }, (_, i) => `pmi-${i}`) }],
  } as unknown as DocPmi;
  w.vis = createVisibility(w.layers, w.pmi);
  return d;
}

function host(fmt: Fmt): PanelHost {
  return new Proxy({ measuring: false, measureKind: 'points', touch: false, multiPick: false, fmt, isVisible: () => true, groups: () => [] } as Record<string, unknown>, {
    get: (t, k) => (k in t ? t[k as string] : () => undefined),
  }) as unknown as PanelHost;
}

/** 배치 흉내(biglist349 꼴): 패널 본문 280px, 나무는 120px 아래 */
beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    const at = (top: number, height: number) => ({ top, bottom: top + height, height, left: 0, right: 300, width: 300, x: 0, y: top, toJSON: () => ({}) }) as DOMRect;
    if (this.classList.contains('panel-body')) return at(0, VIEW);
    if (this.classList.contains('tree')) return at(TREE_TOP, parseFloat(this.style.height) || 0);
    return at(0, 0);
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = '';
  setScreenLanguage('');
});

function mount(d: StepDoc, fmt: Fmt): Panel {
  const panel = new Panel(host(fmt));
  panel.kit = { ...TV, ...PV, ...PMI, ...INFO } as unknown as Panel['kit'];
  panel.phys = PROPS;
  document.body.append(panel.el);
  const body = panel.el.querySelector<HTMLElement>('.panel-body')!;
  Object.defineProperty(body, 'clientHeight', { configurable: true, get: () => VIEW });
  panel.show(d);
  return panel;
}

/** 보이는 글 마디와 말풍선·이름 속성(화면 읽기 글) */
function texts(el: Element): string[] {
  const out: string[] = [];
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const t = n.textContent!.trim();
    if (t) out.push(t);
  }
  for (const e of [el, ...el.querySelectorAll('*')])
    for (const a of ['title', 'aria-label', 'aria-valuetext']) {
      const v = e.getAttribute(a);
      if (v) out.push(v);
    }
  return out;
}

/** ④ 묶음 없이 네 자리 넘는 수(앞이 글자·#·소수점·쉼표·붙임표면 이름·번호·소수 조각, 「ISO 10303-21」은 규격 번호라 뺌) */
const RAW = /(?<![\w#.,-])(?<!ISO )\d{4,}(?!\d)/g;
/** ② -0·-0.000 */
const MINUS_ZERO = /(?<![\w.,])-0(?:[.,]0+)?(?![\d.,])/;
/** ③ 지수 꼴 */
const EXP = /\d(?:[.,]\d+)?e[+-]?\d/i;

function judge(where: string, list: readonly string[], bad: string[]): void {
  for (const t of list) {
    for (const m of t.matchAll(RAW)) bad.push(`${where} ①④ 묶음 없는 수 ${m[0]}: ${t.slice(0, 90)}`);
    if (MINUS_ZERO.test(t)) bad.push(`${where} ② -0: ${t.slice(0, 90)}`);
    if (EXP.test(t)) bad.push(`${where} ③ 지수: ${t.slice(0, 90)}`);
  }
}

describe('353차 (A) 숫자 표시 일관성 — 실제 패널(jsdom)', () => {
  it.each(LANGS)('%s: 천 넘는 셈 수가 탭 글·본문 머리·나무 줄·칩·속성·아래 띠·상태 막대·알림에서 모두 「1,008」, -0·지수·묶음 없는 수 0', (lang, locale) => {
    setScreenLanguage(lang);
    const fmt = new Fmt('mm', DEFAULT_DISPLAY, locale);
    const d = bigDoc();
    const ids = d.products[0]!.children[0]!.meshIds;
    d.items = { ids: [...ids], label: multiLabel(d.products, ids, 'body') };
    const panel = mount(d, fmt);
    const screens: Record<string, string[]> = {};
    screens['나무 탭·아래 띠'] = texts(panel.el);
    d.items = null;
    d.selKey = '0/0';
    panel.setTab('props');
    screens['속성 탭'] = texts(panel.el);
    d.selKey = null;
    panel.setTab('layers');
    screens['레이어 탭'] = texts(panel.el);
    panel.setTab('pmi');
    // 가상 표 줄을 맞춘다(biglist349 꼴 — 의미 PMI 줄의 이어진 면 수 칩)
    (panel as unknown as { pmi: { lists: { update(): void }[] } | null }).pmi?.lists.forEach((l) => l.update());
    screens['PMI 탭'] = texts(panel.el);
    // PMI 이어진 면 수 칩(글 1,008 · 말풍선 「이어진 면 수」)
    const chip = [...panel.el.querySelectorAll('.chip[title="이어진 면 수"]')].map((c) => c.textContent);
    panel.setTab('info');
    screens['정보 탭'] = texts(panel.el);
    screens['연 뒤 알림'] = [openNotice(d.scene.warnings ?? [])!.text];
    screens['상태 막대'] = docStatus(d).flatMap((s) => [s.text, s.title ?? '']).filter(Boolean);
    const bad: string[] = [];
    for (const [where, list] of Object.entries(screens)) judge(where, list, bad);
    // ① 같은 값(1,008)이 자리마다 같은 꼴로 있다(353차에 고친 자리 — 고치기 전에는 날 「1008」)
    const WANT: [string, string][] = [
      ['나무 탭·아래 띠', '레이어 1,008'],
      ['나무 탭·아래 띠', '정보 (경고 1,008)'],
      ['나무 탭·아래 띠', '형상 1,008개'],
      ['나무 탭·아래 띠', '×1,008'],
      ['나무 탭·아래 띠', '이 부품이 모형에 1,008번 놓였습니다'],
      ['나무 탭·아래 띠', '바디 1,008개'],
      ['속성 탭', '×1,008'],
      ['레이어 탭', '레이어 1,008개'],
      ['PMI 탭', 'PMI 1,008개'],
      ['정보 탭', '경고 1,008개'],
      ['정보 탭', '12,345'],
      ['연 뒤 알림', '해석기 경고 1,008개'],
      ['상태 막대', '파일 크기 1,234,567 바이트'],
    ];
    for (const [where, s] of WANT) if (!screens[where]!.some((t) => t.includes(s))) bad.push(`${where} ① 「${s}」 없음`);
    if (chip.join() !== '1,008') bad.push(`PMI 탭 ① 이어진 면 수 칩 ${JSON.stringify(chip)}`);
    expect(bad, bad.join('\n')).toEqual([]);
  });

  it.each(LANGS)('%s: ②③⑤ 측정·속성·질량 글(Fmt·keepTiny)과 정보 탭 범위 — mm·in 모두 설정 소수 자리(3) 안(1보다 작은 넓이·부피·질량은 유효 숫자 셋), -0·지수 0', (lang, locale) => {
    setScreenLanguage(lang);
    const bad: string[] = [];
    for (const unit of ['mm', 'in'] as UnitChoice[]) {
      const f = new Fmt('mm', { ...DEFAULT_DISPLAY, unit }, locale);
      const n = keepTiny((v, dg) => f.num(v, dg), f.locale);
      const vals = [f.len(-0.0004), f.pt([-0.0004, 1e-7, 1.2e21]), f.area(1e-12), f.vol(-1e-12), f.deg(-0.0001), n(1e-9), n(-1e-20), massText(7.85e-15, n), inertiaText(1e-30, n), fmtNum(-0.0004), fmtNum(1.2e21), fmtCount(1e21)];
      judge(`${unit} 글`, vals, bad);
      if (f.len(-0.0004) !== `0 ${unit}`) bad.push(`${unit} ② ${f.len(-0.0004)}`);
      const panel = mount(bigDoc(3), f);
      panel.setTab('info');
      const rows = [...panel.el.querySelectorAll('.prop-row')].filter((r) => ['범위 크기', '최소', '최대'].includes(r.querySelector('dt')?.textContent ?? ''));
      const got = rows.map((r) => r.querySelector('dd')!.textContent!);
      if (got.length !== 3) bad.push(`${unit} 정보 탭 범위 줄 ${got.length}`);
      judge(`${unit} 정보 탭 범위`, got, bad);
      // ⑤ 단위 글이 고른 단위이고, 소수 자리는 설정(3) 안(550차: 면·간섭의 넓이·부피도 속성 탭처럼 유효 숫자 셋 — keepTiny)
      if (!got[0]?.endsWith(` ${unit}`)) bad.push(`${unit} ⑤ 범위 크기 단위: ${got[0]}`);
      for (const t of [...got, ...vals]) for (const m of t.matchAll(/\d\.(\d+)/g)) if (m[1]!.length > 3 && !vals.slice(2, 4).includes(t) && !vals.slice(5, 9).includes(t)) bad.push(`${unit} ⑤ 소수 ${m[1]!.length}자리: ${t}`);
      panel.el.remove();
    }
    expect(bad, bad.join('\n')).toEqual([]);
  });
});

// ───────────────────────── 소스 글 ─────────────────────────

/** dir 아래 .ts(저장소 기준 경로, 이름 차례) */
function tsFiles(dir: string): string[] {
  return readdirSync(join(ROOT, dir))
    .sort()
    .flatMap((f) => (statSync(join(ROOT, dir, f)).isDirectory() ? tsFiles(`${dir}/${f}`) : f.endsWith('.ts') ? [`${dir}/${f}`] : []));
}
/** 주석을 뺀 소스 글(plural344 꼴) */
const stripComments = (t: string): string => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1');
/** 셈 수 틀 자리: 「×${…}」, 셈 낱말 앞 「${…}개」 꼴, 「${….length}」 */
const SLOT = /×\$\{([^{}]*)\}|\$\{([^{}]*)\} ?(?:개|쌍|곳|줄|번|종|회|바이트)|\$\{([^{}]*\.length)\}/g;
/** 셈 수 도우미를 거친 자리(opennotice.ts의 n은 fmtCount를 감싼 지역 함수) */
const FORMATTED = /^(?:fmtCount|n)\(/;
/** 날 수 그대로 둔 자리: 「파일 자리 식」 → 까닭 */
const RAW_OK: Record<string, string> = {
  'src/app/exactdist.ts As.length': '디버그 추적 글(trace — 화면 아님)',
  'src/app/exactdist.ts Bs.length': '디버그 추적 글(trace — 화면 아님)',
  'src/app/exactbound.ts p.faces.length': '디버그 추적 글(trace — 화면 아님)',
  'src/app/exactbound.ts unk.length': '디버그 추적 글(trace — 화면 아님)',
  'src/app/exactbound.ts ch.length': '디버그 추적 글(trace — 화면 아님)',
  'src/app/exactbound.ts ch.filter((c) => c.nb < 0).length': '디버그 추적 글(trace — 화면 아님)',
  'src/app/exactbound.ts ch.filter((c) => !Number.isFinite(c.sag)).length': '디버그 추적 글(trace — 화면 아님)',
  'src/app/changewords.ts l.now.length || l.old.length': '도면 안의 글(HOLE x12 — CAD 글자라 묶음 부호 없이, 595차)',
  'src/app/flatview.ts x.part.ids.length': '파일 이름의 개수(angle_x2.dxf — 묶음 부호 없이, 588차)',
  'src/app/drillview.ts steps.length': '프로그램의 주석(SETUP 1 OF 4 — 기계의 글, 609차)',
  'src/app/drillask.ts p': '나사의 호칭(M8×1.25 — 도면과 같은 꼴로, 608차)',
  'src/app/nestpaper.ts l.nos.length': 'DXF 맨 앞의 주석(아스키 — 묶음 부호 없이, 606차)',
  'src/app/linkview.ts colors[i]! % COLORS.length': '선의 class 이름(link-1 — 화면 글 아님, 620차)',
  'src/app/linkview.ts i % COLORS.length': '색의 class 이름(pinch-1 — 화면 글 아님, 620차)',
  'src/app/pinchview.ts girth % COLORS.length': '색의 class 이름(pinch-1 — 화면 글 아님, 619차)',
  'src/app/pdf.ts pages.length': 'PDF 파일 글(쪽 수 — 화면 아님)',
  'src/app/pdftext.ts set.length': 'PDF 파일 글(글꼴 하나에 담은 글자 수 — 화면 아님, 570차)',
  'src/app/pdf.ts body.length': 'PDF 파일 글(쪽 내용의 바이트 수 — 화면 아님)',
  'src/app/pmiview.ts heads.length': 'CSS 클래스 이름 cols-N(글 아님)',
};

describe('353차 (A) 소스 글 — 셈 수 틀 자리', () => {
  it('src/app의 셈 수 틀 자리는 fmtCount를 거치거나 둔 표(RAW_OK)뿐이다 — 새 날 셈 수 자리는 판정과 함께 표에', () => {
    const raw: string[] = [];
    let all = 0;
    for (const f of tsFiles('src/app')) {
      const t = stripComments(read(f));
      for (const m of t.matchAll(SLOT)) {
        all++;
        const e = (m[1] ?? m[2] ?? m[3])!.trim();
        if (!FORMATTED.test(e)) raw.push(`${f} ${e}`);
      }
    }
    expect(all).toBeGreaterThan(50);
    expect(raw.sort(), raw.join('\n')).toEqual(Object.keys(RAW_OK).sort());
  });
});
