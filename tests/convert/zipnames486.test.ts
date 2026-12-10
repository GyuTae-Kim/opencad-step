/**
 * 486차 ①: 「모두 ZIP으로 받기」의 묶음 안 이름(src/convert/rules.ts zipEntryNames — tool.ts가 결과 이름으로 부름).
 * macOS가 넘기는 NFD 이름(「가」 = 자모 둘)과 NFC 이름은 보기에 같지만 바이트가 달라, 견줄 열쇠를 NFC로 맞추지 않으면
 * 같은 이름 둘이 ZIP 안에 함께 들어 풀 때 덮이거나 보기에 같은 이름 둘이 생긴다. 대소문자만 다른 이름(A.stl · a.STL)은
 * 윈도 · macOS 기본 파일 시스템이 같은 파일로 보므로 이미 나눈다(대조). 겹치지 않는 이름은 글자 그대로 둔다(NFD 그대로 — 대조).
 */
import { describe, expect, it } from 'vitest';
import { zipEntryNames } from '../../src/convert/rules';

const NFC = (s: string) => s.normalize('NFC');
const NFD = (s: string) => s.normalize('NFD');
/** 풀었을 때 같은 파일 자리가 되는 열쇠(정규화 + 대소문자 접기) */
const key = (s: string) => s.normalize('NFC').toLowerCase();

/** 풀면 같은 자리가 되는 이름 묶음 — 꼴마다 따로 */
const SAME: [string, string[]][] = [
  ['NFC · NFD 같은 한글 이름 둘', [NFC('부품.stl'), NFD('부품.stl')]],
  ['NFD · NFC 차례 바꿈', [NFD('부품.stl'), NFC('부품.stl')]],
  ['NFC · NFD 라틴 결합 글자', [NFC('café.stl'), NFD('café.stl')]],
  ['대소문자만 다름(대조 — 이미 나눔)', ['A.stl', 'a.STL']],
  ['NFC · NFD에 대소문자까지 다름', [NFC('Ä.stl'), NFD('ä.stl')]],
  ['셋 — 같은 NFC 둘 사이에 NFD · 소문자', [NFC('부품A.stl'), NFD('부품a.stl'), NFC('부품A.stl')]],
];
/** 겹치지 않는 이름 — 글자 그대로(대조) */
const DISTINCT: [string, string[]][] = [
  ['다른 이름 둘(NFC)', [NFC('가.stl'), NFC('나.stl')]],
  ['다른 이름 둘(NFD 그대로)', [NFD('가.stl'), NFD('나.stl')]],
  ['다른 이름 둘(NFC · NFD 섞임)', [NFC('가.stl'), NFD('나.stl')]],
];

describe('486차 ① ZIP 안 이름 — 유니코드 정규화 · 대소문자', () => {
  it.each(SAME)('%s: 풀었을 때 같은 자리가 되는 이름이 둘 남지 않는다', (_what, names) => {
    const out = zipEntryNames(names);
    expect(out).toHaveLength(names.length);
    expect(new Set(out.map(key)).size).toBe(names.length);
  });

  it.each(DISTINCT)('%s: 겹치지 않으면 글자 그대로', (_what, names) => {
    expect(zipEntryNames(names)).toEqual(names);
  });

  it('첫 이름은 글자 그대로 두고 뒤 이름만 바꾼다(NFD 첫 이름도 그대로)', () => {
    const out = zipEntryNames([NFD('부품.stl'), NFC('부품.stl')]);
    expect(out[0]).toBe(NFD('부품.stl'));
    expect(key(out[1]!)).not.toBe(key(out[0]!));
  });
});
