/**
 * 339차 (B) CI 시간 의존 시험 감사(NC 328차와 같은 주제 — 재발 막기 정적 시험). 12-04 NC #371 idle300: 시험이 앱 함수(안에서 진짜 시계로 앞 시각을 잡음)를 부른 뒤에
 * 따로 잡은 시각으로 앱 시계와 허용 오차(20 ms)를 견줘, 느린 러너에서 그 사이 일이 허용 오차를 넘자 단언이 깨졌다.
 * tests/ 전체(이 파일 빼고)를 읽어 진짜 시계(performance.now()·Date.now()·인자 없는 new Date())를 읽고(마감 기다림 꼴 — `Date.now() + N`·`Date.now() - last`·`< end` — 뺌)
 * 그 파일에 시계 고정(spyOn(performance|Date, 'now')·setSystemTime·인자 없는 useFakeTimers·가짜 시계 목록에 Date·performance)이 없으며 시각·ms 낱말 둘레(±2줄)에
 * 허용 오차 단언(toBeLessThan·toBeGreaterThan·toBeCloseTo·Math.abs(a - b) <·ms < N)을 쓰는 파일을 찾는다 — 판정한 예외(EXCEPT — README 개발 339차 (B) 표, 까닭과 함께)와
 * 같아야 통과(새 파일이 걸리거나 예외가 더는 걸리지 않으면 실패).
 * 새 파일이 걸리면: 앱 함수를 부르는 동안 시계를 멈추거나(spyOn(performance, 'now').mockReturnValue(t) → 부름 → mockRestore()) 가짜 시계·vi.advanceTimersByTime으로 고치고,
 * 앱 시계와 견주지 않으면(시험이 잰 앱 일 시간 < 성능 한도 등) 까닭을 EXCEPT에 적는다. 허용 오차를 넓혀 덮지 않고, 앱 코드를 시험에 맞춰 바꾸지 않는다.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(__dirname, '..');
const SELF = 'tests/clock339.test.ts';
/** dir 아래 .ts 전부(저장소 기준 경로, 이름 차례) */
function tsFiles(dir: string): string[] {
  return readdirSync(join(ROOT, dir))
    .sort()
    .flatMap((f) => (statSync(join(ROOT, dir, f)).isDirectory() ? tsFiles(`${dir}/${f}`) : f.endsWith('.ts') ? [`${dir}/${f}`] : []));
}

