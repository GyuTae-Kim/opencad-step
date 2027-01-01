/** 621차: 이어 움직이는 동안 걸리는 데(src/app/linksweep.ts)를 손셈한 답과 견준다(합성 기구 — 실제 CAD 파일 아님). 안 움직일 일 스무 가지는 tests/linksweepcheck.ts */
import { describe, expect, it } from 'vitest';
import { box, type Member, type Prism, type Rig, strip, sweepRig } from './linksweepcheck';
import { mulMM, rot } from './sameForms';

const DEG = 180 / Math.PI;
/** 평행 링크: 크랭크와 팔 30(처음 30°), 막대 80. 막대는 돌지 않고 원을 그리며 옮겨 간다. 층은 몸 −6 ~ 0, 크랭크와 팔 0 ~ 4, 막대 4 ~ 8 */
const B = [30 * Math.cos(Math.PI / 6), 15] as const;
const C = [B[0] + 80, 15] as const;
const post = (name: string, ...body: Prism[]): Member => ({ name, body });
const parallel = (extra: Member[], more: Partial<Record<'몸' | '크랭크' | '막대' | '팔', Prism[]>> = {}, range: [number, number] = [0, 120]): Rig => ({
  members: [
    { name: '몸', body: [{ poly: box(-8, -8, 88, 8), z: [-6, 0] }, ...(more.몸 ?? [])] },
    { name: '크랭크', body: [{ poly: strip([0, 0], B, 4), z: [0, 4] }, ...(more.크랭크 ?? [])] },
    { name: '막대', body: [{ poly: strip(B, C, 4), z: [4, 8] }, ...(more.막대 ?? [])] },
    { name: '팔', body: [{ poly: strip(C, [80, 0], 4), z: [0, 4] }, ...(more.팔 ?? [])] },
    ...extra,
  ],
  ties: [{ kind: 'pin', at: B, parts: ['크랭크', '막대'] }, { kind: 'pin', at: C, parts: ['막대', '팔'] }, { kind: 'pin', at: [80, 0], parts: ['팔', '몸'] }],
  still: ['몸'], driver: ['크랭크'], turn: [0, 0], lo: range[0], hi: range[1],
});
/** 막대의 윗면(30·sin α + 4)이 y에 닿을 때까지 돈 각 */
const lift = (y: number): number => Math.asin((y - 4) / 30) * DEG - 30;

