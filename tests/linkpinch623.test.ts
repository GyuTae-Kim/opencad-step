/** 623차: 이어 움직일 때 손이 끼일 데(src/app/linkpinch.ts)와, 맞물린 톱니에 붙은 것이 상대를 치는 데(teeth.ts bandsOf · linksweep.ts)를 손셈한 답과 견준다(합성 기구 — 실제 CAD 파일 아님) */
import { describe, expect, it, vi } from 'vitest';
import { findLinkPinches } from '../src/app/linkpinch';
import { Search } from '../src/app/pinch';
import { type At, box, type Member, pinchRig, type Pinched, type Prism, type Rig, strip, sweepRig } from './linksweepcheck';
import { girth } from './pinchcheck';
import { mulMM, rot } from './sameForms';

const DEG = 180 / Math.PI;
const far: Member = { name: '몸', body: [{ poly: box(-5, -5, 5, 5), z: [-260, -250] }] };
/** 집게: 두 턱이 (±20, 0)의 축에서 톱니로 이어져 서로 반대로 돈다. 턱은 반폭 3, 끝이 y = 30 */
const jaws = (lo: number, hi: number): Rig => ({
  members: [far, { name: '왼', body: [{ poly: box(-23, -3, -17, 30), z: [0, 8] }] }, { name: '오른', body: [{ poly: box(17, -3, 23, 30), z: [0, 8] }] }],
  ties: [{ kind: 'pin', at: [20, 0], parts: ['오른', '몸'] }, { kind: 'gear', at: [0, 0], parts: ['왼', '오른'], teeth: [1, 1] }], still: ['몸'], driver: ['왼'], turn: [-20, 0], lo, hi,
});
/** 두 턱의 안쪽 끝 귀 사이 */
const tips = (deg: number): number => 2 * (20 - 3 * Math.cos(deg / DEG) - 30 * Math.sin(deg / DEG));
/** 그 사이가 v가 되는 각 */
const closed = (v: number): number => (Math.asin((20 - v / 2) / Math.hypot(3, 30)) - Math.atan2(3, 30)) * DEG;
const near = (a: number, b: number, by: number): boolean => Math.abs(a - b) < by;
/** 지름 20의 둥근 톱니(축은 원점)와, 그 밑(y = −10)을 지나는 길이 24의 랙. 톱니가 +로 돌면 랙은 +x로 10 · s만큼 간다 */
const rack = (extra: Member[], hi: number): Rig => ({
  members: [far, { name: '톱니', body: [{ at: [0, 0], r: 10, z: [0, 6] }] }, { name: '랙', body: [{ poly: box(-24, -16, 0, -10), z: [0, 6] }] }, ...extra],
  ties: [{ kind: 'slide', at: [0, -13], dir: [1, 0], parts: ['랙', '몸'] }, { kind: 'rack', at: [0, 0], parts: ['톱니', '랙'], teeth: [20, 1] }], still: ['몸'], driver: ['톱니'], turn: [0, 0], lo: 0, hi,
});

