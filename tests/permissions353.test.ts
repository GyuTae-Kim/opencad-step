/**
 * 353차 (B) 워크플로 토큰 권한 감사(공통 기준 NC 342 — 재발 막기, 정적). 작업마다 받는 GITHUB_TOKEN 권한(작업 permissions, 없으면 워크플로 맨 위 것)이
 * 그 작업이 실제로 쓰는 것과 같은지(넘침·모자람 0), 쓰기 권한은 까닭 있는 작업만, 권한이 커지는 이벤트(pull_request_target·workflow_run) 0,
 * 토큰을 로그에 남길 수 있는 꼴(set -x·printenv·env 덤프·토큰 echo) 0, 토큰은 env GH_TOKEN·with github_token으로만 넘긴다.
 * 353차 결과: 작업 8 모두 맞음(넘침 0·모자람 0) — 워크플로 바꿈 0. 맨 위 권한을 그대로 받는 작업 둘(validate-mobile read·deploy write).
 * deploy.yml 맨 위 contents: write를 deploy 작업으로 옮기는 것은 PR에서 검증할 수 없어 사용자 결정 거리(README 개발 353차 표).
 * 캐시·산출물 actions(actions/cache·upload-artifact)는 러너 토큰(ACTIONS_RUNTIME_TOKEN)을 써서 GITHUB_TOKEN 권한이 들지 않는다 — 셈 밖.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(__dirname, '..');
const DIR = join(ROOT, '.github/workflows');
const read = (f: string): string => readFileSync(join(DIR, f), 'utf8');

type Perms = Record<string, 'read' | 'write'>;

/** 들여쓰기 ind칸 아래 「이름: 값」 줄 묶음 → 표(주석 줄 건너뜀) */
function block(text: string, head: RegExp, ind: number): Perms | null {
  const m = head.exec(text);
  if (!m) return null;
  const out: Perms = {};
  for (const line of text.slice(m.index + m[0].length).split('\n')) {
    if (/^\s*#/.test(line)) continue;
    const kv = new RegExp(`^ {${ind}}([a-z-]+): (read|write|none)\\s*$`).exec(line);
    if (!kv) break;
    if (kv[2] !== 'none') out[kv[1]!] = kv[2] as 'read' | 'write';
  }
  return out;
}

/** 워크플로 → 작업 이름마다 작업 글 */
function jobsOf(text: string): Map<string, string> {
  const jobs = text.split(/\njobs:\n/)[1] ?? '';
  const out = new Map<string, string>();
  for (const m of jobs.matchAll(/^ {2}([a-z][a-z0-9_-]*):\n([\s\S]*?)(?=^ {2}[a-z][a-z0-9_-]*:\n|(?![\s\S]))/gm)) out.set(m[1]!, m[2]!);
  return out;
}

/** 작업이 받는 권한: 작업 permissions, 없으면 워크플로 맨 위 permissions */
function granted(text: string, job: string): { perms: Perms; inherits: boolean } {
  const own = block(job, /^ {4}permissions:\n/m, 6);
  return own ? { perms: own, inherits: false } : { perms: block(text, /^permissions:\n/m, 2) ?? {}, inherits: true };
}

/** 작업 글에서 실제로 쓰는 권한(쓰기가 읽기를 덮음) */
const USES: [RegExp, string, 'read' | 'write', string][] = [
  [/uses: actions\/checkout@/, 'contents', 'read', '저장소 받기(checkout)'],
  [/\/git\/commits\//, 'contents', 'read', 'git 커밋 트리 읽기(gh api git/commits)'],
  [/repos\/\$GITHUB_REPOSITORY\/actions\/|gh run (?:list|view)\b/, 'actions', 'read', '실행·작업 목록 읽기(gh api actions/runs·gh run)'],
  [/\/commits\/[^\s"']*\/pulls|\/pulls\/\$/, 'pull-requests', 'read', '병합 PR 읽기(gh api commits/…/pulls·pulls/n)'],
  [/check-runs/, 'checks', 'read', 'PR 머리 검사 결과 읽기(gh api check-runs)'],
  [/uses: peaceiris\/actions-gh-pages@/, 'contents', 'write', 'gh-pages 가지에 밀기'],
];
function needed(job: string): Perms {
  const out: Perms = {};
  for (const [re, scope, level] of USES) if (re.test(job) && out[scope] !== 'write') out[scope] = level;
  return out;
}

/** 353차 권한 표: 워크플로 → 이벤트·작업마다 받는 권한(맨 위 것을 그대로 받으면 inherits) */
const TABLE: Record<string, { on: string[]; jobs: Record<string, { perms: Perms; inherits?: true }> }> = {
  'ci.yml': {
    on: ['pull_request', 'workflow_dispatch'],
    jobs: {
      test: { perms: { contents: 'read', actions: 'read' } },
      triage: { perms: { actions: 'read' } },
    },
  },
  'deploy.yml': {
    on: ['push', 'workflow_dispatch'],
    jobs: {
      build: { perms: { contents: 'read' } },
      test: { perms: { contents: 'read', checks: 'read', 'pull-requests': 'read' } },
      deploy: { perms: { contents: 'write' }, inherits: true },
      'baseline-reports': { perms: { contents: 'read' } },
    },
  },
  'mobile-validation.yml': {
    on: ['pull_request'],
    jobs: {
      'validate-mobile': { perms: { contents: 'read' }, inherits: true },
      'browser-check': { perms: { contents: 'read', actions: 'read' } },
    },
  },
};
/** 쓰기 권한을 받는 작업 → 까닭 */
const WRITE_OK: Record<string, string> = { 'deploy.yml deploy contents': 'peaceiris/actions-gh-pages가 gh-pages 가지에 민다(배포) — 맨 위 write를 그대로 받음(옮기기는 결정 거리)' };
/** 토큰을 넘기는 작업 → 넘기는 꼴(env GH_TOKEN·with github_token) */
const TOKEN_JOBS = ['ci.yml test', 'ci.yml triage', 'deploy.yml test', 'deploy.yml deploy', 'mobile-validation.yml browser-check'];

const FILES = readdirSync(DIR).filter((f) => f.endsWith('.yml')).sort();

describe('353차 (B) 워크플로 토큰 권한', () => {
  it('워크플로·작업 목록이 표와 같고, 작업마다 받는 권한이 표와 같다(새 작업·새 권한은 판정과 함께 표에)', () => {
    expect(FILES).toEqual(Object.keys(TABLE).sort());
    const bad: string[] = [];
    let jobs = 0;
    for (const f of FILES) {
      const text = read(f);
      const want = TABLE[f]!.jobs;
      const got = jobsOf(text);
      expect([...got.keys()].sort(), f).toEqual(Object.keys(want).sort());
      for (const [name, job] of got) {
        jobs++;
        const g = granted(text, job);
        if (JSON.stringify(Object.entries(g.perms).sort()) !== JSON.stringify(Object.entries(want[name]!.perms).sort())) bad.push(`${f} ${name}: 받음 ${JSON.stringify(g.perms)} ≠ 표 ${JSON.stringify(want[name]!.perms)}`);
        if (g.inherits !== !!want[name]!.inherits) bad.push(`${f} ${name}: 맨 위 권한을 그대로 받음 ${g.inherits} ≠ 표`);
      }
    }
    expect(jobs).toBe(8);
    expect(bad, bad.join('\n')).toEqual([]);
  });

  it('작업마다 받는 권한 = 실제로 쓰는 권한(넘침 0·모자람 0), 쓰기는 까닭 있는 작업만, read-all·write-all 0', () => {
    const over: string[] = [];
    const short: string[] = [];
    const writes: string[] = [];
    for (const f of FILES) {
      const text = read(f);
      expect(text, f).not.toMatch(/permissions:\s*(?:read-all|write-all)/);
      for (const [name, job] of jobsOf(text)) {
        const g = granted(text, job).perms;
        const n = needed(job);
        for (const [s, l] of Object.entries(g)) {
          if (!n[s]) over.push(`${f} ${name}: ${s}: ${l} — 쓰는 곳 없음`);
          else if (l === 'write' && n[s] === 'read') over.push(`${f} ${name}: ${s}: write — 읽기만 씀`);
          if (l === 'write') writes.push(`${f} ${name} ${s}`);
        }
        for (const [s, l] of Object.entries(n)) if (!g[s] || (l === 'write' && g[s] !== 'write')) short.push(`${f} ${name}: ${s}: ${l} 필요 — 받음 ${g[s] ?? '없음'}`);
      }
    }
    expect(over, `넘침:\n${over.join('\n')}`).toEqual([]);
    expect(short, `모자람:\n${short.join('\n')}`).toEqual([]);
    expect(writes).toEqual(Object.keys(WRITE_OK));
  });

  it('권한이 커지는 이벤트(pull_request_target·workflow_run) 0 — 이벤트가 표와 같다', () => {
    for (const f of FILES) {
      const text = read(f);
      const on = /^on:\n((?:(?: {2}.*)?\n)+?)(?=^\S)/m.exec(text)?.[1] ?? '';
      const events = [...on.matchAll(/^ {2}([a-z_]+):/gm)].map((m) => m[1]!);
      expect(events, f).toEqual(TABLE[f]!.on);
      expect(text, f).not.toMatch(/pull_request_target|workflow_run/);
    }
  });

  it('토큰을 로그에 남길 수 있는 꼴 0(set -x·printenv·env 덤프·토큰 echo·디버그 켜기), 토큰은 env GH_TOKEN·with github_token으로 표의 작업만', () => {
    const LEAK = /set -x|set -o xtrace|printenv|^\s*(?:run: )?env\s*$|\benv\s*\||echo[^\n]*\$\{?(?:GH_TOKEN|GITHUB_TOKEN)|echo[^\n]*\$\{\{\s*(?:secrets\.|github\.token)|ACTIONS_STEP_DEBUG|ACTIONS_RUNNER_DEBUG/m;
    const scripts = readdirSync(join(ROOT, '.github')).filter((f) => f.endsWith('.sh'));
    expect(scripts.length).toBeGreaterThan(0);
    for (const s of scripts) expect(readFileSync(join(ROOT, '.github', s), 'utf8'), s).not.toMatch(LEAK);
    const users: string[] = [];
    for (const f of FILES) {
      const text = read(f);
      expect(text, f).not.toMatch(LEAK);
      for (const [name, job] of jobsOf(text)) {
        const lines = job.split('\n').filter((l) => /github\.token|secrets\.GITHUB_TOKEN/.test(l));
        if (!lines.length) continue;
        users.push(`${f} ${name}`);
        for (const l of lines) expect(l.trim(), `${f} ${name}`).toMatch(/^(?:GH_TOKEN: \$\{\{ github\.token \}\}|github_token: \$\{\{ secrets\.GITHUB_TOKEN \}\})$/);
      }
    }
    expect(users).toEqual(TOKEN_JOBS);
  });
});
