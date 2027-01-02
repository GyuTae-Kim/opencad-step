/**
 * 620차: 이어 움직이기의 셈(src/app/linkage.ts)과 물음(src/app/linkask.ts). 자세와 막히는 데는 원과 원이 만나는 식과 코사인 법칙으로 손으로 낸 것과 견준다. 무작위 견줌은 저장소 밖의 자(r620/linkrand)가 한다
 */
import { describe, expect, it } from 'vitest';
import { findFits } from '../src/app/fits';
import { fitAsk } from '../src/app/fittable';
import { build, drawTrail, type Setup, sitesOf, stepsOf, type Tie, wentOf } from '../src/app/linkask';
import { countOf, follow, type Join, type Mech, type Pose } from '../src/app/linkage';
import { type Pace, paceOf, perSecond } from '../src/app/linkpace';
import { type At, fourBar, meetOf, readLinks, spun } from './linkcheck';

const RAD = Math.PI / 180;
const on = ({ x, y, t }: Pose, p: At): At => { const q = spun(p, t); return [q[0] + x, q[1] + y]; };
const far = (p: At, q: At): number => Math.hypot(p[0] - q[0], p[1] - q[1]);
const pin = (a: number, b: number, site: number, at: At): Join => ({ kind: 'pin', a, b, site, at });
/** O를 축으로 크랭크(O–B)를 끄는 네 마디: 링크 2가 B–C, 3이 C–D */
const four = (B: At, C: At, D: At): Mech => ({ links: 4, drive: { kind: 'turn', at: [0, 0] }, joins: [pin(2, 1, 0, B), pin(3, 2, 1, C), pin(3, 0, 2, D)] });

