// @vitest-environment jsdom
/** 597차: 제품 탭의 「움직여 보기」 묶음(movetool.ts · moveview.ts). 셈의 답은 tests/movesweep597.test.ts */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { translate } from '../../site/i18n.mjs';
import { DEFAULT_DISPLAY, Fmt } from '../../src/app/display';
import { sceneNow, type StepDoc } from '../../src/app/doc';
import { desiredLooks, type LookInput } from '../../src/app/looks';
import { moveTool, openMove } from '../../src/app/movetool';
import '../../src/app/moveview';
import type { MoveHost, MoveView } from '../../src/app/moveview';
import type { PanelHost } from '../../src/app/panel';
import { decodeViewLink, encodeViewLink } from '../../src/app/viewlink';
import { type Node, shift, through, write } from '../comparecheck';
import { box, drilled, hexa } from '../holeText';
import { extrude, type Seg } from '../solids';
import { readText } from '../wallcheck';

/** 방향 부호와 바디 이름의 꼬리를 뗀다 */
const plain = (s: string): string => s.replace(/[\u2066-\u2069]/g, '').replace(/ \/ body/g, '');
const text = (el: Element | null | undefined): string => plain(el?.textContent ?? '').replace(/\s+/g, ' ').trim();
const circle = (r: number): Seg[] => [{ p: [r, 0], arc: [0, 0, true] }, { p: [-r, 0], arc: [0, 0, true] }];