/** 진짜 시계 읽기 */
const READ = /\bperformance\.now\(\)|\bDate\.now\(\)|\bnew Date\(\)/;
/** 마감·조용함 기다림(시험 안에서만 쓰는 시각 — 앱에 넘기지 않음) */
const WAIT = /Date\.now\(\) \+ [\w_]+|Date\.now\(\) - last|Date\.now\(\) [<>]=? ?(?:end|until|deadline|stop|limit)\b|last = Date\.now\(\)|performance\.now\(\) [<>]=? ?(?:end|until|deadline)\b|performance\.now\(\) \+ [\w_]+/;
/** 시계 고정 */
const FIXED = /spyOn\(performance, ?'now'\)|spyOn\(Date, ?'now'\)|setSystemTime\(|useFakeTimers\(\)|toFake: \[[^\]]*'(?:Date|performance)'/;
/** 허용 오차 단언 */
const TOL = /Math\.abs\([^)]*-[^)]*\)\s*[<>]|toBeLessThan(?:OrEqual)?\(|toBeGreaterThan(?:OrEqual)?\(|toBeCloseTo\(|\b\w*(?:ms|Ms)\s*[<>]=?\s*[\w.]/;
/** 시각·시간 낱말 */
const TIME = /\b(?:ms|t0|t1|t2|now|elapsed|took|time|duration)\b|초|시각|시간|한도/;

/** 시험 글 하나 → 진짜 시계를 읽는지, 시계를 고정하는지, 걸리는지(고정 없이 진짜 시계 + 시각 둘레 허용 오차 단언) */
function judge(text: string): { reads: boolean; fixed: boolean; flagged: boolean } {
  const code = text.split('\n').map((l) => (/^\s*(?:\/\/|\*|\/\*)/.test(l) ? '' : l));
  const reads = code.some((l) => READ.test(l));
  const fixed = FIXED.test(text);
  const real = code.some((l) => READ.test(l) && !WAIT.test(l));
  const tol = code.some((l, i) => TOL.test(l) && TIME.test(code.slice(Math.max(0, i - 2), i + 3).join('\n')));
  return { reads, fixed, flagged: reads && real && tol && !fixed };
}

/** 판정한 예외(README 개발 339차 (B) 표): 파일 → 까닭(앱 시계와 견주지 않음·여유) */
const EXCEPT: Record<string, string> = {
  'tests/app/address258.test.ts': '성능 한도 — 1 MiB 넘는 주소 읽기 두 곳 500 ms(시험이 잰 앱 일 시간 — 앱 시계와 견주지 않음)',
  'tests/app/brokenfile253.test.ts': '성능 한도 — 손상 파일 열기가 LIMIT_MS 안에 끝남(시험이 잰 시간)',
  'tests/app/doubletap294.test.ts': '셈 밖 — 메시 수 > 1(둘레 줄의 간섭 결과 값 「ms: 1」 낱말에 걸림 — 시각 단언 아님)',
  'tests/app/explode.test.ts': '성능 한도 — 분해 계산 500·200·1,500 ms(시험이 잰 시간)',
  'tests/app/numedge292.test.ts': '성능 한도 — 끝값 수 읽기·칸 하나 1,000·1,500 ms(시험이 잰 시간)',
  'tests/app/storedvalues299.test.ts': '성능 한도 — 저장 값 되살리기 1초·앱 세우기 2초(시험이 잰 시간)',
  'tests/fuzz.test.ts': '성능 한도 — 깨진 입력 해석 2,000 ms(시험이 잰 시간)',
  'tests/robustness-fuzz.test.ts': '성능 한도 — 견딤 입력 해석 2~20초(시험이 잰 시간)',
};

describe('339차 (B) 시간 의존 시험(정적): 고정 없이 진짜 시계를 허용 오차와 견주는 시험 파일은 판정한 예외뿐', () => {
  it('tests/ 전체에서 걸리는 파일이 예외 표(성능 한도 7·셈 밖 1)와 같고 까닭이 있다 — 진짜 시계를 읽는 시험은 많고(마감 기다림 꼴) 고정하는 파일도 있다', () => {
    const all = tsFiles('tests').filter((f) => f !== SELF);
    const judged = all.map((f): [string, ReturnType<typeof judge>] => [f, judge(readFileSync(join(ROOT, f), 'utf8'))]);
    const readers = judged.filter(([, j]) => j.reads);
    const flagged = judged.filter(([, j]) => j.flagged).map(([f]) => f);
    expect(flagged).toEqual(Object.keys(EXCEPT).sort());
    expect(Object.entries(EXCEPT).filter(([, why]) => !/^(?:성능 한도|셈 밖) — \S/.test(why))).toEqual([]);
    // 셈이 비지 않았는지(정규식이 낡아 아무것도 못 찾으면 위 같음이 헛되다): 339차 셈 진짜 시계 89파일·고정 8, 567차에 저마다의 settle을 없앤 뒤 67파일
    expect([readers.length >= 55, readers.filter(([, j]) => j.fixed).length >= 8]).toEqual([true, true]);
  });

  it('판정 꼴 자체: 앱 함수 뒤에 따로 잡은 시각을 허용 오차로 견주면 걸리고, 그동안 시계를 멈추거나 마감 기다림·주석뿐이면 걸리지 않는다', () => {
    const late = ['it(\'재생\', () => {', '  app.togglePlay();', '  const now = performance.now();', '  expect(Math.abs(app.startedAt - now) < 20).toBe(true);', '});'].join('\n');
    const frozen = ["const spy = vi.spyOn(performance, 'now').mockReturnValue(1000);", late, 'spy.mockRestore();'].join('\n');
    const waits = ['const end = Date.now() + 5_000;', 'while (Date.now() < end) await tick();', 'expect(n).toBeGreaterThan(0);'].join('\n');
    const comment = ['// const t0 = performance.now(); expect(ms).toBeLessThan(5)', 'expect(n).toBe(1);'].join('\n');
    const budget = ['const t0 = performance.now();', 'run();', 'const ms = performance.now() - t0;', 'expect(ms).toBeLessThan(2000);'].join('\n');
    expect([late, frozen, waits, comment, budget].map((t) => judge(t).flagged)).toEqual([true, false, false, false, true]);
  });
});
