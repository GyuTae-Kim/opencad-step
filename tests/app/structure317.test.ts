// @vitest-environment jsdom
/**
 * 317차(재발 막기): 표·묶음·목록 구조 — 눈으로 보이는 표 머리·칸 묶음·목록·이름-값 짝이 화면 낭독기에도 같은 관계로 들리는지(WCAG 1.3.1 정보와 관계 — NC 306차와 같은 주제).
 * - 317차 감사(.runtime 표 S1~S28): 어긴 것 넷 — (다) 글머리표를 지운(list-style: none) 목록 둘(시작 화면 최근 문서 ul.recent-list·안내 줄 ul.start-facts)이 역할 없이
 *   ul뿐이라 WebKit(Safari·iOS VoiceOver)이 목록 뜻을 뺐다 → role=list. (가) 진짜 표 둘에 표 이름이 없었다 — 레이어 표는 지금 탭 단추(tab-layers 「레이어 N」),
 *   키 도움말 표는 대화 상자 제목(h2 dlg-title 「키보드로 3D 보기 다루기」)을 이름으로 이었다(새 글 0, 모양 그대로). 나머지 — 정보·속성 탭 이름-값 줄(dl > div > dt + dd),
 *   경고 ul(글머리표 남음), PMI 표 둘·부품별 보이기(role=table·줄·칸·머리), 간섭 쌍(role=list), 모델 트리(평평한 APG 나무), 패널 탭, 메뉴, 단면·분해·측정 종류 묶음과
 *   라디오 묶음, 이름 있는 대화 상자 안 칸(표시 설정·그림 저장) — 는 지킴.
 * - (A) 앱 틀(StepApp — 시작 화면·측정 띠·분해 막대와 분해 칸·단면 막대)·패널 한 벌을 탭마다(제품·속성·레이어·정보 — 레이어 둘 든 모형, PMI — PMI 문서)·대화 상자 셋
 *   (키 도움말·표시 설정·그림 저장)·메뉴 둘(앱 설정·고르기)을 차례로 그려 자리마다 한 번 감사: 표(이름·머리·줄과 칸 꼴), 목록(글머리표를 지운 ul·ol은 role=list, 항목 꼴),
 *   묶음(라디오는 이름 있는 radiogroup 안, group·radiogroup·fieldset 이름), 이름-값 줄(dt·dd는 dl 안, .prop-row 이름·값 칸은 dt·dd), ARIA 부모-자식(나무 항목·탭·메뉴 항목·
 *   고를 것·줄·칸). 어긴 것 목록 전체를 메시지로. 앱을 열지 않고(가짜 GL·워커·번역층 없음) 그린 칸만 훑는다 — 로컬 3초 안(316차 context316 8.9초 교훈).
 * - (B) 워크플로 글: 모든 작업에 timeout-minutes, 작업·단계 한도 ≥ 최근 성공 다섯 실행의 가장 긴 시간 × 2(317차 셈 — RECENT 표). 새 작업·한도 단계는 잰 값을 표에 더해야 통과.
 * - ci-guard 13번: 기다림 없음(그리기는 동기). 18·19번: 파일 끝에 메뉴·대화 상자·DOM·주소를 되돌리고 앱 시계는 setupFiles(tests/file-end-timers.ts)가 비운다.
 *   12·17번: styles.css·.github/workflows 셋을 글로 읽는다(목록 규칙·작업 한도를 바꾸면 이 시험도). 26번: 셸을 돌리지 않는다.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { KEY_SNAP_KEYS, type GroupInfo, type SectionState, type Viewer3d } from 'opencad-viewer3d';
import { stepToScene } from '../../src/scene';
import { createDoc, type PanelTab, type StepDoc } from '../../src/app/doc';
import type { ParseResult } from '../../src/app/protocol';
import { Panel, type PanelHost } from '../../src/app/panel';
import * as TV from '../../src/app/treeview';
import * as PV from '../../src/app/panelview';
import * as PHYS from '../../src/app/propsview';
import { infoView } from '../../src/app/infoview';
import { pmiView } from '../../src/app/pmiview';
import { Fmt } from '../../src/app/display';
import { h } from '../../src/app/dom';
import { SectionBar } from '../../src/app/sectionbar';
import { ExplodeControls, type DistField } from '../../src/app/explodebar';
import { closeMenu } from '../../src/app/menu';
import { closeDialog, openDialog } from '../../src/app/dialog';
import { imageDialogBody } from '../../src/app/imagedlg';
import { keyHelpBody } from '../../src/app/keysnap';
import type { RecentEntry } from '../../src/app/recent';
import { StepApp } from '../../src/app/app';
import { cube, stepString, StepText } from '../stepText';

const ROOT = join(__dirname, '../..');
const noop = (): void => {};

// ───────────────────────── (A) 표·묶음·목록 ─────────────────────────

/** 레이어 둘(이름 없는 것·L1)·부품 셋(이름 없는 부품 — 바디 둘, 「블록」) 든 모형(labelname241 꼴) */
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
  w.add('PRESENTATION_LAYER_ASSIGNMENT', `'','',(#${a.solid})`);
  w.add('PRESENTATION_LAYER_ASSIGNMENT', `'L1','',(#${b.solid})`);
  return w.bytes('');
}
const BYTES = model();
const SCENE = stepToScene(BYTES, { name: 'a.stp' });
const GROUPS: GroupInfo[] = [...new Set(SCENE.meshes.map((m) => m.group ?? ''))].map((name) => ({ name, visible: true, count: SCENE.meshes.filter((m) => m.group === name).length }));
const stepDoc = (): StepDoc => {
  const d = createDoc('a.stp', BYTES.length, { scene: SCENE, ms: 1 });
  d.density = 7850;
  d.expanded = new Set(['0']);
  d.selKey = '0/0';
  return d;
};
/** PMI 탭: 이름 없는 표현 PMI 하나, 의미 PMI 하나, 저장된 보기 하나(labelname241·targetsize234 꼴) */
const PMI_META = {
  products: [],
  pmi: {
    presentations: [{ id: 'pmi1', name: '', type: 'ANNOTATION_OCCURRENCE', stepId: 21 }],
    semantic: [{ kind: 'dimension', type: 'DIMENSIONAL_SIZE', name: 'D1', value: '10', stepId: 22, faces: [7] }],
    views: [{ id: 23, name: 'V1', target: [0, 0, 0], dir: [0, 0, 1], up: [0, 1, 0], distance: 10, projection: 'orthographic', height: 10 }],
  },
};
const pmiDoc = (): StepDoc => createDoc('p.stp', 1, { scene: { meshes: [], lines: [], meta: PMI_META }, ms: 1 } as unknown as ParseResult);
const KEYS_VIEWER = { keyboardSnap: { step: 8, bigStep: 40, keys: KEY_SNAP_KEYS } } as unknown as Pick<Viewer3d, 'keyboardSnap'>;
const SNAP = { snapshotSize: ({ scale = 1 }: { scale?: number } = {}) => ({ width: 800 * scale, height: 600 * scale, scale }) } as unknown as Pick<Viewer3d, 'snapshotSize'>;
const X_SECTION = { normal: [1, 0, 0], offset: 10, axis: 'x', dir: [1, 0, 0], flip: false, position: 10, min: 0, max: 20, t: 0.5 } as unknown as SectionState;

