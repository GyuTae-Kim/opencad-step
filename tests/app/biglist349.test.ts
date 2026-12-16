// @vitest-environment jsdom
/**
 * 349차(재발 막기 — 큰 목록 DOM 크기, 공통 기준 NC 338): 파일이 커서 항목이 수천·수만이 되는 패널 목록마다
 * ① 마디 수가 항목 수에 비례하는지(가상·잘라 그리는 목록은 1천·1만, 전부 그리는 목록은 무거워 1천·2천으로 비례만),
 * ② 잘라 그리거나 가상화한 목록에서 화면 읽기가 전체 수·지금 자리를 아는지(aria-setsize·posinset·rowcount·rowindex — WCAG 1.3.1·4.1.2),
 * ③ 끝 이동(End·끝까지 굴리기)이 끝까지 가는지, ④ 자료·찾기 결과를 자르는 한도가 없는지(사용자 정책 2026-11-02 「처리는 로컬이니 파일 크기로 거절하거나 자르지 말 것」).
 * 앱 패널(Panel)과 뷰어 조각의 목록 모듈(treeview·panelview·pmiview·infoview·propsview)을 jsdom에서 그대로 쓴다(treeview.test 배치 흉내 — 본문 280px).
 * 큰 문서는 시험 안에서 자료로 만든다(파일 픽스처 없음).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GroupInfo } from 'opencad-viewer3d';
import { createDoc, createVisibility, type DocLayer, type DocPmi, type ProductNode, type StepDoc } from '../../src/app/doc';
import { Fmt } from '../../src/app/display';
import type { InterferencePair } from '../../src/app/interference';
import { Panel, type PanelHost } from '../../src/app/panel';
import type { ParseResult } from '../../src/app/protocol';
import * as INFO from '../../src/app/infoview';
import * as PMI from '../../src/app/pmiview';
import * as PROPS from '../../src/app/propsview';
import * as PV from '../../src/app/panelview';
import * as TV from '../../src/app/treeview';
import type { TreeView, VList } from '../../src/app/treeview';

const ROOT = join(__dirname, '../..');
const read = (f: string) => readFileSync(join(ROOT, f), 'utf8');
const VIEW = 280;
const TREE_TOP = 120;
const GRID_TOP = 300;
/** 가상·잘라 그리는 목록을 재는 두 크기와, 전부 그리는 목록(무거움 — 비례만 본다)의 두 크기 */
const SIZES = [1000, 10000] as const;
const FULL = [1000, 2000] as const;

/** 큰 문서: 뿌리 → 부품 n개(납작 — 뿌리는 처음부터 펼침), 부품 0은 속성 full개, PMI 표현·의미 n개, 저장된 보기·레이어 full개, 경고 n개, 간섭 쌍 pairs개, 부품별 묶음 n개 */
function bigDoc(n: number, full: number, pairs = n): { d: StepDoc; groups: GroupInfo[] } {
  const parts: ProductNode[] = Array.from({ length: n }, (_, i) => ({ name: `part-${i + 1}`, productId: `P-${i + 1}`, meshIds: [`m${i}`], children: [] }));
  const warnings = Array.from({ length: n }, (_, i) => `지원하지 않는 개체 X_${i} 1개`);
  const d = createDoc('big.stp', 1, { scene: { meshes: [], lines: [], warnings, meta: { products: [{ name: 'asm', productId: 'asm', meshIds: [], children: parts }] } }, ms: 1 } as unknown as ParseResult);
  const w = d as unknown as { layers: DocLayer[]; pmi: DocPmi; vis: StepDoc['vis'] };
  w.layers = Array.from({ length: full }, (_, i) => ({ name: `layer-${i + 1}`, description: '', visible: true, itemIds: [] }));
  w.pmi = {
    presentations: Array.from({ length: n }, (_, i) => ({ id: `pmi-${i}`, name: `note-${i + 1}`, type: 'ANNOTATION_CURVE_OCCURRENCE', stepId: 10 + i })),
    semantic: Array.from({ length: n }, (_, i) => ({ kind: 'dimension' as const, type: 'DIMENSIONAL_SIZE', name: `dim-${i + 1}`, value: `${i} mm`, stepId: 20 + i })),
    views: Array.from({ length: full }, (_, i) => ({ id: 30 + i, name: `view-${i + 1}`, target: [0, 0, 0], dir: [0, 0, 1], up: [0, 1, 0], distance: 10, projection: 'perspective', height: 0 })) as DocPmi['views'],
  };
  w.vis = createVisibility(w.layers, w.pmi);
  d.products[0]!.children[0]!.props = { items: Array.from({ length: full }, (_, i): [string, string] => [`prop-${i + 1}`, `value-${i + 1}`]) };
  const list: InterferencePair[] = Array.from({ length: pairs }, (_, i) => ({ a: `m${i}`, b: `m${i + 1}`, count: 3, trisA: [], trisB: [] }));
  d.interference = { running: false, done: 0, total: 0, result: { pairs: list, tested: pairs, ms: 1 } as never };
  const groups = Array.from({ length: n }, (_, i) => ({ name: `part-${i + 1}`, count: 1, visible: true }) as GroupInfo);
  return { d, groups };
}

