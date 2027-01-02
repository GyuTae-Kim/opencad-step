/** 622차: 이어 움직이는 동안 가장 가까워지는 틈(src/app/linknear.ts)과 맞물림(linkage.ts · linkask.ts · teeth.ts)을 손셈한 답과 견준다(합성 기구 — 실제 CAD 파일 아님) */
import { describe, expect, it, vi } from 'vitest';
import { build, bumpSays, gearText, matrixOf, nearSays, placeOf, type Tie } from '../src/app/linkask';
import { follow } from '../src/app/linkage';
import type { NearPart } from '../src/app/linksweep';
import { Way } from '../src/app/linkway';
import { posed, type V3 } from '../src/app/moveask';
import { rackPitch, teethAbout } from '../src/app/teeth';
import { type At, box, type Member, type Prism, type Rig, strip, type Swept, sweepRig } from './linksweepcheck';
import { mulMM, rot } from './sameForms';

const DEG = 180 / Math.PI;
/** 평행 링크: 크랭크와 팔 30(처음 30°), 막대 80. 막대의 윗면은 30·sin(30° + s) + 4, 밑면은 그보다 8 아래. 층은 크랭크와 팔 0 ~ 4, 막대 4 ~ 8 */
const B = [30 * Math.cos(Math.PI / 6), 15] as const;
const C = [B[0] + 80, 15] as const;
const post = (name: string, ...body: Prism[]): Member => ({ name, body });
const parallel = (extra: Member[], range: [number, number] = [0, 120]): Rig => ({
  members: [
    { name: '몸', body: [{ poly: box(-8, -8, 88, 8), z: [-6, 0] }] }, { name: '크랭크', body: [{ poly: strip([0, 0], B, 4), z: [0, 4] }] },
    { name: '막대', body: [{ poly: strip(B, C, 4), z: [4, 8] }] }, { name: '팔', body: [{ poly: strip(C, [80, 0], 4), z: [0, 4] }] }, ...extra,
  ],
  ties: [{ kind: 'pin', at: B, parts: ['크랭크', '막대'] }, { kind: 'pin', at: C, parts: ['막대', '팔'] }, { kind: 'pin', at: [80, 0], parts: ['팔', '몸'] }],
  still: ['몸'], driver: ['크랭크'], turn: [0, 0], lo: range[0], hi: range[1],
});
/** 막대의 윗면이나(up 4) 밑면(−4)이 y에 오는 자세: 올라갈 때와 내려갈 때 */
const at = (y: number, up = 4): [number, number] => { const a = Math.asin((y - up) / 30) * DEG; return [a - 30, 150 - a]; };
/** 답을 글로: 「막대/0 날/0 1.500 60.00 옆 [49.52 70.48]」 */
const say = (r: Swept, p: NearPart, k = 1): string[] => p.list.map((g) => `${r.names[g.a]} ${r.names[g.b]} ${g.hit ? '걸림' : Number((g.d / k).toFixed(3))} ${Number((g.s / r.unit).toFixed(2)) + 0}${g.over ? ' 위아래' : ''}${g.narrow.map((v) => ` [${v.map((x) => Number((x / r.unit).toFixed(2)) + 0).join(' ')}]`).join('')}`);
const two = (l: readonly number[]): string => `[${l.map((v) => Number(v.toFixed(2)) + 0).join(' ')}]`;