describe('623차 이어 움직일 때 손이 끼일 데', () => {
  it('둘 다 움직이는 집게의 끝: 처음 물리는 자세 · 가장 좁은 틈 · 좁은 동안. 두 쪽에 앉아 본 같은 데는 한 줄이고, 비스듬히 놓인 인치도 같다. 벌어지기만 하면 없다', () => {
    const told = (r: Pinched): (string | boolean)[] => {
      const k = r.sweeping.ask.mm === 25.4 ? 25.4 : 1;
      const [x] = r.answer2.list;
      const deg = (v: number): number => v / r.unit;
      return [String(r.answer2.list.length), near(deg(x!.first), -closed(16), 0.02), near(x!.gap * k, tips(30), 0.02), near(deg(x!.at), -30, 0.02), near(deg(x!.tight[0]), -30, 0.02), near(deg(x!.tight[1]), -closed(16), 0.02), x!.link! > 0, !!x!.twin, x!.entry];
    };
    const all = ['1', true, true, true, true, true, true, true, 'yes'];
    expect(told(pinchRig(jaws(-30, 0), [girth(16)], { way: 'down', free: null }))).toEqual(all);
    expect(told(pinchRig(jaws(-30, 0), [girth(16)], { way: 'down', free: null, form: { unit: 'inch' }, at: mulMM(rot(0, 37, [300, -20, 75]), rot(1, 61)) }))).toEqual(all);
    expect(pinchRig(jaws(-30, 0), [girth(16)], { way: 'up', free: null }).answer2.list.map((x) => near(x.first * DEG, -30, 0.02))).toEqual([]);
  });

  it('통에 든 기구는 통이 막혀 있으면 밖에서 들어올 수 없고, 창이 굵기보다 좁아도 그렇다. 넓은 창이면 들어올 수 있다', () => {
    const wall = (a: [number, number, number, number], z: [number, number]): Prism => ({ poly: box(...a), z });
    /** 안쪽이 82 × 73 × 52인 통. 창은 뒤쪽 벽의 가운데에 */
    const tub = (hole: number): Member => ({ name: '통', body: [wall([-45, -25, 45, 56], [-26, -22]), wall([-45, -25, 45, 56], [30, 34]), wall([-45, -25, -41, 56], [-22, 30]), wall([41, -25, 45, 56], [-22, 30]), wall([-41, -25, 41, -21], [-22, 30]), wall([-41, 52, -hole / 2, 56], [-22, 30]), wall([hole / 2, 52, 41, 56], [-22, 30])] });
    const into = (hole: number): string[] => { const rig = jaws(-30, 0); return pinchRig({ ...rig, members: [...rig.members, tub(hole)] }, [girth(16)], { way: 'down', free: null }).of('왼/0', '오른/0').map((x) => x.entry); };
    expect([into(12), into(40)]).toEqual([['no'], ['yes']]);
  });

  it('625차: 막혀 있는지는 어느 링크에 앉아 보든 한 번 살펴본 칸을 나눠 쓴다(짝마다 온 통 속을 다시 헤매 몇 분씩 걸리던 것)', () => {
    const tub: Member = { name: '통', body: [[-40, -25, 40, -21], [-40, 52, 40, 56], [-40, -21, -36, 52], [36, -21, 40, 52]].map((b) => ({ poly: box(...(b as [number, number, number, number])), z: [-26, 34] as [number, number] })).concat([[-26, -22], [30, 34]].map((z) => ({ poly: box(-36, -21, 36, 52), z: z as [number, number] }))) };
    const asked = new Set<unknown>();
    const was = Search.prototype.leaves;
    const spy = vi.spyOn(Search.prototype, 'leaves').mockImplementation(function (this: Search, ...a: Parameters<typeof was>) { asked.add(this); return was.apply(this, a); });
    const rig = jaws(-30, 0);
    const list = ((): Pinched['answer2']['list'] => {
      try {
        return pinchRig({ ...rig, members: [...rig.members, tub] }, [girth(16)], { way: 'both', free: null }).answer2.list;
      } finally {
        spy.mockRestore();
      }
    })();
    // 통에 대고 물리는 줄과 두 턱 사이의 줄이 함께 있고, 모두 밖에서 들어올 수 없다
    expect([new Set(list.map((x) => !x.link)).size, list.every((x) => x.entry === 'no'), asked.size]).toEqual([2, true, 1]);
  });

  it('걸리는 자세까지와 그 뒤를 나눠 말하고, 맞물린 톱니와 랙의 입으로 빨려 드는 데를 찾는다', () => {
    // 랙의 앞면(x = 10 · s)이 Ø2 못(x 16)에 걸린 뒤 40의 벽으로 간다
    const r = pinchRig(rack([{ name: '못', body: [{ at: [17, -13], r: 1, z: [-3, 9] }] }, { name: '벽', body: [{ poly: box(40, -20, 43, -6), z: [-3, 9] }] }], 200), [girth(12)], { way: 'up' });
    const [peg, wall] = [r.of('랙/0', '못/0'), r.of('랙/0', '벽/0')];
    expect(peg.filter((x) => !x.past).map((x) => [near(x.first * 10, 4, 0.02), near(x.gap, 0, 0.02), near(x.tight[1] * 10, 16, 0.02)])).toEqual([[true, true, true]]);
    expect(wall.map((x) => [x.past, near(x.first * 10, 28, 0.02), near(x.gap, 40 - (200 / DEG) * 10, 0.02)])).toEqual([[true, true, true]]);
    // 톱니와 랙 사이로 빨려 드는 데: 랙에 얹은 손은 톱니 밑으로, 어느 한쪽에서만 보면 틈이 그대로다
    const nip = r.of('톱니/0', '랙/0').filter((x) => !x.past);
    expect([nip.length > 0, nip.every((x) => x.way > 0 && !!x.link), Math.min(...nip.map((x) => x.gap)) < 0.05]).toEqual([true, true, true]);
  });

  it('굵기만큼 벌어지지 않는 짝은 끼일 데로 적지 않고 몇 쌍인지 알리며, 조립된 자리가 정해지지 않는 기구에는 답을 비운다', () => {
    // 처음에 34 벌어져 있어, 끝에 얹혀 밀려 나가지도 않을 만큼 굵은 75는 들지 못한다
    const r = pinchRig(jaws(-30, 0), [girth(75)], { free: null });
    expect([r.answer2.list, r.answer2.narrow.map((x) => [r.names[x.a]!, r.names[x.b]!].sort().join())]).toEqual([[], ['오른/0,왼/0']]);
    const { ask } = r.sweeping;
    const none = findLinkPinches({ shapes: ask.shapes, links: ask.links, mm: 1, plane: ask.plane, mech: { ...ask.mech, joins: [], gears: [] }, from: -1, to: 1, free: null, way: 'both', girths: [girth(5)] });
    expect([none.list, none.cells]).toEqual([[], []]);
  });
});

