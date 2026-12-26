/**
 * 604차: 세 부품이 모인 금(src/app/weld.ts corners · weldtable.ts weldTwice), 용접 표의 앞 판(src/app/weldwas.ts), 굽힌 관의 안쪽(src/app/holes.ts bend). 답은 지은 치수에서 손으로 셈한다(실제 CAD 파일 아님)
 */
import { describe, expect, it } from 'vitest';
import { kindRows } from '../src/app/bom';
import { DEFAULT_DISPLAY, Fmt } from '../src/app/display';
import { readShape } from '../src/app/fits';
import { fitAsk, type FitSide } from '../src/app/fittable';
import { readHoles } from '../src/app/pitch';
import { findWelds } from '../src/app/weld';
import { weldAsk, weldRows, weldSums, type WeldWhere } from '../src/app/weldtable';
import { wasBits } from '../src/app/weldview';
import { weldCompare } from '../src/app/weldwas';
import { Kit, plate } from './fitcheck';
import { opened } from './quotecheck';
import { extrude, pts, revolve, type Seg } from './solids';
import { StepText } from './stepText';
import { tube } from './tubetext';
import { weldsOf } from './weldcheck';

const P = (x: number, y: number, z: number) => plate([x, y, z]);
const ex = (loop: Seg[], h: number) => (w: Parameters<ReturnType<typeof P>>[0]): number => extrude(w, [loop], 0, h);
const none = { leg: null, bead: null, pitch: null };