describe('620차 이어 움직이기의 셈', () => {
  it('한 바퀴 도는 크랭크와 흔들리는 팔의 자세가 원과 원이 만나는 식과 같고, 막히는 각은 코사인 법칙의 것이다', () => {
    const [B, C, D]: [At, At, At] = [[0, 30], [90, 60], [80, 0]];
    const [b, c] = [far(B, C), far(C, D)];
    const path = follow(four(B, C, D), -2 * Math.PI, 2 * Math.PI)!;
    const off: number[] = [];
    for (let i = -24; i <= 24; i++) {
      const s = (i / 24) * 2 * Math.PI;
      const q = path.at(s);
      const b1 = spun(B, s);
      // C는 B에서 D를 볼 때 늘 왼쪽에 있다
      const c1 = meetOf(b1, b, D, c, 1)!;
      off.push(far(on(q[1]!, B), b1), far(on(q[2]!, B), b1), far(on(q[2]!, C), c1), far(on(q[3]!, C), c1), far(on(q[3]!, D), D));
    }
    // 팔을 끌면(같은 기구를 D에서) 크랭크와 링크가 한 줄이 되는 두 데에서 막힌다
    const back = follow(four([C[0] - D[0], C[1]], [B[0] - D[0], B[1]], [-D[0], 0]), -Math.PI, Math.PI)!;
    const turn = Math.atan2(60, 10);
    const want = [b - 30, b + 30].map((l) => Math.acos((l * l - 80 ** 2 - c * c) / (160 * c)) - turn);
    expect([Math.max(...off) < 1e-9, path.up.stop, path.down.stop, back.up.stop, back.down.stop, Math.abs(back.up.end - want[0]!) < 1e-9, Math.abs(back.down.end - want[1]!) < 1e-9, back.up.open]).toEqual([true, null, null, 'dead', 'dead', true, true, [0, 1, 2]]);
    // 막히는 자세 바로 앞까지 같은 갈래다: 백만분의 1라디안 앞에서도
    const near = back.at(want[0]! - 1e-6);
    const c2 = spun([10, 60], want[0]! - 1e-6);
    expect(far(on(near[2]!, [-80, 30]), meetOf(c2, b, [-80, 0], 30, -1)!)).toBeLessThan(1e-6);
  });

  it('슬라이더를 끌면 크랭크와 막대가 한 줄이 되는 데에서 막히고, 크랭크를 끌면 한 바퀴를 돈다. 미끄럼은 돌지 않는다', () => {
    const [B, C]: [At, At] = [[20, 20], [100, 0]];
    const [a, b] = [Math.hypot(20, 20), far(B, C)];
    const slide: Join = { kind: 'slide', a: 3, b: 0, site: 2, at: C, dir: [1, 0] };
    const crank = follow({ links: 4, drive: { kind: 'turn', at: [0, 0] }, joins: [pin(2, 1, 0, B), pin(3, 2, 1, C), slide] }, 0, 2 * Math.PI)!;
    const at = (s: number): number => { const [x, y] = spun(B, s); return x + Math.sqrt(b * b - y * y); };
    const off = [0.3, 1.7, 3, 4.4, 6].map((s) => { const q = crank.at(s)[3]!; return Math.hypot(q.x - (at(s) - 100), q.y, q.t); });
    const push = follow({ links: 4, drive: { kind: 'slide', dir: [1, 0] }, joins: [pin(2, 1, 0, C), pin(3, 2, 1, B), pin(3, 0, 2, [0, 0])] }, -100, 100)!;
    expect([Math.max(...off) < 1e-9, crank.up.stop, push.up.stop, push.down.stop, Math.abs(push.up.end - (a + b - 100)) < 1e-7, Math.abs(push.down.end - (b - a - 100)) < 1e-7]).toEqual([true, null, 'dead', 'dead', true, true]);
  });

  it('평행한 링크는 한 줄이 되는 데에서 멈춰 어느 쪽인지 짐작하지 않고, 길이가 눈에 띄게 다르면 지나가거나 막힌다. 처음부터 한 줄이면 셈하지 않는다', () => {
    const B = spun([40, 0], 1);
    const par = follow(four(B, [B[0] + 100, B[1]], [100, 0]), -Math.PI, Math.PI)!;
    const long = follow(four(B, [B[0] + 100.5, B[1]], [100, 0]), -Math.PI, Math.PI)!;
    expect([par.up.stop, par.down.stop, Math.abs(par.up.end - (Math.PI - 1)) < 1e-6, Math.abs(par.down.end + 1) < 1e-6, long.up.stop, long.down.stop, follow(four([40, 0], [140, 0], [100, 0]), -1, 1)]).toEqual(['fork', 'fork', true, true, null, 'dead', null]);
  });

  it('이음이 모자라면 남은 자유와 그 부품을, 같은 막대가 하나 더 있으면 넘친 수를 센다. 지금 한 줄로 놓여 있어도 같다', () => {
    const [B, C, D]: [At, At, At] = [[0, 30], [90, 60], [80, 0]];
    const m = four(B, C, D);
    const more = (x: number): Mech => ({ links: 5, drive: m.drive, joins: [...m.joins, pin(4, 1, 3, [x, 15]), pin(4, 3, 4, [85, 30])] });
    expect([countOf(m), countOf({ ...m, joins: m.joins.slice(0, 2) }), countOf(more(5)), countOf(four([30, 0], [90, 0], [80, 0]))]).toEqual([{ free: 0, over: 0, loose: [] }, { free: 2, over: 0, loose: [2, 3] }, { free: 0, over: 1, loose: [] }, { free: 0, over: 0, loose: [] }]);
  });
});

