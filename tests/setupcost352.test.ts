/**
 * 352차 (B) 시험 안 무거운 준비 되풀이(정적 — NC 341 꼴, 공통 기준 topic-nc341): 시험 파일이 시험마다(시험 몸·beforeEach) 같은 읽기 전용 준비
 * (STEP 해석·소스 글 읽기·폴더 훑기·예제 글 만들기)를 되풀이해 파일 시간이 늘지 않게 — 맨 위 「인자 없는 무거운 도우미」(늘 같은 것을 돌려주는 준비)를
 * 시험 몸·beforeEach가 두 번 넘게 부르면 걸리고, 둔 것은 까닭과 함께 표(JUDGED)에 있다. 인자가 있는 도우미(모형마다 다른 합성 조립·깨진 입력 — 시험 대상)와
 * 앱 세우기(new StepApp — 바뀌는 상태라 시험마다 새로가 맞다: 351차 격리)는 셈 밖.
 * 352차 셈(README 개발 352차 (B) 표 — 로컬 --maxWorkers=1 verbose, 상위 파일 하나씩·두 번 중 작은 값): 무게표 254파일·상위 20이 합의 32%. 상위 20 가운데
 * 같은 읽기 전용 준비를 되풀이하던 파일은 normals 하나(scenes() — 예제·합성 조립 해석을 시험 다섯이 6번) → 해석은 파일에서 한 번, 시험마다 깊은 사본
 * (structuredClone — 시험이 법선을 줄여 장면을 바꾸므로 사본, 단언·시험 수 그대로): 파일 2.09 → 1.86 s(−11.0%), 시험 몫 1.58 → 1.38 s. 무게표는 그대로
 * (흉내 최장 조각 110,875 → 110,754뿐인데 조각 자리 188파일이 옮김). 나머지는 앱 조작(context316 정적 둘 10 ms / 10.4 s)·소스 글 읽기(liveregion288 정적
 * 셋 70 ms / 4.5 s)·시험마다 모듈 다시 받기(latecells229 — 바뀌는 모듈 상태 격리, 그대로)가 시간 대부분. 상위 20 밖에서 걸린 다섯은 표(JUDGED)에 까닭.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SELF = 'tests/setupcost352.test.ts';
const read = (f: string): string => readFileSync(join(ROOT, f), 'utf8');
/** tests 아래 시험 파일(저장소 기준 경로, 이름 차례) */
function testFiles(dir: string): string[] {
  return readdirSync(join(ROOT, dir))
    .sort()
    .flatMap((n) => (statSync(join(ROOT, dir, n)).isDirectory() ? testFiles(`${dir}/${n}`) : n.endsWith('.test.ts') ? [`${dir}/${n}`] : []));
}

