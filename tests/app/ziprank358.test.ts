/**
 * 358차(SKP 360 꼴에서 뻗은 것 — 목록 크기 칸을 믿는 자리): ZIP 안 STEP이 여럿이면 「가장 큰」 것을 여는데, 전에는 목록(중앙 디렉터리)의 풀린 크기 칸을
 * 그대로 견줬다. 그 칸이 0(모름 — 쓰는 쪽이 크기를 몰라 비움)·깨진 값·덧붙임 없이 잘린 ZIP64(0xFFFFFFFF)이면 실제로 작은 STEP을 「가장 큰」이라며 열었다.
 * 고친 뒤: 저장(방식 0)은 실제 바이트인 압축 크기, deflate(방식 8)는 압축 크기로 나올 수 있는 값(maxInflatedSize 안·저장 블록 머리 몫을 뺀 압축 크기 위)일 때만
 * 목록 크기, 아니면 압축 크기로 견준다. 파일 크기로 거절하거나 자르는 것은 없다(고르기 차례만).
 */
import { describe, expect, it } from 'vitest';
import { unpackStep } from '../../src/archive';
import { isolateText } from '../../src/app/ftext';
import { cube, StepText } from '../stepText';
import { makeZip } from '../zipText';

const enc = (s: string) => new TextEncoder().encode(s);

function cubeStep(): Uint8Array {
  const w = new StepText();
  const ctx = w.context('mm');
  w.product('big', [cube(w, 10).solid], ctx);
  return w.bytes('big.stp');
}

const big = cubeStep();
const tiny = enc('ISO-10303-21;\nHEADER;\nENDSEC;\nDATA;\nENDSEC;\nEND-ISO-10303-21;\n');
const same = (a: Uint8Array, b: Uint8Array) => Buffer.from(a).equals(Buffer.from(b));
const note = `ZIP 안 STEP 파일 2개 가운데 가장 큰 ${isolateText('big.stp')}을(를) 열었습니다(나머지: ${isolateText('tiny.stp')}).`;

describe('ZIP 안 STEP 여럿 — 가장 큰 것을 목록 크기 칸만 믿지 않고 고른다(358차)', () => {
  it('저장(방식 0) 항목의 목록 크기가 0(모름)이면 실제 바이트(압축 크기)로 견준다', async () => {
    const z = makeZip([
      { name: 'big.stp', data: big, method: 0, fakeSize: 0 },
      { name: 'tiny.stp', data: tiny },
    ]);
    const u = await unpackStep(z);
    expect(u.entry).toBe('big.stp');
    expect(same(u.bytes, big)).toBe(true);
    expect(u.notes).toEqual([note]);
  });

  it('deflate 항목의 목록 크기가 압축 크기로 나올 수 없을 만큼 작으면(깨진 칸) 압축 크기로 견준다', async () => {
    const z = makeZip([
      { name: 'tiny.stp', data: tiny },
      { name: 'big.stp', data: big, fakeSize: 10 },
    ]);
    const u = await unpackStep(z);
    expect(u.entry).toBe('big.stp');
    expect(same(u.bytes, big)).toBe(true);
    expect(u.notes).toEqual([note]);
  });

  it('deflate 항목의 목록 크기가 0xFFFFFFFF(덧붙임 없이 잘린 ZIP64)처럼 압축 크기로 나올 수 없을 만큼 크면 그 항목을 가장 큰 것으로 보지 않는다', async () => {
    const z = makeZip([
      { name: 'tiny.stp', data: tiny, fakeSize: 0xffffffff },
      { name: 'big.stp', data: big },
    ]);
    const u = await unpackStep(z);
    expect(u.entry).toBe('big.stp');
    expect(same(u.bytes, big)).toBe(true);
    expect(u.notes).toEqual([note]);
  });

  it('목록 크기가 나올 수 있는 값이면 전처럼 그 크기로 견준다(저장·deflate 섞임, 차례와 상관없이)', async () => {
    for (const files of [
      [
        { name: 'tiny.stp', data: tiny, method: 0 as const },
        { name: 'big.stp', data: big },
      ],
      [
        { name: 'big.stp', data: big, method: 0 as const },
        { name: 'tiny.stp', data: tiny },
      ],
    ]) {
      const u = await unpackStep(makeZip(files));
      expect(u.entry).toBe('big.stp');
      expect(same(u.bytes, big)).toBe(true);
      expect(u.notes).toEqual([note]);
    }
  });
});
