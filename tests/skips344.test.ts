/**
 * 344차 (B) CI: 건너뛰는 시험 감사(NC 333차와 같은 주제 — 재발 막기 정적 시험). CI가 초록인데 실제로는 돌지 않은 시험이 없게 tests/ 전체(이 파일 빼고)를 읽어 본다.
 * - (1) `.only` 0 — vitest 4 기본 allowOnly가 !isCI라 CI에서는 실패하지만, 로컬 끝 묶음에서는 같은 파일의 다른 시험을 조용히 건너뛴다.
 * - (2) vitest 건너뛰기 꼴(`.skip(`·`.skipIf(`·`.runIf(`·`.todo(`·`.fails(`)은 표(파일·꼴·조건·까닭)와 같다 — 343차 PR #387 CI 조각 합 skipped 2·todo 0은
 *   inp300의 큰 모형 재기(환경 변수가 있을 때만 — 저부하 규칙) 하나. (swupdate301의 `B.skip()`은 가짜 서비스 워커의 SKIP_WAITING 부름 — 시험 건너뛰기 아님.)
 * - (3) 조건이 거짓이면 조용히 통과하는 갈래(NC offline299 꼴 — skipped에도 안 잡힘)의 재료는 표와 같다: 시험이 읽는 환경 변수(PATH 빼고)·
 *   파일 있음(existsSync) 자리·플랫폼·CI 판별. 344차 셈 — 시험 몸 안 이른 return·환경/파일 조건 if 0(README 개발 344차 (B) 표).
 *   새로 생기면 조건을 `it.skipIf(조건)`으로 떼어 CI 로그 skipped에 드러내고 이 표에 까닭과 함께 더한다.
 * - (4) 시험 파일마다 it/test와 단언이 있고, tests/ 아래 it·describe를 부르는 파일은 모두 vite include(`*.test.ts`)에 든다(include에서 빠지면 CI가 돌리지 않는다).
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(__dirname, '..');
const SELF = 'tests/skips344.test.ts';
/** dir 아래 파일 전부(저장소 기준 경로, 이름 차례) */
function walk(dir: string): string[] {
  return readdirSync(join(ROOT, dir))
    .sort()
    .flatMap((f) => (statSync(join(ROOT, dir, f)).isDirectory() ? walk(`${dir}/${f}`) : [`${dir}/${f}`]));
}
/** 주석 줄을 비운 글(줄 차례 그대로) */
const code = (text: string): string =>
  text
    .split('\n')
    .map((l) => (/^\s*(?:\/\/|\*|\/\*)/.test(l) ? '' : l))
    .join('\n');

