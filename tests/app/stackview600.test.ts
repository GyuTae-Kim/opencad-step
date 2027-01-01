// @vitest-environment jsdom
/** 600차: 「공차 쌓기」 묶음의 3D 화살표 · 기억하기 · 검사표의 잰 값 · 저장(stackview.ts). 셈과 그림의 답은 tests/stackpic600.test.ts */
import { beforeAll, expect, it, vi } from 'vitest';
import { translate } from '../../site/i18n.mjs';
import { DEFAULT_DISPLAY, Fmt } from '../../src/app/display';
import type { StepDoc } from '../../src/app/doc';
import { faceDetails, type FacePick } from '../../src/app/faces';
import type { Row } from '../../src/app/inspect';
import { keepSheet } from '../../src/app/inspectstore';
import { stackTool } from '../../src/app/stacktool';
import { holeMarks, holesTagged } from '../../src/app/toolviews';
import '../../src/app/stackpaper';
import '../../src/app/stackview';
import type { StackHost } from '../../src/app/stackview';
import { write } from '../comparecheck';
import { box, hexa } from '../holeText';
import { extrude, pts } from '../solids';
import { readText } from '../wallcheck';

const plain = (s: string): string => s.replace(/[\u2066-\u2069]/g, '').replace(/ \/ body/g, '');
const text = (el: Element | null | undefined): string => plain(el?.textContent ?? '').replace(/\s+/g, ' ').trim();
let d: StepDoc;
let host: StackHost;
let panel: HTMLElement;
const saved: string[] = [];
const group = (): HTMLElement => panel.querySelector('.stk')!;
const button = (label: string): HTMLButtonElement => [...panel.querySelectorAll('button')].find((b) => text(b) === label)!;
const lines = (name: string): string[] => [...group().querySelectorAll(`[aria-label="${name}"] > [role=listitem]`)].map(text);
const says = (): string => text(group().querySelector('.move-say:nth-of-type(2)') ?? [...group().querySelectorAll('.move-say')][1]);
const news = (): string => text(group().querySelector('.insp-news'));
const field = (label: string): HTMLInputElement => [...group().querySelectorAll('input')].find((i) => (i.getAttribute('aria-label') ?? text(i.closest('label'))) === label)!;
function type(label: string, v: string): void {
  const x = field(label);
  x.value = v;
  x.dispatchEvent(new Event('change'));
}
const open = async (): Promise<void> => {
  const tools = document.createElement('div');
  const tree = document.createElement('section');
  tree.className = 'prop-group';
  tree.append(tools);
  panel.replaceChildren(tree);
  stackTool(d, host, tools);
  button('공차 쌓기').click();
  await vi.waitFor(() => expect(text(panel.querySelector('.stk h2'))).toBe('공차 쌓기'));
};
/** 안쪽 너비가 wide인 집에 20과 29.5를 넣은 조립 */
const house = (wide: number): StepDoc => readText(write({ name: 'Asm', kids: [
  { name: 'Housing', solid: (w) => extrude(w, [pts([-5, -5], [wide + 5, -5], [wide + 5, 20], [wide, 20], [wide, 0], [0, 0], [0, 20], [-5, 20])], 0, 20) },
  { name: 'Spacer', solid: (w) => w.solid(hexa(w, box(0, 0, 0, 20, 20, 20))) }, { name: 'Block', solid: (w) => w.solid(hexa(w, box(20, 0, 0, 49.5, 20, 20))) },
] }));
function face(part: string, x: number, n: number): FacePick {
  const m = d.scene.meshes.find((q) => plain(q.name!) === part)!;
  const t = d.faces!.tables[d.faces!.tableOf.get(m.id)!]!;
  return Array.from(t.stepIds, (_, f) => faceDetails(m, t, f, d.faces!.kinds)!).find((q) => q.normal?.[0] === n && Math.abs(q.center[0] - x) < 1e-6)!;
}
/** 가짜 뷰어: 토막만 z로 100 옮겨 그렸다 */
const viewer = { itemLook: (id: string) => (id === d.scene.meshes[2]!.id ? { matrix: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 100, 1] } : null), project: () => ({ onScreen: true }) } as never;
const marks = (): [string, number[], number[]][] => holeMarks(d, viewer, host.fmt).map((a) => [a.label!, [...a.a].map((v) => Math.round(v * 10) / 10), [...(a.b ?? [])].map((v) => Math.round(v * 10) / 10)]);

