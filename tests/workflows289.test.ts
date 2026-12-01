/**
 * 289차(재발 막기 — CI): GitHub 러너가 Node.js 20 판 액션을 Node.js 24로 억지로 돌리며 「Node.js 20 is deprecated」 주석을 남겼다(actions/cache/restore·save@v4,
 * actions/upload-artifact@v4 — 288차 #332와 다른 앱 실행). 워크플로 셋의 uses가 모두 node24 판(action.yml runs.using — 289차에 `gh api …/contents/action.yml`로 확인)인지
 * 보아 옛 판이 다시 들어오지 않게 한다. 그리고 기준 보고서 작업(deploy.yml baseline-reports)이 배포 작업을 기다리지 않고(needs 없음) 이 커밋을 스스로 빌드하는지
 * (289차 — NC 276차 꼴: 전에는 배포 작업이 끝나야 서서 보고서가 밀어 넣은 뒤 12분에 남았다).
 * 워크플로를 글로 읽는다(ci-guard 6번 — 워크플로의 uses·baseline-reports 줄을 바꾸면 이 시험도).
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const DIR = join(__dirname, '../.github/workflows');
const FLOWS = readdirSync(DIR)
  .filter((f) => f.endsWith('.yml'))
  .sort();
const read = (f: string): string => readFileSync(join(DIR, f), 'utf8');

/** node24로 도는 판(289차 확인: cache@v5의 restore·save, upload-artifact@v6(v5는 node20), checkout·setup-node@v5, actions-gh-pages@v4) */
const NODE24 = new Set(['actions/checkout@v5', 'actions/setup-node@v5', 'actions/cache/restore@v5', 'actions/cache/save@v5', 'actions/upload-artifact@v6', 'peaceiris/actions-gh-pages@v4']);

describe('289차 워크플로(소스 글)', () => {
  it('uses는 모두 node24 판 — Node.js 20 판(cache@v4·upload-artifact@v4·v5 등)이나 표 밖 액션이 들어오면 실패(새 액션은 runs.using을 보고 표에)', () => {
    const uses = FLOWS.map((f) => [f, [...read(f).matchAll(/^\s*(?:- )?uses: (\S+)/gm)].map((m) => m[1]!)] as const);
    const bad = uses.flatMap(([f, list]) => list.filter((u) => !NODE24.has(u)).map((u) => `${f}: ${u}`));
    expect([FLOWS, uses.every(([, list]) => list.length > 0), bad], bad.join('\n')).toEqual([['ci.yml', 'deploy.yml', 'mobile-validation.yml'], true, []]);
  });

  it('기준 보고서 작업은 배포 작업을 기다리지 않고(needs 없음) 이 커밋을 vite build로 스스로 빌드한다 — 배포 작업이 남기는 빌드 캐시를 받지 않는다', () => {
    const job = /\n {2}baseline-reports:\n([\s\S]*?)(?=\n {2}[a-z-]+:\n|$)/.exec(read('deploy.yml'))?.[1] ?? '';
    expect([job.length > 0, /^\s*needs:/m.test(job), job.includes('run: npx vite build'), job.includes('key: mobile-baseline-${{ github.sha }}')]).toEqual([true, false, true, false]);
  });
});
