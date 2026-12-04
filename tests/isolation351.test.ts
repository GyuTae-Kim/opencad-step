/**
 * 351차 (B) 시험 격리·차례 의존 재발 막기(정적 — NC 340차와 같은 주제, 리드가 적어 둔 기준): 시험이 전역(가짜 전역 vi.stubGlobal·가짜 시계·spy·localStorage)을
 * 바꾸고 되돌리지 않아 같은 파일의 뒤 시험이 앞 시험에 기대어 통과하거나 `-t`로 하나만 돌리면 실패하는 꼴이 다시 생기지 않게 — 바꾸는 파일엔 되돌리는 꼴이 있다
 * (stubGlobal ↔ unstubAllGlobals · useFakeTimers ↔ useRealTimers · spyOn ↔ mockRestore·restoreAllMocks · localStorage.setItem ↔ clear·removeItem).
 * 되돌릴 까닭이 없는 꼴은 까닭과 함께 허용 목록(ALLOW). vitest 공용 restoreMocks·unstubGlobals·shuffle 켜기는 사용자 결정 거리(README 개발 351차 득실 표 — vite.config 그대로).
 * 351차 셈(.runtime/r351/progress.md 격리 표): 바꿈 파일 stubGlobal 12·useFakeTimers 43·spyOn 40·localStorage.setItem 2(시험 안에서 걸고 짝 없는 전역 0),
 * shuffle(seed 351) 셋에서 바뀐 시험 5·`-t` 하나에서 실패 1 — 저장소·앞 시험 문서에 기대던 넷을 고침(아래 근거 원문).
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(__dirname, '..');
const SELF = 'tests/isolation351.test.ts';
const read = (p: string): string => readFileSync(join(ROOT, p), 'utf8');
/** tests 아래 시험 파일(저장소 기준 경로, 이름 차례) */
function testFiles(dir: string): string[] {
  return readdirSync(join(ROOT, dir))
    .sort()
    .flatMap((n) => (statSync(join(ROOT, dir, n)).isDirectory() ? testFiles(`${dir}/${n}`) : n.endsWith('.test.ts') ? [`${dir}/${n}`] : []));
}
/** 주석을 뺀 글(블록 주석·줄 주석 — 문자열 안 「//」는 앞 글자가 빈칸·괄호일 때만 잘린다, unused345와 같은 꼴) */
const strip = (t: string): string => t.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[\s;{}(),])\/\/[^\n]*/g, '$1');

/** 갈래: [이름, 바꾸는 꼴, 되돌리는 꼴] */
const KINDS: [kind: string, change: RegExp, restore: RegExp][] = [
  ['stubGlobal', /\bvi\.stubGlobal\(/, /\bvi\.unstubAllGlobals\(/],
  ['useFakeTimers', /\bvi\.useFakeTimers\(/, /\bvi\.useRealTimers\(/],
  ['spyOn', /\bvi\.spyOn\(/, /\.mockRestore\(|\bvi\.restoreAllMocks\(/],
  ['localStorage', /\blocalStorage\.setItem\(/, /\blocalStorage\.(?:clear|removeItem)\(/],
];

/** 되돌리는 꼴 없이 두는 파일(「갈래 파일」 → 까닭) */
const ALLOW: Record<string, string> = {
  'stubGlobal tests/network349.test.ts': '부르지 않음 — 시험이 만드는 원문 조각(틀 글) 속 낱말',
  'spyOn tests/app/entclosest.test.ts': '시험마다 새로 연 뷰어(open() — 그 시험의 지역 값)에 건 spy — 전역이 아니라 시험 끝에 버려진다',
  'spyOn tests/app/facesnear.test.ts': '그 시험이 만든 Viewer3d(지역 값)에 건 spy — 위와 같음',
};

const FILES = testFiles('tests').filter((f) => f !== SELF);
const CODE = new Map(FILES.map((f) => [f, strip(read(f))] as const));

describe('351차 (B) 시험 격리(정적): 전역을 바꾸는 파일엔 되돌리는 꼴이 있다', () => {
  it('갈래마다 바꾸는 파일 셈이 비지 않았다(정규식이 낡으면 아래 같음이 헛되다) — 351차 셈 이상', () => {
    const n = KINDS.map(([, change]) => FILES.filter((f) => change.test(CODE.get(f)!)).length);
    expect([FILES.length >= 250, n[0]! >= 10, n[1]! >= 40, n[2]! >= 35, n[3]! >= 2]).toEqual([true, true, true, true, true]);
  });

  it('stubGlobal ↔ unstubAllGlobals · useFakeTimers ↔ useRealTimers · spyOn ↔ mockRestore·restoreAllMocks · localStorage.setItem ↔ clear·removeItem — 없으면 허용 목록(까닭)뿐, 낡은 허용 0', () => {
    const lone: string[] = [];
    for (const [kind, change, restore] of KINDS) for (const f of FILES) if (change.test(CODE.get(f)!) && !restore.test(CODE.get(f)!)) lone.push(`${kind} ${f}`);
    expect(lone.filter((k) => !ALLOW[k]), '되돌리는 꼴이 없는 파일(시험마다 afterEach·같은 시험 finally로 되돌리거나, 되돌릴 까닭이 없으면 까닭과 함께 ALLOW에)').toEqual([]);
    expect(Object.keys(ALLOW).filter((k) => !lone.includes(k)), '낡은 허용(이제 되돌리는 꼴이 있거나 바꾸지 않음)').toEqual([]);
    expect(Object.values(ALLOW).filter((why) => why.length < 8)).toEqual([]);
  });

  it('351차 고친 넷의 근거 원문: 시험마다 저장소를 처음 값으로(storedvalues299·twotabs285), 앞 시험의 문서가 없으면 연다(contextlost297·progress350)', () => {
    const bad: string[] = [];
    const PROOF: [file: string, re: RegExp][] = [
      ['tests/app/storedvalues299.test.ts', /beforeEach\(\(\) => \{\n\s*localStorage\.clear\(\);\n\s*for \(const \[k, v\] of Object\.entries\(ODD\)\) localStorage\.setItem\(k, v\);\n\s*writes\.length = 0;/],
      ['tests/app/twotabs285.test.ts', /beforeEach\(\(\) => localStorage\.clear\(\)\);/],
      ['tests/app/contextlost297.test.ts', /async function ensureDoc\(\): Promise<void> \{\n\s*if \(app\.viewer && app\.hasDoc\) return;/],
      ['tests/app/progress350.test.ts', /if \(!app\.doc\) \{\n\s*const o = app\.openFile\(fileOf\('check\.stp', SAMPLE\), false\);/],
    ];
    for (const [f, re] of PROOF) if (!re.test(read(f))) bad.push(`근거 원문 없음: ${f} ${re}`);
    const ensure = (read('tests/app/contextlost297.test.ts').match(/await ensureDoc\(\);/g) ?? []).length;
    if (ensure !== 2) bad.push(`contextlost297 ensureDoc 부름 ${ensure} — 2((다)(라)·(마))`);
    expect(bad, `어긴 것 ${bad.length}:\n${bad.join('\n')}`).toEqual([]);
  });
});
