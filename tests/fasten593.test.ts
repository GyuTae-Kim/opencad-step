/**
 * 593차: 체결 부품 찾기(src/app/fasten.ts)와 표의 셈(fastname.ts · fasttable.ts). 표에서 지은 조립(fastcheck.ts)의 규격 · 개수 · 조이는 두께 · 물린 길이를 손셈한 답과 견주고, 무작위가 늘 같게 지은 것은 손으로 지어 답을 글로 적는다
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_DISPLAY, Fmt } from '../src/app/display';
import { readBody } from '../src/app/fasten';
import { readName, sizeOf } from '../src/app/fastname';
import { boltCsv, buyCsv } from '../src/app/fastpaper';
import { boltFaults, buyRows, fastenAsk, jointRows } from '../src/app/fasttable';
import type { HoleShape } from '../src/app/holes';
import { cap, checkFast, hexagon, nut, pan, randomFast, ridged, screw, stem, tell } from './fastcheck';
import { Kit, plate, rod, round, through, tube } from './fitcheck';
import { extrude, pts, rect, rev, type Seg, slot } from './solids';

const hexB = (d: number, l: number, more = {}) => screw({ stem: stem(d, l, more), hex: { s: 13, k: 5.3 } });
const M8 = nut(13, 6.647, 6.8);
const tapped = (deep: number, t = 20) => plate([40, 40, t], [0, 0, pts([3.3235, t], [3.3235, t - deep], [0, t - deep - 1.5])]);
const f = new Fmt('mm', DEFAULT_DISPLAY, 'ko-KR');

/** 원기둥으로 그린 자루나 너트 구멍을 떼고 그 자리에 나선 곡면(식을 모르는 면)의 삼각형을 넣는다 */
function threaded(s: HoleShape, r: number, core: number, pitch: number, inside: boolean): HoleShape {
  const at = (t: number): number[] => Array.from({ length: 3 }, (_, k) => s.positions[(s.indices ? s.indices[t]! : t) * 3 + k]!);
  const P: number[] = [];
  const [start, kinds, params]: [number[], number[], number[]] = [[0], [], []];
  let [z0, z1] = [Infinity, -Infinity];
  for (let i = 0; i < s.kinds.length; i++) {
    const cyl = s.faceNames[s.kinds[i]!] === 'cylinder' && Math.abs(s.params[i * 8]! - r) < 1e-6;
    for (let t = s.triStart[i]! * 3; t < s.triStart[i + 1]! * 3; t++) {
      const p = at(t);
      if (cyl) [z0, z1] = [Math.min(z0, p[2]!), Math.max(z1, p[2]!)];
      else P.push(...p);
    }
    if (cyl) continue;
    start.push(P.length / 9);
    kinds.push(s.kinds[i]!);
    params.push(...s.params.slice(i * 8, i * 8 + 8));
  }
  const line = [[inside ? core + 0.61 * pitch : r, 0], [core, 0.45 * pitch], [core, 0.6 * pitch], [inside ? core + 0.61 * pitch : r, pitch]] as const;
  for (let k = 0; k + 1 < line.length; k++) {
    const on = (i: number, [q, dz]: readonly [number, number]): number[] => [q * Math.cos((Math.PI * i) / 12), q * Math.sin((Math.PI * i) / 12), Math.min(z1, Math.max(z0, z0 + pitch * (i / 24 - 1) + dz))];
    for (let i = 0; i < 24 * (Math.ceil((z1 - z0) / pitch) + 1); i++) {
      const [a, b, c, d] = [on(i, line[k]!), on(i + 1, line[k]!), on(i + 1, line[k + 1]!), on(i, line[k + 1]!)];
      P.push(...(inside ? [a, c, b, a, d, c] : [a, b, c, a, c, d]).flat());
    }
    start.push(P.length / 9);
    kinds.push(s.faceNames.indexOf('bspline'));
    params.push(0, 0, 0, 0, 0, 0, 0, 0);
  }
  return { ...s, positions: Float32Array.from(P), indices: undefined, like: undefined, triStart: Uint32Array.from(start), kinds: Uint8Array.from(kinds), params: Float64Array.from(params) } as HoleShape;
}