describe('625차 부품마다의 빠르기', () => {
  // 슬라이더-크랭크: 크랭크 30(처음 90°), 막대 80, 봉은 x축의 홈을 따라
  const X0 = Math.sqrt(80 * 80 - 30 * 30);
  const tie = (kind: Tie['kind'], o: [number, number], parts: string[], a: [number, number, number] = [0, 0, 1]): Tie => ({ kind, o: [...o, 0], a, parts, gap: 0 });
  const rig = (drive: 'turn' | 'slide', lo: number, hi: number, cut?: [number, number]): Pace => {
    const ends = [tie('pin', [0, 30], ['크랭크', '막대']), tie('pin', [X0, 0], ['막대', '봉'])];
    const got = build({ ties: [...ends, drive === 'turn' ? tie('slide', [X0, 0], ['봉', '몸'], [1, 0, 0]) : tie('pin', [0, 0], ['크랭크', '몸'])], still: new Set(['몸']), driver: new Set([drive === 'turn' ? '크랭크' : '봉']), motion: { kind: drive, o: [0, 0, 0], a: drive === 'turn' ? [0, 0, 1] : [1, 0, 0] }, round: () => false });
    if ('why' in got) throw new Error(got.why.text);
    const path = follow(got.built.mech, lo, hi)!;
    const spot = drawTrail(got.built, path, { link: got.built.linkOf.get('막대')!, p: [X0, 0, 0], name: '' });
    return paceOf(got.built, path, wentOf(got.built, path, () => [0, 0, 0]), [spot], perSecond(drive, drive === 'turn' ? 60 : 100), cut ?? [path.down.end, path.up.end])!;
  };
  const said = (p: Pace): string[] => p.rows.map((x) => `${x.kind} ${x.top ? `${x.top.v.toFixed(3)}@${x.top.s.toFixed(2)}` : `끝없이 ${x.blow.map((s) => s.toFixed(2))}`}${x.even ? ' 내내' : ''}`);

  it('크랭크를 1분에 60바퀴 돌리면 봉과 막대가 가장 빠른 때가 기구학의 식과 같고, 걸리는 자세까지만 보면 거기까지의 것이다', () => {
    const speed = (s: number): number => { const t = Math.PI / 2 + s; return Math.abs(2 * Math.PI * 30 * Math.sin(t) * (1 + (30 * Math.cos(t)) / Math.sqrt(6400 - 900 * Math.sin(t) ** 2))); };
    const most = (lo: number, hi: number): number => Array.from({ length: 100001 }, (_, i) => speed(lo + ((hi - lo) * i) / 100000)).reduce((m, v) => Math.max(m, v), 0);
    const all = rig('turn', 0, 2 * Math.PI);
    const part = rig('turn', 0, 2 * Math.PI, [0, 1]);
    // 막대는 크랭크가 x축을 지날 때 크랭크의 30/80로 돈다. 막대 위의 봉 핀은 봉과 같다
    expect([said(all)[0], all.rows[1]!.top!.v.toFixed(4), all.rows[2]!.top!.v.toFixed(3), all.rows[3]!.top!.v.toFixed(3), all.cut]).toEqual(['turn 60.000@0.00 내내', '22.5000', most(0, 2 * Math.PI).toFixed(3), most(0, 2 * Math.PI).toFixed(3), false]);
    expect([part.rows[2]!.top!.v.toFixed(3), part.cut]).toEqual([most(0, 1).toFixed(3), true]);
  });

  it('봉을 밀어 크랭크가 한 줄이 되는 데에 다가가면 크랭크와 막대는 끝없이 빨라지고, 봉과 함께 가는 점은 그대로다', () => {
    const p = rig('slide', -5, 60);
    const end = (110 - X0).toFixed(2);
    expect(said(p).map((x, i) => (i === 0 || i === 3 ? x.replace(/@.*? /, ' ') : x))).toEqual(['line 100.000 내내', `turn 끝없이 ${end}`, `turn 끝없이 ${end}`, 'line 100.000 내내']);
  });
});

