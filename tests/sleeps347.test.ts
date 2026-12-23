/**
 * 347차 (B) CI: 시험 속 고정 대기 감사(NC 336차와 같은 주제 — 재발 막기 정적 시험). 실제 시계로 고정 시간을 기다리는 꼴은 CI 시간을 늘리고
 * (고리·여러 번 부르는 도우미 안이면 곱으로) 부하에서 갈린다(ci-guard 13번 「기다림은 시간과 조건으로」).
 * tests/ 전체(이 파일 빼고)에서 `setTimeout(r|res|resolve|done, N)` 리터럴 자리와 `const sleep = (ms) => new Promise((r) => setTimeout(r, ms))` 꼴 도우미를
 * 리터럴로 부른 자리를 센다(주석 줄 뺌).
 * - 마감 안 조건 고리의 쉼(while 머리에 시계, 또는 고리 바로 위 6줄 안에 `Date.now() + …` 마감 — settle·until·within 꼴)은 조건 기다림이라 고정 대기 셈 밖(수만 본다).
 * - 조건 고리 밖 100 ms 이상 고정 대기는 표(LONG)와 같아야 한다 — 347차 판정: 남은 여섯은 모두 「없음을 보는 대기」(부정 — 일이 일어나지 않음을 보려면 그 시간을 지나야 함)나
 *   「사람 속도 흉내」(뜻이 시간). 횟수 고리(조건 없는 for) 안 고정 대기도 표(LOOPS)와 같아야 한다.
 * - 조건 고리 밖 고정 대기 ms 합은 예산(BUDGET_MS) 안 — 347차 1,675 ms(treeview 이름 거르기 220 ms 둘을 「결과 줄이 생길 때까지」로 바꾼 뒤; 전 2,115 ms).
 * 새로 걸리면: 기다리는 결과가 있으면 마감 안 조건으로(그 앱의 settle·until 꼴), 없음을 보는 대기면 까닭과 함께 표에. 대기를 늘려 불안정을 덮지 않는다.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(__dirname, '..');
const SELF = 'tests/sleeps347.test.ts';
/** dir 아래 .ts 전부(저장소 기준 경로, 이름 차례) */
function tsFiles(dir: string): string[] {
  return readdirSync(join(ROOT, dir))
    .sort()
    .flatMap((f) => (statSync(join(ROOT, dir, f)).isDirectory() ? tsFiles(`${dir}/${f}`) : f.endsWith('.ts') ? [`${dir}/${f}`] : []));
}

/** 고정 대기 한 자리: 꼴(글 그대로)·ms·마감 안 조건 고리 안인지·고리 안인지 */
interface Site {
  key: string;
  ms: number;
  cond: boolean;
  loop: boolean;
}
const SITE = /setTimeout\(\s*(?:r|res|resolve|done)\s*,\s*([0-9_]+)\s*\)/g;
const HELPER = /(?:const|let)\s+(\w+)\s*=\s*\((\w+)(?::\s*number)?\)(?::\s*Promise<void>)?\s*=>\s*new Promise\(\(?(\w+)\)?\s*=>\s*setTimeout\(\3,\s*\2\)\)/;
const indent = (l: string): number => l.length - l.trimStart().length;

