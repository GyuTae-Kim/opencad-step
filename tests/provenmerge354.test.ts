/**
 * 354차 (B) CI: 병합 직후 배포 판정 감사(NC 343차와 같은 주제 — 재발 막기). main 배포 test 조각의 첫 단계(deploy.yml 「Check whether a pull request already passed
 * these test shards on this tree」 — 312차)는 스쿼시 병합 직후 `commits/{sha}/pulls`(커밋 → PR 색인)가 1~5초 빈 답이면 병합 커밋 첫 줄 끝 「(#N)」의 PR을 읽어
 * 병합됨·기준 main·merge_commit_sha = 이 커밋일 때만 그 머리로 판정을 잇는다(347차 — NC 343 꼴과 같은 확인).
 * - 354차 셈(.runtime/r354 배포 판정 표 — gh 읽기만): 대체 길이 든 347차 뒤 main 배포 7·조각 35 가운데 시험을 다 돈 조각 0(앞 343~346차 4·20 가운데 5 — 본 까닭은
 *   모두 「no pull request merged」), deploy가 build 뒤 기다린 것 2 s(앞 23~38 s). 건너뜀 요약 글이 두 길에서 같아 대체 길 몫은 셀 수 없었다 → 대체 길이 머리를 주면
 *   로그(표준 출력)에 한 줄(354차 — 요약·출력 파일 그대로, workflows289 기대 그대로).
 * - 이 시험: (가) 커밋 글·PR 글(남이 쓴 글)은 env로만 — 모든 워크플로 run 글에 그 `${{ }}` 식 0, HEAD_MESSAGE는 판정 단계 env 한 곳이고 셸은 따옴표 든 "$HEAD_MESSAGE"로만 읽는다.
 *   (나) 판정 셸을 가짜 gh로 — workflows289(347차)는 정해 둔 답 글로 갈래를 보았고, 여기서는 가짜 gh가 API JSON을 받아 단계의 --jq 거르개를 실제 jq로 돌린다
 *   (첫 조회가 병합 안 됨·다른 기준 PR을 거르고 main에 병합된 것을 고름, 대체 길이 병합 안 됨·다른 기준·다른 병합 커밋을 거름), 커밋 글의 $(…)·백틱·;·따옴표가
 *   셸로 풀리지 않음, 대체 길 로그 한 줄, 판정할 수 없으면(조회 실패·JSON 아님·첫 줄 밖 번호) 전처럼 돎(출력 없음).
 * - ci-guard 26번: 출력·요약은 이 시험이 만든 임시 폴더 안 파일(파일 끝에 지움). skips344: 읽는 환경 변수는 PATH뿐·파일 있음 조건 0. jq는 러너 이미지와 로컬(1.7)에 있다.
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

const DIR = join(__dirname, '../.github/workflows');
const FLOWS = readdirSync(DIR)
  .filter((f) => f.endsWith('.yml'))
  .sort();
const read = (f: string): string => readFileSync(join(DIR, f), 'utf8');
const NAME = 'Check whether a pull request already passed these test shards on this tree';
const DEPLOY = read('deploy.yml');
/** deploy.yml test 작업의 판정 단계 글과 그 run: | 셸(들여쓰기 뺌 — workflows289와 같은 꼴) */
const STEP =
  (/\n {2}test:\n([\s\S]*?)(?=\n {2}[a-z-]+:\n|$)/.exec(DEPLOY)?.[1] ?? '').split(/\n(?=\s*- (?:name|uses|run):)/).find((s) => s.includes(`- name: ${NAME}`)) ?? '';
const SCRIPT = /\n {8}run: \|\n((?: {10}.*(?:\n|$))+)/.exec(STEP)?.[1]?.replace(/^ {10}/gm, '') ?? '';

/** 남이 쓴 글을 품는 식(커밋 글·커밋 목록·PR 제목·본문·이슈·댓글·검토·가지 이름) */
const TAINT = /\$\{\{\s*github\.(?:event\.(?:head_commit|commits|pull_request\.(?:title|body)|issue|comment|review)|head_ref)\b[^}]*\}\}/;

/** 그 줄이 run: 블록(셸 글) 안인지 — 줄 자신이 run:이거나 들여쓰기로 거슬러 올라간 첫 부모가 run: | · run: > */
function inRun(lines: string[], i: number): boolean {
  const l = lines[i]!;
  if (/^\s*(?:- )?run:/.test(l)) return true;
  const ind = l.length - l.trimStart().length;
  for (let j = i - 1; j >= 0; j--) {
    const p = lines[j]!;
    if (!p.trim()) continue;
    if (p.length - p.trimStart().length < ind) return /^\s*(?:- )?run: [|>]/.test(p);
  }
  return false;
}