beforeAll(async () => {
  localStorage.clear();
  d = house(50);
  host = { fmt: new Fmt('mm', DEFAULT_DISPLAY, 'ko-KR'), showFaces: () => {}, say: () => {}, drawMarks: () => {}, isVisible: () => true, saveDxf: async (x: { tail: string; notes: string[] }) => void saved.push(x.tail, ...x.notes) } as unknown as StackHost;
  panel = document.body.appendChild(document.createElement('div'));
  await open();
  d.faceSel = [face('Block', 49.5, 1), face('Block', 20, -1), face('Spacer', 20, 1), face('Spacer', 0, -1), face('Housing', 0, 1), face('Housing', 50, -1)].map((f) => ({ face: f, pick: {} as never }));
  button('고른 면 더하기').click();
  type('치수 1 → 2 공차', '±0.1');
  type('치수 3 → 4 공차', '0');
  type('치수 5 → 6 공차', '49.9 ~ 50.2');
  type('요구하는 틈 최소', '0.2');
});

it('600차: 면의 번호와 치수의 화살표와 틈이 3D에 놓이고, 옮겨 그린 부품은 그 자리에 놓인다. 끄면 없어진다', () => {
  const all = marks();
  const arrows = all.filter((m) => m[2].length);
  expect([holesTagged(d), all.filter((m) => !m[2].length).map((m) => m[0]), arrows.map((m) => m[0]), arrows.map((m) => m[2][0]! - m[1][0]!).map((v) => Math.round(v * 10) / 10), arrows.map((m) => m[1][2]! >= 100)]).toEqual([
    true, ['1', '2', '3', '4', '5', '6'], ['1 → 2 29.5 ±0.1', '3 → 4 20 ±0', '5 → 6 50 (49.9 ~ 50.2)', '틈 0.3 mm ~ 0.8 mm'].map((t) => t.replace(/^(\d → \d) /, '$1  ')), [-29.5, -20, 50, -0.5], [true, false, false, false],
  ]);
  const box1 = [...group().querySelectorAll('label.check')].find((l) => text(l) === '3D에 화살표 보이기')!.querySelector('input')!;
  box1.click();
  const off = [holesTagged(d), marks().length];
  box1.click();
  expect([off, marks().length]).toEqual([[false, 0], 10]);
});

it('600차: 검사표에 적은 잰 값을 같은 치수에만 넣고, 없는 치수를 말한다. 시료가 여럿이면 고른다', () => {
  button('검사표의 잰 값 넣기').click();
  const none = news();
  const row = (x: Partial<Row>): Row => ({ group: 'size', code: 'size.0', what: '전체 가로', name: '', sign: '', nominal: '20', unit: 'mm', places: 0, tol: null, mods: '', datums: '', count: 1, at: [], marks: [], no: '1', cells: ['20.03', '20.05'], ...x });
  // 세 전체 치수가 모두 20인 토막: 틈의 방향의 것만 맞다
  const spans = [[[0, 0, 0], [0, 20, 0]], [[0, 0, 0], [0, 0, 20]], [[0, 0, 0], [20, 0, 0]]] as never[];
  keepSheet({ key: '', name: 'Spacer', id: 'Spacer', file: 'old.stp', sheet: { v: 1, next: 4, samples: ['', '둘째'], head: { part: '', rev: '', by: '', date: '' }, rows: spans.map((span, i) => row({ no: String(i + 1), code: `size.${i}`, span, cells: i === 2 ? ['20.03', '20.05'] : ['19', '19'] })) } });
  button('검사표의 잰 값 넣기').click();
  const first = [news(), field('치수 3 → 4 잰 값').value, field('치수 1 → 2 잰 값').value];
  const pick = [...group().querySelectorAll('select')].find((s) => text(s).includes('둘째'))!;
  pick.value = '1';
  pick.dispatchEvent(new Event('change'));
  expect([none, first, field('치수 3 → 4 잰 값').value]).toEqual([
    '이 부품들의 검사표가 이 브라우저에 없습니다. 검사표에서 번호를 매기고 잰 값을 적은 뒤 다시 누르십시오.',
    ['검사표에서 잰 값 1개를 넣었습니다. · 검사표에 잰 값이 없는 치수: 1 → 2, 5 → 6', '20.03', ''], '20.05',
  ]);
});

