// @vitest-environment jsdom
/** 600차: 움직여 보기가 셈하는 동안(moveview.ts) — 남은 시간, 걸리는 데를 먼저 보이고 틈은 이어서, 멈춰도 보인 것은 남는다. 셈의 답은 tests/movesweep597 · 599 · tests/movenear600 */
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { DEFAULT_DISPLAY, Fmt } from '../../src/app/display';
import type { StepDoc } from '../../src/app/doc';
import { moveTool } from '../../src/app/movetool';
import '../../src/app/moveview';
import type { MoveHost } from '../../src/app/moveview';
import type { PanelHost } from '../../src/app/panel';
import { write } from '../comparecheck';
import { box, hexa } from '../holeText';
import { readText } from '../wallcheck';

const text = (el: Element | null | undefined): string => (el?.textContent ?? '').replace(/[\u2066-\u2069]/g, '').replace(/ \/ body/g, '').replace(/\s+/g, ' ').trim();
let d: StepDoc;
let panel: HTMLElement;
const said: string[] = [];
/** 걸리는 데를 찾는 워커들: 시험이 답을 정한다 */
const workers: { onmessage: ((e: { data: unknown }) => void) | null; ended: boolean; asked: { type: string }[] }[] = [];
const last = (): (typeof workers)[number] => workers[workers.length - 1]!;
const tell = (m: object): void => last().onmessage!({ data: { id: 1, ...m } });
const button = (label: string): HTMLButtonElement | undefined => [...panel.querySelectorAll('button')].find((b) => text(b) === label);
const status = (): string => text([...panel.querySelectorAll('.move .hint')].find((p) => /찾는 중/.test(text(p))));
const hit = { a: 0, b: 1, s: 0.5, at: [30, 0, 0], fa: 0, fb: 1 };
const answer = (near: object | null): object => ({ up: { hits: [{ ...hit }], near }, down: null, tol: 0.0012, held: [], touch: [] });

beforeAll(async () => {
  const cube = (x: number) => (w: Parameters<typeof hexa>[0] & { solid(b: unknown): unknown }) => w.solid(hexa(w, box(x, 0, 0, x + 10, 10, 10)));
  d = readText(write({ name: 'Asm', kids: ['Slide', 'Stop', 'Wall'].map((name, i) => ({ name, solid: cube(i * 40) as never })) }));
  vi.stubGlobal('Worker', class {
    onmessage: ((e: { data: unknown }) => void) | null = null;
    ended = false;
    asked: { type: string }[] = [];
    constructor(_: URL, o: { name: string }) {
      if (o.name === 'opencad-step-move') workers.push(this);
    }
    postMessage(m: { type: string }): void {
      this.asked.push(m);
    }
    terminate(): void {
      this.ended = true;
    }
  });
  const host = { fmt: new Fmt('mm', DEFAULT_DISPLAY, 'ko-KR'), viewer: null, say: (t: string) => void said.push(t), showFaces: () => {}, isVisible: () => true } as unknown as MoveHost;
  panel = document.body.appendChild(document.createElement('div'));
  const tools = document.createElement('div');
  const tree = document.createElement('section');
  tree.className = 'prop-group';
  tree.append(tools);
  panel.append(tree);
  d.items = { ids: [d.scene.meshes[0]!.id], label: '' };
  moveTool(d, host as PanelHost, tools);
  button('움직여 보기')!.click();
  await vi.waitFor(() => expect(workers.length).toBe(1));
});
afterAll(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('600차: 오래 걸리면 남은 시간을 어림해 적고, 걸리는 데를 먼저 읽어 준 뒤 틈을 이어서 찾는다. 틈이 오면 다시 읽지 않는다', () => {
  let now = 1000;
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  const run = (): void => {
    const s = panel.querySelectorAll<HTMLSelectElement>('.move select')[1]!;
    s.value = s.value === 'x' ? 'y' : 'x';
    s.dispatchEvent(new Event('change'));
  };
  run();
  now += 1000;
  tell({ type: 'progress', done: 10, total: 100 });
  const soon = status();
  now += 9000;
  tell({ type: 'progress', done: 25, total: 100 });
  const later = status();
  tell({ type: 'moved', answer: answer(null), seeking: true });
  const first = [text(panel.querySelector('.move-say')), status(), said.length, !!button('멈추기')];
  tell({ type: 'progress', done: 50, total: 100 });
  const going = status();
  tell({ type: 'moved', answer: answer({ a: 0, b: 1, d: 2.5, s: 0.2, p: [0, 0, 0], q: [0, 0, 2.5] }) });
  const all = text(panel.querySelector('[aria-label="가장 가까워지는 틈"]'));
  // 다시 셈하다가 틈을 기다리지 않고 멈춘다
  run();
  tell({ type: 'moved', answer: answer(null), seeking: true });
  const busy = last();
  button('멈추기')!.click();
  // 셈은 끝내고, 줄을 누르면 그 자세에서 겹친 것을 새 워커에 묻는다
  panel.querySelector<HTMLElement>('[aria-label="걸리는 부품"] button')!.click();
  const after = [busy.ended, last().ended, last().asked.map((m) => m.type).join()];
  expect({ soon, later, first, going, all, said: said.length, after, stopped: [text(panel.querySelector('.move-say')), status(), !!button('멈추기')] }).toEqual({
    soon: '걸리는 데를 찾는 중… 10%', later: '걸리는 데를 찾는 중… 25% · 남은 시간 약 30초',
    first: [expect.stringMatching(/에서 걸립니다 · Stop$/), '가장 가까워지는 틈을 찾는 중… 25% · 남은 시간 약 30초', 1, true], going: '가장 가까워지는 틈을 찾는 중… 50% · 남은 시간 약 10초',
    all: expect.stringMatching(/^가장 가까워지는 틈 2\.5 mm/), said: 2, after: [true, false, 'hold,pose'], stopped: [expect.stringMatching(/에서 걸립니다 · Stop$/), '', false],
  });
});
