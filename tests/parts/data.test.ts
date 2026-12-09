/**
 * 규격 부품 치수 자료(site/parts/*.json)의 꼴: 크기가 빠짐없고(볼트·너트·와셔 M3~M24 열, 베어링 60·62·63 계열 00~12, 키 2×2~28×16),
 * 호칭이 커지면 치수가 커지며(단조), 기하 관계가 맞는지(육각 맞모서리 e ≈ 2s/√3보다 조금 작음 — 모따기, 구멍이 머리 안, 피치가 파일마다 같음 등) 본다.
 * 값의 출처·대조 결과는 파일마다 sources·notes에 있다(자료를 고칠 때 함께 고친다). 부품 목록(src/parts/catalog.ts)의 길이 고르기도 본다.
 */
import { describe, expect, it } from 'vitest';
import { partsData } from '../../site/parts.mjs';
import { defaultChoice, designation, fileStem, KINDS, lengthsOf, rowOf, sizesOf, validChoice } from '../../src/parts/catalog';

const { iso4762, iso4017, iso4032, iso7089, bearings, keys } = partsData;
/** 고를 수 있는 부품·크기·길이 조합 수(길이 없는 부품은 크기마다 하나) */
const COMBOS = 530;
const METRIC = ['M3', 'M4', 'M5', 'M6', 'M8', 'M10', 'M12', 'M16', 'M20', 'M24'];
/** ISO 261·724 보통 나사 피치 */
const PITCH: Record<string, number> = { M3: 0.5, M4: 0.7, M5: 0.8, M6: 1, M8: 1.25, M10: 1.5, M12: 1.75, M16: 2, M20: 2.5, M24: 3 };

/** 줄마다 뽑은 값이 커지는가(같으면 eq로 허용) */
function rising(rows: readonly Record<string, unknown>[], key: string, eq = false): string[] {
  const bad: string[] = [];
  for (let i = 1; i < rows.length; i++) {
    const a = rows[i - 1]![key] as number;
    const b = rows[i]![key] as number;
    if (!(b > a || (eq && b === a))) bad.push(`${rows[i]!.size}.${key} ${a} → ${b}`);
  }
  return bad;
}