function host(d: StepDoc, groups: GroupInfo[]): PanelHost {
  return new Proxy(
    {
      measuring: false,
      measureKind: 'points',
      touch: false,
      multiPick: false,
      fmt: new Fmt('mm'),
      isVisible: () => true,
      groups: () => groups,
      selectKey: (k: string | null) => void (d.selKey = k),
    } as Record<string, unknown>,
    { get: (t, k) => (k in t ? t[k as string] : () => undefined) },
  ) as unknown as PanelHost;
}

/** 배치 흉내(treeview.test 꼴): 패널 본문의 굴림 자리와 그에 따른 목록 자리 */
let scrollTop = 0;
beforeEach(() => {
  scrollTop = 0;
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    const at = (top: number, height: number) => ({ top, bottom: top + height, height, left: 0, right: 300, width: 300, x: 0, y: top, toJSON: () => ({}) }) as DOMRect;
    if (this.classList.contains('panel-body')) return at(0, VIEW);
    if (this.classList.contains('tree')) return at(TREE_TOP - scrollTop, parseFloat(this.style.height) || 0);
    if (this.getAttribute('role') === 'rowgroup') return at(GRID_TOP - scrollTop, parseFloat(this.style.height) || 0);
    return at(0, 0);
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

function mount(d: StepDoc, groups: GroupInfo[] = []) {
  const panel = new Panel(host(d, groups));
  panel.kit = { ...TV, ...PV, ...PMI, ...INFO } as unknown as Panel['kit'];
  panel.phys = PROPS;
  document.body.append(panel.el);
  const body = panel.el.querySelector<HTMLElement>('.panel-body')!;
  Object.defineProperty(body, 'clientHeight', { configurable: true, get: () => VIEW });
  Object.defineProperty(body, 'scrollTop', { configurable: true, get: () => scrollTop, set: (v: number) => void (scrollTop = Math.max(0, v)) });
  panel.show(d);
  const p = panel as unknown as { tree: TreeView | null; groupList: VList | null; pmi: { lists: VList[] } | null };
  const row = (key: string) => panel.el.querySelector<HTMLElement>(`.tree-row[data-key="${key}"]`);
  const key = (k: string, el: Element = document.activeElement!) => el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
  return { panel, p, row, key };
}

/** 요소와 그 아래 마디(요소) 수 */
const nodes = (el: Element | null | undefined): number => (el ? el.querySelectorAll('*').length + 1 : 0);
/** 목록 항목 수 */
const items = (el: Element | null | undefined, sel: string): number => el?.querySelectorAll(sel).length ?? 0;

type Count = { name: string; kind: string; at: [number, number]; nodes: [number, number]; items: [number, number] };

/** 한 크기에서 목록마다 [마디 수, 항목 수] */
function measure(n: number, full: number, which: 'big' | 'full'): Record<string, [number, number]> {
  const { d, groups } = bigDoc(n, full);
  const { panel } = mount(d, groups);
  const out: Record<string, [number, number]> = {};
  const q = (s: string) => panel.el.querySelector(s);
  if (which === 'big') {
    out['모델 트리'] = [nodes(q('.tree')), items(q('.tree'), '[role=treeitem]')];
    out['부품별 보이기 표'] = [nodes(q('.vgrid[aria-label="부품별 보이기"]')), items(q('.vgrid[aria-label="부품별 보이기"]'), '.vgrid-row:not(.vgrid-head)')];
    const list = [...panel.el.querySelectorAll('.prop-group')].find((s) => s.querySelector('h2')?.textContent === '간섭 검사')?.querySelector('[role=list]');
    out['간섭 쌍'] = [nodes(list), items(list, '[role=listitem]')];
    panel.setTab('pmi');
    const grids = panel.el.querySelectorAll('.pmi-grid');
    out['PMI 표현 표'] = [nodes(grids[0]), items(grids[0], '.vgrid-row:not(.vgrid-head)')];
    out['PMI 의미 표'] = [nodes(grids[1]), items(grids[1], '.vgrid-row:not(.vgrid-head)')];
    panel.setTab('info');
    out['정보 탭 경고'] = [nodes(q('.warn-list')), items(q('.warn-list'), 'li')];
  } else {
    panel.setTab('layers');
    out['레이어 표'] = [nodes(q('table.grid')), items(q('table.grid tbody'), 'tr')];
    panel.setTab('pmi');
    out['저장된 보기'] = [nodes(q('.view-list')), items(q('.view-list'), 'button')];
    d.selKey = '0/0';
    panel.setTab('props');
    const dl = q('.prop-group dl');
    out['부품 속성 표'] = [nodes(dl), items(dl, '.prop-row')];
  }
  return out;
}

describe('349차 큰 목록 DOM 크기', () => {
  it('① 목록 표: 가상·잘라 그리는 목록은 1천·1만에서 마디 수가 같고, 전부 그리는 목록은 항목 수에 비례(1천 → 2천이면 거의 두 배)', () => {
    const a = measure(SIZES[0], 10, 'big');
    const b = measure(SIZES[1], 10, 'big');
    const c = measure(10, FULL[0], 'full');
    const e = measure(10, FULL[1], 'full');
    const KIND: Record<string, string> = {
      '모델 트리': '가상',
      '부품별 보이기 표': '가상',
      'PMI 표현 표': '가상',
      'PMI 의미 표': '가상',
      '간섭 쌍': '잘라 그림 200',
      '정보 탭 경고': '잘라 그림 300',
      '레이어 표': '전부',
      '저장된 보기': '전부',
      '부품 속성 표': '전부',
    };
    const table: Count[] = [
      ...Object.keys(a).map((k) => ({ name: k, kind: KIND[k]!, at: [...SIZES] as [number, number], nodes: [a[k]![0], b[k]![0]] as [number, number], items: [a[k]![1], b[k]![1]] as [number, number] })),
      ...Object.keys(c).map((k) => ({ name: k, kind: KIND[k]!, at: [...FULL] as [number, number], nodes: [c[k]![0], e[k]![0]] as [number, number], items: [c[k]![1], e[k]![1]] as [number, number] })),
    ];
    console.log(table.map((t) => `${t.name} · ${t.kind} · ${t.at.join('/')}개 → 마디 ${t.nodes.join('/')} · 항목 ${t.items.join('/')}`).join('\n'));
    const bad: string[] = [];
    for (const t of table) {
      if (!t.nodes[0]) bad.push(`${t.name}: 그려지지 않음`);
      else if (t.kind === '전부') {
        const r = t.nodes[1] / t.nodes[0];
        if (!(r > 1.9 && r < 2.1) || t.items[1] < t.at[1]) bad.push(`${t.name}: 전부 그림인데 비 ${r.toFixed(2)}·항목 ${t.items[1]}`);
      } else if (t.nodes[0] !== t.nodes[1] || t.items[0] !== t.items[1] || t.items[1] > 400) bad.push(`${t.name}: ${t.kind}인데 마디 ${t.nodes.join('/')}·항목 ${t.items.join('/')}`);
    }
    expect(bad).toEqual([]);
  });

  it('② ③ 가상 목록(모델 트리·부품별 보이기 표·PMI 두 표): 1만 개에서 전체 수·자리를 알리고 End·끝까지 굴리기로 마지막 항목에 닿는다', () => {
    const n = SIZES[1];
    const { d, groups } = bigDoc(n, 10);
    const { panel, p, row, key } = mount(d, groups);
    const aria = (el: Element | null) => ['aria-level', 'aria-posinset', 'aria-setsize'].map((a) => el?.getAttribute(a));
    expect(aria(row('0/0'))).toEqual(['2', '1', String(n)]);
    row('0')!.focus();
    key('End');
    expect((document.activeElement as HTMLElement).dataset.key).toBe(`0/${n - 1}`);
    expect(aria(document.activeElement)).toEqual(['2', String(n), String(n)]);
    // 부품별 보이기 표: 행 수(머리 줄 포함)·끝까지 굴리면 마지막 줄(행 번호 n + 1)
    const grid = panel.el.querySelector('.vgrid[aria-label="부품별 보이기"]')!;
    expect(grid.getAttribute('aria-rowcount')).toBe(String(n + 1));
    scrollTop = GRID_TOP + (n - 1) * 26;
    p.groupList!.update();
    expect(grid.querySelector(`[aria-rowindex="${n + 1}"]`)).not.toBeNull();
    // PMI 두 표
    scrollTop = 0;
    panel.setTab('pmi');
    const grids = [...panel.el.querySelectorAll('.pmi-grid')];
    expect(grids.map((g) => g.getAttribute('aria-rowcount'))).toEqual([String(n + 1), String(n + 1)]);
    scrollTop = GRID_TOP + (n - 1) * 26;
    p.pmi!.lists.forEach((l) => l.update());
    expect(grids.map((g) => !!g.querySelector(`[aria-rowindex="${n + 1}"]`))).toEqual([true, true]);
  });

  it('② ③ 줄 수 한도로 잘린 모델 트리(「더 보기」 꼴): 형제 수는 잘리기 전 수, End는 불러온 끝 줄(그 자리·전체 수), 안내와 「더 보기」, 더 보면 진짜 끝까지', () => {
    const n = FULL[0];
    // 511차: 간섭 쌍·경고도 200·300을 넘으면 같은 꼴(.tree-more) — 나무만 세게 쌍은 10
    const { d } = bigDoc(n, 10, 10);
    d.treeLimit = 300;
    const { panel, row, key } = mount(d);
    const aria = (el: Element | null) => ['aria-posinset', 'aria-setsize'].map((a) => el?.getAttribute(a));
    expect(panel.el.querySelectorAll('.tree-more').length).toBe(1);
    expect(aria(row('0/0'))).toEqual(['1', String(n)]);
    row('0')!.focus();
    key('End');
    expect((document.activeElement as HTMLElement).dataset.key).toBe('0/298');
    expect(aria(document.activeElement)).toEqual(['299', String(n)]);
    // 「더 보기」를 누르면 줄 한도가 늘어 진짜 끝(형제 수 그대로)
    panel.el.querySelector<HTMLButtonElement>('.tree-more button')!.click();
    expect(panel.el.querySelector('.tree-more')).toBeNull();
    // 초점은 그 줄에 남고(다시 그려도), End는 이제 진짜 끝 줄
    expect((document.activeElement as HTMLElement).dataset.key).toBe('0/298');
    key('End');
    expect((document.activeElement as HTMLElement).dataset.key).toBe(`0/${n - 1}`);
    expect(aria(document.activeElement)).toEqual([String(n), String(n)]);
  });

  it('② ③ ④ 줄 수 한도로 잘린 이름 거르기 결과: 맞은 수는 한도 없이 세고, 형제 수는 거른 형제 전체(잘리기 전), End는 불러온 끝 줄', () => {
    const n = FULL[0];
    const { d } = bigDoc(n, 10, 10);
    // part-1·part-10…19·part-100…199·part-1000 = 112
    d.treeFilter = 'part-1';
    d.treeLimit = 50;
    const { panel, row, key } = mount(d);
    expect(panel.el.querySelector('.filter-info')!.textContent!.replace(/\D/g, '')).toBe('112');
    expect(panel.el.querySelectorAll('.tree-more').length).toBe(1);
    const first = row('0/0')!;
    expect([first.getAttribute('aria-posinset'), first.getAttribute('aria-setsize')]).toEqual(['1', '112']);
    row('0')!.focus();
    key('End');
    expect([document.activeElement!.getAttribute('aria-posinset'), document.activeElement!.getAttribute('aria-setsize')]).toEqual(['49', '112']);
  });

  it('② 잘라 그린 간섭 쌍(200쌍까지): 항목마다 전체 쌍 수·자리, 그 밖 쌍 수 안내(잘리지 않으면 aria 그대로)', () => {
    const n = FULL[0];
    const { d } = bigDoc(10, 10, n);
    const { panel } = mount(d);
    const its = [...panel.el.querySelectorAll('[role=list] > [role=listitem]')];
    expect(its).toHaveLength(200);
    expect(its.map((e) => [e.getAttribute('aria-posinset'), e.getAttribute('aria-setsize')]).filter(([pos, size], i) => pos !== String(i + 1) || size !== String(n))).toEqual([]);
    expect(panel.el.textContent).toContain('그 밖');
    const small = bigDoc(10, 10, 150);
    const m = mount(small.d);
    const few = [...m.panel.el.querySelectorAll('[role=list] > [role=listitem]')];
    expect(few).toHaveLength(150);
    expect(few.filter((e) => e.hasAttribute('aria-setsize') || e.hasAttribute('aria-posinset'))).toEqual([]);
  });

  it('② 잘라 그린 정보 탭 경고(300개까지): 항목마다 전체 경고 수·자리, 「처음 300개만」 안내', () => {
    const n = FULL[0];
    const { d } = bigDoc(n, 10);
    const { panel } = mount(d);
    panel.setTab('info');
    const li = [...panel.el.querySelectorAll('.warn-list > li')];
    expect(li).toHaveLength(300);
    expect(li.map((e) => [e.getAttribute('aria-posinset'), e.getAttribute('aria-setsize')]).filter(([pos, size], i) => pos !== String(i + 1) || size !== String(n))).toEqual([]);
    expect(panel.el.textContent).toContain('처음 300개만 보입니다.');
  });

  // 511차(사용자 원칙 2026-11-02 「크기로 자르지 말 것」 — SKP 505차 꼴): 전에는 안내 글뿐이라 200쌍·300개 밖을 볼 길이 없었다
  it.each([
    ['간섭 쌍', 'tree', '[role=list] > [role=listitem]', 200, '.link-btn', (n: number, all: number) => `그 밖 ${(all - n).toLocaleString('ko-KR')}쌍은 목록에 넣지 않았습니다.`],
    ['정보 탭 경고', 'info', '.warn-list > li', 300, null, (n: number) => `처음 ${n.toLocaleString('ko-KR')}개만 보입니다.`],
  ] as const)('③ 511차 %s: 「N줄 더 보기」로 끝까지 — 안내·단추의 수, 항목 자리·전체 수, 초점은 새 첫 줄, 탭을 오가도 늘린 만큼', (_, tab, sel, step, inner, hint) => {
    const all = 1234;
    const { d } = bigDoc(all, 10);
    const { panel } = mount(d);
    panel.setTab(tab);
    const rows = () => [...panel.el.querySelectorAll<HTMLElement>(sel)];
    const tail = () => panel.el.querySelector<HTMLElement>('.tree-more');
    const more = () => tail()!.querySelector('button')!;
    const seen: [number, string, string][] = [];
    for (let guard = 0; tail() && guard < 10; guard++) {
      const n = rows().length;
      seen.push([n, tail()!.querySelector('.hint')!.textContent!, more().textContent!]);
      // 키보드로 누름: 초점은 새로 보인 첫 줄(쌍은 그 이름 단추, 경고는 그 줄)로
      more().focus();
      more().click();
      const first = rows()[n]!;
      expect(document.activeElement).toBe(inner ? first.querySelector(inner) : first);
      // 탭을 오가면(다시 그림) 늘린 만큼 그대로
      const now = rows().length;
      panel.setTab('layers');
      panel.setTab(tab);
      expect(rows()).toHaveLength(now);
    }
    const want: [number, string, string][] = [];
    for (let n: number = step; n < all; n += step) want.push([n, hint(n, all), `${Math.min(step, all - n)}줄 더 보기`]);
    expect(seen).toEqual(want);
    expect(rows()).toHaveLength(all);
    expect(rows().filter((e, i) => e.getAttribute('aria-posinset') !== String(i + 1) || e.getAttribute('aria-setsize') !== String(all))).toEqual([]);
    expect(rows().at(-1)!.textContent).toContain(tab === 'tree' ? `m${all - 1}` : `X_${all - 1}`);
  });

  it('③ 511차 간섭 쌍: 겹친 부피가 끝나 묶음을 갈아 끼워도 늘린 만큼·초점 그대로, 새 검사를 시작하면 처음 200쌍부터', () => {
    const { d } = bigDoc(10, 10, 1000);
    const { panel } = mount(d);
    const pairs = d.interference!.result!;
    const rows = () => [...panel.el.querySelectorAll<HTMLElement>('[role=list] > [role=listitem]')];
    d.interference = { running: true, done: 0, total: 0, result: pairs, phase: 'volume' };
    panel.onInterference();
    panel.el.querySelector<HTMLButtonElement>('.tree-more button')!.click();
    expect(rows()).toHaveLength(400);
    rows()[250]!.querySelector('button')!.focus();
    d.interference = { running: false, done: 0, total: 0, result: { ...pairs, pairs: pairs.pairs.map((p) => ({ ...p })) } };
    panel.onInterference();
    expect(rows()).toHaveLength(400);
    expect(document.activeElement).toBe(rows()[250]!.querySelector('button'));
    d.interference = { running: true, done: 0, total: 0 };
    panel.onInterference();
    d.interference = { running: false, done: 0, total: 0, result: pairs };
    panel.onInterference();
    expect(rows()).toHaveLength(200);
  });

  it('④ 자료를 자르는 한도 없음: 측정 기록(CSV 복사용)은 앞 줄을 버리지 않고, 간섭 검사 워커는 쌍 수를 자르지 않는다', () => {
    const body = /function logMeasure\([^)]*\): void \{([\s\S]*?)\n\}/.exec(read('src/app/app.ts'))?.[1] ?? '';
    expect(body).toContain('d.measureLog.push(r)');
    expect(body).not.toMatch(/shift\(|splice\(|length\s*>/);
    expect(read('src/worker/check.worker.ts')).not.toContain('maxPairs');
  });
});