describe('597차 움직여 보기 묶음', () => {
  let d: StepDoc;
  let host: MoveHost;
  let panel: HTMLElement;
  let live = 0;
  const asked: { type: string }[] = [];
  const done: string[] = [];
  const said: string[] = [];
  const group = (): HTMLElement | null => panel.querySelector('.move');
  const button = (label: string): HTMLButtonElement => [...panel.querySelectorAll('button')].find((b) => text(b) === label)!;
  const rows = (): string[] => [...group()!.querySelectorAll('[role=listitem]')].map(text);
  const field = <T extends HTMLElement>(label: string): T => [...group()!.querySelectorAll('.fit-field')].find((q) => text(q.firstElementChild).startsWith(label))!.querySelector<T>('input, select')!;
  const set = (x: HTMLInputElement | HTMLSelectElement, v: string): void => {
    x.value = v;
    x.dispatchEvent(new Event('change'));
  };
  const id = (name: string): string => d.scene.meshes.find((m) => plain(m.name!) === name)!.id;
  const pick = (...names: string[]): void => void (d.items = names.length ? { ids: names.map(id), label: '' } : null);
  const show = (): void => {
    const tools = document.createElement('div');
    const tree = document.createElement('section');
    tree.className = 'prop-group';
    tree.append(tools);
    panel.replaceChildren(tree);
    const el = moveTool(d, host as PanelHost, tools);
    if (el) panel.append(el);
  };
  const say = (): string => text(group()!.querySelector('.move-say'));
  /** 끼움 찾기와 걸리는 데 찾기가 모두 끝날 때까지 */
  const end = (n: number): Promise<void> => vi.waitFor(() => expect([asked.filter((q) => q.type === 'run').length >= n, live <= 1, !!group()?.querySelector('.move-say')]).toEqual([true, true, true]));
  /** 앱이 거는 겉모습: 부품 이름 → 옮긴 행렬이 있는지 · 칠 */
  const looks = (): Record<string, string> => {
    const inp = { items: d.scene.meshes, products: d.products, opacity: new Map(), dim: null, partColors: false } as unknown as LookInput;
    return Object.fromEntries([...desiredLooks(d.move?.looks(inp) ?? inp)].map(([k, l]) => [plain(d.scene.meshes.find((m) => m.id === k)!.name!), `${l.matrix ? '옮김' : ''}${l.color ? '칠' : ''}`]));
  };

  beforeAll(async () => {
    // 앱이 띄우는 두 워커(끼움 찾기 · 걸리는 데 찾기)를 같은 자리에서 돌린다
    const scopes = new Map<string, { onmessage: ((e: { data: unknown }) => void) | null; postMessage: (m: unknown) => void }>();
    for (const [name, load] of [['opencad-step-fits', () => import('../../src/worker/check.worker')], ['opencad-step-move', () => import('../../src/worker/move.worker')]] as const) {
      const scope = { onmessage: null, postMessage: (_: unknown): void => {} };
      vi.stubGlobal('self', scope);
      await load();
      scopes.set(name, scope);
    }
    vi.unstubAllGlobals();
    vi.stubGlobal('Worker', class {
      onmessage: ((e: { data: unknown }) => void) | null = null;
      private stopped = false;
      constructor(_: URL, private readonly o: { name: string }) {
        live++;
      }
      postMessage(m: { type: string }): void {
        asked.push(m);
        const scope = scopes.get(this.o.name)!;
        queueMicrotask(() => {
          if (this.stopped) return;
          scope.postMessage = (r) => void (this.stopped || this.onmessage?.({ data: r }));
          scope.onmessage?.({ data: m });
        });
      }
      terminate(): void {
        if (!this.stopped) live--;
        this.stopped = true;
      }
    });
    // 핀에 끼운 레버와 그 끝의 손잡이, 90°에 선 멈춤쇠
    const kids: Node[] = [
      { name: 'Lever', solid: (w) => drilled(w, [50, 6, 4], [[3, 3, through(1, 4)]]), at: shift(-3, -3, 0) },
      { name: 'Post', solid: (w) => extrude(w, [circle(1)], -5, 4) },
      { name: 'Knob', solid: (w) => w.solid(hexa(w, box(40, -3, 4, 46, 3, 8))) },
      { name: 'Stop', solid: (w) => w.solid(hexa(w, box(-6, 30, 0, 6, 36, 9))) },
    ];
    d = readText(write({ name: 'Asm', kids }));
    const cam = { yaw: 0, pitch: 0, distance: 100, target: [0, 0, 0], fovY: 0.6, projection: 'perspective', near: 1, far: 1000 };
    host = {
      fmt: new Fmt('mm', DEFAULT_DISPLAY, 'ko-KR'),
      viewer: { getCamera: () => ({ ...cam }), canvas: { clientWidth: 800, clientHeight: 600 }, flyTo: (c: { target: number[] }) => void done.push(`감 ${c.target.map((v) => Math.round(v)).join()}`) },
      paint: (h: { ranges?: Map<string, unknown>; old?: unknown }) => void done.push(h.ranges ? `면 ${h.ranges.size}` : h.old ? '선' : '거둠'),
      say: (s: string) => void said.push(s),
    } as unknown as MoveHost;
    panel = document.body.appendChild(document.createElement('div'));
  });
  beforeEach(() => {
    for (const l of [asked, done, said]) l.length = 0;
  });
  afterAll(() => {
    (d.move as MoveView | undefined)?.stop();
    vi.unstubAllGlobals();
    panel.remove();
  });

  it('고른 부품을 끼운 축으로 돌려 처음 걸리는 각을 말하고, 줄을 누르면 그 자세에서 겹친 부품을 칠한다. 함께 움직일 부품은 사람이 고른다', async () => {
    pick('Lever');
    show();
    button('움직여 보기').click();
    // 처음에는 Z로, 끼움을 찾으면 그 축으로 다시
    await vi.waitFor(() => expect(group()).toBeTruthy());
    await end(2);
    const at = (90 - Math.atan2(6, 30) / (Math.PI / 180) - Math.asin(3 / Math.hypot(6, 30)) / (Math.PI / 180)).toFixed(2);
    expect([text(field<HTMLSelectElement>('도는 축').selectedOptions[0]), say(), rows()[0], said.at(-1)]).toEqual(['Ø2 · Post', `${at}°에서 걸립니다 · Stop`, expect.stringMatching(new RegExp(`^${at.replace('.', '\\.')}° Stop면 #\\d+ ↔ 면 #\\d+$`)), `${at}°에서 걸립니다`]);
    const others = [...group()!.querySelectorAll('.move-with label')].map(text);
    expect([others, looks()]).toEqual([['Post 구멍에 끼운 축', 'Knob 맞닿아 있음'], {}]);
    // 멈춤쇠를 지나친 자세에서만 칠한다
    done.length = 0;
    group()!.querySelector<HTMLButtonElement>('[role=listitem] button')!.click();
    expect([looks(), d.move!.posed, done]).toEqual([{ Lever: '옮김' }, true, ['거둠', '면 2', '감 6,30,0']]);
    set(field<HTMLInputElement>('끝'), '120');
    await end(3);
    set(group()!.querySelector<HTMLInputElement>('.move-num input')!, '90');
    await vi.waitFor(() => expect(looks()).toEqual({ Lever: '옮김', Stop: '칠' }));
    // 측정과 면 고르기가 읽는 장면도 옮긴 자리다: 레버의 끝(47, 0)이 (0, 47)로
    const m = sceneNow(d).meshes.find((x) => x.id === id('Lever'))!.matrix!;
    expect([[50, 3].map((_, r) => Math.round(m[r]! * 50 + m[4 + r]! * 3 + m[12 + r]!)), d.scene.meshes.find((x) => x.id === id('Lever'))!.matrix === m]).toEqual([[0, 47], false]);
    // 손잡이도 함께
    group()!.querySelectorAll<HTMLInputElement>('.move-with input')[1]!.click();
    await end(4);
    expect([looks(), text(group()!.querySelector('.hint')), say()]).toEqual([{}, '움직이는 부품 Lever · Knob', expect.stringMatching(/에서 걸립니다 · (Lever|Knob) ↔ Stop$/)]);
  });

  it('자세를 보기 링크에 담아 그대로 열고, 분해하면 제자리로 간다', async () => {
    set(group()!.querySelector<HTMLInputElement>('.move-num input')!, '25');
    const link = { ...d.move!.link()!, ids: ['0/0', '0/2'] };
    const back = decodeViewLink(encodeViewLink({ mov: link }))!.mov!;
    expect([link.kind, link.s, back.ids, decodeViewLink('view=mov:t,0,0,0,0,0,0,0,90,25,0/0')]).toEqual(['turn', 25, ['0/0', '0/2'], null]);
    d.move!.rest();
    expect([looks(), sceneNow(d) === d.scene, d.move!.link()]).toEqual([{}, true, null]);
    expect(await openMove(d, host, () => true, { ...back, ids: [id('Lever')] }, () => {})).toBe(true);
    await end(1);
    expect([looks(), say()]).toEqual([{ Lever: '옮김' }, expect.stringContaining('에서 걸립니다 · Stop')]);
  });

  it('밀기와 두 쪽 범위, 받지 않는 범위와 고른 것이 없는 때를 말하고, 글은 네 언어로 옮겨진다', async () => {
    pick('Stop');
    button('고른 부품으로 다시').click();
    await end(1);
    set(field<HTMLSelectElement>('움직임'), 'slide');
    set(field<HTMLSelectElement>('미는 방향'), 'y');
    set(field<HTMLInputElement>('처음'), '-40');
    await end(4);
    const words = [...group()!.querySelectorAll('span, p, button, h2, h3, option, legend')].filter((x) => !x.querySelector('span')).map(text);
    expect([...group()!.querySelectorAll('.move-say')].map(text)).toEqual(['앞쪽 17 mm까지 걸리지 않습니다', '뒤쪽 -27 mm에서 걸립니다 · Lever']);
    set(field<HTMLInputElement>('처음'), '5');
    words.push(text(group()!.querySelector('[role=alert]:not([hidden])')));
    button('제자리로 하고 닫기').click();
    expect([group(), live, d.move, document.activeElement === button('움직여 보기')]).toEqual([null, 0, undefined, true]);
    pick();
    button('움직여 보기').click();
    await vi.waitFor(() => expect(text(group())).toContain('움직일 부품을 고른 뒤 다시 누르십시오.'));
    const all = new Set([...words, button('움직여 보기').title, text(group()!.querySelector('[role=status]'))].filter((s) => /[가-힣]/.test(s)));
    expect(all.size).toBeGreaterThan(25);
    expect((['en', 'de', 'ja', 'zh-CN'] as const).flatMap((lang) => [...all].filter((s) => /[가-힣]/.test(translate(s, lang))).map((s) => `${lang} ${s}`))).toEqual([]);
  });
});
