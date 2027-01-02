// @vitest-environment jsdom
/** 622차: 이어 움직이기의 맞물림(linkview.ts LinkPane) — 톱니 둘과 랙을 더하는 칸, 모형에서 센 잇수는 누르기 전에는 쓰지 않음, 비와 도는 쪽의 말, 고치기 · 뒤집기 · 남기기, CSV, 네 언어. 움직여 보기 없이 칸만 띄운다. 셈의 답은 tests/linknear622.test.ts */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { translate } from '../../site/i18n.mjs';
import { DEFAULT_DISPLAY, Fmt } from '../../src/app/display';
import type { StepDoc } from '../../src/app/doc';
import { keptLink } from '../../src/app/linkask';
import '../../src/app/linkpaper';
import { type LinkHost, LinkPane } from '../../src/app/linkview';
import type { MoveHost } from '../../src/app/moveview';
import { posed } from '../../src/app/moveask';
import type { Node } from '../comparecheck';
import { type At, bar, readLinks } from '../linkcheck';
import { gearSolid } from '../gearcheck';
import { extrude, pts } from '../solids';

const plain = (s: string): string => s.replace(/[\u2066-\u2069]/g, '').replace(/ \/ body/g, '');
const text = (el: Element | null | undefined): string => plain(el?.textContent ?? '').replace(/\s+/g, ' ').trim();
/** 잇수 n · 모듈 2인 톱니. 이는 사다리꼴 */
const gear = (name: string, n: number, [x, y]: At): Node => ({
  name,
  solid: (w) => extrude(w, [pts(...Array.from({ length: n }, (_, i) => ([[-0.3, -1.2], [-0.13, 1], [0.13, 1], [0.3, -1.2]] as const).map(([a, h]): [number, number] => { const t = ((i + a) * 2 * Math.PI) / n; return [x + (n + 2 * h) * Math.cos(t), y + (n + 2 * h) * Math.sin(t)]; })).flat())], 0, 6),
});
/** 이 간격이 2π인 랙. 이는 위쪽(y = 피치선)을 본다 */
const rack = (name: string, y: number): Node => ({
  name,
  solid: (w) => { const p = 2 * Math.PI; return extrude(w, [pts([-3.5 * p, y - 9], [3.5 * p, y - 9], ...Array.from({ length: 7 }, (_, i) => ([[0.3, -2.4], [0.13, 2], [-0.13, 2], [-0.3, -2.4]] as const).map(([a, h]): [number, number] => [(3 - i + a) * p, y + h])).flat())], 0, 6); },
});