/** 시험 글 하나 → 고정 대기 자리들(조상은 들여쓰기로 — prettier 꼴) */
function sitesOf(file: string, text: string): Site[] {
  const lines = text.split('\n').map((l) => (/^\s*(?:\/\/|\*|\/\*)/.test(l) ? '' : l));
  const helpers = new Map<string, number>();
  lines.forEach((l, i) => {
    const m = HELPER.exec(l);
    if (m) helpers.set(m[1]!, i);
  });
  const ancestors = (i: number): string[] => {
    const out: string[] = [];
    let k = indent(lines[i]!);
    for (let j = i - 1; j >= 0 && k > 0; j--) {
      const l = lines[j]!;
      if (!l.trim() || indent(l) >= k) continue;
      out.push(l);
      k = indent(l);
    }
    return out;
  };
  const shape = (i: number, col: number): { cond: boolean; loop: boolean } => {
    const before = lines[i]!.slice(0, col);
    const anc = ancestors(i);
    const sameWhile = /\bwhile\s*\(/.test(before);
    const loop = sameWhile || /\bfor\s*\(/.test(before) || anc.some((a) => /^\s*(?:for|while)\s*\(|\bdo\s*\{/.test(a));
    const deadline = lines.slice(Math.max(0, i - 6), i).some((l) => /(?:Date|performance)\.now\(\)\s*\+/.test(l));
    const cond = (sameWhile && /(?:Date|performance)\.now\(\)/.test(before)) || anc.some((a) => /^\s*while\s*\(.*(?:Date|performance)\.now\(\)/.test(a)) || (loop && deadline);
    return { cond, loop };
  };
  const out: Site[] = [];
  lines.forEach((l, i) => {
    for (const m of l.matchAll(SITE)) out.push({ key: `${file} ${m[0]}`, ms: Number(m[1]!.replaceAll('_', '')), ...shape(i, m.index!) });
    for (const [name, at] of helpers) {
      if (at === i) continue;
      for (const m of l.matchAll(new RegExp(`(?<![\\w.])${name}\\(\\s*([0-9_]+)\\s*\\)`, 'g'))) out.push({ key: `${file} ${m[0]}`, ms: Number(m[1]!.replaceAll('_', '')), ...shape(i, m.index!) });
    }
  });
  return out;
}

/** 조건 고리 밖 100 ms 이상 고정 대기(「파일 꼴」 — 같은 꼴은 그 수만큼) → 까닭(347차 판정) */
const LONG: [key: string, why: string][] = [
  ['tests/app/clockjump264.test.ts sleep(400)', '부정 — 몰아 도는 시계에서 거르기 늦춤(160 ms)이 지난 뒤 다시 그림이 더 없음'],
  ['tests/app/entclosest.test.ts setTimeout(r, 100)', '부정 — cancel() 뒤 멈춘 받기가 later를 부르지 않음'],
  ['tests/app/exactbound.test.ts setTimeout(r, 300)', '부정 — 측정 짝이 바뀐 뒤 끝난 받기가 later를 부르지 않음'],
  ['tests/app/ime263.test.ts sleep(400)', '부정 — 입력기 조합 중에는 늦춤(160 ms)이 지나도 거르기 칸을 다시 그리지 않음'],
  ['tests/app/interrupt328.test.ts sleep(170)', '사람 속도 — 잇달아 친 네 글자 뒤 늦춤(160 ms)보다 길게 멈춤'],
  ['tests/app/interrupt328.test.ts sleep(170)', '사람 속도 — 늦춤(160 ms)보다 천천히 친 두 글자(고리 두 번)'],
];
/** 횟수 고리(마감 조건 없는 for·while) 안 고정 대기 → 까닭 */
const LOOPS: [key: string, why: string][] = [
  ['tests/app/interrupt328.test.ts sleep(170)', '사람 속도 — 위 LONG 끝 줄(천천히 친 두 글자)'],
  ['tests/i18n.test.ts setTimeout(resolve,0)', '판단 거리 — 언어 메뉴 누름 뒤 0 ms 네 번(ci-guard 13번 횟수 꼴, 바꿀 후보 — 344차 전부터)'],
  ['tests/i18n.test.ts setTimeout(resolve,0)', '판단 거리 — 위와 같음(둘째 자리)'],
];
/** 조건 고리 밖 고정 대기 ms 합 예산(347차 1,675 + 여유 25) */
const BUDGET_MS = 1_700;

const ALL = tsFiles('tests').filter((f) => f !== SELF);
const SITES = ALL.flatMap((f) => sitesOf(f, readFileSync(join(ROOT, f), 'utf8')));

describe('347차 (B) 시험 속 고정 대기(정적): 긴 고정 대기·횟수 고리 대기는 판정한 표뿐, 합은 예산 안', () => {
  it('조건 고리 밖 100 ms 이상 고정 대기는 표(LONG — 부정·사람 속도)와 같고 까닭이 있다', () => {
    const long = SITES.filter((s) => !s.cond && s.ms >= 100).map((s) => s.key);
    expect(long.sort()).toEqual(LONG.map(([k]) => k).sort());
    expect([...LONG, ...LOOPS].filter(([, why]) => !/^(?:부정|사람 속도|판단 거리) — \S/.test(why))).toEqual([]);
  });

  it('횟수 고리 안 고정 대기는 표(LOOPS)와 같다 — 새 시험은 마감 안 조건으로(ci-guard 13번)', () => {
    expect(SITES.filter((s) => s.loop && !s.cond).map((s) => s.key).sort()).toEqual(LOOPS.map(([k]) => k).sort());
  });

  it('조건 고리 밖 고정 대기 ms 합은 예산 안, 셈이 비지 않음(자리 60 넘음·조건 기다림 15 넘음)', () => {
    const fixed = SITES.filter((s) => !s.cond);
    const total = fixed.reduce((n, s) => n + s.ms, 0);
    expect(total, fixed.filter((s) => s.ms > 0).map((s) => `${s.key} ${s.ms}`).join('\n')).toBeLessThanOrEqual(BUDGET_MS);
    // 567차에 저마다의 settle을 없앤 뒤 75자리 · 조건 24자리(그 전에는 150 · 60을 넘었다)
    expect([SITES.length > 60, SITES.filter((s) => s.cond).length > 15]).toEqual([true, true]);
  });

  it('앱이 조용한지는 저마다의 시계로 재지 않고 idle.ts의 fastApp()으로 본다(567차: 112개 파일이 누를 때마다 그림 두 번과 40 ms를 진짜 시계로 기다렸다)', () => {
    // inp300은 누름에서 다음 그림까지의 진짜 시간을 재는 시험이라 진짜 시계로 기다린다
    expect(ALL.filter((f) => /Date\.now\(\) - last </.test(readFileSync(join(ROOT, f), 'utf8')))).toEqual(['tests/app/inp300.test.ts']);
  });

  it('판정 꼴 자체: settle·until 꼴 쉼은 조건, 시험 안 고정 220 ms·도우미 sleep(400)은 고정, 횟수 고리 0 ms는 고리, 주석은 셈 밖', () => {
    const sample = [
      'const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));',
      'async function settle(): Promise<void> {',
      '  while (Date.now() - last < 40 && Date.now() < end) await new Promise((r) => setTimeout(r, 10));',
      '}',
      'async function until(cond: () => boolean): Promise<void> {',
      '  const end = Date.now() + 3_000;',
      '  while (!cond()) {',
      '    if (Date.now() > end) throw new Error();',
      '    await new Promise((r) => setTimeout(r, 5));',
      '  }',
      '}',
      "it('a', async () => {",
      '  await new Promise((r) => setTimeout(r, 220));',
      '  await sleep(400);',
      '  for (let i = 0; i < 4; i++) await new Promise((resolve) => setTimeout(resolve, 0));',
      '  // await new Promise((r) => setTimeout(r, 999));',
      '});',
    ].join('\n');
    expect(sitesOf('t.ts', sample).map((s) => [s.key, s.ms, s.cond, s.loop])).toEqual([
      ['t.ts setTimeout(r, 10)', 10, true, true],
      ['t.ts setTimeout(r, 5)', 5, true, true],
      ['t.ts setTimeout(r, 220)', 220, false, false],
      ['t.ts sleep(400)', 400, false, false],
      ['t.ts setTimeout(resolve, 0)', 0, false, true],
    ]);
  });
});