/** 무거운 읽기 전용 준비: STEP 해석·소스 글 읽기·폴더 훑기·예제 글 만들기 */
const HEAVY = /\b(?:stepToScene|stepToSceneDeferred|parseStepFile|readFileSync|readdirSync|sampleStepText)\(/;
/** 시험 틀 부름(끝 괄호 짝으로 몸 자리를 잡는다) */
const HOOK = /(?<![\w.$])(it|test|beforeEach|afterEach|beforeAll|afterAll|describe)(?:\.\w+)*\s*\(/g;
/** 시험마다 도는 틀 */
const EACH = new Set(['it', 'test', 'beforeEach', 'afterEach']);
/** 맨 위(들여쓰기 없음) 인자 없는 도우미: function f() · const f = () => */
const HELPER = /^(?:async\s+)?function\s+(\w+)\s*\(\s*\)|^const\s+(\w+)\s*=\s*(?:async\s*)?\(\s*\)\s*(?::[^=\n]+)?=>/gm;

/** 여는 괄호 자리 → 짝 닫는 괄호 자리(따옴표·주석·템플릿 글·정규식 리터럴(앞 글자로 어림)을 건너뜀) */
function parens(t: string): Map<number, number> {
  const out = new Map<number, number>();
  const stack: number[] = [];
  for (let i = 0; i < t.length; i++) {
    const c = t[i]!;
    if (c === '/' && t[i + 1] === '/') {
      const j = t.indexOf('\n', i);
      if (j < 0) break;
      i = j;
    } else if (c === '/' && t[i + 1] === '*') i = t.indexOf('*/', i + 2) + 1;
    else if (c === "'" || c === '"' || c === '`') {
      for (i++; i < t.length && t[i] !== c; i++) if (t[i] === '\\') i++;
    } else if (c === '/' && /[(,=:[!&|?{};]$|^$/.test(t.slice(Math.max(0, i - 40), i).trimEnd())) {
      let cls = false;
      for (i++; i < t.length && t[i] !== '\n'; i++) {
        if (t[i] === '\\') i++;
        else if (t[i] === '[') cls = true;
        else if (t[i] === ']') cls = false;
        else if (t[i] === '/' && !cls) break;
      }
    } else if (c === '(') stack.push(i);
    else if (c === ')' && stack.length) out.set(stack.pop()!, i);
  }
  return out;
}

/** 파일 글 → 「인자 없는 무거운 도우미 이름 → 시험마다 도는 틀 안에서 부른 수」(두 번 넘게 부른 것만) */
function repeatedSetup(text: string): Record<string, number> {
  const pp = parens(text);
  const each = [...text.matchAll(HOOK)]
    .filter((m) => EACH.has(m[1]!))
    .map((m) => {
      const open = m.index + m[0].length - 1;
      return text.slice(open, pp.get(open) ?? open);
    });
  const out: Record<string, number> = {};
  for (const m of text.matchAll(HELPER)) {
    const name = (m[1] ?? m[2])!;
    // 도우미 몸: 다음 맨 위 문장(닫는 괄호로 시작하지 않는 들여쓰기 없는 줄) 앞까지
    const rest = text.slice(m.index + m[0].length);
    const end = rest.search(/\n(?![\s}\])])/);
    if (!HEAVY.test(end < 0 ? rest : rest.slice(0, end))) continue;
    const call = new RegExp(`(?<![\\w.$])${name}\\(\\s*\\)`, 'g');
    const n = each.reduce((s, body) => s + (body.match(call) ?? []).length, 0);
    if (n >= 2) out[name] = n;
  }
  return out;
}

/** 두는 되풀이 준비(「파일 도우미」 → 까닭) */
const JUDGED: Record<string, string> = {
  'tests/app/cursorlock217.test.ts rig': '시험마다 새 jsdom 뷰어·rAF 가짜(바뀌는 상태 — 351차 격리)에 정육면체 장면, 파일 무게 234',
  'tests/app/exactbound.test.ts sampleScene':
    '예제 해석·문서(시험 셋) — 메시·면 표를 앱 받기(partsLater — 같은 짝 다시 재기)에 넘겨 읽기 전용이 확인 거리, 몫 어림 2 × 약 30 ms / 파일 약 1.25 s(−10% 밑, 352차 표)',
  'tests/app/keysnap.test.ts cubeViewer': '시험마다 새 jsdom 뷰어(바뀌는 상태)에 정육면체 장면, 파일 무게 357',
  'tests/app/overlappanel.test.ts doc': '시험마다 새 문서(겹친 부피 결과·패널 상태를 문서에 씀 — 바뀌는 상태), 파일 무게 1,538',
  'tests/steps340.test.ts steps': '워크플로 글 셋 읽어 단계 표 만들기(ms — 파일 무게 13)',
};

describe('352차 (B) 시험 안 무거운 준비 되풀이(정적): 인자 없는 무거운 도우미를 시험마다 부르는 꼴은 0이거나 까닭과 함께 표', () => {
  const FILES = testFiles('tests').filter((f) => f !== SELF);
  const found = FILES.flatMap((f) => Object.keys(repeatedSetup(read(f))).map((n) => `${f} ${n}`));

  it('셈이 비지 않았다(시험 파일 250 넘게·맨 위 무거운 도우미가 있다) — 걸린 것은 표(JUDGED)뿐, 낡은 표 0', () => {
    const helpers = FILES.reduce((n, f) => n + [...read(f).matchAll(HELPER)].length, 0);
    expect([FILES.length >= 250, helpers >= 50]).toEqual([true, true]);
    expect(found.filter((k) => !JUDGED[k]), '시험마다 같은 읽기 전용 준비 — 맨 위 상수·beforeAll로 한 번(바뀌는 결과면 시험마다 사본), 아니면 까닭과 함께 JUDGED에').toEqual([]);
    expect(Object.keys(JUDGED).filter((k) => !found.includes(k)), '낡은 표(이제 되풀이하지 않음)').toEqual([]);
    expect(Object.values(JUDGED).filter((why) => why.length < 8)).toEqual([]);
  });

  it('352차 고친 normals: 두 모형 해석은 파일에서 한 번(parseScenes 부름은 scenes 안 하나), 시험에는 깊은 사본만 — 단언·시험 수 그대로(6)', () => {
    const t = read('tests/app/normals.test.ts');
    const bad: string[] = [];
    if (!/let parsed: Scene3d\[\] \| null = null;\nfunction scenes\(\): Scene3d\[\] \{\n\s*return structuredClone\(\(parsed \?\?= parseScenes\(\)\)\);\n\}/.test(t)) bad.push('scenes()가 한 번 해석한 것의 사본을 주는 꼴이 아님');
    if ((t.match(/(?<![\w.$]|function )parseScenes\(\)/g) ?? []).length !== 1) bad.push('parseScenes() 부름이 scenes 안 하나가 아님');
    if ((t.match(/(?<![\w.$])it\(/g) ?? []).length !== 6) bad.push('시험 수가 6이 아님');
    if (Object.keys(repeatedSetup(t)).length) bad.push(`시험마다 무거운 준비: ${JSON.stringify(repeatedSetup(t))}`);
    expect(bad, `어긴 것 ${bad.length}:\n${bad.join('\n')}`).toEqual([]);
  });

  it('판정 꼴 자체: 인자 없는 무거운 도우미를 시험 몸·beforeEach가 두 번 넘게 부르면 걸리고, 인자 있는 도우미·한 번·beforeAll·맨 위 상수·가벼운 도우미는 걸리지 않는다', () => {
    const src = [
      "const SRC = readFileSync('a.ts', 'utf8');",
      'function parsed() {',
      '  return stepToScene(bytes);',
      '}',
      "const source = () => readFileSync('b.ts', 'utf8');",
      'function model(n: number) {',
      '  return stepToScene(make(n));',
      '}',
      'function light() {',
      '  return [1, 2];',
      '}',
      'function once() {',
      '  return sampleStepText();',
      '}',
      "describe('x', () => {",
      '  beforeAll(() => void once());',
      '  beforeEach(() => void parsed());',
      "  it('a', () => expect(parsed()).toBeTruthy());",
      "  it('b', () => expect([source(), source(), model(1), model(2), light(), light(), SRC]).toBeTruthy());",
      "  it('c', () => expect(once()).toBeTruthy());",
      '});',
    ].join('\n');
    expect(repeatedSetup(src)).toEqual({ parsed: 2, source: 2 });
  });
});