/** 잇수 n · 모듈 2인 톱니의 둘레. inner면 안쪽으로 난 이. turn은 첫 이의 각 */
const teeth = (n: number, [x, y]: At, turn: number, inner = false): At[] =>
  Array.from({ length: n }, (_, i) => ([[-0.29, -1.25], [-0.13, 1], [0.13, 1], [0.29, -1.25]] as const).map(([a, h]): At => { const t = turn + ((i + a) * 2 * Math.PI) / n; const r = n + 2 * (inner ? -h : h); return [x + r * Math.cos(t), y + r * Math.sin(t)]; })).flat();

describe('623차 맞물린 톱니에 붙은 것', () => {
  const gears = (handle: Prism, thick: [number, number], one = true): Rig => ({
    members: [far, { name: '가', body: [{ poly: teeth(12, [0, 0], 0), z: [0, 6] }, handle], ...(one ? { one: true as const } : {}) }, { name: '나', body: [{ poly: teeth(20, [32, 0], Math.PI + Math.PI / 20), z: thick }] }],
    ties: [{ kind: 'pin', at: [32, 0], parts: ['나', '몸'] }, { kind: 'gear', at: [0, 0], parts: ['가', '나'], teeth: [12, 20] }], still: ['몸'], driver: ['가'], turn: [0, 0], lo: -170, hi: 170,
  });

  it('윗면에 선 손잡이가 두꺼운 상대의 이를 치는 데를 찾고, 이끼리 닿는 것은 걸렸다고 하지 않는다. 얇은 상대는 지나가고, 한 몸이 아니어도 같다', () => {
    // 손잡이 Ø4는 12 떨어져 90°에 서 있다. 상대의 이끝원은 32에서 22: 손잡이의 가운데가 24 안으로 들 때까지는 닿을 수 없다
    const pin: Prism = { at: [0, 12], r: 2, z: [6, 12] };
    const reach = 90 - Math.acos((144 + 1024 - 24 ** 2) / (2 * 12 * 32)) * DEG;
    const hit = (r: ReturnType<typeof sweepRig>): (string | boolean)[][] => r.answer.down.map((h) => [r.names[h.a]!.split('/')[0]!, r.names[h.b]!.split('/')[0]!, -h.s * DEG > reach && -h.s * DEG < reach + 12]);
    const [whole, split, thin] = [sweepRig(gears(pin, [-2, 12])), sweepRig(gears(pin, [-2, 12], false)), sweepRig(gears(pin, [0, 6]))];
    expect([whole, split].map((r) => [hit(r), r.answer.held.length, r.sweeping.toothed.length, r.sweeping.meshed.length])).toEqual([[[['나', '가', true]], 0, 1, 0], [[['나', '가', true]], 0, 1, 0]]);
    expect([thin.answer.up, thin.answer.down, thin.sweeping.toothed.length]).toEqual([[], [], 1]);
    // 틈에서도 이끼리는 뺀다: 손잡이가 멀어지는 쪽에는 1보다 다가오는 것이 없다
    expect(whole.sweep.near(whole.answer, 1).up.flatMap((p) => p.list)).toEqual([]);
  });

  it('손잡이가 이와 같은 높이에서 둘레를 가로지르면 가르지 못했다고 하고 통째로 뺀다', () => {
    const r = sweepRig(gears({ poly: strip([2, 0], [30 * Math.cos(2), 30 * Math.sin(2)], 2, 0), z: [2, 5] }, [0, 6]));
    expect([r.sweeping.toothed.length, r.sweeping.meshed.length, r.answer.up.length + r.answer.down.length]).toEqual([0, 1, 0]);
  });
});