describe('622차 맞물림의 칸', () => {
  let d: StepDoc;
  let pane: LinkPane;
  let now = 0;
  let picked: string[] = [];
  let axis: At | 'x' = [0, 0];
  const saved: { text: string }[] = [];
  const fmt = new Fmt('mm', DEFAULT_DISPLAY, 'ko-KR');
  const id = (name: string): string => d.scene.meshes.find((m) => plain(m.name!) === name)!.id;
  const $ = <T extends HTMLElement>(key: string): T => pane.el.querySelector<T>(`[data-link="${key}"]`)!;
  const set = (key: string, v: string): void => {
    $<HTMLInputElement>(key).value = v;
    $(key).dispatchEvent(new Event('change'));
  };
  const put = (kind: string, parts: [string, string], at?: At | 'x'): void => {
    set('kind', kind);
    parts.forEach((p, i) => { picked = [id(p)]; $(`p${i}`).click(); });
    if (at) { axis = at; $('axis').click(); }
  };
  const told = (): string => text(pane.el.querySelector('.move-say b'));
  const row = (i: number): string => text($(`o${i}`).closest('.link-tie'));
  const where = (name: string, p: At): number[] => posed(pane.poses(now).get(id(name))!, [p[0], p[1], 0]).slice(0, 2).map((v) => Number(v.toFixed(3)) + 0);

  beforeAll(() => {
    localStorage.clear();
    d = { ...readLinks([bar('Base', [[0, 0], [36, 0]], -6, 0), gear('Pinion', 12, [0, 0]), gear('Wheel', 24, [36, 0]), rack('Rack', -12), { name: 'Sector', solid: gearSolid({ n: 40, m: 2, a: 20, fil: 0.2, k: 5, have: 9 }, 6) }]), name: 'gear.step', vis: { on: () => true }, explode: 0 } as unknown as StepDoc;
    const host = { fmt, viewer: null, say: () => {}, fail: () => () => undefined, saveDxf: (x: { text: string }) => Promise.resolve(void saved.push(x)) } as unknown as MoveHost;
    const move = {
      motion: () => ({ kind: 'turn', o: [0, 0, 0], a: [0, 0, 1], lo: -Math.PI, hi: Math.PI, axis: 'Z' }), driver: () => [id('Pinion')], whole: (x: string) => [x], fits: () => ({ list: [], ids: [] }),
      picked: () => (axis === 'x' ? { o: [0, -12, 0], a: [1, 0, 0], name: 'X' } : { o: [axis[0], axis[1], 0], a: [0, 0, 1], name: 'Z' }), spot: () => null, selected: () => picked, now: () => now, go: (s: number) => void (now = s), ranged: () => {}, bumped: () => {}, faceName: () => '', spotlight: () => {}, measure: () => {}, leave: () => {},
    } as unknown as LinkHost;
    pane = new LinkPane(d, host, move);
    d.links = pane;
    document.body.append(pane.el);
  });
  afterAll(() => {
    pane.el.remove();
    localStorage.clear();
  });

  it('센 잇수는 보이기만 하고, 누르거나 적은 값으로만 함께 돈다. 도는 쪽과 바퀴 수를 말하고 잇수를 고치면 따라 바뀐다', () => {
    put('gear', ['Pinion', 'Wheel']);
    const early = text(pane.el.querySelector('.link-more'));
    $('add').click();
    const wrong = text(pane.el.querySelector('.link-more .dlg-error'));
    put('pin', ['Wheel', 'Base'], [36, 0]);
    $('add').click();
    [...pane.el.querySelectorAll('fieldset label')].find((x) => text(x) === 'Base')!.querySelector('input')!.click();
    put('gear', ['Pinion', 'Wheel']);
    const seen = text(pane.el.querySelector('.link-more'));
    const empty = [$<HTMLInputElement>('n0').value, $<HTMLInputElement>('n1').value];
    $('count').click();
    const filled = [$<HTMLInputElement>('n0').value, $<HTMLInputElement>('n1').value];
    $('add').click();
    now = Math.PI / 2;
    expect([early.includes('이음을 먼저 고르면'), wrong, seen.includes('모형에서 센 잇수 12 · 24'), empty, filled, told(), where('Wheel', [46, 0])]).toEqual([true, '두 부품의 잇수나 피치원 지름을 넣으십시오.', true, ['', ''], ['12', '24'], '이음만 보면 180°까지 움직입니다', [36 + 10 * Math.SQRT1_2, -10 * Math.SQRT1_2].map((v) => Number(v.toFixed(3)))]);
    expect(row(1)).toContain('첫 부품이 한 바퀴 돌 때 둘째 부품은 반대쪽으로 0.5바퀴');
    set('o1-n1', '12');
    expect([row(1).includes('반대쪽으로 1바퀴'), where('Wheel', [46, 0])]).toEqual([true, [36, -10]]);
    set('o1-n1', '-3');
    expect([text(pane.el.querySelector('.link-tie .dlg-error:not([hidden])')), keptLink(d.name, (p) => plain(d.scene.meshes.find((m) => m.id === p)!.name!))?.ties.length ?? 0]).toEqual(['잇수와 지름은 0보다 큰 수입니다.', 0]);
  });

  it('랙은 이 간격을 재어 지름을 보이고, 톱니의 아래에 있으면 도는 쪽으로 가며 뒤집을 수 있다. CSV에 비를 적고, 네 언어에 한국어가 남지 않는다', async () => {
    put('slide', ['Rack', 'Base'], 'x');
    $('add').click();
    put('rack', ['Pinion', 'Rack']);
    const seen = text(pane.el.querySelector('.link-more'));
    $('count').click();
    $('add').click();
    const went = where('Rack', [0, -15]);
    const said = row(3);
    $('o3-flip').click();
    expect([/톱니의 잇수 12, 랙의 이 간격 6.283 mm, 피치원 지름 24 mm/.test(seen), went, said.includes('톱니가 한 바퀴 돌 때 랙이 75.398 mm 감'), where('Rack', [0, -15])]).toEqual([true, [Number((12 * (Math.PI / 2)).toFixed(3)), -15], true, [-Number((12 * (Math.PI / 2)).toFixed(3)), -15]]);
    [...pane.el.querySelectorAll('button')].find((x) => /CSV/.test(text(x)))!.click();
    await vi.waitFor(() => expect(saved.length).toBe(1), { timeout: 10_000 });
    expect([saved[0]!.text.includes('맞물림 4: 톱니가 한 바퀴 돌 때 랙이 75.398 mm 감'), saved[0]!.text.includes('걸리지 않습니다')]).toEqual([true, false]);
    const left = ['en', 'de', 'ja', 'zh-CN'].flatMap((l) => [...pane.el.querySelectorAll('span, p, h4, b, button, legend, option, summary')].filter((e) => !e.children.length).map(text).filter((s) => /[가-힣]/.test(s)).map((s) => translate(s, l)).filter((s) => /[가-힣]/.test(s)).map((s) => `${l} ${s}`));
    expect(left).toEqual([]);
  });

  it('624차: 벨트로 이은 바퀴가 같은 쪽으로 돌고, 거기 달린 왼나사의 너트는 홈에 이어야 나아간다. 나사가 들면 손이 끼일 데는 찾지 않는다', () => {
    [...pane.el.querySelectorAll('button')].find((x) => text(x) === '이음 모두 끄기')!.click();
    put('pin', ['Wheel', 'Base'], [36, 0]);
    $('add').click();
    [...pane.el.querySelectorAll('fieldset label')].find((x) => text(x) === 'Base')!.querySelector('input')!.click();
    put('belt', ['Pinion', 'Wheel']);
    set('n0', '12');
    set('n1', '24');
    $('add').click();
    now = Math.PI / 2;
    const turned = [row(1).includes('첫 부품이 한 바퀴 돌 때 둘째 부품은 같은 쪽으로 0.5바퀴'), where('Wheel', [46, 0])];
    put('screw', ['Wheel', 'Rack']);
    $('add').click();
    const wrong = text(pane.el.querySelector('.link-more .dlg-error'));
    set('n0', '5');
    $<HTMLInputElement>('left').click();
    // 나사의 축은 그 부품을 이은 핀에서 온다
    $('add').click();
    const open = text(pane.el.querySelector('.link-tie ~ .hint')) + text([...pane.el.querySelectorAll('.hint')].find((e) => text(e).startsWith('너트가 나사와')));
    put('slide', ['Rack', 'Base'], [0, -12]);
    $('add').click();
    const rackAt = posed(pane.poses(now).get(id('Rack'))!, [0, -15, 0]).map((v) => Number(v.toFixed(4)) + 0);
    const left = ['en', 'de', 'ja', 'zh-CN'].flatMap((l) => [...pane.el.querySelectorAll('span, p, h4, b, button, legend, option, summary')].filter((e) => !e.children.length).map(text).filter((s) => /[가-힣]/.test(s)).map((s) => translate(s, l)).filter((s) => /[가-힣]/.test(s)).map((s) => `${l} ${s}`));
    expect([turned, wrong, open.includes('이음 번호 3'), rackAt, row(2).includes('도는 부품이 한 바퀴 돌 때 상대 부품이 5 mm 나아감'), typeof pane.linking(), left]).toEqual([[true, [36 + 10 * Math.SQRT1_2, 10 * Math.SQRT1_2].map((v) => Number(v.toFixed(3)))], '나사의 리드를 넣으십시오.', true, [0, -15, 0.625], true, 'string', []]);
    $<HTMLInputElement>('o2-flip').click();
    expect(posed(pane.poses(now).get(id('Rack'))!, [0, -15, 0])[2]!.toFixed(4)).toBe('-0.6250');
  });

  it('625차: 끄는 빠르기를 넣으면 부품마다의 빠르기를 말하고 남기며, 저장에도 적는다', async () => {
    const box = (): string => text(pane.el.querySelector('.link-pace'));
    const early = box();
    set('pace', '-1');
    const wrong = text([...pane.el.querySelectorAll('.dlg-error:not([hidden])')].at(-1));
    set('pace', '60');
    // 벨트 12 : 24로 절반, 왼나사의 리드 5
    const rows = [...pane.el.querySelectorAll('.link-pace [role="listitem"]')].map(text);
    saved.length = 0;
    [...pane.el.querySelectorAll('button')].find((x) => /CSV/.test(text(x)))!.click();
    await vi.waitFor(() => expect(saved.length).toBe(1));
    const lines = saved[0]!.text.split('\r\n');
    const left = ['en', 'de', 'ja', 'zh-CN'].flatMap((l) => [...pane.el.querySelectorAll('.link-pace span, .link-pace b, .link-pace p, .link-pace .vol-line, h4')].filter((e) => !e.children.length).map(text).map((s) => translate(s, l)).filter((s) => /[가-힣]/.test(s)).map((s) => `${l} ${s}`));
    expect([early.startsWith('넣으면 부품과'), wrong, rows, pane.el.querySelectorAll('.link-pace figure').length, keptLink(d.name, (p) => plain(d.scene.meshes.find((m) => m.id === p)!.name!))?.pace, left]).toEqual([
      true, '빠르기는 0보다 큰 수입니다.', ['Pinion 60바퀴/분내내 60바퀴/분으로 돎', 'Wheel 30바퀴/분내내 30바퀴/분으로 돎', 'Rack 2.5 mm/s내내 2.5 mm/s의 빠르기로 감'], 2, { turn: 60, slide: null }, [],
    ]);
    expect([/Rack: 빠르기 \(mm\/s\)/.test(lines[0]!), lines[1]!.endsWith(',60,30,2.5'), lines.includes('Rack,2.5,mm/s,,내내 2.5 mm/s의 빠르기로 감'), lines.includes('끄는 빠르기: 60바퀴/분')]).toEqual([true, true, true, true]);
  });

  it('630차: 이가 아홉 개만 있는 부채꼴은 이의 간격으로 온 바퀴의 잇수 40을 센다. 둘레만 세면 세지 못한다', () => {
    put('pin', ['Sector', 'Base'], [0, 0]);
    $('add').click();
    put('gear', ['Sector', 'Wheel']);
    expect(text(pane.el.querySelector('.link-more'))).toContain('모형에서 센 잇수 40 · 24');
  });
});