describe('604차 용접 표와 굽힌 관', () => {
  it('세 부품이 모인 금: 살이 둘러싼 데는 빼고, 한 줄의 용접은 합에서 한 번만 센다', () => {
    const base = (): Kit => new Kit().add('판', P(400, 300, 10)).add('선판', P(200, 8, 100), [0, 0, 10]);
    const T = 8 * Math.tan(Math.PI / 6);
    const cases: [string, Kit, string[], number[]][] = [
      ['살대가 구석을 막음', base().add('살대', P(6, 60, 60), [0, 34, 10]), ['선판→판 모서리 90° 200/194 바퀴 410 덮임 6 두께 8/10', '살대→판 모서리 90° 60/60 바퀴 126 덮임 6 두께 6/10', '살대→선판 모서리 90° 60/60 바퀴 126 덮임 6 두께 6/8'], [634, 662, 0]],
      ['귀를 따낸 살대', base().add('살대', ex(pts([0, 10], [10, 0], [60, 0], [60, 60], [0, 60]), 6), [-3, 4, 10], [1, 0, 0], [0, 1, 0]), ['선판→판 모서리 90° 200/200 바퀴 416 두께 8/10', '살대→판 모서리 90° 50/50 바퀴 112 두께 6/10', '살대→선판 모서리 90° 50/50 바퀴 112 두께 6/8'], [600, 640, 0]],
      ['뾰족한 홈과 받침', new Kit().add('왼판', ex(pts([-100, 0], [0, 0], [-T, 8], [-100, 8]), 120)).add('오른판', ex(pts([0, 0], [100, 0], [100, 8], [T, 8]), 120)).add('받침', ex(pts([-15, -6], [15, -6], [15, 0], [-15, 0]), 120)), ['왼판→오른판 맞대기 120 바퀴 120 덮임 120 두께 8/8', '왼판→받침 겹치기 270 바퀴 270 두께 4.9/6', '오른판→받침 겹치기 270 바퀴 270 두께 4.9/6'], [420, 420, 240]],
    ];
    const sums = (k: Kit, r: ReturnType<typeof weldsOf>): number[] => {
      const of = (where: WeldWhere) => {
        const rows = weldRows(r, k.names.map((_, i) => String(i)), new Map(), String, 1, { where, ...none });
        return weldSums(rows);
      };
      return [of('all').weld, of('round').weld, of('all').twice].map((v) => Number(v.toFixed(2)));
    };
    const got = cases.map(([name, k]) => {
      const r = weldsOf(k);
      return [name, r.said, sums(k, r)];
    });
    expect(got).toEqual(cases.map(([name, , said, want]) => [name, said, want]));
  });

  it('끝이 뾰족한 홈을 받침 없이 맞댄 것은 앞뒤 두 쪽의 맞대기이고, 귀끼리 만난 상자는 스치는 짝이다(605차)', () => {
    const V = (a: number, t = 8): number => t * Math.tan((a * Math.PI) / 180);
    const left = pts([-100, 0], [0, 0], [-V(30), 8], [-100, 8]);
    const cases: [string, Kit, string[], number][] = [
      ['V', new Kit().add('가', ex(left, 120)).add('나', ex(pts([0, 0], [100, 0], [100, 8], [V(20), 8]), 80), [0, 0, 20]), ['가→나 맞대기 80/80 바퀴 160 두께 8/8'], 0],
      ['양쪽에 판 홈, 얇은 틈', new Kit().add('가', ex(pts([-100, 0], [-V(30, 3), 0], [0, 3], [-V(40, 5), 8], [-100, 8]), 120)).add('나', ex(pts([V(30, 3), 0], [100, 0], [100, 8], [V(40, 5), 8], [0, 3]), 120), [0.06, 0, 0]), ['가→나 맞대기 120/120 바퀴 240 두께 8/8'], 0],
      ['50° 개선을 한 두 관', new Kit().add('가', (w) => revolve(w, pts([25, -80], [30, -80], [30, -V(50, 5)], [25, 0]))).add('나', (w) => revolve(w, pts([25, 0], [30, V(50, 5)], [30, 90], [25, 90]))), ['가→나 맞대기 157.08 바퀴 157.08 안쪽 157.08 두께 5/5'], 0],
      ['귀끼리 만난 상자', new Kit().add('가', P(50, 50, 50)).add('나', P(50, 50, 50), [50, 50, 0]), [], 1],
      ['엇갈려 놓은 판', new Kit().add('가', ex(pts([-60, -8], [0, -8], [0, 0], [-60, 0]), 90)).add('나', ex(pts([0, 0], [60, 0], [60, 9], [0, 9]), 90)), [], 1],
    ];
    expect(cases.map(([name, k]) => { const r = weldsOf(k); return [name, r.said, r.graze]; })).toEqual(cases.map(([name, , said, graze]) => [name, said, graze]));
  });

  it('앞 판과 견줘 자리마다 달라진 것만 말하고, 조립을 옮겨 놓아도 같은 이음은 같다', () => {
    const f = new Fmt('mm', DEFAULT_DISPLAY, 'ko-KR');
    /** 살대마다 [이름, x, 길이, 두께] */
    const make = (ribs: [string, number, number, number][], by: number) => {
      const k = new Kit();
      for (const [name, x, l, t] of ribs) k.add(name, P(t, l, 50), [x + by, 0, 10 + by]);
      k.add('판', P(600, 300, 10), [by, 0, by]).load();
      const d = opened(k.w.bytes()) as never as Parameters<typeof weldCompare>[1];
      const { ask, ids } = weldAsk(d, () => true, 0.1);
      const r = findWelds(ask.shapes, ask.seats, ask, null);
      const rows = kindRows(d);
      const side = new Map(rows.flatMap((x) => x.places.flatMap((p) => p.ids.map((id): [string, FitSide] => [id, { no: x.no, name: x.name, body: 0 }]))));
      return { d, r, ids, no: (name: string) => rows.find((x) => x.name === name)?.no, rows: weldRows(r, ids, side, String, 1, { where: 'one', ...none }) };
    };
    const [now, old] = [make([['가', -200, 100, 6], ['나', -100, 120, 6], ['다', 0, 80, 8], ['마', 200, 60, 6]], 0), make([['가', -200, 100, 6], ['나', -100, 100, 6], ['다', 0, 80, 6], ['라', 100, 90, 6]], 70)];
    const kinds = new Map(['가', '나', '다', '판'].map((n) => [now.no(n)!, { was: { no: old.no(n)! } }]));
    const was = weldCompare(now, now.d, { name: 'old.stp', doc: old.d, kinds } as never, old.r, old.ids);
    const say = now.rows.map((x) => [x.a.name, wasBits(x, { was }, f)!.map((b) => b.map((q) => (typeof q === 'string' ? q : q.ko)).join('')).join(' · ')]);
    expect(say).toEqual([['가', ''], ['나', '길이 100 / 100 → 120 / 120'], ['다', '한 바퀴의 길이 172 → 176 · 두께 6 / 10 → 8 / 10'], ['마', '새 이음']]);
    expect(was.gone.map(({ row, n }) => [row.a.name, n])).toEqual([['라', 1]]);
  });

  it('굽힌 관의 안쪽은 막힌 구멍이 아니라 굽은 통로 하나이고, 그 두 끝은 끼움 찾기가 그대로 본다', () => {
    const read = (bends: { angle: number; r: number }[]): unknown[] => {
      const w = new StepText();
      w.product('p', [tube(w, { d: 20, wall: 2, straights: bends.length ? [80, 50, 120].slice(0, bends.length + 1) : [80], bends })], w.context('mm'));
      const s = fitAsk(opened(w.bytes()), () => true).ask.shapes[0]!;
      const h = readHoles(s);
      return [h.holes.map((x) => [x.through, Number(x.d.toFixed(3))]), h.skips.map((x) => x.why), h.bent?.length ?? 0, readShape(s).mouths.length];
    };
    expect([read([{ angle: 90, r: 40 }, { angle: 60, r: 40 }]), read([])]).toEqual([[[], ['bend'], 2, 2], [[[true, 16]], [], 0, 2]]);
  });
});