/** (1) */
const ONLY = /\b(?:it|test|describe|suite|bench)(?:\.\w+)*\.only\s*\(/;
/** (2) vitest 건너뛰기 꼴(조건 글까지) */
const SKIP_FORM = /\b(?:it|test|describe|suite)(?:\.\w+)*\.(?:skip|skipIf|runIf|todo|fails)\s*\([^)\n]*\)?/g;
/** (3) 환경 변수·파일 있음·플랫폼·CI 판별 */
const ENV = /\bprocess\.env\.([A-Za-z_]\w*)/g;
const EXISTS = /\bexistsSync\(/;
const PLATFORM = /\bprocess\.platform\b|\bisCI\b|['"]std-env['"]|\bos\.platform\(|\bprocess\.env\[/;
/** (4) */
const TEST_CALL = /(?:^|[^\w.$])(?:it|test)(?:\.\w+(?:\([^)]*\))?)*\(\s*['"`]/m;
const ANY_CALL = /(?:^|[^\w.$])(?:describe|it|test)(?:\.\w+)*\(\s*['"`]/m;
const ASSERT = /\bexpect(?:\.\w+)*\(|\bassert\b/;

/** (2) 표: 「파일 꼴(조건)」 → 까닭 */
const SKIPS: Record<string, string> = {
  'tests/app/inp300.test.ts describe.skipIf(!process.env.INP300_BIG)': '큰 모형(부품 1만·그물 2만) 재기 — 로컬에서 한 번만(저부하 규칙), CI·끝 묶음은 건너뜀(시험 2 — CI 로그 skipped 2)',
};
/** (3) 표: 「파일 환경 변수」 → 까닭(PATH는 자식 셸 환경 — 셈 밖) */
const ENVS: Record<string, string> = {
  'tests/app/a11ymedia.test.ts A11Y_CSS': '다른 CSS로 돌려 보는 덮어쓰기(없으면 src/app/styles.css — 조건부 통과 아님)',
  'tests/app/contrast.test.ts CONTRAST_CSS': '위와 같음',
  'tests/app/inp300.test.ts INP300_BIG': '(2) 표의 describe.skipIf 조건',
  'tests/app/touch.test.ts TOUCH_CSS': '위 A11Y_CSS와 같음',
  'tests/local-workers.ts CI': '개발 컴퓨터에서만 vitest 일꾼을 하나로 — 시험을 끄지 않는다(562차)',
};
/** (3) 표: existsSync 자리(파일 차례) — 단언(expect 안) 또는 도우미 */
const EXISTS_AT: [file: string, kind: '단언' | '도우미', why: string][] = [
  ['tests/app/core-split.test.ts', '도우미', '가져오기 경로 풀이(후보 셋 가운데 있는 것) — 시험은 그 뒤 단언'],
  ['tests/app/core-split.test.ts', '단언', 'expect(existsSync(…)).toBe(true)'],
  ['tests/app/core-split.test.ts', '단언', 'expect(existsSync(…)).toBe(true)'],
  ['tests/app/motion.test.ts', '단언', 'expect(existsSync(지운 motion.ts)).toBe(false)'],
];

interface Seen {
  only: string[];
  skips: string[];
  envs: string[];
  exists: string[];
  platform: string[];
}
/** 시험 글 하나에서 (1)~(3) 자리를 모은다 */
function judge(file: string, text: string, out: Seen): void {
  const c = code(text);
  if (ONLY.test(c)) out.only.push(file);
  for (const m of c.matchAll(SKIP_FORM)) out.skips.push(`${file} ${m[0]}`);
  for (const m of c.matchAll(ENV)) if (m[1] !== 'PATH') out.envs.push(`${file} ${m[1]}`);
  for (const l of c.split('\n'))
    if (EXISTS.test(l) && !/^\s*import\b/.test(l)) out.exists.push(`${file} ${/expect\(existsSync\(/.test(l) ? '단언' : '도우미'}`);
  if (PLATFORM.test(c)) out.platform.push(file);
}
const empty = (): Seen => ({ only: [], skips: [], envs: [], exists: [], platform: [] });

const ALL = walk('tests').filter((f) => f !== SELF);
const TESTS = ALL.filter((f) => f.endsWith('.test.ts'));
const TEXT = new Map(ALL.filter((f) => /\.(?:ts|mts|mjs|js)$/.test(f)).map((f) => [f, readFileSync(join(ROOT, f), 'utf8')] as const));

describe('344차 (B) 건너뛰는 시험(정적): CI가 초록인데 돌지 않은 시험이 없다', () => {
  it('(1)~(3) .only 0 · 건너뛰기 꼴·환경 변수·파일 있음 자리는 표와 같고 플랫폼·CI 판별 0', () => {
    expect(TESTS.length).toBeGreaterThan(240);
    const seen = empty();
    for (const [f, t] of TEXT) judge(f, t, seen);
    expect(seen.only, '.only').toEqual([]);
    expect(seen.skips).toEqual(Object.keys(SKIPS));
    expect(seen.envs).toEqual(Object.keys(ENVS));
    expect(seen.exists).toEqual(EXISTS_AT.map(([f, k]) => `${f} ${k}`));
    expect(seen.platform).toEqual([]);
    expect([...Object.values(SKIPS), ...Object.values(ENVS), ...EXISTS_AT.map(([, , why]) => why)].filter((why) => why.length < 4)).toEqual([]);
  });

  it('(4) 시험 파일마다 it/test와 단언이 있고, it·describe를 부르는 tests/ 파일은 모두 vite include(*.test.ts)에 든다', () => {
    const noTest = TESTS.filter((f) => !TEST_CALL.test(code(TEXT.get(f)!)));
    const noAssert = TESTS.filter((f) => !ASSERT.test(code(TEXT.get(f)!)));
    const outside = [...TEXT.keys()].filter((f) => !f.endsWith('.test.ts') && ANY_CALL.test(code(TEXT.get(f)!)));
    expect({ noTest, noAssert, outside }).toEqual({ noTest: [], noAssert: [], outside: [] });
    // vite 설정 test 절: include는 tests 아래 .test.ts 하나, exclude 없음(빠지는 시험 파일 0 — 343차 CI 조각 합 247 = 추적 시험 파일 247)
    const vite = readFileSync(join(ROOT, 'vite.config.ts'), 'utf8');
    const block = vite.slice(vite.indexOf('test: {'));
    expect([block.includes("include: ['tests/**/*.test.ts']"), /\bexclude\s*:/.test(block)]).toEqual([true, false]);
  });

  it('판정 꼴 자체: .only·조건 건너뛰기·환경 변수·조용한 파일 조건·플랫폼 판별을 잡고, 주석·자식 셸 PATH·단언 안 existsSync는 셈이 맞다', () => {
    const seen = empty();
    const sample = [
      "it.only('하나만', () => {});",
      "it.skipIf(!existsSync(dist))('빌드 뒤', () => {});",
      "// it.skip('주석', () => {})",
      'if (!existsSync(p)) return;',
      "expect(existsSync(p)).toBe(true);",
      'const env = { PATH: `${dir}:${process.env.PATH}` };',
      'if (process.env.CI) return;',
      "if (process.platform === 'win32') return;",
    ].join('\n');
    judge('t.test.ts', sample, seen);
    expect(seen).toEqual({
      only: ['t.test.ts'],
      skips: ['t.test.ts it.skipIf(!existsSync(dist)'],
      envs: ['t.test.ts CI'],
      exists: ['t.test.ts 도우미', 't.test.ts 도우미', 't.test.ts 단언'],
      platform: ['t.test.ts'],
    });
  });
});
