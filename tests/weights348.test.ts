/**
 * 348차 (B) CI: 시험 무게표 낡음 감사(NC 337차와 같은 주제 — 재발 막기 정적 시험). CI 시험 작업은 `vitest run --shard=i/5`로 파일을 나누고, 순서기(tests/weighted-sequencer.ts)는
 * tests/shard-weights.json의 파일 무게(ms)에 파일마다 여는 비용 600 ms를 더해 무거운 것부터 지금 가장 가벼운 조각에 넣는다 — 표에 없는 파일은 표의 가운데 값.
 * 표가 낡으면(무게 없는 새 파일이 쌓이거나 무게가 실제와 크게 어긋나면) 한 조각이 길어져 PR 시간을 쥔다.
 * - 348차 셈(README 개발 348차 (B) 표): 342~347차 PR 실행 여섯 — 흉내 배정이 여섯 번 모두 CI 실제 배정과 같음, 무게 열쇠 235·시험 파일 254·무게 없는 19(실제 합 8.8 s)·
 *   없는 파일 무게 0, 실제/무게 최대 workflows289 4.63배·최소 motion306 0.29배(ci-guard 10번 「로컬 × 2.5」로 넣은 실제 앱 시험이 CI에서 그 0.3~0.5배),
 *   조각 실제 합 최장 평균 77.2 s·최장-최단 평균 20.9 s → 새 표(여섯 번 파일마다 가장 긴 값 — 14번, 열쇠 254)를 하나 빼고 흉내 내면 65.8 s·5.0 s.
 * - 이 시험: 표 열쇠는 모두 있는 시험 파일(없는 파일 무게 0)·`tests/…test.ts` 꼴·jq -S 차례·양의 정수, 무게 없는 시험 파일은 MAX_UNWEIGHTED 이하
 *   (넘으면 최근 PR 여럿의 파일마다 가장 긴 시간으로 표를 새로 — 14번), 순서기 꼴(무게 + 600·가운데 값) 그대로.
 * - 26번: 자식 셸 없음(파일 글만 읽는다). skips344: 환경 변수·파일 있음 조건 없음.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(__dirname, '..');
const read = (f: string): string => readFileSync(join(ROOT, f), 'utf8');
/** dir 아래 파일 전부(저장소 기준 경로, 이름 차례) */
function walk(dir: string): string[] {
  return readdirSync(join(ROOT, dir))
    .sort()
    .flatMap((f) => (statSync(join(ROOT, dir, f)).isDirectory() ? walk(`${dir}/${f}`) : [`${dir}/${f}`]));
}
/** vite include(`tests/**\/*.test.ts`)에 드는 시험 파일 */
const FILES = walk('tests').filter((f) => /\.test\.ts$/.test(f));
const WEIGHTS = JSON.parse(read('tests/shard-weights.json')) as Record<string, number>;
/** 무게 없는 시험 파일 상한(348차 새 표 뒤 2 — 새 파일은 로컬 2초를 넘을 때만 10번으로 더하므로 빠른 새 시험이 쌓인다) */
const MAX_UNWEIGHTED = 12;

describe('348차 시험 무게표', () => {
  it('표 열쇠는 모두 있는 시험 파일(없는 파일 무게 0)이고 jq -S 차례·양의 정수', () => {
    const files = new Set(FILES);
    const keys = Object.keys(WEIGHTS);
    expect(keys.length).toBeGreaterThan(200);
    expect(keys.filter((k) => !files.has(k))).toEqual([]);
    expect(keys).toEqual([...keys].sort());
    expect(Object.entries(WEIGHTS).filter(([, v]) => !Number.isInteger(v) || v < 1)).toEqual([]);
  });

  it(`무게 없는 시험 파일은 ${MAX_UNWEIGHTED}개 이하 — 넘으면 최근 PR 여럿의 파일마다 가장 긴 시간으로 표를 새로(ci-guard 14번)`, () => {
    const unweighted = FILES.filter((f) => !(f in WEIGHTS));
    expect(unweighted.length, `무게 없는 시험 파일 ${unweighted.length}:\n${unweighted.join('\n')}`).toBeLessThanOrEqual(MAX_UNWEIGHTED);
  });

  it('순서기 꼴 그대로: 파일마다 무게 + 600 ms, 표에 없는 파일은 가운데 값(이 꼴로 흉내 낸 배정이 CI 실제 배정과 같았다)', () => {
    const src = read('tests/weighted-sequencer.ts');
    expect([/const PER_FILE_MS = 600;/.test(src), /known\[Math\.floor\(known\.length \/ 2\)\]/.test(src), /\(weights\[key\] \?\? fallback\) \+ PER_FILE_MS/.test(src)]).toEqual([true, true, true]);
  });
});