describe('규격 부품 치수 자료', () => {
  it('파일마다 규격·대조 날짜·출처(두 곳 이상)·메모가 있고 단위는 mm', () => {
    for (const d of [iso4762, iso4017, iso4032, iso7089, bearings, keys]) {
      expect(d.units, d.id).toBe('mm');
      expect(d.checked, d.id).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(d.standard, d.id).toMatch(/\S/);
      expect(d.sources.length, d.id).toBeGreaterThanOrEqual(2);
      for (const s of d.sources) expect(s, d.id).toMatch(/https:\/\//);
      expect(d.notes.length, d.id).toBeGreaterThan(0);
    }
  });

  it('볼트·너트·와셔는 M3~M24 열 크기, 지름·피치는 호칭과 ISO 보통 나사 피치 그대로', () => {
    for (const d of [iso4762, iso4017, iso4032]) {
      expect(d.rows.map((r) => r.size), d.id).toEqual(METRIC);
      for (const r of d.rows) {
        expect(r.d, `${d.id} ${r.size}`).toBe(Number(r.size.slice(1)));
        expect(r.P, `${d.id} ${r.size}`).toBe(PITCH[r.size]);
      }
    }
    expect(iso7089.rows.map((r) => `M${r.size}`)).toEqual(METRIC);
  });

  it('호칭이 커지면 치수도 커진다(육각 구멍붙이 볼트 dk·k·s·t·b, 육각 볼트 s·k·e, 너트 s·m·e, 와셔 d1·d2, 길이 범위 끝)', () => {
    const bad = [
      ...['dk', 'k', 's', 't', 'b', 'lMax', 'fullThreadMax'].flatMap((k) => rising(iso4762.rows, k, k === 'lMax' || k === 'fullThreadMax')),
      ...['s', 'k', 'e', 'lMin'].flatMap((k) => rising(iso4017.rows, k)),
      ...rising(iso4017.rows, 'lMax', true),
      ...['s', 'm', 'e'].flatMap((k) => rising(iso4032.rows, k)),
      ...['d1', 'd2'].flatMap((k) => rising(iso7089.rows, k)),
      ...rising(iso7089.rows, 'h', true),
    ];
    expect(bad).toEqual([]);
  });

  it('기하 관계: 육각 e(최소)는 2s/√3의 93~99%(모따기), 볼트와 너트 맞변이 같고, 구멍·나사 길이·와셔가 맞물린다', () => {
    const bad: string[] = [];
    for (const r of [...iso4017.rows, ...iso4032.rows]) {
      const ratio = r.e / ((2 * r.s) / Math.sqrt(3));
      if (ratio < 0.93 || ratio >= 1) bad.push(`e/e기하 ${r.size} ${ratio.toFixed(3)}`);
    }
    for (const r of iso4032.rows) if (rowOf('iso4017', r.size).s !== r.s) bad.push(`맞변 ${r.size}`);
    for (const r of iso4762.rows) {
      // 육각 구멍의 맞모서리가 머리 안, 구멍 깊이가 머리 높이 안, 머리가 나사보다 굵다
      if ((2 * r.s) / Math.sqrt(3) >= r.dk || r.t >= r.k || r.dk <= r.d) bad.push(`4762 머리 ${r.size}`);
      // 부분 나사로 넘어가는 길이가 나사 길이 b보다 길다(그 위 길이에서 l − b > 0)
      if (r.fullThreadMax < r.b || r.lMin > r.fullThreadMax) bad.push(`4762 나사 ${r.size}`);
    }
    for (const r of iso7089.rows) if (!(r.d1 > Number(r.size) && r.d2 > r.d1 && r.h > 0)) bad.push(`와셔 ${r.size}`);
    expect(bad).toEqual([]);
  });

  it('베어링: 60·62·63 계열 00~12(39개), 호칭 04 이상은 안지름 = 5배, 같은 안지름에서 계열이 클수록 D·B가 크고, 모따기가 단면 안', () => {
    const codes = (s: string) => Array.from({ length: 13 }, (_, i) => `${s}${String(i).padStart(2, '0')}`);
    expect(bearings.rows.map((r) => r.size)).toEqual([...codes('60'), ...codes('62'), ...codes('63')]);
    const bore: Record<string, number> = { '00': 10, '01': 12, '02': 15, '03': 17 };
    const bad: string[] = [];
    for (const r of bearings.rows) {
      const code = r.size.slice(2);
      if (r.d !== (bore[code] ?? Number(code) * 5)) bad.push(`안지름 ${r.size}`);
      if (r.series !== r.size.slice(0, 2)) bad.push(`계열 ${r.size}`);
      if (!(2 * r.r < r.B && 2 * r.r < (r.D - r.d) / 2)) bad.push(`모따기 ${r.size}`);
    }
    for (const s of ['60', '62', '63']) {
      const rows = bearings.rows.filter((r) => r.series === s);
      bad.push(...rising(rows, 'D'), ...rising(rows, 'B', true), ...rising(rows, 'r', true));
    }
    for (let i = 0; i <= 12; i++) {
      const [a, b, c] = ['60', '62', '63'].map((s) => rowOf('bearing', `${s}${String(i).padStart(2, '0')}`));
      if (!(a!.D < b!.D && b!.D < c!.D && a!.B < b!.B && b!.B < c!.B)) bad.push(`계열 차례 ${i}`);
    }
    expect(bad).toEqual([]);
  });

  it('평행 키: 2×2~28×16 열다섯, 축 지름 범위가 이어지고(앞 줄 이하 = 다음 줄 초과), b·h·t1·t2가 커지며 키 홈 깊이 합이 키 높이보다 크다', () => {
    expect(keys.rows.map((r) => r.size)).toEqual(['2x2', '3x3', '4x4', '5x5', '6x6', '8x7', '10x8', '12x8', '14x9', '16x10', '18x11', '20x12', '22x14', '25x14', '28x16']);
    const bad: string[] = [];
    for (let i = 0; i < keys.rows.length; i++) {
      const r = keys.rows[i]!;
      if (r.size !== `${r.b}x${r.h}`) bad.push(`이름 ${r.size}`);
      if (i && keys.rows[i - 1]!.upTo !== r.over) bad.push(`축 지름 ${r.size}`);
      if (!(r.t1 + r.t2 > r.h && r.t1 < r.h && r.lMin > r.b)) bad.push(`키 홈 ${r.size}`);
    }
    bad.push(...rising(keys.rows, 'b'), ...rising(keys.rows, 'h', true), ...rising(keys.rows, 't1', true), ...rising(keys.rows, 't2', true), ...rising(keys.rows, 'lMin', true), ...rising(keys.rows, 'lMax'));
    expect(bad).toEqual([]);
  });

  it('길이 고르기: 표준 길이 계열은 오름차순, 크기마다 범위 끝이 계열에 있고 고를 길이가 범위 안 계열값 그대로 빠짐없다', () => {
    const bad: string[] = [];
    for (const d of [iso4762, iso4017, keys]) {
      if (JSON.stringify([...d.lengths].sort((a, b) => a - b)) !== JSON.stringify(d.lengths)) bad.push(`${d.id} 계열 차례`);
      const kind = d.id === 'keys' ? 'key' : (d.id as 'iso4762' | 'iso4017');
      for (const r of d.rows) {
        if (!d.lengths.includes(r.lMin) || !d.lengths.includes(r.lMax)) bad.push(`${d.id} ${r.size} 범위 끝`);
        const want = d.lengths.filter((l) => l >= r.lMin && l <= r.lMax);
        if (JSON.stringify(lengthsOf(kind, r.size)) !== JSON.stringify(want)) bad.push(`${d.id} ${r.size} 길이`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('부품 목록: 모든 크기·길이 조합이 고를 수 있고 기본 고르기(ISO 4762 M10×30·6205·8×7)는 자료에 있다, 호칭·파일 이름 꼴', () => {
    let n = 0;
    for (const kind of KINDS)
      for (const size of sizesOf(kind)) {
        const ls = lengthsOf(kind, size);
        for (const length of ls.length ? ls : [undefined]) {
          const c = length === undefined ? { kind, size } : { kind, size, length };
          expect(validChoice(c), JSON.stringify(c)).toBe(true);
          n++;
        }
      }
    expect(n).toBe(COMBOS);
    expect(sizesOf('iso4762').length + sizesOf('iso4017').length + sizesOf('iso4032').length + sizesOf('iso7089').length + sizesOf('bearing').length + sizesOf('key').length).toBe(94);
    expect(defaultChoice('iso4762')).toEqual({ kind: 'iso4762', size: 'M10', length: 30 });
    expect(defaultChoice('bearing')).toEqual({ kind: 'bearing', size: '6205' });
    expect(defaultChoice('key')).toEqual({ kind: 'key', size: '8x7', length: 56 });
    // 다른 갈래로 바꿀 때 같은 호칭·길이를 잇는다(있으면)
    expect(defaultChoice('iso4017', 'M12', 40)).toEqual({ kind: 'iso4017', size: 'M12', length: 40 });
    expect(defaultChoice('iso4017', 'M3', 5)).toEqual({ kind: 'iso4017', size: 'M3', length: 8 });
    expect(validChoice({ kind: 'iso4762', size: 'M10', length: 7 })).toBe(false);
    expect(validChoice({ kind: 'iso4032', size: 'M10', length: 30 })).toBe(false);
    expect([designation({ kind: 'iso7089', size: '10' }), designation({ kind: 'key', size: '8x7', length: 40 }), designation({ kind: 'bearing', size: '6205' })]).toEqual(['ISO 7089 10', 'DIN 6885 A 8×7×40', '6205']);
    expect([fileStem({ kind: 'iso4017', size: 'M24', length: 150 }), fileStem({ kind: 'iso4032', size: 'M3' }), fileStem({ kind: 'iso7089', size: '24' })]).toEqual(['iso4017-m24x150', 'iso4032-m3', 'iso7089-24']);
  });
});
