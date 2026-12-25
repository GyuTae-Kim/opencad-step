// @vitest-environment jsdom
/**
 * 582차: 분해 막대의 「조립한 방향으로」 — 검사 워커(실제 본문을 가짜 self로)에서 셈하는 동안과 끝난 뒤의 막대, 셈하는 중 문서 · 방식을 바꾼 때, 실패와 다시 시도, 보기 링크와 손질
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StepDoc } from '../../src/app/doc';
import { ExplodeControls, type WayHost } from '../../src/app/explodebar';
import { ExplodeTweaks, tweakWorld } from '../../src/app/explodetweak';
import { decodeViewLink, encodeViewLink } from '../../src/app/viewlink';
import { assemble, type Item } from '../partcheck';

type Handler = ((e: unknown) => void) | null;
/** 보낸 요청을 쥐고 있다가 answer로 답하는 워커 */
class Held {
  static all: Held[] = [];
  static self: { onmessage: Handler; postMessage: (m: unknown) => void };
  onmessage: Handler = null;
  onerror: Handler = null;
  onmessageerror: Handler = null;
  dead = false;
  asked: unknown;
  constructor(readonly url: URL) {
    Held.all.push(this);
  }
  postMessage(m: unknown): void {
    this.asked = structuredClone(m);
  }
  terminate(): void {
    this.dead = true;
  }
  /** 실제 워커 본문이 낸 소식들을 돌려준다(끈 뒤에도 — 늦게 온 소식) */
  answer(): void {
    Held.self.postMessage = (m) => this.onmessage?.({ data: structuredClone(m) });
    Held.self.onmessage?.({ data: this.asked });
  }
}
const stack = (h: number): Item[] => [{ name: 'Base', lumps: [{ box: [0, 0, 60, 40], z: [0, 20], holes: [[10, 10, 3]] }], at: [[[0, 0, 0]]] }, { name: 'Cover', lumps: [{ box: [0, 0, 60, 40], z: [0, h], holes: [[10, 10, 3]] }], at: [[[0, 0, 20]]] }, { name: 'Bolt', lumps: [{ r: 3, z: [-15, 0] }, { r: 5, z: [0, 3] }], at: [[[10, 10, 20 + h]]] }];
const docOf = (items: Item[]): StepDoc => ({ ...assemble(items), explode: 1, vis: { pmiIds: new Set() } }) as unknown as StepDoc;
let docs: StepDoc[];
let log: string[];
let c: ExplodeControls;
let again = (): void => {};

beforeAll(async () => {
  Held.self = { onmessage: null, postMessage: () => {} };
  vi.stubGlobal('self', Held.self);
  await import('../../src/worker/check.worker');
  vi.unstubAllGlobals();
  docs = [docOf(stack(5)), docOf(stack(8)), docOf(stack(5).slice(0, 1))];
});
beforeEach(() => {
  Held.all = [];
  log = [];
  vi.stubGlobal('Worker', Held);
  const way: WayHost = {
    ready: () => log.push('ready'),
    lost: (e, go) => {
      log.push(`lost ${e.type}`);
      again = go;
    },
    say: (m) => log.push(`say ${m}`),
  };
  c = new ExplodeControls(() => {}, undefined, { note: (m, kind) => log.push(`${kind ?? 'info'} ${m}`) }, way);
});
afterEach(() => vi.unstubAllGlobals());
const [seg, axes, stage] = [() => c.els[0]!, () => c.els[1]!, () => c.els[2]!];
const lift = (d: StepDoc): number[] => d.products[0]!.children.map((x) => Math.round(c.moves(d, 'way', 1, 'way').get(x.meshIds[0]!)?.[2] ?? 0));