describe('621차 이어 움직이는 동안 걸리는 데', () => {
  it('이어지지 않은 짝: 처음과 끝은 비고 도중에만 닿는 0.05 mm 날, 그다음 것, 뒤쪽으로만 닿는 것을 줄마다 말하고, 위아래로 맞닿아 미끄러지는 판은 걸림이 아니다', () => {
    const rig = parallel([post('날', { poly: box(40, 31, 40.05, 60), z: [5, 6] }), post('다음', { poly: box(60, 33, 70, 60), z: [7, 20] }), post('밑', { at: [50, 1], r: 5, z: [4, 8] }), post('덮개', { poly: box(-60, -60, 140, 80), z: [8, 10] })], {}, [-25, 120]);
    for (const more of [{}, { form: { unit: 'inch' as const }, at: mulMM(rot(0, 37, [300, -20, 75]), rot(1, 61)) }]) {
      const g = sweepRig(rig, more);
      // 막대의 밑면(30·sin α − 4)이 기둥의 꼭대기 6에
      const down = Math.asin(10 / 30) * DEG - 30;
      expect([g.lines('up'), g.lines('down'), g.answer.held, g.answer.seen === g.answer.pairs]).toEqual([[`막대/0 날/0 ${Number(lift(31).toFixed(2))}`, `막대/0 다음/0 ${Number(lift(33).toFixed(2))}`], [`막대/0 밑/0 ${Number(down.toFixed(2))}`], [], true]);
      // 닿은 자리: 막대와 함께 간 그 자세의 날 끝
      const at = g.answer.up[0]!.at;
      const on = g.sweeping.ask.plane;
      expect(Math.abs(at.reduce((m, v, k) => m + (v - on.o[k]!) * on.n[k]!, 0)) * (more.form ? 25.4 : 1)).toBeGreaterThan(4.9);
      expect(g.sweep.overlaps(50 * g.unit, [[g.answer.up[0]!.a, g.answer.up[0]!.b]]).length).toBe(1);
    }
  });

  it('이어진 짝도 이음의 둘레만 빼고 본다: 핀과 구멍은 걸림이 아니고, 어깨와 핀의 너트가 상대를 치는 데는 걸림이다', () => {
    const hole = (at: readonly [number, number], r: number) => ({ at, r });
    const rig = parallel([], {
      // 몸의 축 O 곁에 선 받침: 크랭크의 옆변(축에서 4)이 그 모서리 (−20, 20)에 닿을 때
      몸: [{ poly: box(-30, 9, -20, 20), z: [0, 4] }],
      크랭크: [{ at: [0, 0], r: 2, z: [-6, 0] }],
      // 막대에 선 어깨(C에서 18): 뒤쪽으로 돌면 팔의 옆면을 친다
      막대: [{ at: [C[0] - 18, 15], r: 3, z: [0, 4] }],
    }, [-25, 140]);
    rig.members[0]!.body[0] = { poly: box(-8, -8, 88, 8), z: [-6, 0], holes: [hole([0, 0], 2)] };
    const g = sweepRig(rig);
    // 모서리의 방향 135°에서 asin(4/√800)만큼 앞. 팔과 막대가 이루는 각은 30° + s라, 어깨에서 팔의 가운데 선까지 18·sin(30° + s)가 4 + 3이 되는 데
    const corner = 135 - Math.asin(4 / Math.hypot(20, 20)) * DEG - 30;
    const arm = Math.asin(7 / 18) * DEG - 30;
    expect([g.lines('up', 3), g.lines('down', 3).map((x) => x.split(' ').sort().join(' ')), g.answer.held]).toEqual([[`크랭크/0 몸/1 ${Number(corner.toFixed(3))}`], [`${Number(arm.toFixed(3))} 막대/1 팔/0`], []]);
  });

  it('죽는 점 바로 앞에서 닿는 것: 끄는 쪽은 거의 서 있는데 크랭크는 빨리 돈다', () => {
    // 슬라이더를 밀어 크랭크(20)와 막대(45)가 한 줄이 되는 65까지. 크랭크의 아랫변은 (15, −4.5)의 기둥(반지름 2)에 1.92° 앞에서 닿는다
    const from = 40 / DEG;
    const P = [20 * Math.cos(from), 20 * Math.sin(from)] as const;
    const x = (b: number): number => 20 * Math.cos(b) + Math.sqrt(45 ** 2 - (20 * Math.sin(b)) ** 2);
    const S = [x(from), 0] as const;
    const g = sweepRig({
      members: [{ name: '몸', body: [{ poly: box(-10, -10, 110, 10), z: [-6, 0] }] }, { name: '크랭크', body: [{ poly: strip([0, 0], P, 3), z: [0, 4] }] }, { name: '막대', body: [{ poly: strip(P, S, 3), z: [4, 8] }] }, { name: '봉', body: [{ poly: box(S[0] - 3, -3, S[0] + 30, 3), z: [0, 4] }] }, post('기둥', { at: [15, -4.5], r: 2, z: [0, 4] })],
      ties: [{ kind: 'pin', at: P, parts: ['크랭크', '막대'] }, { kind: 'pin', at: S, parts: ['막대', '봉'] }, { kind: 'pin', at: [0, 0], parts: ['크랭크', '몸'] }], still: ['몸'], driver: ['봉'], slide: [1, 0], lo: 0, hi: 50,
    });
    const b = Math.asin(5 / Math.hypot(15, 4.5)) - Math.atan2(4.5, 15);
    const hit = g.answer.up.find((h) => g.names[h.b] === '기둥/0')!;
    expect([g.sweep.path!.up.stop, Math.abs(hit.s - (x(b) - S[0])) < 1e-6, g.sweep.path!.up.end - hit.s < 0.02, g.sweep.path!.up.end > hit.s]).toEqual(['dead', true, true, true]);
  });

  it('처음부터 맞닿은 것은 파고드는 쪽만 걸림이고, 겹쳐 있던 짝은 따로 센다. 이음에 들지 않은 부품은 제자리에 있는 것이다', () => {
    // 크랭크의 둥근 끝에 꼭 맞닿은 비스듬한 벽: 좌표의 반올림만으로도 겹쳤다고 나온다. 전에는 겹쳐 있던 짝으로 쳐 두 쪽 모두 걸리지 않는다고 했다
    const u = [Math.cos(1.9), Math.sin(1.9)] as const;
    const tip = [B[0] + 6 * u[0], B[1] + 6 * u[1]] as const;
    const wall = (t: number): Prism => ({ poly: [[tip[0] + 9 * u[1], tip[1] - 9 * u[0]], [tip[0] + 9 * u[1] + t * u[0], tip[1] - 9 * u[0] + t * u[1]], [tip[0] - 9 * u[1] + t * u[0], tip[1] + 9 * u[0] + t * u[1]], [tip[0] - 9 * u[1], tip[1] + 9 * u[0]]], z: [0, 4] });
    const touch = sweepRig(parallel([post('벽', wall(5))], { 크랭크: [{ at: B, r: 6, z: [0, 4] }] }, [-20, 20]), { at: mulMM(rot(0, 23, [410, -333, 275]), rot(1, 71)) });
    expect([touch.lines('up').filter((x) => x.startsWith('크랭크/1')), touch.lines('down'), touch.answer.held]).toEqual([['크랭크/1 벽/0 0'], [], []]);
    // 막대에 박힌 볼트: 겹쳐 있던 짝으로 세고, 다 빠져나갔다가 다시 만나지 않으니 줄은 없다
    const bolt = sweepRig(parallel([post('볼트', { at: [60, 16], r: 2, z: [2, 9] })], {}, [0, 60]));
    expect([bolt.answer.held.map(([p, q]) => `${bolt.names[p]} ${bolt.names[q]}`), bolt.lines('up'), [...bolt.sweeping.loose].map((k) => bolt.names[k])]).toEqual([['막대/0 볼트/0'], [], ['볼트/0']]);
  });

  it('623차: 처음부터 겹쳐 있던 둥근 것끼리 스치며 빠져나가는 동안을 새로 걸렸다고 하지 않는다', () => {
    // 크랭크에 선 Ø5.58 원판이 누운 Ø3.88 봉에 1.83만큼 박혀 있다가 뒤로 돌며 얕아진다(2.90 → 3.67 떨어짐). 전에는 놓인 쪽에 따라 -8.71°에서 새로 걸린다고 했다
    const r = sweepRig({
      members: [{ name: '몸', body: [{ poly: box(-5, -5, 5, 5), z: [-60, -50] }] }, { name: '크랭크', body: [{ at: [5.2789660350284215, 8.760670769608792], r: 2.79, z: [2.9995, 5.9995] }] }, { name: '막대', body: [{ poly: strip([-9.76, 21.64], [60.26, 1.72], 3), z: [60, 63] }] }, { name: '봉', body: [{ poly: box(55, -3, 100, 7), z: [70, 73] }] }, { name: '받침', body: [{ lie: [[8.115860531620468, 0.012855423434327357], [-3.114114480915216, 15.275517746660777]], r: 1.94, z: [2.5595, 6.4395] }] }],
      ties: [{ kind: 'pin', at: [-9.76, 21.64], parts: ['크랭크', '막대'] }, { kind: 'pin', at: [60.26, 1.72], parts: ['막대', '봉'] }, { kind: 'slide', at: [60.26, 1.72], dir: [1, 0], parts: ['봉', '몸'] }], still: ['몸'], driver: ['크랭크'], turn: [0, 0], lo: -40, hi: 0,
    }, { at: mulMM(rot(0, 23, [300, -20, 75]), rot(1, 71)) });
    expect([r.answer.held.map(([a, b]) => [r.names[a], r.names[b]]), r.lines('down')]).toEqual([[['크랭크/0', '받침/0']], []]);
  });
});
