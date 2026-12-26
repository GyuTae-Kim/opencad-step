// @vitest-environment jsdom
/** 599차: 제품 탭의 「공차 쌓기」 묶음(stacktool.ts · stackview.ts). 셈의 답은 tests/stack599.test.ts */
import { beforeAll, expect, it, vi } from 'vitest';
import { translate } from '../../site/i18n.mjs';
import { DEFAULT_DISPLAY, Fmt } from '../../src/app/display';
import type { StepDoc } from '../../src/app/doc';
import { faceDetails, type FacePick } from '../../src/app/faces';
import { stackTool } from '../../src/app/stacktool';
import '../../src/app/stackview';
import type { StackHost } from '../../src/app/stackview';
import { shift, through, write } from '../comparecheck';
import { box, drilled, hexa } from '../holeText';
import { extrude, pts, revolve } from '../solids';
import { readText, type Solid } from '../wallcheck';

const plain = (s: string): string => s.replace(/[\u2066-\u2069]/g, '').replace(/ \/ body/g, '');
const text = (el: Element | null | undefined): string => plain(el?.textContent ?? '').replace(/\s+/g, ' ').trim();
let d: StepDoc;
let host: StackHost;
let panel: HTMLElement;
const seen: string[] = [];
const group = (): HTMLElement => panel.querySelector('.stk')!;
const button = (label: string): HTMLButtonElement => [...panel.querySelectorAll('button')].find((b) => text(b) === label)!;
const lines = (name: string): string[] => [...group().querySelectorAll(`[aria-label="${name}"] > [role=listitem]`)].map(text);
const says = (): string[] => [...group().querySelectorAll('.move-say')].map(text);
const hints = (): string => [...group().querySelectorAll('.hint')].map(text).join(' / ');
const status = (): string => text(group().querySelector('[role=status]'));
const wrong = (): string => { const el = group().querySelector<HTMLElement>('.dlg-error')!; return el.hidden ? '' : text(el); };
function type(label: string, v: string): void {
  const x = [...group().querySelectorAll('input')].find((i) => (i.getAttribute('aria-label') ?? text(i.closest('label'))) === label)!;
  x.value = v;
  x.dispatchEvent(new Event('change'));
}
/** 부품의 그 쪽을 보는 면(둥근 면은 그 x에 축이 있는 것) */
function face(part: string, x: number, n = 0): FacePick {
  const m = d.scene.meshes.find((q) => plain(q.name!) === part)!;
  const t = d.faces!.tables[d.faces!.tableOf.get(m.id)!]!;
  return Array.from(t.stepIds, (_, f) => faceDetails(m, t, f, d.faces!.kinds)!).find((q) => (n ? q.normal?.[0] === n && Math.abs(q.center[0] - x) < 1e-6 : q.origin && Math.abs(q.origin[0] - x) < 1e-6))!;
}
const pick = (...l: FacePick[]): void => {
  d.faceSel = l.map((f) => ({ face: f, pick: {} as never }));
  d.face = l[l.length - 1] ?? null;
};
const show = (): void => {
  const tools = document.createElement('div');
  const tree = document.createElement('section');
  tree.className = 'prop-group';
  tree.append(tools);
  panel.replaceChildren(tree);
  const el = stackTool(d, host, tools);
  if (el) panel.append(el);
};

beforeAll(() => {
  // 안쪽 너비 50인 집 속에 20과 29.5를 쌓고, 옆에 고리 하나
  const text1 = write({ name: 'Asm', kids: [
    { name: 'Housing', solid: (w) => extrude(w, [pts([-5, -5], [55, -5], [55, 20], [50, 20], [50, 0], [0, 0], [0, 20], [-5, 20])], 0, 20) },
    { name: 'Spacer', solid: (w) => w.solid(hexa(w, box(0, 0, 0, 20, 20, 20))) },
    { name: 'Block', solid: (w) => w.solid(hexa(w, box(20, 0, 0, 49.5, 20, 20))) },
    { name: 'Cone', solid: (w) => revolve(w, pts([0, 30], [5, 30], [0, 40])) },
  ] });
  d = readText(text1);
  host = { fmt: new Fmt('mm', DEFAULT_DISPLAY, 'ko-KR'), showFaces: (m: Map<string, number[]>, label: string) => void seen.push(`${label} ${[...m.values()].flat().length}`), say: () => {}, drawMarks: () => {} } as unknown as StackHost;
  panel = document.body.appendChild(document.createElement('div'));
});