describe('622차 이어 움직이는 동안 가장 가까워지는 틈', () => {
  it('가운데에서 한 번 좁아지는 얇은 날과, 위에서 보면 겹치지만 높이로 떨어진 판: 틈 · 자세 · 두 자리 · 넣은 틈보다 좁은 범위. 인치와 비스듬히 놓은 것도 같다', () => {
    const rig = parallel([post('날', { poly: box(40, 35.5, 40.05, 60), z: [5, 6] }), post('위', { poly: box(20, 30, 60, 50), z: [8.5, 12] })]);
    for (const [more, k] of [[{}, 1], [{ form: { unit: 'inch' as const }, at: mulMM(rot(0, 37, [300, -20, 75]), rot(1, 61)) }, 1 / 25.4]] as const) {
      const r = sweepRig(rig, more);
      const none = r.sweep.near(r.answer, null).up[0]!;
      // 날: 35.5 − 34. 판: 8.5 − 8
      expect(say(r, none, k).filter((x) => /막대/.test(x)).map((x) => x.replace(/ [\d.]+ 위아래/, ' 위아래'))).toEqual(['막대/0 위/0 0.5 위아래', '막대/0 날/0 1.5 60']);
      const g = none.list.find((x) => r.names[x.b] === '날/0')!;
      expect(Math.abs(Math.hypot(...g.p.map((c, i) => c - g.q[i]!)) / k - 1.5)).toBeLessThan(1e-4);
      // 2보다 좁은 데: 윗면이 33.5보다 높을 때, 옆과 위아래가 함께면 √(2² − 0.5²)까지 다가왔을 때
      const list = say(r, r.sweep.near(r.answer, 2 * k).up[0]!, k);
      expect([list.find((x) => /날/.test(x)), list.find((x) => /막대.*위\/0/.test(x))!.replace(/.*위아래 /, '')]).toEqual([`막대/0 날/0 1.5 60 ${two(at(33.5))}`, two(at(30 - Math.sqrt(3.75)))]);
    }
  });

  it('걸리는 짝은 걸리기 앞과 뒤를 나누고, 상대의 속에 깊이 든 동안은 겉끼리 멀어도 좁은 데다', () => {
    // 막대(반폭 4, 높이 4 ~ 8)가 Ø2 기둥(5 ~ 7)을 삼켰다가 지나친다. 꼭대기에서는 밑면 26, 기둥의 위 25
    const r = sweepRig(parallel([post('기둥', { at: [50, 24], r: 1, z: [5, 7] })]));
    const [before, after] = r.sweep.near(r.answer, 0.3).up as [NearPart, NearPart];
    const [hit] = at(23);
    expect([before.past, after.past, say(r, before).filter((x) => /기둥/.test(x)), say(r, after).filter((x) => /막대.*기둥/.test(x))]).toEqual([
      false, true, [`막대/0 기둥/0 걸림 ${Number(hit.toFixed(2))} ${two([at(22.7)[0], hit])}`], [`막대/0 기둥/0 걸림 ${Number(hit.toFixed(2))} ${two([hit, at(25.3, -4)[0]])} ${two([at(25.3, -4)[1], at(22.7)[1]])}`],
    ]);
  });

  it('핀 둘레에서 늘 1 mm인 둥근 끝이 어깨가 다가오는 것을 가리지 않고, 처음 틈 그대로 가는 짝은 수로만 말한다', () => {
    // 크랭크: 핀 둘레의 반지름 6인 끝과, 거기서 반폭 8로 넓어진 어깨. 벽은 7에 있다. −40°로 누워 조립되어 어깨의 귀 (10, 8)이 올라온다
    const lay = ([x, y]: At): [number, number] => { const a = -40 / DEG; return [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)]; };
    const crank: Prism = { z: [0, 4], path: [{ p: lay([0, 6]), arc: [0, 0, true] }, ...([[0, -6], [10, -6], [10, -8], [40, -8], [40, 8], [10, 8], [10, 6]] as At[]).map((p) => ({ p: lay(p) }))] };
    /** 어깨의 귀가 y에 오는 자세 */
    const when = (y: number): number => 40 - Math.atan2(8, 10) * DEG + Math.asin(y / Math.hypot(10, 8)) * DEG;
    const S = lay([40, 0]);
    // 봉은 크랭크의 끝에 핀으로 이어져 몸의 홈을 따라 위아래로 간다
    const r = sweepRig({
      members: [{ name: '몸', body: [{ poly: box(-8, -8, 8, 8), z: [-6, 0] }, { poly: box(-60, 7, 20, 12), z: [0, 4] }] }, { name: '크랭크', body: [crank] }, { name: '막대', body: [{ poly: strip(S, [S[0] + 60, S[1]], 3), z: [5, 9] }] }, { name: '봉', body: [{ poly: box(S[0] + 57, S[1] - 3, S[0] + 90, S[1] + 3), z: [10, 14] }] }],
      ties: [{ kind: 'pin', at: S, parts: ['크랭크', '막대'] }, { kind: 'pin', at: [S[0] + 60, S[1]], parts: ['막대', '봉'] }, { kind: 'slide', at: S, dir: [1, 0], parts: ['봉', '몸'] }],
      still: ['몸'], driver: ['크랭크'], turn: [0, 0], lo: 0, hi: when(5.95),
    });
    const near = r.sweep.near(r.answer, 2).up[0]!;
    // 2보다 좁아지는 것은 둥근 끝에 이어진 곧은 옆면(6·cos)이 먼저다
    const side = 40 - Math.acos(5 / 6) * DEG;
    const row = near.list.find((g) => r.names[g.a] === '크랭크/0')!;
    expect([say(r, near).filter((x) => /크랭크.0 몸.1/.test(x)), row.start?.toFixed(3), near.always > 0]).toEqual([[`크랭크/0 몸/1 1.05 ${Number(when(5.95).toFixed(2))} ${two([side, when(5.95)])}`], '1.000', true]);
  });
});