describe('593차 체결 부품 찾기', () => {
  it('볼트 · 너트 · 와셔 · 스터드 · 핀과 체결 부품이 아닌 것이 섞인 무작위 조립에서 규격 · 개수 · 조이는 두께 · 물린 길이가 손셈과 같고, 놓침과 헛것이 없다(반은 거울에 비춘 자리)', () => {
    const seen = new Set<string>();
    const bad = SEEDS.flatMap((seed, i) => {
      const job = randomFast(seed);
      for (const w of job.what) seen.add(w);
      return checkFast(job, i % 2 === 1).bad.map((x) => `씨 ${seed} ${x}`);
    });
    expect(bad).toEqual([]);
    expect(seen.size).toBe(46);
  });

  it('밀린 구멍 · 장공 · 같은 부품을 두 번 지나는 볼트 · 잠금 너트 · 와셔가 붙은 볼트 · 바닥을 지난 볼트 · 이름과 다른 규격 · 네모로 그린 너트와 와셔', () => {
    const one = (build: (k: Kit) => void): string => {
      const k = new Kit();
      build(k);
      const t = tell(k);
      return [t.buy.join(' ; ') || '-', ...t.bolts, ...t.doubts].join(' || ');
    };
    const ear = (w: Parameters<ReturnType<typeof rod>>[0]): number => extrude(w, [rect(-15, -15, 15, 15), rev([{ p: [4.5, 0], arc: [0, 0, true] }, { p: [-4.5, 0], arc: [0, 0, true] }] as Seg[])], 0, 10);
    expect([
      one((k) => k.add('판A', plate([40, 40, 10], [0.4, 0, through(4.5, 10)])).add('판B', (w) => extrude(w, [rect(-30, -20, 30, 20), rev(slot(20, 4.5))], 0, 10), [6, 0, 10]).add('너트', M8, [0, 0, -6.8]).add('볼트', hexB(8, 30), [0, 0, -10])),
      one((k) => {
        const e = k.part('귀', ear);
        k.put(e, [0, 0, 0]).put(e, [0, 0, 30]).add('막대', plate([30, 30, 20], [0, 0, through(4.2, 20)]), [0, 0, 10]).add('너트', M8, [0, 0, -6.8]).add('볼트', hexB(8, 50), [0, 0, -10]);
      }),
      one((k) => k.add('판', plate([40, 40, 10], [0, 0, through(3.3235, 10)])).add('너트', nut(13, 6.647, 4), [0, 0, 10]).add('볼트', hexB(8, 30), [0, 0, -4])),
      one((k) => {
        const bolt = hexB(8, 20)(k.w);
        k.w.o = [0, 0, 18.2];
        const ring = tube(4.05, 7.4, 1.8)(k.w);
        k.w.o = [0, 0, 0];
        k.put({ name: '볼트', p: k.w.product('SEMS M8x20', [bolt, ring], k.ctx) }, [0, 0, 0]).add('몸', tapped(17), [0, 0, -1.8]);
        k.names.splice(1, 0, '와셔');
      }),
      one((k) => k.add('판', plate([40, 40, 10], [0, 0, through(4.5, 10)])).add('ISO 4032 M10', nut(16, 8.376, 8.4), [0, 0, -8.4]).add('ISO 4017 - M8x30', hexB(8, 25), [0, 0, -15]).add('볼트 M8 브래킷', plate([40, 40, 10]), [100, 0, 0]).add('볼트 M8', plate([40, 40, 10]), [200, 0, 0])),
      one((k) => k.add('축', screw({ stem: stem(12, 60), drive: { s: 8, deep: 4, t: 2 } })).add('육각판', (w) => extrude(w, [hexagon(60), rev([{ p: [10, 0], arc: [0, 0, true] }, { p: [-10, 0], arc: [0, 0, true] }] as Seg[])], 0, 5), [100, 0, 0])),
      one((k) => k.add('판', plate([40, 40, 10], [0, 0, through(4.5, 10)])).add('너트', M8, [0, 0, -6.8]).add('머리봉', screw({ stem: ridged(8, 20, 1.25), head: pan(20, 7, 5, 3) }), [0, 0, -10])),
      one((k) => k.add('판', plate([40, 40, 10], [0, 0, through(4.5, 10)])).add('nut', plate([15, 20, 5], [0, 0, through(4, 5)]), [0, 0, -7]).add('네모 와셔', plate([20, 20, 2], [0, 0, through(4.5, 2)]), [0, 0, -2]).add('Washer plate', plate([20, 20, 2], [0, 0, through(4.5, 2)]), [0, 0, 10]).add('bolt', screw({ stem: stem(8, 20), head: cap(20, 7, 3) }), [0, 0, -8])),
    ]).toEqual([
      'bolt/hex M8×30 ×1 ; nut M8(골)×6.8 ×1 || 볼트: 판B+판A | 와셔 0/0 | 너트(nut 6.8) | 조임 20 물림 6.8 나옴 3.2',
      'bolt/hex M8×50 ×1 ; nut M8(골)×6.8 ×1 || 볼트: 귀+막대+귀 | 와셔 0/0 | 너트(nut 6.8) | 조임 40 물림 6.8 나옴 3.2',
      'bolt/hex M8×30 ×1 ; nut M8(골)×4 ×1 || 볼트: - | 와셔 0/0 | 너트(nut 4)+판(tap 10) | 조임 12 물림 14 나옴 4',
      'bolt/hex M8×20 ×1 || 볼트: - | 와셔 1/0 | 몸(tap 17) | 조임 1.8 물림 17 남음 -1.2 !floor 1.2',
      'bolt/hex M8×25 !long 30 ×1 ; nut M10(골)×8.4 ×1 || ISO 4017 - M8x30: 판 | 와셔 0/0 | ISO 4032 M10(nut 8.4) | 조임 10 물림 8.4 나옴 6.6 !nut M10 || 볼트 M8 name',
      '- || 육각판 hex || 축 slot',
      'bolt/pan(홈 없음) M8×20 ×1 ; nut M8(골)×6.8 ×1 || 머리봉: 판 | 와셔 0/0 | 너트(nut 6.8) | 조임 10 물림 6.8 나옴 3.2',
      // 「Washer plate」는 와셔가 아니라 조인 부품이다
      'bolt/cheese(홈 없음) M8×20 ×1 ; nut(이름) M8×5 ×1 ; washer(이름) M8×2 ×1 || bolt: Washer plate+판 | 와셔 0/1 | nut(nut 5) | 조임 14 물림 5 나옴 1 !side 0',
    ]);
  });

  it('617차: 턱이 진 축에 끼운 베어링과 멈춤 너트는 스터드의 나사 구멍이 아니고, 가는 데가 나사의 골지름과 같은 구멍이면 모른다고 한다. 진짜 스터드는 그대로다', () => {
    const one = (build: (k: Kit) => void): string => {
      const k = new Kit();
      build(k);
      const t = tell(k);
      return [t.buy.join(' ; ') || '-', ...t.bolts, ...t.doubts].join(' || ');
    };
    const bar = (...p: [number, number][]) => round([0, 0], ...p, [0, p[p.length - 1]![1]]);
    const hole = (r: number, t: number, deep: number) => plate([40, 40, t], [0, 0, pts([r, t], [r, t - deep], [0, t - deep])]);
    const both = (r: number, l: number, j: number) => bar([r, 0], [r, j], [5, j], [5, l - j], [r, l - j], [r, l]);
    expect([
      one((k) => k.add('축', bar([8.5, 0], [8.5, 14], [10, 14], [10, 80])).add('베어링', tube(8.5, 20, 12), [0, 0, 1])),
      one((k) => k.add('축', bar([8, 0], [8, 16], [8.5, 16], [8.5, 30], [10, 30], [10, 90])).add('너트', nut(24, 13.835, 14.8), [0, 0, 1]).add('베어링', tube(8.5, 20, 12), [0, 0, 17])),
      one((k) => k.add('축', bar([8.647, 0], [8.647, 14], [10, 14], [10, 80])).add('집', plate([40, 40, 12], [0, 0, through(8.647, 12)]))),
      one((k) => k.add('봉', rod(5, 40)).add('집', hole(4.188, 20, 15), [0, 0, -8])),
      one((k) => k.add('봉', both(4.3, 50, 15)).add('집', hole(4.188, 20, 16), [0, 0, -5])),
      one((k) => k.add('Stud M20', bar([8.647, 0], [8.647, 14], [10, 14], [10, 80])).add('집', plate([40, 40, 12], [0, 0, through(8.647, 12)]))),
      one((k) => k.add('봉', both(4.188, 50, 15)).add('집', hole(4.188, 20, 16), [0, 0, -5]).add('판', plate([40, 40, 14], [0, 0, through(5.5, 14)]), [0, 0, 21]).add('너트', nut(16, 8.376, 8.4), [0, 0, 36])),
    ].map((x) => x.replace(/ \| 와셔.*?\| /g, ' | ').replace(/ \| 조임.*?(?= \|\| |$)/g, ''))).toEqual([
      '-',
      'stud M16×90 어깨 20 ×1 ; nut M16(골)×14.8 ×1 || 축: 베어링 | 너트(nut 14.8)',
      '- || 축 step',
      'stud M10×40 ×1 || 봉: - | 집(tap 12)',
      'stud M10×50 ×1 || 봉: - | 집(tap 15)',
      'stud M20×80 ×1 || Stud M20: - | 집(tap 12)',
      'stud M10×50 ×1 ; nut M10(골)×8.4 ×1 || 봉: 판 | 집(tap 15)+너트(nut 8.4)',
    ]);
  });

  it('나사산을 나선 곡면으로 그린 볼트와 너트도 봉우리의 지름과 길이로 읽는다', () => {
    const k = new Kit();
    k.add('볼트', hexB(8, 30)).add('너트', M8, [50, 0, 0]).add('홈볼트', screw({ stem: stem(8, 30), head: cap(30, 6.5, 8), drive: { s: 6, deep: 4 } }), [100, 0, 0]);
    const { shapes } = fastenAsk(k.load(), () => true).ask;
    const say = (s: HoleShape): string => {
      const b = readBody(s);
      return b ? `${b.make} ${b.head ?? '-'} Ø${b.d.toFixed(3)} ${b.thread ? '나사산' : '-'} ${(b.hi - b.lo).toFixed(3)} ${b.wide.toFixed(3)}` : 'null';
    };
    expect([say(threaded(shapes[0]!, 4, 3.2335, 1.25, false)), say(threaded(shapes[1]!, 3.3235, 3.3235, 1.25, true)), say(threaded(shapes[2]!, 4, 3.2335, 1.25, false))]).toEqual(['bolt hex Ø8.000 나사산 30.000 13.000', 'nut - Ø6.647 나사산 6.800 13.000', 'bolt socket Ø8.000 나사산 30.000 13.000']);
  });

  it('이름에서 종류 · 호칭 · 길이를 읽되 피치 · 강도 등급 · 나사부 길이를 길이로 보지 않고, 낱말 속의 글자를 종류로 보지 않는다', () => {
    const say = (s: string): string => {
      const { kind, label, long } = readName(s);
      return `${kind ?? '-'} ${label ?? '-'} ${long === undefined ? '-' : Number(long.toFixed(3))}`;
    };
    expect(['Hex Bolt M8x25', 'ISO 4762 M8 x 25 --- 25N', 'ISO 4014 - M8 x 40 x 22-N', 'M8x1x30 bolt', 'M8*1.25*25 육각볼트', 'BOLT M8-8.8', '六角ボルト M10×45', 'Sechskantschraube DIN 933 M8 x 20', '内六角螺钉 M6*16', 'Washer for M8 bolt', '볼트용 평와셔 M8', 'Hex_Nut_M12', '스핀들', 'Spindle M8 holder', 'Parallel Pin 8 m6 x 30', '1/4-20 x 1 1/2 screw', '#10-32 x 3/4 SHCS', '리벳 4x12', 'SM8 block', 'ＢＯＬＴ　Ｍ８ｘ２５'].map(say)).toEqual([
      'bolt M8 25', 'bolt M8 25', 'bolt M8 40', 'bolt M8 30', 'bolt M8 25', 'bolt M8 -', 'bolt M10 45', 'bolt M8 20', 'bolt M6 16', 'bolt M8 -', 'washer M8 -', 'nut M12 -', '- - -', '- M8 -', 'pin Ø8 30', 'bolt 1/4″ 38.1', 'bolt #10 19.05', 'rivet - -', '- - -', 'bolt M8 25',
    ]);
    const size = (d: number, more?: Parameters<typeof sizeOf>[1]): string => {
      const s = sizeOf(d, more);
      return s ? `${s.label}${s.minor ? '(골)' : ''}` : '-';
    };
    // 호칭 · 골지름(암나사 · 수나사) · 드릴 지름 · 인치 · 어느 것도 아님. 4.976은 1/4″ 너트의 골지름이라 맞변이 11.11이면 M5도 M6도 아니다
    expect([size(8), size(6.647), size(6.466), size(4.917), size(5), size(8.5, { hole: true, hex: 16 }), size(8.5, { hole: true, hex: 17 }), size(2.5, { hole: true, hex: 5.5 }), size(6.35), size(7.9375), size(12.7), size(4.976, { hole: true, hex: 11.11 }), size(7.3), size(6.647, { want: 8 })]).toEqual(['M8', 'M8(골)', 'M8(골)', 'M6(골)', 'M5', 'M10(골)', 'M10(골)', 'M3(골)', '1/4″', '5/16″', '1/2″', '-', '-', 'M8(골)']);
  });

  it('같은 볼트는 한 줄에 모으고 다르게 조인 것은 다른 줄이며, 넣은 한계를 벗어난 것만 가리고, 두 CSV의 수가 화면의 단위를 따른다', () => {
    const k = new Kit();
    const plates = [0, 40, 80].map((x) => [x, 0, through(4.5, 10)] as [number, number, Seg[]]);
    const bolt = k.part('볼트', hexB(8, 25));
    const n = k.part('너트', M8);
    k.add('판', plate([140, 40, 10], ...plates.map(([x, y, p]) => [x - 40, y, p] as [number, number, Seg[]])), [40, 0, 0]);
    for (const [x, up] of [[0, 0], [40, 0], [80, 3]] as const) k.put(bolt, [x, 0, up - 15]).put(n, [x, 0, -6.8]);
    k.add('몸', tapped(18), [200, 0, 0]).add('짧은 볼트', hexB(8, 25), [200, 0, 14]).add('덮개', plate([40, 40, 19], [0, 0, through(4.5, 19)]), [200, 0, 20]);
    const t = tell(k);
    const rows = jointRows(t.joints, t.sideOf);
    expect([buyRows(t.items).map((x) => [x.first.kind, x.items.length, x.nos.length]), rows.map((x) => [x.list.length, x.first.flags.map((q) => q.what).join()])]).toEqual([[['bolt', 4, 2], ['nut', 3, 1]], [[2, ''], [1, 'gap'], [1, 'short']]]);
    const over = (held: number | null, least: number | null, most: number | null): string[] => rows.map((x) => boltFaults(x.first, { held, least, most }).join());
    // 물린 길이 6은 지름의 0.75배, 나온 길이는 8.2와 5.2
    expect([over(null, null, null), over(0.75, 8.2, 8.2), over(0.76, 8.3, 8.1), over(null, 6, 8)]).toEqual([['', '', ''], ['', 'least', ''], ['least,most', 'least', 'held'], ['most', 'least', '']]);
    const inch = new Fmt('mm', { ...DEFAULT_DISPLAY, unit: 'in' }, 'ko-KR');
    const buy = buyCsv({ buy: buyRows(t.items), doubts: [] }, inch);
    const bolts = boltCsv({ bolts: rows, ids: k.names, sideOf: t.sideOf }, { held: 0.76, least: null, most: null }, f, (id) => id);
    expect([buy[1]!.slice(0, 4), buy[1]![6], bolts.length, bolts[4]!.slice(3, 11), bolts[4]!.at(-1)]).toEqual([['육각 볼트', 'M8', 4, '2; 5'], 0.98425, 5, ['M8', 25, '6', 19, '나사 구멍', '4', 6, ''], '물린 길이 6 mm < 지름 8 mm; 물린 길이가 최소보다 짧음']);
  });
});

/** 꼴 · 규격의 그리는 법 · 이름의 갈래 마흔여섯을 모두 지나는 가벼운 씨 */
const SEEDS = [871, 435, 259, 891, 1054, 1299, 893, 459, 120, 942];