it('599차: 고른 면이 치수의 사슬이 되고, 파일의 공차와 넣은 공차로 틈의 범위 · 요구 · 몫을 보인다', async () => {
  const chain = [face('Block', 49.5, 1), face('Block', 20, -1), face('Spacer', 20, 1), face('Spacer', 0, -1), face('Housing', 0, 1), face('Housing', 50, -1)];
  // 파일이 토막의 두께에 단 공차. 공칭이 형상과 다른 것(12)은 그 면의 것이 아니다
  const dim = (list: FacePick[], nominal: string, more: object): never => ({ kind: 'dimension', type: 'DIMENSIONAL_LOCATION', name: 'linear distance', value: '', stepId: 1, faces: list.map((f) => f.stepId), spec: { nominal, unit: 'mm', ...more } }) as never;
  d.pmi.semantic.push(dim(chain.slice(2, 4), '20.00', { minus: '-0.05', plus: '0.05' }), dim(chain.slice(0, 2), '12', { minus: '-3', plus: '3' }));
  show();
  button('공차 쌓기').click();
  await vi.waitFor(() => expect(text(panel.querySelector('.stk h2'))).toBe('공차 쌓기'));
  const out: unknown[] = [];
  button('고른 면 더하기').click();
  out.push(wrong());
  pick(face('Cone', 0));
  button('고른 면 더하기').click();
  out.push(wrong());
  pick(chain[0]!);
  button('고른 면 더하기').click();
  button('고른 면 더하기').click();
  out.push(wrong(), status());
  // 건너편과 등진 면을 잘못 골랐다가 뺀다
  pick(chain[1]!, face('Spacer', 0, -1));
  button('고른 면 더하기').click();
  out.push(status());
  button('마지막 면 빼기').click();
  pick(...chain.slice(2));
  button('고른 면 더하기').click();
  expect(out).toEqual([
    '3D에서 면을 고른 뒤 누르십시오. 여러 면을 차례로 골라 한꺼번에 더할 수도 있습니다.', '평면 · 원기둥 · 구만 사슬에 넣을 수 있습니다.', '바로 앞에 더한 면입니다. 다음 면을 고르십시오.', '면을 둘 이상 더하면 셈합니다.',
    '앞 면과 마주 보지 않는 면입니다. 건너편 부품에서 맞닿은 면을 고르십시오. 맞지 않는 면: 3 Spacer',
  ]);
  expect([lines('지나는 면').map((l) => l.replace(/#\d+/, '#')), lines('치수와 공차'), says(), hints().includes('공차가 없는 치수 2개는 흔들리지 않는 것으로 셈했습니다.')]).toEqual([
    ['1 Block평면 #', '2 Block평면 #', '3 Spacer평면 #', '4 Spacer평면 #', '5 Housing평면 #', '6 Housing평면 #'],
    ['1 → 2 Block−29.5공차잰 값공차가 없어 흔들리지 않는 것으로 셈함', '3 → 4 Spacer−20공차잰 값파일에 적힌 공차 · 틈을 0.1 mm 흔듦', '5 → 6 Housing+50공차잰 값공차가 없어 흔들리지 않는 것으로 셈함'],
    ['공칭 0.5 mm', '가장 나쁠 때 0.45 mm ~ 0.55 mm'], true,
  ]);
  type('치수 1 → 2 공차', '0/-0,1');
  type('치수 5 → 6 공차', '±0.1');
  type('요구하는 틈 최소', '0.4');
  [...group().querySelectorAll('label.check')].find((l) => text(l) === '제곱합으로 셈한 범위도 보기')!.querySelector('input')!.click();
  type('치수 5 → 6 잰 값', '49,95');
  expect([says(), lines('틈을 크게 흔드는 차례')]).toEqual([
    ['공칭 0.5 mm', '가장 나쁠 때 0.35 mm ~ 0.75 mm · 가장 작을 때 요구보다 0.05 mm 작습니다', '제곱합 0.42753 mm ~ 0.67247 mm · 요구하는 틈을 지킵니다', '잰 값으로 0.4 mm ~ 0.6 mm · 요구하는 틈을 지킵니다'],
    ['5 → 6 Housing0.2 mm · 50%', '1 → 2 Block0.1 mm · 25%', '3 → 4 Spacer0.1 mm · 25%'],
  ]);
  type('치수 5 → 6 공차', '5 6 7');
  expect([wrong(), says()[1]!.startsWith('가장 나쁠 때 0.35 mm')]).toEqual(['공차를 읽지 못했습니다. ±0.1 · +0.1/-0.05 · 24.9 ~ 25.1처럼 적으십시오.', true]);
});

it('599차: 두 부품 사이에 숨은 면은 이어지는 면에서 더해, 첫 면 하나만 골라도 틈의 건너편까지 간다', async () => {
  const plate = (x: number, l: number, at: number): Solid => (w) => drilled(w, [l, 20, 6], [[at - x, 10, through(5.1, 6)]]);
  // 두 판을 핀 하나로 이은 것. 다른 꼴(돌출 곡면)로 적은 원기둥도 구멍과 축으로 읽는다
  const pinned = readText(write({ name: 'Asm', kids: [
    { name: 'Left', solid: plate(0, 40, 30), at: shift(0, 0, 0) },
    { name: 'Right', solid: plate(20, 30, 30), at: shift(20, 0, 6) },
    { name: 'Pin', solid: (w) => extrude(w, [[{ p: [35, 10], arc: [30, 10, true] }, { p: [25, 10], arc: [30, 10, true] }]], 0, 12) },
  ] }, { form: '돌출' }));
  const old = d;
  d = pinned;
  show();
  button('공차 쌓기').click();
  await vi.waitFor(() => expect(text(panel.querySelector('.stk h2'))).toBe('공차 쌓기'));
  pick(face('Left', 0, -1));
  button('고른 면 더하기').click();
  // 두 판의 끝에서 끝까지는 등진 두 면이다
  const way = group().querySelector('select')!;
  way.value = 'out';
  way.dispatchEvent(new Event('change'));
  /** 이어지는 면에서 그 글이 든 첫 줄을 더한다 */
  const follow = (want: string): string => {
    const row = [...group().querySelectorAll('[aria-label="이어지는 면"] > [role=listitem]')].find((r) => text(r).replace(/ #\d+/g, '').startsWith(want))!;
    row.querySelector<HTMLElement>('button.small')!.click();
    return lines('지나는 면').map((l) => l.replace(/#\d+/, '').trim()).join(' · ');
  };
  const steps = [follow('Left → Pin'), follow('Right'), follow('Right · 틈의 건너편')];
  expect([steps, says(), lines('이어지는 면')]).toEqual([
    ['1 Left평면 · 2 Left구멍 · 3 Pin원기둥 면', '1 Left평면 · 2 Left구멍 · 3 Pin원기둥 면 · 4 Right구멍', '1 Left평면 · 2 Left구멍 · 3 Pin원기둥 면 · 4 Right구멍 · 5 Right평면'],
    ['공칭 50 mm', '가장 나쁠 때 49.8 mm ~ 50.2 mm'], [],
  ]);
  d.stack!.el.remove();
  d = old;
});

it('599차: 제품 탭을 다시 그려도 고른 면과 넣은 공차가 남고, 줄은 그 면들을 강조하며, 네 언어에 한국어가 남지 않는다', () => {
  show();
  expect([lines('지나는 면').length, says()[1]]).toEqual([6, '가장 나쁠 때 0.35 mm ~ 0.75 mm · 가장 작을 때 요구보다 0.05 mm 작습니다']);
  group().querySelector<HTMLElement>('[aria-label="치수와 공차"] .link-btn')!.click();
  const walk = document.createTreeWalker(group(), NodeFilter.SHOW_TEXT);
  const words = new Set<string>([...group().querySelectorAll('[title], [aria-label], [data-pair]')].flatMap((e) => ['title', 'aria-label', 'data-pair'].map((a) => plain(e.getAttribute(a) ?? ''))));
  while (walk.nextNode()) words.add(plain(walk.currentNode.nodeValue ?? '').trim());
  const left = (['en', 'de', 'ja', 'zh-CN'] as const).flatMap((l) => [...words].filter((w) => /[가-힣]/.test(w) && /[가-힣]/.test(translate(w, l))).map((w) => `${l} ${w}`));
  expect([seen, left]).toEqual([['사슬의 치수 1 → 2 2'], []]);
  button('닫기').click();
  expect([panel.querySelector('.stk'), d.stack, document.activeElement === button('공차 쌓기')]).toEqual([null, undefined, true]);
});
