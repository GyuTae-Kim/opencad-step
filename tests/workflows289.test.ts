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

  it('(295차) 한글 글꼴 캐시: PR 휴대폰 검사 두 작업의 받기만 앞 이미지 판 머리(restore-keys)로도 받고, 그 머리는 열쇠의 앞부분(noto-cjk-sans- — 288차 앞 명조 든 noto-cjk-ubuntu… 묶음은 맞지 않음), 남기기·배포 받기·남기기는 정확한 열쇠만', () => {
    // 워크플로를 단계로 나눠 noto-cjk 캐시 단계만(단계 앞 주석은 그 앞 단계 몫 — actions/cache 줄이 없는 단계는 빠짐 — NC 283차 시험 꼴)
    const steps = (f: string): string[] =>
      read(f)
        .split(/\n(?=\s*- (?:name|uses):)/)
        .filter((s) => /noto-cjk/.test(s) && /actions\/cache\/(?:restore|save)@/.test(s));
    const exact = /key: \$\{\{ steps\.glyph-key\.outputs\.key \}\}/;
    const bad: string[] = [];
    const pr = steps('mobile-validation.yml');
    const restores = pr.filter((s) => /cache\/restore@/.test(s));
    if (restores.length !== 2 || restores.some((s) => !exact.test(s) || !/restore-keys: \$\{\{ steps\.glyph-key\.outputs\.prefix \}\}/.test(s)))
      bad.push(`mobile-validation 받기 ${restores.length}곳 — 둘 다 정확한 열쇠 + 앞 머리 restore-keys여야`);
    for (const s of [...pr.filter((x) => /cache\/save@/.test(x)), ...steps('deploy.yml')])
      if (/restore-keys/.test(s) || !exact.test(s)) bad.push(`정확한 열쇠만이어야: ${s.trim().split('\n')[0]}`);
    // 열쇠 단계(두 작업·배포 둘)의 열쇠 = 머리 + 이미지 판: 머리 출력은 PR 두 작업에만, 그 머리는 열쇠 글의 앞부분 그대로(sans 포함)
    const PREFIX = 'echo "prefix=noto-cjk-sans-${ImageOS:-}-$RUNNER_ARCH-" >> "$GITHUB_OUTPUT"';
    const KEY = 'k="noto-cjk-sans-$ImageOS-$RUNNER_ARCH-$ImageVersion"';
    const mv = read('mobile-validation.yml');
    const count = (t: string, s: string): number => t.split(s).length - 1;
    if (count(mv, PREFIX) !== 2 || count(mv, KEY) !== 2) bad.push(`mobile-validation 머리 출력 ${count(mv, PREFIX)}곳·열쇠 ${count(mv, KEY)}곳(둘씩이어야)`);
    if (count(read('deploy.yml'), 'prefix=') || count(read('deploy.yml'), KEY) !== 2) bad.push('deploy.yml: 머리 출력 없이 같은 열쇠 둘이어야');
    const head = /prefix=([^"]+)"/.exec(PREFIX)![1]!.replace('${ImageOS:-}', '$ImageOS');
    const key = /k="([^"]+)"/.exec(KEY)![1]!;
    if (!key.startsWith(head) || key.slice(head.length) !== '$ImageVersion' || !head.startsWith('noto-cjk-sans-')) bad.push(`머리 ${head}가 열쇠 ${key}의 앞부분(이미지 판 앞)이 아님`);
    // 288차 앞 옛 열쇠(명조 든 묶음 — 캐시 목록 noto-cjk-ubuntu26-X64-20261122.9.1)는 새 머리로 맞지 않는다
    if ('noto-cjk-ubuntu26-X64-20261122.9.1'.startsWith(head.replace('$ImageOS', 'ubuntu26').replace('$RUNNER_ARCH', 'X64'))) bad.push('옛 명조 든 열쇠가 머리에 맞음');
    // 앞 판 파일을 받으면(cache-hit false) 스크립트가 캐시 길 — 묶기(새 열쇠로 남기기 표시)는 받은 파일을 풀지 못한 apt 길 안에만
    const sh = readFileSync(join(DIR, '../korean-glyphs.sh'), 'utf8');
    const cacheAt = sh.indexOf('if [ -s "$c/files.tar" ] && sudo tar -xpf "$c/files.tar" -C / && sudo fc-cache -s; then');
    const elseAt = sh.indexOf('\nelse\n', cacheAt);
    const stageAt = sh.indexOf(': > "$bg/glyph-staged"');
    if (!(cacheAt > 0 && elseAt > cacheAt && stageAt > elseAt)) bad.push(`korean-glyphs.sh 캐시 길·묶기 자리: ${cacheAt}·${elseAt}·${stageAt}`);
    expect(bad).toEqual([]);
  });
});