describe('582차 분해 막대: 조립한 방향으로', () => {
  it('셈하는 동안은 부품이 제자리이고 나아간 만큼을 말하며, 끝나면 덮개보다 볼트가 멀리 빠진다. 같은 문서는 다시 셈하지 않는다', () => {
    const [d] = docs as [StepDoc];
    expect([...seg().querySelectorAll('button')].map((b) => b.textContent)).toEqual(['단계별', '한꺼번에', '조립한 방향으로']);
    expect(lift(d)).toEqual([0, 0, 0]);
    c.sync(d, 'way', true, 'way');
    expect([axes().hidden, stage().hidden, stage().textContent, c.waiting, Held.all.length]).toEqual([true, false, '떼는 차례를 찾는 중… 0%', true, 1]);
    Held.all[0]!.answer();
    expect([log, c.waiting, Held.all[0]!.dead]).toEqual([['say 떼는 차례를 찾는 중…', 'ready'], false, true]);
    const [base, cover, bolt] = lift(d) as [number, number, number];
    expect([base, cover > 5, bolt > cover + 15]).toEqual([0, true, true]);
    c.sync(d, 'way', true, 'way');
    expect([stage().hidden, Held.all.length]).toEqual([true, 1]);
    c.sync(d, 'step', true);
    expect(axes().hidden).toBe(false);
  });

  it('셈하는 중에 문서나 방식을 바꾸거나 막대를 닫으면 멈추고, 늦게 온 답을 걸지 않으며, 돌아오면 처음부터 셈한다', () => {
    const [a, b, one] = docs as [StepDoc, StepDoc, StepDoc];
    const wrong: string[] = [];
    for (const [what, leave] of [['다른 문서', () => c.moves(b, 'way', 1, 'way')], ['다른 방식', () => c.sync(a, 'all', true)], ['막대를 닫음', () => c.sync(a, 'way', false, 'way')], ['문서 없음', () => c.sync(null, 'way', true, 'way')]] as const) {
      c.sync(b, 'all', true);
      Held.all = [];
      log = [];
      c = new ExplodeControls(() => {}, undefined, { note: (m) => log.push(m) }, { ready: () => log.push('ready'), lost: () => log.push('lost'), say: () => {} });
      c.moves(a, 'way', 1, 'way');
      leave();
      Held.all[0]!.answer();
      const n = Held.all.length;
      c.moves(a, 'way', 1, 'way');
      if (!Held.all[0]!.dead || log.length || Held.all.length !== n + 1) wrong.push(`${what}: ${Held.all[0]!.dead} ${log.join()} ${Held.all.length}`);
    }
    expect(wrong).toEqual([]);
    // 뺄 것이 없으면 슬라이더를 밀어도 그대로인 까닭을 말한다
    c.sync(one, 'way', true, 'way');
    Held.all.at(-1)!.answer();
    c.sync(one, 'way', true, 'way');
    expect([stage().textContent, log.at(-1)]).toEqual(['곧게 뺄 수 있는 부품이 없습니다', '곧게 뺄 수 있는 부품이 없습니다']);
  });

  it('워커가 멈추거나 받지 못하면 까닭을 알리고, 다시 시도하면 처음부터 셈한다', () => {
    const [d] = docs as [StepDoc];
    c.sync(d, 'way', true, 'way');
    Held.all[0]!.onerror!(Object.assign(new Event('error'), { message: '' }));
    c.sync(d, 'way', true, 'way');
    expect([log.slice(1), stage().textContent, Held.all.length]).toEqual([['ready', 'warn 떼는 차례를 찾지 못했습니다: 검사 워커가 멈췄습니다(메모리가 모자랄 수 있습니다)'], '떼는 차례를 찾지 못했습니다', 1]);
    // 다른 방식을 골랐다 돌아오면 처음부터
    c.sync(d, 'step', true);
    c.sync(d, 'way', true, 'way');
    Held.all[1]!.onerror!(new Event('error'));
    again();
    c.sync(d, 'way', true, 'way');
    expect([log.slice(3).filter((x) => !x.startsWith('say')), Held.all.length, c.waiting]).toEqual([['ready', 'lost error', 'ready'], 3, true]);
  });

  it('보기 링크는 방식을 way로 적고 방향을 적지 않으며, 모르는 방식은 단계별로 읽는다. 손질은 사방의 것과 따로 둔다', () => {
    expect(encodeViewLink({ exp: { t: 0.6, mode: 'way' } })).toBe('view=exp:60,way');
    expect(['way', 'way,z', 'later', 'all'].map((x) => decodeViewLink(`#view=exp:60,${x}`)!.exp)).toEqual([{ t: 0.6, mode: 'way' }, { t: 0.6, mode: 'way' }, { t: 0.6, mode: 'step' }, { t: 0.6, mode: 'all' }]);
    const t = new ExplodeTweaks();
    t.replace('free', [['0/1', [1, 2, 3]]]);
    t.replace('way', [['0/2', [4, 5, 6]]]);
    const kept = new ExplodeTweaks();
    kept.absorb(JSON.parse(JSON.stringify(t.toJSON())));
    expect([[...kept.moves('free')], [...kept.moves('way')], tweakWorld('way', null, [4, 5, 6])]).toEqual([[['0/1', [1, 2, 3]]], [['0/2', [4, 5, 6]]], [4, 5, 6]]);
  });
});