it('625차: 넣은 틈과 꼭 같은 틈까지만 다가오는 짝에서 셈이 끝난다(같은 자세를 끝없이 다시 보았다)', () => {
  // 막대의 윗면은 34까지 오른다. 날의 밑면을 36과 그 둘레(닿은 것으로 볼 여유 1e-5의 안팎)에 둔다
  const look = Way.prototype.look;
  let looks = 0;
  const spy = vi.spyOn(Way.prototype, 'look').mockImplementation(function (this: Way, s: number) {
    if (++looks > 2e6) throw new Error('끝나지 않음');
    look.call(this, s);
  });
  const got: (number | string)[] = [];
  try {
    for (const more of [-1e-3, 0, 4e-6, 1e-3]) {
      looks = 0;
      const r = sweepRig(parallel([post('날', { poly: box(40, 36 + more, 40.05, 60), z: [5, 6] })]));
      const g = r.sweep.near(r.answer, 2).up[0]!.list.find((x) => r.names[x.b] === '날/0');
      got.push(g ? Number(g.d.toFixed(2)) : '끝남');
    }
  } finally {
    spy.mockRestore();
  }
  expect(got[0]).toBe(2);
  expect(got.every((x) => x === 2 || x === '끝남')).toBe(true);
});

/** 톱니의 삼각형(옆면만): 잇수 n, 모듈 m, inner면 안쪽으로 난 이. 이는 사다리꼴이고 끝과 뿌리는 두 점씩 */
function teeth(n: number, m: number, [x, y]: At, inner: boolean): Float64Array {
  const sign = inner ? -1 : 1;
  const ring = Array.from({ length: n }, (_, i) => ([[-0.4, -1.2], [-0.25, -1.2], [-0.13, 1], [0.13, 1], [0.25, -1.2], [0.4, -1.2]] as const).map(([a, h]): At => { const t = ((i + a) * 2 * Math.PI) / n; const r = (m * n) / 2 + sign * h * m; return [x + r * Math.cos(t), y + r * Math.sin(t)]; })).flat();
  return wall(ring, 0, 6);
}
const wall = (l: readonly At[], z0: number, z1: number): Float64Array => Float64Array.from(l.flatMap((p, i) => { const q = l[(i + 1) % l.length]!; return [...p, z0, ...q, z0, ...q, z1, ...p, z0, ...q, z1, ...p, z1]; }));
const Z: V3 = [0, 0, 1];
const tie = (kind: Tie['kind'], parts: string[], at: At = [0, 0], more: Partial<Tie> = {}): Tie => ({ kind, o: [at[0], at[1], 0], a: Z, parts, gap: 0, ...more });
const num = { num: (v: number, d = 2): string => String(Number(v.toFixed(d))), len: (v: number): string => `${Number(v.toFixed(3))} mm` } as never;
const rig = (ties: Tie[], more: Partial<Parameters<typeof build>[0]> = {}) => build({ ties, still: new Set(['몸']), driver: new Set(['가']), motion: { kind: 'turn', o: [0, 0, 0], a: Z }, round: () => false, ...more });