describe('620차 이음의 후보와 까닭', () => {
  const d = readLinks(fourBar([0, 30], [90, 60], [80, 0]));
  const { ask, ids } = fitAsk(d, () => true);
  const name = (id: string): string => d.scene.meshes.find((m) => m.id === id)!.name!.split(' / ')[0]!;
  const id = (n: string): string => d.scene.meshes.find((m) => name(m.id) === n)!.id;
  const sites = sitesOf(findFits(ask.shapes, ask.seats).list, ids, (x) => x);
  const tie = (...names: string[]): Tie => { const s = sites.find((x) => names.every((n) => x.parts.includes(id(n))))!; return { kind: 'pin', o: s.o, a: s.a, parts: s.parts, gap: s.gap }; };
  const setup = (ties: Tie[], more: Partial<Setup> = {}): Setup => ({ ties, still: new Set([id('Base')]), driver: new Set([id('Crank')]), motion: { kind: 'turn', o: [0, 0, 0], a: [0, 0, 1] }, round: (p) => name(p).startsWith('Pin'), ...more });
  const say = (s: Setup): string => { const r = build(s); return 'why' in r ? `${r.why.text.split(/[.:]/)[0]}${r.why.ties ? ` ${r.why.ties.join()}` : ''}${r.why.parts ? ` ${r.why.parts.map(name).join()}` : ''}` : `링크 ${r.built.mech.links} 이음 ${r.built.mech.joins.length} 핀 ${r.built.idle.length} 안 씀 ${r.built.spare.length}`; };

  it('한 축에 끼워진 부품들을 한 자리로 묶고, 고른 이음으로 셈할 수 없으면 어느 이음과 부품 때문인지 말한다', () => {
    const all = [tie('Crank', 'Link'), tie('Link', 'Arm'), tie('Arm', 'Base')];
    const lean: Tie = { ...all[1]!, a: [0, Math.sin(3 * RAD), Math.cos(3 * RAD)] };
    const twice: Tie = { ...all[0]!, o: [0, 30, 50] };
    const off: Tie = { kind: 'pin', o: [10, 10, 0], a: [0, 0, 1], parts: [id('Crank'), id('Base')], gap: 0 };
    expect([sites.map((s) => s.parts.map(name).sort().join(' ')).sort(), say(setup([])), say(setup([tie('Crank', 'Link')], { still: new Set() })), say(setup(all)), say(setup([...all, tie('Crank', 'Base')])), say(setup([...all, twice])), say(setup(all.slice(0, 2))), say(setup([all[0]!, lean, all[2]!])), say(setup([...all, off])), say(setup([...all, { ...off, kind: 'weld', parts: [id('Link'), id('Arm')] }])), say(setup(all, { still: new Set([id('Crank')]) })), say(setup(all, { motion: { kind: 'slide', o: [0, 0, 0], a: [0, 0, 1] } }))]).toEqual([
      ['Arm Base Pin D', 'Arm Link Pin C', 'Base Crank Pin O', 'Crank Link Pin B'], '이음을 고르십시오', '가만히 있는 부품을 하나 이상 고르십시오', '링크 4 이음 3 핀 3 안 씀 0',
      // 끄는 축의 이음과, 같은 축에 나뉜 핀은 더해도 넘치지 않는다
      '링크 4 이음 3 핀 4 안 씀 0', '링크 4 이음 3 핀 3 안 씀 0', '이음이 모자랍니다 Link,Arm', '축이 나란하지 않은 이음이 있어 셈하지 않습니다 1', '이 이음이 끄는 부품과 가만히 있는 부품을 함께 묶고 있어 움직이지 못합니다 3',
      '이음이 1만큼 넘칩니다', '끄는 부품이 가만히 있는 부품이거나 거기에 붙어 있습니다', '미는 방향이 핀의 축에 수직이 아니라 한 평면에서 움직이지 않습니다 0',
    ]);
  });

  it('표의 걸음은 1 · 2 · 5의 배수에 두 끝을 더한다', () => {
    const path = follow(four([0, 30], [90, 60], [80, 0]), -0.5, 1.234)!;
    const steps = stepsOf(path, 180 / Math.PI).map((s) => Number((s / RAD).toFixed(2)));
    expect([steps.slice(0, 3), steps.slice(-2)]).toEqual([[-28.65, -25, -20], [70, 70.7]]);
  });
});
