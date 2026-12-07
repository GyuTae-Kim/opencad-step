/**
 * 391차(NC 382·383차 꼴 — 파일 값을 소수 자리를 정해 반올림해 보임): 부품 정보 「배율」 줄은 배율이 1과 1e-9 넘게 다를 때만 보이는데, 값을 소수 6자리로
 * 반올림해(`f.num(scale, 6)`) 배율 1.0000001·0.9999997이 「1」(줄이 있는 까닭과 어긋남)로, 4e-7·1e-7이 「0」으로 보여 서로 다른 배율이 같은 글이었다.
 * 이제 유효 10자리(해석기의 PMI 값·속성 값 글 — src/pmi.ts·src/props.ts toPrecision(10)과 같은 자리)로 보인다 — 셈 잡음은 그대로 걸러진다(0.1 세제곱근 → 「0.1」)
 */
import { describe, expect, it } from 'vitest';
import { Fmt } from '../../src/app/display';
import type { ProductNode } from '../../src/app/doc';
import { partRows } from '../../src/app/partinfo';

const node = (s: number): ProductNode => ({ name: '부품', children: [], meshIds: [], matrix: [s, 0, 0, 0, 0, s, 0, 0, 0, 0, s, 0, 0, 0, 0, 1] }) as unknown as ProductNode;
const scaleRow = (s: number, locale = 'ko-KR'): string | undefined => partRows([node(s)], new Fmt('mm', undefined, locale)).find((r) => r.k === '배율')?.v;

describe('391차: 부품 정보 배율 줄은 파일 배율을 반올림해 「1」·「0」으로 보이지 않음', () => {
  it('1에 가까운 배율 — 줄이 보이면 글은 1이 아님', () => {
    expect(scaleRow(1.0000001)).toBe('1.0000001');
    expect(scaleRow(0.9999997)).toBe('0.9999997');
    expect(scaleRow(1 + 1.1e-9)).toBe('1.000000001');
    expect(scaleRow(1 - 1.1e-9)).toBe('0.9999999989');
    // 1과 1e-9 안으로 같으면 줄 없음(전과 같음)
    expect(scaleRow(1 + 1e-12)).toBeUndefined();
    expect(scaleRow(1)).toBeUndefined();
  });

  it('아주 작은 배율 — 「0」이 아니고 서로 다른 글', () => {
    expect(scaleRow(4e-7)).toBe('0.0000004');
    expect(scaleRow(1e-7)).toBe('0.0000001');
  });

  it('보통 배율은 전과 같은 글(셈 잡음은 걸러짐)', () => {
    expect(scaleRow(2)).toBe('2');
    expect(scaleRow(1.5)).toBe('1.5');
    expect(scaleRow(0.1)).toBe('0.1');
    expect(scaleRow(25.4)).toBe('25.4');
    expect(scaleRow(1000)).toBe('1,000');
  });

  it('화면 언어 꼴(독일어 소수점 쉼표)', () => {
    expect(scaleRow(1.0000001, 'de')).toBe('1,0000001');
    expect(scaleRow(2.5, 'de')).toBe('2,5');
  });
});