describe('622차 맞물림', () => {
  it('바깥 · 안쪽 톱니와 랙은 넣은 잇수와 지름의 비로 돌고, 어느 쪽으로 얼마나 도는지 말한다. 이가 난 쪽은 사람이 뒤집을 수 있다', () => {
    const went = (got: ReturnType<typeof rig>, part: string, p: V3, s: number): string => { if ('why' in got) return got.why.text; const b = got.built; const q = follow(b.mech, -7, 7)!.at(s)[b.linkOf.get(part)!]!; const w = posed(matrixOf(b, q), p); return [...w.slice(0, 2).map((v) => Number(v.toFixed(3)) + 0), Number((q.t * DEG).toFixed(2)) + 0, gearText(b, ties(b), num)].join(' '); };
    const ties = (b: { gears: { tie: number }[] }): number => b.gears[0]!.tie;
    const outer = rig([tie('pin', ['나', '몸'], [45, 0]), tie('gear', ['가', '나'], [0, 0], { teeth: [20, 40] })]);
    const inner = rig([tie('pin', ['나', '몸'], [-15, 0]), tie('ring', ['가', '나'], [0, 0], { teeth: [20, 50] })]);
    expect([went(outer, '나', [55, 0, 0], Math.PI), went(inner, '나', [-5, 0, 0], Math.PI / 2)]).toEqual(['45 -10 -90 첫 부품이 한 바퀴 돌 때 둘째 부품은 반대쪽으로 0.5바퀴', `${Number((-15 + 10 * Math.cos(0.2 * Math.PI)).toFixed(3))} ${Number((10 * Math.sin(0.2 * Math.PI)).toFixed(3))} 36 첫 부품이 한 바퀴 돌 때 둘째 부품은 같은 쪽으로 0.4바퀴`]);
    // 지름 30의 톱니 아래에 놓인 랙: 왼쪽으로 돌면(+) 아래의 이는 +x로 간다
    const slide = tie('slide', ['랙', '몸'], [0, -18], { a: [1, 0, 0] });
    const rack = (lo: number, hi: number, more: Partial<Tie> = {}) => rig([slide, tie('rack', ['가', '랙'], [0, 0], { teeth: [30, 1], ...more })], { span: (_, way) => (way[1]! > 0 ? [lo, hi] : [-hi, -lo]) });
    expect([went(rack(-25, -14), '랙', [0, -20, 0], 1), went(rack(-25, -14, { flip: true }), '랙', [0, -20, 0], 1), went(rack(14, 25), '랙', [0, 20, 0], 1)]).toEqual(['15 -20 0 톱니가 한 바퀴 돌 때 랙이 94.248 mm 감', '-15 -20 0 톱니가 한 바퀴 돌 때 랙이 94.248 mm 감', '-15 20 0 톱니가 한 바퀴 돌 때 랙이 94.248 mm 감']);
    const both = rack(-25, 25);
    expect('built' in both && both.built.gears[0]!.both).toBe(true);
  });

  it('유성 톱니의 둘째부터는 비가 맞아 빼고, 비가 맞지 않는 고리와 축을 함께 잡은 부품이 없는 것은 풀지 않고 까닭을 말한다', () => {
    // 해 20 · 유성 15 · 링 50(몸에 붙음), 팔은 해의 축에. 해가 한 바퀴 돌면 팔은 20 / (20 + 50)
    const at = (i: number): At => [35 * Math.cos(i * 2.0943951), 35 * Math.sin(i * 2.0943951)];
    const planets = [0, 1, 2].flatMap((i) => [tie('pin', [`별${i}`, '팔'], at(i)), tie('gear', ['가', `별${i}`], [0, 0], { teeth: [20, 15] }), tie('ring', [`별${i}`, '몸'], [0, 0], { teeth: [15, 50] })]);
    const got = rig([tie('pin', ['팔', '몸']), ...planets]);
    if ('why' in got) throw new Error(got.why.text);
    const b = got.built;
    const turn = (part: string): number => follow(b.mech, 0, 7)!.at(Math.PI)[b.linkOf.get(part)!]!.t * DEG;
    expect([turn('팔').toFixed(4), turn('별0').toFixed(4), turn('별2').toFixed(4), b.agreed]).toEqual([(180 * (20 / 70)).toFixed(4), (180 * (20 / 70) - (180 - 180 * (20 / 70)) * (20 / 15)).toFixed(4), turn('별0').toFixed(4), [6, 9]]);
    const why = (g: ReturnType<typeof rig>): unknown => ('why' in g ? [g.why.text, g.why.ties] : null);
    const mate = (p: string, q: string, n: [number, number]): Tie => tie('gear', [p, q], [0, 0], { teeth: n });
    expect(why(rig([tie('pin', ['나', '몸'], [40, 0]), tie('pin', ['다', '몸'], [20, 35]), mate('가', '나', [20, 20]), mate('나', '다', [20, 20]), mate('다', '가', [20, 20])]))).toEqual(['맞물림의 비가 서로 맞지 않는 닫힌 고리라 톱니들이 어느 쪽으로도 돌지 못합니다. 잇수와 바깥 · 안쪽을 확인하십시오.', [2, 3, 4]]);
    expect(why(rig([tie('pin', ['나', '떠'], [40, 0]), tie('pin', ['떠', '몸'], [60, 0]), mate('가', '나', [20, 20])]))).toEqual(['두 톱니의 축을 함께 잡은 부품이 없어 맞물림을 셈하지 못합니다. 두 톱니를 저마다 핀으로 같은 부품에 이으십시오.', [2]]);
    expect(why(rig([tie('pin', ['나', '몸'], [40, 0]), tie('gear', ['가', '나'])]))).toEqual(['맞물림의 잇수나 지름, 나사의 리드를 넣으십시오.', [1]]);
  });

  it('624차: 벨트는 같은 쪽으로, 엇걸면 반대쪽으로 돌고, 오른나사를 돌리면 잡힌 너트는 오른손의 반대쪽으로 리드만큼 간다. 너트가 몸에 붙었으면 나사가 스스로 나아간다', () => {
    /** 한 바퀴의 s배를 돌린 자세에서 부품의 점이 놓이는 데 */
    const went = (got: ReturnType<typeof rig>, part: string, p: V3, s: number): string => { if ('why' in got) return got.why.text; const b = got.built; return posed(placeOf(b, follow(b.mech, -40, 40)!.at(2 * Math.PI * s), b.linkOf.get(part)!), p).map((v) => Number(v.toFixed(3)) + 0).join(' '); };
    const pulley = tie('pin', ['나', '몸'], [45, 0]);
    expect([went(rig([pulley, tie('belt', ['가', '나'], [0, 0], { teeth: [20, 40] })]), '나', [55, 0, 0], 0.5), went(rig([pulley, tie('cross', ['가', '나'], [0, 0], { teeth: [20, 40] })]), '나', [55, 0, 0], 0.5)]).toEqual(['45 10 0', '45 -10 0']);
    // 선 나사: 리드 3. 너트는 몸의 홈이 잡는다. 왼나사와, 축을 거꾸로 적은 것
    const held = tie('slide', ['너트', '몸'], [30, 0], { a: Z });
    const screw = (more: Partial<Tie> = {}): Tie => tie('screw', ['가', '너트'], [0, 0], { teeth: [3, 1], ...more });
    expect([went(rig([held, screw()]), '너트', [5, 1, 2], 2), went(rig([held, screw({ flip: true })]), '너트', [5, 1, 2], 2), went(rig([held, screw({ a: [0, 0, -1] })]), '너트', [5, 1, 2], 2), went(rig([screw()]), '너트', [0, 0, 0], 1)]).toEqual(['5 1 -4', '5 1 8', '5 1 -4', '너트가 나사와 함께 돌지 않게 잡는 이음이 없어 얼마나 나아갈지 모릅니다. 나사의 축과 나란한 「축을 따라 미끄러짐」을 골라, 나사의 축을 잡은 부품에 이으십시오.']);
    // 바이스: 너트가 몸이다. 나사가 돌면서 나아가고, 같은 축의 핀으로 물린 물림쇠가 함께 간다
    const vise = rig([tie('screw', ['가', '몸'], [0, 0], { teeth: [3, 1] }), tie('pin', ['가', '물림쇠']), tie('slide', ['물림쇠', '몸'], [30, 0], { a: Z })]);
    expect([went(vise, '가', [1, 0, 0], 1.25), went(vise, '물림쇠', [1, 0, 0], 1.25), 'built' in vise && gearText(vise.built, 0, num)]).toEqual(['0 1 3.75', '1 0 3.75', '도는 부품이 한 바퀴 돌 때 스스로 3 mm 나아감']);
    // 누운 나사(x축): 너트가 평면에서 가며 막대를 민다
    const X: V3 = [1, 0, 0];
    const lying = rig([tie('screw', ['가', '너트'], [0, 0], { a: X, teeth: [3, 1] }), tie('pin', ['너트', '막대'], [20, 0]), tie('pin', ['막대', '봉'], [50, 40]), tie('slide', ['봉', '몸'], [50, 40], { a: [0, 1, 0] })], { motion: { kind: 'turn', o: [0, 0, 0], a: X } });
    expect([went(lying, '너트', [20, 0, 0], 2), went(lying, '봉', [50, 40, 0], 2), went(lying, '가', [0, 1, 0], 0.25)]).toEqual(['14 0 0', `50 ${Number(Math.sqrt(2500 - 36 * 36).toFixed(3))} 0`, '0 0 1']);
    // 오르내리는 부품은 걸리는지 보지 못했다: 걸린 것이 없어도 걸리지 않는다고 하지 않는다
    const path = follow(('built' in vise && vise.built.mech) as never, 0, 7)!;
    const bumps = (risen: number) => ({ sent: { risen, spun: 0 }, hits: { up: [], down: [], near: { up: [{ list: [], reach: 5, past: false }], down: [] } }, done: true, all: true }) as never;
    const says = (risen: number): string[] => [...bumpSays(bumps(risen), path, (s) => `${s}`, [0, 7]), ...nearSays(bumps(risen), (s) => `${s}`, num, [0, 7])].map((x) => x.text);
    expect([says(0).length, says(1)]).toEqual([2, []]);
    // 리드가 다른 두 나사로 한 상을 올릴 수는 없다
    const two = rig([tie('pin', ['나', '몸'], [45, 0]), tie('belt', ['가', '나'], [0, 0], { teeth: [20, 20] }), held, screw(), tie('screw', ['나', '너트'], [45, 0], { teeth: [4, 1] })]);
    expect('why' in two && two.why.text).toBe('나사의 리드나 왼 · 오른이 서로 맞지 않아 어느 쪽으로도 돌지 못합니다. 리드와 왼나사인지를 확인하십시오.');
  });

  it('모형에서 잇수와 랙의 이 간격을 세고, 둥근 면을 자른 현 · 육각 · 둘레에서 떨어진 구멍은 이로 세지 않는다', () => {
    const ring = (r: number, n: number, [x, y]: At = [0, 0]): At[] => Array.from({ length: n }, (_, i): At => [x + r * Math.cos((i * 2 * Math.PI) / n), y + r * Math.sin((i * 2 * Math.PI) / n)]);
    const o: V3 = [7, -3, 2];
    const count = (P: Float64Array, inner = false): number | null => teethAbout(P, o, Z, inner);
    const moved = (l: readonly At[]): At[] => l.map(([x, y]) => [x + 7, y - 3]);
    expect([count(teeth(17, 2, [7, -3], false)), count(teeth(120, 1, [7, -3], false)), count(teeth(60, 1.5, [7, -3], true), true), count(wall(moved(ring(20, 48)), 0, 6)), count(wall(moved(ring(20, 6)), 0, 6)), count(Float64Array.from([...wall(moved(ring(30, 72)), 0, 6), ...ring(20, 12).flatMap((c) => [...wall(moved(ring(3, 24, c)), 0, 6)])]))]).toEqual([17, 120, 60, null, null, null]);
    const rack = [...Array.from({ length: 12 }, (_, i) => ([[-0.5, -25], [-0.3, -25], [-0.15, -20.5], [0.15, -20.5], [0.3, -25], [0.5, -25]] as const).map(([a, y]): At => [(i + a - 6.2) * 5, y])).flat(), [26.5, -32], [-33.5, -32]] as At[];
    expect(rackPitch(wall(moved(rack), 1, 9), teeth(20, 2, [7, -3], false), o, [1, 0, 0], Z)?.toFixed(6)).toBe('5.000000');
  });

  it('맞물린 두 부품은 걸림과 틈에서 빼고 그 수를 말하며, 그 밖의 짝은 그대로 본다', () => {
    const r = sweepRig({
      members: [{ name: '몸', body: [{ poly: box(-8, -8, 60, 8), z: [-6, 0] }] }, { name: '가', body: [{ at: [0, 0], r: 21, z: [0, 4] }] }, { name: '나', body: [{ at: [40, 0], r: 21, z: [0, 4] }, { poly: box(50, -2, 70, 2), z: [4, 8] }] }, post('기둥', { at: [40, 30], r: 2, z: [4, 8] })],
      ties: [{ kind: 'pin', at: [40, 0], parts: ['나', '몸'] }, { kind: 'gear', at: [0, 0], parts: ['가', '나'], teeth: [20, 20] }], still: ['몸'], driver: ['가'], turn: [0, 0], lo: -200, hi: 0,
    });
    const near = r.sweep.near(r.answer, 1);
    // 나의 팔(끝의 귀 (30, 2))이 반대쪽으로 돌아 기둥(28 ~ 32)의 옆에 닿는다
    const hit = -(90 - Math.asin(4 / 30) * DEG);
    expect([r.sweeping.meshed.length, r.lines('down').map((x) => x.replace(/ [-\d.]+$/, '')), Math.abs(r.answer.down[0]!.s / r.unit - hit) < 0.6, [...near.down].flatMap((p) => say(r, p)).some((x) => /가.0 나.0|나.0 가.0/.test(x))]).toEqual([1, ['나/1 기둥/0'], true, false]);
  });
});