/** styles.css에서 글머리표를 지운(list-style: none) 규칙의 선택자 — 그 규칙이 닿는 ul·ol은 role=list를 밝혀야 한다(WebKit) */
const NO_BULLETS: string[] = [...readFileSync(join(ROOT, 'src/app/styles.css'), 'utf8').matchAll(/([^{}]+)\{([^{}]*)\}/g)]
  .filter((m) => /(?:^|[\s;])list-style(?:-type)?:\s*none/.test(m[2]!))
  .flatMap((m) => m[1]!.split(','))
  .map((s) => s.replace(/\/\*[\s\S]*?\*\//g, '').trim())
  .filter(Boolean);

/** HTML 요소의 기본 역할(이 감사가 보는 것만) */
const IMPLICIT: Record<string, string> = { ul: 'list', ol: 'list', li: 'listitem', table: 'table', thead: 'rowgroup', tbody: 'rowgroup', tfoot: 'rowgroup', tr: 'row', td: 'cell', dt: 'term', dd: 'definition', fieldset: 'group' };
const roleOf = (el: Element): string => el.getAttribute('role') ?? IMPLICIT[el.localName] ?? '';
/** 접근 이름(이 감사가 묻는 꼴만 — aria-labelledby → aria-label → caption·legend) */
const nameOf = (el: Element): string => {
  const ids = el.getAttribute('aria-labelledby')?.trim();
  if (ids)
    return ids
      .split(/\s+/)
      .map((id) => document.getElementById(id)?.textContent ?? '')
      .join(' ')
      .trim();
  const label = el.getAttribute('aria-label')?.trim();
  if (label) return label;
  if (el.localName === 'table') return el.querySelector(':scope > caption')?.textContent?.trim() ?? '';
  if (el.localName === 'fieldset') return el.querySelector(':scope > legend')?.textContent?.trim() ?? '';
  return '';
};
const tagOf = (el: Element): string => `${el.localName}${el.classList.length ? `.${[...el.classList].join('.')}` : ''}${el.getAttribute('role') ? `[role=${el.getAttribute('role')}]` : ''}`;
/** 부모 요소의 역할 — 역할 없는 일반 칸(div·span)은 건너뛴다(ARIA 1.2 — 소유 관계는 일반 칸을 지나간다) */
const ownerRole = (el: Element): string => {
  for (let p = el.parentElement; p; p = p.parentElement) {
    const r = roleOf(p);
    if (r && r !== 'none' && r !== 'presentation') return r;
  }
  return '';
};

interface Seen {
  tables: number;
  lists: number;
  groups: number;
  pairs: number;
  items: number;
  roles: Set<string>;
}

/** 자리 하나 감사: 어긴 것을 bad에 더하고 본 것을 센다 */
function audit(where: string, scope: Element, bad: string[], seen: Seen): void {
  const all = [scope, ...scope.querySelectorAll('*')];
  for (const el of all) {
    const role = roleOf(el);
    if (role) seen.roles.add(role);
    const at = `${where} ${tagOf(el)}`;
    // (가) 표: 이름·머리, ARIA 표는 줄·칸 꼴
    if (role === 'table' || role === 'grid') {
      seen.tables++;
      if (!nameOf(el)) bad.push(`${at}: 표 이름 없음(caption·aria-labelledby·aria-label)`);
      const heads = el.localName === 'table' ? el.querySelectorAll('th').length : el.querySelectorAll('[role=columnheader], [role=rowheader]').length;
      if (!heads) bad.push(`${at}: 표 머리(th·columnheader·rowheader) 없음`);
      if (el.localName !== 'table' && !el.querySelector('[role=row]')) bad.push(`${at}: 줄(role=row) 없음`);
    }
    if (el.getAttribute('role') === 'row' && !['table', 'grid', 'rowgroup', 'treegrid'].includes(ownerRole(el))) bad.push(`${at}: 줄이 표·줄 묶음 밖(${ownerRole(el) || '없음'})`);
    if (el.getAttribute('role') === 'rowgroup' && !['table', 'grid', 'treegrid'].includes(ownerRole(el))) bad.push(`${at}: 줄 묶음이 표 밖`);
    if (['cell', 'columnheader', 'rowheader', 'gridcell'].includes(el.getAttribute('role') ?? '') && ownerRole(el) !== 'row') bad.push(`${at}: 칸이 줄 밖(${ownerRole(el) || '없음'})`);
    if (el.getAttribute('role') === 'row')
      for (const c of el.children) if (!['cell', 'columnheader', 'rowheader', 'gridcell'].includes(c.getAttribute('role') ?? '')) bad.push(`${at}: 줄 안에 칸 역할 없는 ${tagOf(c)}`);
    // (다) 목록: 글머리표를 지운 ul·ol은 role=list, 항목은 목록 안
    if (el.localName === 'ul' || el.localName === 'ol') {
      seen.lists++;
      const plain = NO_BULLETS.filter((s) => {
        try {
          return el.matches(s);
        } catch {
          return false;
        }
      });
      if (plain.length && el.getAttribute('role') !== 'list') bad.push(`${at}: 글머리표를 지운 목록(${plain.join(', ')} — list-style: none)에 role=list 없음 — WebKit이 목록 뜻을 뺀다`);
      for (const c of el.children) if (c.localName !== 'li') bad.push(`${at}: 목록 안에 li 아닌 ${tagOf(c)}`);
    } else if (el.getAttribute('role') === 'list') {
      seen.lists++;
      for (const c of el.children) if (roleOf(c) !== 'listitem') bad.push(`${at}: 목록 안에 항목 역할 없는 ${tagOf(c)}`);
    }
    if (role === 'listitem' && ownerRole(el) !== 'list') bad.push(`${at}: 항목이 목록 밖(${ownerRole(el) || '없음'})`);
    // (나) 묶음: 라디오는 이름 있는 radiogroup 안, 묶음은 이름
    if (role === 'radio' && !el.closest('[role=radiogroup]')) bad.push(`${at}: 라디오가 radiogroup 밖`);
    if (el.localName === 'input' && (el as HTMLInputElement).type === 'radio' && !el.closest('[role=radiogroup], fieldset')) bad.push(`${at}: 라디오 칸이 묶음(fieldset·radiogroup) 밖`);
    if (role === 'radiogroup' || role === 'group') {
      seen.groups++;
      if (!nameOf(el)) bad.push(`${at}: 묶음 이름 없음`);
    }
    // (라) 이름-값 줄: dt·dd는 dl 안(dl > div 묶음 허용), 이름·값 두 칸 줄(.prop-row .k·.v)은 dt·dd
    if (el.localName === 'dt' || el.localName === 'dd') {
      seen.pairs++;
      const p = el.parentElement;
      if (!(p?.localName === 'dl' || (p?.localName === 'div' && p.parentElement?.localName === 'dl'))) bad.push(`${at}: 이름-값 칸이 dl 밖`);
    }
    if (el.classList.contains('prop-row')) {
      const k = el.querySelector(':scope > .k');
      const v = el.querySelector(':scope > .v');
      if (k && !['term'].includes(roleOf(k))) bad.push(`${at}: 이름 칸 ${tagOf(k)}가 dt·term 아님`);
      if (v && !['definition'].includes(roleOf(v))) bad.push(`${at}: 값 칸 ${tagOf(v)}가 dd·definition 아님`);
    }
    // (마) ARIA 부모-자식: 나무 항목·탭·메뉴 항목·고를 것과 그 부모의 이름
    if (role === 'treeitem') {
      seen.items++;
      if (!el.closest('[role=tree], [role=group]')) bad.push(`${at}: 나무 항목이 tree·group 밖`);
    }
    if (role === 'tab') {
      seen.items++;
      if (el.parentElement?.getAttribute('role') !== 'tablist') bad.push(`${at}: 탭이 tablist 바로 밑이 아님`);
    }
    if (/^menuitem/.test(role)) {
      seen.items++;
      if (!['menu', 'menubar', 'group'].includes(el.parentElement?.getAttribute('role') ?? '')) bad.push(`${at}: 메뉴 항목이 menu 바로 밑이 아님`);
    }
    if (role === 'option' && !['listbox', 'group'].includes(ownerRole(el))) bad.push(`${at}: 고를 것이 listbox 밖`);
    if (['tree', 'tablist', 'menu', 'listbox', 'toolbar'].includes(role) && !nameOf(el)) bad.push(`${at}: ${role} 이름 없음`);
    if (role === 'tablist' && [...el.children].some((c) => c.getAttribute('role') !== 'tab')) bad.push(`${at}: tablist 안에 탭 아닌 칸`);
    if (role === 'menu' && [...el.children].some((c) => !/^(?:menuitem|menuitemcheckbox|menuitemradio|separator|group)$/.test(c.getAttribute('role') ?? ''))) bad.push(`${at}: menu 안에 메뉴 항목 아닌 칸`);
  }
}

describe('317차 표·묶음·목록 구조(jsdom — 앱 틀·패널 탭·대화 상자·메뉴)', () => {
  afterAll(() => {
    closeMenu();
    closeDialog();
    document.body.replaceChildren();
    history.replaceState(null, '', '/');
  });

  it('(가)~(마) 표는 이름·머리·줄과 칸 꼴, 글머리표를 지운 목록은 role=list, 라디오·칸 묶음은 이름, 이름-값 줄은 dl·dt·dd, ARIA 부모-자식 꼴이 맞다 — 어긴 것 0', () => {
    const bad: string[] = [];
    const seen: Seen = { tables: 0, lists: 0, groups: 0, pairs: 0, items: 0, roles: new Set() };
    // 앱 틀: 시작 화면(최근 문서 한 줄을 넣은 목록·안내 줄 목록)·측정 띠(측정 종류)·분해 막대(분해 칸 — 뷰어 조각)·단면 막대(뷰어 조각)
    const root = h('div', { id: 'app' });
    document.body.append(root);
    const app = new StepApp(root);
    const inner = app as unknown as { recentList: HTMLElement; recentRow(r: RecentEntry, now: number, locale: string): HTMLElement };
    const entry: RecentEntry = { id: '블록.stp:2048', name: '블록.stp', size: 2048, time: Date.now() - 60_000 } as RecentEntry;
    inner.recentList.append(inner.recentRow(entry, Date.now(), 'ko'));
    const bound: { f?: DistField } = {};
    const explode = new ExplodeControls(noop, noop, { bind: (f) => (bound.f = f) });
    root.querySelector('.explode-opts')!.append(...explode.els);
    const bar = new SectionBar({ viewerRef: null, fmt: new Fmt('mm'), hasDoc: true, setSectionAxis: noop, toast: noop } as unknown as ConstructorParameters<typeof SectionBar>[0]);
    root.append(bar.el);
    bar.sync(X_SECTION);
    audit('앱 틀', root, bad, seen);
    expect(root.querySelector('.recent-list > li.recent-row')).not.toBeNull();
    expect(root.querySelectorAll('.start-facts > li').length).toBeGreaterThan(1);

    // 패널 한 벌 — 탭마다 본문을 다시 그린다(탭 단추 id가 문서에 하나씩)
    const host = new Proxy(
      { measuring: false, measureKind: 'points', touch: false, multiPick: false, fmt: new Fmt('mm'), isVisible: () => true, groups: () => GROUPS, setDensity: noop } as Record<string, unknown>,
      { get: (o, k) => (k in o ? o[k as string] : () => {}) },
    ) as unknown as PanelHost;
    const panel = Object.assign(new Panel(host), { phys: PHYS, kit: { ...TV, ...PV, infoView, pmiView } });
    root.append(panel.el);
    panel.show(stepDoc());
    for (const tab of ['tree', 'props', 'layers', 'info'] as PanelTab[]) {
      panel.setTab(tab);
      audit(`패널 ${tab}`, panel.el, bad, seen);
    }
    expect(panel.el.querySelector('table.grid')?.closest('section')).not.toBeNull();
    panel.show(pmiDoc());
    panel.setTab('pmi');
    audit('패널 pmi', panel.el, bad, seen);
    expect(panel.el.querySelectorAll('[role=table]').length).toBe(2);

    // 대화 상자 셋: 키 도움말(키 표)·표시 설정(고르기 셋)·그림 저장(고르기 셋·저장)
    const dlgs: [string, () => unknown][] = [
      ['키 도움말', () => openDialog('키보드로 3D 보기 다루기', keyHelpBody(KEYS_VIEWER))],
      ['표시 설정', () => app.showDisplaySettings()],
      ['그림 저장', () => openDialog('그림 저장', imageDialogBody(SNAP, { scale: 1, transparent: false, overlays: true }, noop))],
    ];
    for (const [what, open] of dlgs) {
      open();
      const dlg = document.querySelector('dialog')!;
      if (!nameOf(dlg)) bad.push(`대화 상자 ${what}: 이름 없음`);
      audit(`대화 상자 ${what}`, dlg, bad, seen);
      closeDialog();
    }

    // 메뉴 둘: 앱 설정(항목·확인 항목) · 고르기(라디오 항목 묶음 + 구분선 + 확인 항목 — 문서 없이 꺼진 도구 막대 단추를 이 시험에서만 켜고 누른다)
    root.querySelector<HTMLButtonElement>('.title-actions button[aria-haspopup="menu"]')!.click();
    audit('메뉴 앱 설정', document.querySelector('.menu')!, bad, seen);
    closeMenu();
    const pick = root.querySelector<HTMLButtonElement>('.toolbar [data-tool="pick"]')!;
    pick.disabled = false;
    pick.click();
    audit('메뉴 고르기', document.querySelector('.menu')!, bad, seen);
    expect(document.querySelectorAll('.menu [role=menuitemradio]').length).toBeGreaterThan(1);
    closeMenu();

    // 셈이 비지 않았다: 표(진짜 둘 — 레이어·키 도움말, ARIA 셋 — 부품별 보이기·PMI 둘), 목록(최근 문서·안내 줄), 묶음, 이름-값 칸, 나무·탭·메뉴 항목
    const kinds = ['table', 'list', 'listitem', 'radiogroup', 'radio', 'group', 'term', 'definition', 'tree', 'treeitem', 'tablist', 'tab', 'menu', 'menuitemradio', 'menuitemcheckbox', 'row', 'cell', 'columnheader'];
    expect(
      [kinds.filter((k) => !seen.roles.has(k)), seen.tables >= 5, seen.lists >= 2, seen.groups >= 6, seen.pairs >= 10, seen.items >= 10, bad],
      `${bad.join('\n')}\n본 것: 표 ${seen.tables} · 목록 ${seen.lists} · 묶음 ${seen.groups} · 이름-값 칸 ${seen.pairs} · 항목 ${seen.items}`,
    ).toEqual([[], true, true, true, true, true, []]);
  });
});

// ───────────────────────── (B) 작업·단계 시간 한도 ─────────────────────────

/**
 * 317차 셈: 최근 성공 다섯 실행(워크플로마다 `gh run list --status success --limit 5`, 실행마다 `gh run view --json jobs` — completedAt − startedAt, 건너뛴 것 뺌)의
 * 작업·한도 단계 가장 긴 초. ci.yml test 47100073234~47129306939, deploy.yml 47100242200~47129634256, mobile-validation.yml 47100073361~47129307082.
 * deploy test는 「PR이 이미 통과」 판정 뒤 조각을 건너뛰어 11초였다 — 판정이 거짓이면 PR 조각과 같은 시험을 돌므로 PR 조각 가장 긴 51초로 셈.
 * 다섯 번 모두 돌지 않은 단계(글꼴 캐시가 맞아 깔기를 건너뜀)는 ci-guard 20번이 적은 미러 느린 날 apt 326초로 셈.
 */
const RECENT: Record<string, { job: number; steps: Record<string, number> }> = {
  // 332차: 끊긴 조각 요약 단계(if: cancelled() — 성공·실패 실행은 건너뛰어 잰 값 없음)는 gh 작업 목록 한 번이라 browser-check 「Note a failed main deploy」(gh 한두 번)의 가장 긴 4초로 셈
  'ci.yml test': { job: 51, steps: { 'Note why this test shard was cancelled': 4 } },
  // 337차: 조각 가르기(조각이 실패·취소된 실행에서만 — 잰 값 없음)는 어림 — 준비 몇 초 + 작업 목록 받기 최대 넷 + 기다림 15초 셋 ≈ 50초(한도 5분 ≥ × 2)
  'ci.yml triage': { job: 50, steps: {} },
  'deploy.yml build': { job: 24, steps: {} },
  'deploy.yml test': { job: 51, steps: { 'Check whether a pull request already passed these test shards on this tree': 6 } },
  'deploy.yml deploy': { job: 41, steps: { 'Install the Korean glyphs to keep them for the mobile check': 326, 'Confirm the live site serves this build': 34 } },
  'deploy.yml baseline-reports': { job: 90, steps: { 'Wait for mobile audit tools (Korean glyphs, lighthouse)': 18, 'Measure the baseline cold mobile loads (three rounds)': 23 } },
  'mobile-validation.yml validate-mobile': { job: 54, steps: { 'Wait for mobile audit tools (Korean glyphs, lighthouse)': 1, 'Compare cold mobile loads': 20 } },
  'mobile-validation.yml browser-check': {
    job: 48,
    steps: {
      'Note a failed main deploy': 4,
      'Note known vulnerabilities in app dependencies': 1,
      'Wait for browser check tools (Korean glyphs, playwright-cli)': 2,
      'Check the candidate build in a mobile browser': 8,
    },
  },
};

describe('317차 작업·단계 시간 한도(워크플로 글)', () => {
  it('모든 작업에 timeout-minutes가 있고, 작업·단계 한도가 최근 성공 다섯 실행의 가장 긴 시간 × 2 이상이다(새 작업·한도 단계는 잰 값을 표에)', () => {
    const got: string[] = [];
    const bad: string[] = [];
    for (const f of ['ci.yml', 'deploy.yml', 'mobile-validation.yml']) {
      const jobs = readFileSync(join(ROOT, '.github/workflows', f), 'utf8').split(/\njobs:\n/)[1] ?? '';
      for (const m of jobs.matchAll(/^ {2}([a-z][a-z0-9_-]*):\n([\s\S]*?)(?=^ {2}[a-z][a-z0-9_-]*:\n|(?![\s\S]))/gm)) {
        const key = `${f} ${m[1]}`;
        const want = RECENT[key];
        const limit = Number(/^ {4}timeout-minutes: (\d+)$/m.exec(m[2]!)?.[1] ?? 0);
        got.push(key);
        if (!want) bad.push(`${key}: 잰 값이 표에 없음(새 작업 — 최근 성공 실행의 가장 긴 시간을 RECENT에)`);
        if (!limit) bad.push(`${key}: 작업 timeout-minutes 없음(기본 360분)`);
        else if (want && limit * 60 < 2 * want.job) bad.push(`${key}: 작업 한도 ${limit}분 < 최근 가장 긴 ${want.job}초 × 2`);
        for (const s of m[2]!.split(/\n(?= {6}- )/)) {
          const t = /^ {8}timeout-minutes: (\d+)$/m.exec(s)?.[1];
          if (!t) continue;
          const name = /^ {6}- name: (.+)$/m.exec(s)?.[1]?.trim() ?? '(이름 없는 단계)';
          const w = want?.steps[name];
          if (w === undefined) bad.push(`${key} 「${name}」: 한도 단계의 잰 값이 표에 없음`);
          else if (Number(t) * 60 < 2 * w) bad.push(`${key} 「${name}」: 단계 한도 ${t}분 < 최근 가장 긴 ${w}초 × 2`);
        }
      }
    }
    expect([got, bad], bad.join('\n')).toEqual([Object.keys(RECENT), []]);
  });
});