describe('354차 (가) 배포 판정: 남이 쓴 글은 env로만', () => {
  it('워크플로 셋의 run: 글에 커밋 글·PR 글 식(${{ github.event.head_commit… }} 등) 0, HEAD_MESSAGE는 판정 단계 env 한 곳·셸은 "$HEAD_MESSAGE"로만', () => {
    const bad: string[] = [];
    const envAt: string[] = [];
    for (const f of FLOWS) {
      const lines = read(f).split('\n');
      lines.forEach((l, i) => {
        if (TAINT.test(l) && inRun(lines, i)) bad.push(`${f}:${i + 1} run 글에 남이 쓴 글 식: ${l.trim()}`);
        if (/^\s+HEAD_MESSAGE:/.test(l)) envAt.push(`${f}:${l.trim()}`);
      });
    }
    const uses = [...SCRIPT.matchAll(/.?\$\{?HEAD_MESSAGE\}?.?/g)].map((m) => m[0]);
    expect({ bad, envAt, inStep: STEP.includes('HEAD_MESSAGE: ${{ github.event.head_commit.message }}'), uses }).toEqual({
      bad: [],
      envAt: ['deploy.yml:HEAD_MESSAGE: ${{ github.event.head_commit.message }}'],
      inStep: true,
      uses: ['"$HEAD_MESSAGE"'],
    });
    // 판정이 참일 때만 건너뛰는 단계 넷(받기·노드·설치·시험)·판정 실패는 이어 감(continue-on-error) — 판정할 수 없으면 전처럼 돈다(workflows289가 단계마다 본다)
    expect([STEP.includes('continue-on-error: true'), DEPLOY.split("if: steps.proven.outputs.proven != 'true'").length - 1, SCRIPT.length > 500]).toEqual([true, 4, true]);
  });
});

// ───────────────────────── (나) 판정 셸을 가짜 gh로 ─────────────────────────

const temps: string[] = [];
afterAll(() => {
  for (const d of temps.splice(0)) rmSync(d, { recursive: true, force: true });
});

const MERGED = '2026-12-04T15:58:50Z';
/** PR 꼴 JSON(REST pulls·commits/{sha}/pulls 원소) */
const pr = (o: { merged?: boolean; base?: string; merge?: string; head?: string }): Record<string, unknown> => ({
  merged_at: o.merged === false ? null : MERGED,
  base: { ref: o.base ?? 'main' },
  merge_commit_sha: o.merge ?? 'main-sha',
  head: { sha: o.head ?? 'h1' },
});
const RUNS = JSON.stringify({ check_runs: [1, 2, 3, 4, 5].map((k) => ({ name: `test (${k}/5)`, conclusion: 'success' })).concat([{ name: 'build', conclusion: 'success' }]) });