it('600차: 이름을 붙여 기억한 사슬은 닫았다 열어도 면 · 공차 · 요구 · 잰 값이 그대로고, 고친 파일에서는 옮겨진 면을 말하고 잰 값은 두고 온다', async () => {
  button('기억하기').click();
  const need = text(group().querySelector('.dlg-error:not([hidden])'));
  field('사슬 이름').value = '토막의 틈';
  button('기억하기').click();
  const kept = [news(), lines('기억한 사슬')];
  const was = [says(), field('치수 3 → 4 잰 값').value];
  for (const label of ['그림과 표 PDF로 저장', '엑셀로 저장', 'CSV로 저장']) {
    const n = saved.length;
    button(label).click();
    await vi.waitFor(() => expect(saved.length).toBeGreaterThan(n));
  }
  const words = new Set([...group().querySelectorAll('*')].flatMap((e) => [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => plain(n.nodeValue ?? '').trim())).concat([...group().querySelectorAll('[title]')].map((e) => e.getAttribute('title')!), saved));
  // 사슬과 시료의 이름은 사용자가 적은 글이다
  for (const w of ['토막의 틈', '#2 둘째']) words.delete(w);
  const left = (['en', 'de', 'ja', 'zh-CN'] as const).flatMap((l) => [...words].filter((w) => /[가-힣]/.test(w) && /[가-힣]/.test(translate(w, l))).map((w) => `${l} ${w}`));
  button('닫기').click();
  const closed = holesTagged(d);
  await open();
  const empty = lines('지나는 면').length;
  button('열기').click();
  const again = [news(), lines('지나는 면').length, says(), field('치수 3 → 4 잰 값').value, field('치수 1 → 2 공차').value, field('요구하는 틈 최소').value];
  // 안쪽 너비를 51로 고친 파일
  d = house(51);
  await open();
  button('열기').click();
  const moved = [news(), says(), field('치수 3 → 4 잰 값').value];
  button('지우기').click();
  button('정말 지우기').click();
  expect({ need, kept, saved, left, closed, empty, again, moved, rest: lines('기억한 사슬') }).toEqual({
    need: '사슬의 이름을 적은 뒤 누르십시오.', kept: ['사슬을 이 브라우저에 기억했습니다.', ['토막의 틈열기지우기']],
    saved: ['-tolerance-stack.pdf', '공차 쌓기의 그림과 표를 PDF로 저장했습니다: 모두 2쪽.', '-tolerance-stack.xlsx', '공차 쌓기를 엑셀 파일로 저장했습니다: 치수 3개.', '-tolerance-stack.csv', '공차 쌓기를 CSV로 저장했습니다: 치수 3개.'],
    left: [], closed: false, empty: 0, again: ['기억한 사슬을 열었습니다.', 6, ...was, '±0.1', '0.2'],
    moved: ['기억한 사슬을 열었습니다. · 기억할 때와 자리가 다른 면: 6 · 달라진 치수 5 → 6: 50 mm → 51 mm · 한계 치수로 넣은 공차를 비운 치수: 5 → 6 · 다른 판에서 잰 값은 넣지 않았습니다.', '가장 나쁠 때 모름', ''], rest: [],
  });
});