describe('354차 (나) 배포 판정 셸: 실제 jq 거르개·커밋 글 주입·대체 길 로그·판정 실패는 전처럼', () => {
  const dir = mkdtempSync(join(tmpdir(), 'step-provenmerge354-'));
  temps.push(dir);
  writeFileSync(join(dir, 'step.sh'), SCRIPT);
  // gh api <길> --jq <거르개>: 길마다 JSON(환경 변수)을 실제 jq에 — gh의 --jq처럼 글은 따옴표 없이
  writeFileSync(
    join(dir, 'gh'),
    [
      '#!/bin/sh',
      '[ -n "$FAKE_FAIL" ] && exit 1',
      'case "$2" in',
      '  */commits/*/pulls) json=$FAKE_LIST ;;',
      '  */pulls/*) json=$FAKE_PR ;;',
      '  */git/commits/*) json=\'{"tree":{"sha":"t1"}}\' ;;',
      '  */check-runs*) json=$FAKE_RUNS ;;',
      '  *) exit 2 ;;',
      'esac',
      'printf \'%s\\n\' "$json" | jq -r "$4"',
      '',
    ].join('\n'),
    { mode: 0o755 },
  );
  let n = 0;
  /** 판정 셸 한 번 → 「끝 상태 출력 | 요약 | 대체 길 로그」 */
  const sh = (fake: Record<string, string>): string => {
    const out = join(dir, `output-${n}`);
    const sum = join(dir, `summary-${n++}`);
    writeFileSync(out, '');
    writeFileSync(sum, '');
    const env = { PATH: `${dir}:${process.env.PATH ?? ''}`, GITHUB_REPOSITORY: 'o/r', GITHUB_SHA: 'main-sha', SHARDS: '5', GITHUB_OUTPUT: out, GITHUB_STEP_SUMMARY: sum, PWN: join(dir, 'pwned'), HEAD_MESSAGE: '', FAKE_LIST: '[]', FAKE_PR: '{}', FAKE_RUNS: RUNS, ...fake };
    const r = spawnSync('bash', ['--noprofile', '--norc', '-eo', 'pipefail', join(dir, 'step.sh')], { encoding: 'utf8', env, timeout: 20_000 });
    const log = r.stdout.split('\n').filter((l) => l.startsWith('Commit list for ')).join(' / ') || '-';
    return `${r.status} ${readFileSync(out, 'utf8').trim() || '-'} | ${readFileSync(sum, 'utf8').trim() || '-'} | ${log}`;
  };
  const SKIP = 'Test shard skipped: pull request head h1 passed all 5 test shards on the same tree t1';
  const RUN = 'Test shard runs: no pull request merged into main for main-sha';
  const TITLE = '[🐛 fix] 닫을 때 초점을 연 자리로(354차) (#12)\n\n본문 (#99)';
  const VIA = 'Commit list for main-sha was empty; merged pull request #12 from the merge commit title has head h1';

  it('첫 조회: 병합 안 됨·다른 기준 PR을 거르고 main에 병합된 PR 머리로(대체 길 로그 없음), 빈 답이면 대체 길 — 병합됨·기준 main·병합 커밋 = 이 커밋일 때만', () => {
    expect([
      sh({ FAKE_LIST: JSON.stringify([pr({})]) }),
      sh({ FAKE_LIST: JSON.stringify([pr({ merged: false, head: 'x1' }), pr({ base: 'dev', head: 'x2' }), pr({})]) }),
      sh({ FAKE_LIST: JSON.stringify([pr({ merged: false })]) }),
      sh({ HEAD_MESSAGE: TITLE, FAKE_PR: JSON.stringify(pr({})) }),
      sh({ HEAD_MESSAGE: TITLE, FAKE_PR: JSON.stringify(pr({ merged: false })) }),
      sh({ HEAD_MESSAGE: TITLE, FAKE_PR: JSON.stringify(pr({ base: 'dev' })) }),
      sh({ HEAD_MESSAGE: TITLE, FAKE_PR: JSON.stringify(pr({ merge: 'other-sha' })) }),
    ]).toEqual([
      `0 proven=true | ${SKIP} | -`,
      `0 proven=true | ${SKIP} | -`,
      `0 - | ${RUN} | -`,
      `0 proven=true | ${SKIP} | ${VIA}`,
      `0 - | ${RUN} | -`,
      `0 - | ${RUN} | -`,
      `0 - | ${RUN} | -`,
    ]);
  });

  it('커밋 글의 $(…)·백틱·;·따옴표는 셸로 풀리지 않고(만든 파일 0) 첫 줄 끝 번호만 읽는다, 판정할 수 없으면(첫 줄 밖 번호·조회 실패·JSON 아님) 전처럼 돈다', () => {
    const evil = 'x $(touch "$PWN") `touch "$PWN"`; touch "$PWN" \' " (#12)\n$(touch "$PWN")';
    const got = [
      sh({ HEAD_MESSAGE: evil, FAKE_PR: JSON.stringify(pr({})) }),
      sh({ HEAD_MESSAGE: 'fix 고침\n\n(#12)', FAKE_PR: JSON.stringify(pr({})) }),
      sh({ HEAD_MESSAGE: TITLE, FAKE_FAIL: '1' }),
      sh({ FAKE_LIST: '<html>', HEAD_MESSAGE: TITLE, FAKE_PR: JSON.stringify(pr({})) }),
    ];
    // 끝 상태가 0이 아니면 단계 실패 — continue-on-error로 이어 가 판정 출력이 없으니 조각은 전처럼 돈다
    expect(got.map((s) => s.replace(/^[1-9]\d* /, 'fail '))).toEqual([`0 proven=true | ${SKIP} | ${VIA}`, `0 - | ${RUN} | -`, 'fail - | - | -', 'fail - | - | -']);
    expect(readdirSync(dir).filter((f) => f.startsWith('pwned'))).toEqual([]);
  });
});
