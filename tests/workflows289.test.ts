/**
 * 289차(재발 막기 — CI): GitHub 러너가 Node.js 20 판 액션을 Node.js 24로 억지로 돌리며 「Node.js 20 is deprecated」 주석을 남겼다(actions/cache/restore·save@v4,
 * actions/upload-artifact@v4 — 288차 #332와 다른 앱 실행). 워크플로 셋의 uses가 모두 node24 판(action.yml runs.using — 289차에 `gh api …/contents/action.yml`로 확인)인지
 * 보아 옛 판이 다시 들어오지 않게 한다. 그리고 기준 보고서 작업(deploy.yml baseline-reports)이 배포 작업을 기다리지 않고(needs 없음) 이 커밋을 스스로 빌드하는지
 * (289차 — NC 276차 꼴: 전에는 배포 작업이 끝나야 서서 보고서가 밀어 넣은 뒤 12분에 남았다).
 * 워크플로를 글로 읽는다(ci-guard 6번 — 워크플로의 uses·baseline-reports 줄을 바꾸면 이 시험도).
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

/**
 * node24로 도는 판(289차 확인: cache@v5의 restore·save, upload-artifact@v6(v5는 node20), checkout·setup-node@v5, actions-gh-pages@v4).
 * 494차: 제3자 액션 actions-gh-pages는 v4(= v4.1.0) 태그가 가리키는 전체 커밋 SHA로 고정(같은 커밋 — node24 그대로; 아래 THIRD_PARTY)
 */
const NODE24 = new Set(['actions/checkout@v5', 'actions/setup-node@v5', 'actions/cache/restore@v5', 'actions/cache/save@v5', 'actions/upload-artifact@v6', 'peaceiris/actions-gh-pages@84c30a85c19949d7eee79c4ff27748b70285e453']);
/**
 * 494차(README 362차 표 — SHA 고정은 리드 결정 거리였음): GitHub 문서 「Secure use reference」 · 「Using third-party actions」 — 「Pin references to actions to a commit SHA
 * in your workflow files」(태그는 옮기거나 지울 수 있음)·SHA는 그 액션 저장소의 것인지 확인. 제3자(GitHub 소유 `actions/*` 밖) uses는 전체 40자 SHA + 판 덧말(`# vX.Y.Z`)만 —
 * 표: 액션 → [SHA, 판](494차 `gh api` — tags·git/ref/tags/v4.1.0(주석 태그)·git/tags → commit, v4와 같은 커밋). actions/*는 주판 태그 그대로(362차 표 — 서비스와 짝)
 */
const THIRD_PARTY: [action: string, sha: string, version: string][] = [['peaceiris/actions-gh-pages', '84c30a85c19949d7eee79c4ff27748b70285e453', 'v4.1.0']];

describe('289차 워크플로(소스 글)', () => {
  it('uses는 모두 node24 판 — Node.js 20 판(cache@v4·upload-artifact@v4·v5 등)이나 표 밖 액션이 들어오면 실패(새 액션은 runs.using을 보고 표에)', () => {
    const uses = FLOWS.map((f) => [f, [...read(f).matchAll(/^\s*(?:- )?uses: (\S+)/gm)].map((m) => m[1]!)] as const);
    const bad = uses.flatMap(([f, list]) => list.filter((u) => !NODE24.has(u)).map((u) => `${f}: ${u}`));
    expect([FLOWS, uses.every(([, list]) => list.length > 0), bad], bad.join('\n')).toEqual([['ci.yml', 'deploy.yml', 'mobile-validation.yml'], true, []]);
  });

  it.each(THIRD_PARTY)('494차 제3자 액션 %s — 전체 커밋 SHA %s로 고정·뒤에 판 덧말 %s(태그·주판 꼴 0)', (action, sha, version) => {
    const lines = FLOWS.flatMap((f) => read(f).split('\n').filter((l) => l.includes(`uses: ${action}@`)).map((l) => `${f}: ${l.trim()}`));
    const others = FLOWS.flatMap((f) => [...read(f).matchAll(/^\s*(?:- )?uses: (\S+)/gm)].map((m) => m[1]!)).filter((u) => !u.startsWith('actions/') && !THIRD_PARTY.some(([a]) => u.startsWith(`${a}@`)));
    expect([lines.length > 0, lines.filter((l) => !l.endsWith(`uses: ${action}@${sha} # ${version}`)), /^[0-9a-f]{40}$/.test(sha), others]).toEqual([true, [], true, []]);
  });

  // 301차: 빌드 캐시는 300차부터 build 작업이 남긴다 — 단계 이름·주석의 「배포 작업(deploy job)의 빌드」를 맞췄다(동작 그대로)
  it('기준 보고서 작업은 다른 작업을 기다리지 않고(needs 없음) 이 커밋을 vite build로 스스로 빌드한다 — build 작업이 남기는 빌드 캐시를 받지 않는다', () => {
    const job = /\n {2}baseline-reports:\n([\s\S]*?)(?=\n {2}[a-z-]+:\n|$)/.exec(read('deploy.yml'))?.[1] ?? '';
    expect([job.length > 0, /^\s*needs:/m.test(job), job.includes('run: npx vite build'), job.includes('key: mobile-baseline-${{ github.sha }}')]).toEqual([true, false, true, false]);
    expect([job.includes("- name: Build this commit for the baseline (the build job's vite build)"), /deploy job's vite build|배포 작업의 npm run build|배포 작업이 남기는 빌드/.test(read('deploy.yml'))]).toEqual([true, false]);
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

  it('(300차) main 배포: 시험은 PR과 같은 조각(test — ci.yml과 같은 행렬·명령) ∥ 빌드(build) → 올리기(deploy — needs 둘, 같은 커밋 열쇠의 빌드를 받고 없으면 실패), build·test 권한은 읽기만, 글꼴 단계는 올리기 뒤', () => {
    const job = (f: string, name: string): string => new RegExp(`\\n {2}${name}:\\n([\\s\\S]*?)(?=\\n {2}[a-z-]+:\\n|$)`).exec(read(f))?.[1] ?? '';
    const [build, test, deploy, ci] = [job('deploy.yml', 'build'), job('deploy.yml', 'test'), job('deploy.yml', 'deploy'), job('ci.yml', 'test')];
    const bad: string[] = [];
    if (!build || !test || !deploy || !ci) bad.push(`작업 없음: build ${!!build} · test ${!!test} · deploy ${!!deploy} · ci test ${!!ci}`);
    if (!/^ {4}needs: \[build, test\]$/m.test(deploy)) bad.push('deploy가 needs [build, test]가 아님');
    // 조각: ci.yml과 같은 행렬·같은 명령, 나눔 수 = 행렬 수
    const list = (j: string): string | undefined => /^\s*shard: (\[[^\]]*\])$/m.exec(j)?.[1];
    const run = (j: string): string | undefined => /^\s*- run: (npx vitest run --shard=.+)$/m.exec(j)?.[1];
    const n = list(test)?.split(',').length ?? 0;
    if (!list(test) || list(test) !== list(ci)) bad.push(`조각 행렬이 다름: deploy ${list(test)} · ci ${list(ci)}`);
    if (!run(test) || run(test) !== run(ci) || !run(test)!.endsWith(`/${n}`)) bad.push(`시험 명령이 다름: deploy ${run(test)} · ci ${run(ci)} · 조각 ${n}`);
    if (!/^ {4}timeout-minutes: \d+$/m.test(test) || !test.includes('name: Note the runner CPU')) bad.push('test 조각 작업에 timeout-minutes·러너 정보 줄이 없음');
    if (/^\s*- run: npm test$/m.test(read('deploy.yml'))) bad.push('deploy.yml에 한 러너 전체 시험(npm test)이 남음');
    // 빌드 넘기기: build가 남긴 열쇠 = deploy가 받는 열쇠(휴대폰 검사가 받는 그 열쇠 — 없으면 실패)
    const KEY = 'key: mobile-baseline-${{ github.sha }}';
    if (!build.includes('uses: actions/cache/save@v5') || !build.includes(KEY)) bad.push('build가 mobile-baseline-<커밋> 열쇠로 남기지 않음');
    const restore = deploy.split(/\n(?=\s*- (?:name|uses):)/).find((s) => s.includes('uses: actions/cache/restore@v5') && s.includes('path: dist'));
    if (!restore?.includes(KEY) || !restore.includes('fail-on-cache-miss: true')) bad.push('deploy가 같은 열쇠로 받지 않거나 fail-on-cache-miss가 아님');
    // 권한: build·test는 읽기만(쓰기는 deploy — 워크플로 기본값 contents: write)
    for (const [name, j] of [['build', build], ['test', test]] as const) if (!/^ {4}permissions:\n {6}contents: read$/m.test(j) || /write/.test(j)) bad.push(`${name} 권한이 읽기만이 아님`);
    // 글꼴 캐시 단계는 올리기 뒤(이미지 판이 바뀐 첫 실행의 apt 길이 올리기를 막지 않게 — 289차)
    const order = ['name: Restore this commit', 'name: Publish dist to gh-pages', 'name: Pick the Korean glyph cache key', 'name: Save the Korean glyph files'].map((s) => deploy.indexOf(s));
    if (order.some((x, i) => x < 0 || (i > 0 && x < order[i - 1]!))) bad.push(`deploy 단계 차례(받기 → 올리기 → 글꼴): ${order.join('·')}`);
    expect(bad).toEqual([]);
  });

  // 306차(CI 도구 판 고정 감사): 실행 때 npm으로 까는 도구는 정확한 판(x.y.z) — 범위·latest면 새 판이 나온 날 코드 바뀜 없이 모든 PR의 휴대폰 검사가 깨질 수 있다
  // (@playwright/cli는 0.x — 명령줄 꼴·출력이 판마다 바뀔 수 있다; 306차 전에는 판 없이 latest — 그날 실행이 깐 0.1.25로 고정). 판을 올릴 때는 이 표도 함께.
  // npx는 package.json에 든 꾸러미(잠금 파일 판)만 — 없는 꾸러미는 그때 최신을 받는다
  it('(306차) 실행 때 까는 npm 도구는 정확한 판(lighthouse 13.5.0 둘 · @playwright/cli 0.1.25 하나), npx는 잠금 파일에 든 꾸러미만', () => {
    const pkg = JSON.parse(readFileSync(join(DIR, '../../package.json'), 'utf8')) as { dependencies?: Record<string, string>; devDependencies?: Record<string, string> };
    const local = new Set([...Object.keys(pkg.dependencies ?? {}), ...Object.keys(pkg.devDependencies ?? {})]);
    const got: string[] = [];
    const bad: string[] = [];
    for (const f of FLOWS)
      read(f)
        .split('\n')
        .forEach((ln, i) => {
          if (/^\s*#/.test(ln)) return;
          const inst = /npm (?:install|i) ([^;']*)/.exec(ln);
          if (inst)
            for (const m of inst[1]!.matchAll(/(?:^|\s)((?:@[a-z0-9-]+\/)?[a-z][a-z0-9.-]*(?:@[^\s;'"]*)?)(?=\s|$)/g)) {
              got.push(`${f}: ${m[1]}`);
              if (!/@\d+\.\d+\.\d+$/.test(m[1]!.replace(/^@/, ''))) bad.push(`${f}:${i + 1} 판이 정확하지 않음 — ${m[1]}`);
            }
          for (const m of ln.matchAll(/(?:^|[\s(])npx ([^\s;'"]+)/g)) if (!local.has(m[1]!.replace(/@\d[^\s]*$/, ''))) bad.push(`${f}:${i + 1} npx가 package.json 밖 꾸러미를 받음 — ${m[1]}`);
        });
    expect([got, bad], bad.join('\n')).toEqual([['deploy.yml: lighthouse@13.5.0', 'mobile-validation.yml: lighthouse@13.5.0', 'mobile-validation.yml: @playwright/cli@0.1.25'], []]);
  });

  // 307차(작업 시간 제한 감사): 작업 단위 timeout-minutes가 없으면 GitHub 기본 360분 — 새지 않는 시계·워커·lighthouse가 걸리면 PR 검사가 여섯 시간 노란 채로 러너를 쥔다.
  // 없던 셋(ci.yml test·deploy.yml build·deploy)은 최근 다섯 실행의 가장 긴 시간 × 3 이상(올림, 최소 10분)으로 더했고, 작업 제한은 그 안 단계 제한보다 크다
  // (deploy의 글꼴 깔기 단계 15분 → 작업 20분 — ci-guard 20번 「작업 끊기는 그보다 넉넉히」). 새 작업을 더하면 이 표에도 값을 더한다
  it('(307차) 모든 작업에 작업 단위 시간 제한(표) — 그 작업 안 단계 제한보다 크다', () => {
    const got: string[] = [];
    const bad: string[] = [];
    for (const f of FLOWS) {
      const jobs = read(f).split(/\njobs:\n/)[1] ?? '';
      for (const m of jobs.matchAll(/^ {2}([a-z][a-z0-9_-]*):\n([\s\S]*?)(?=^ {2}[a-z][a-z0-9_-]*:\n|(?![\s\S]))/gm)) {
        const job = /^ {4}timeout-minutes: (\d+)$/m.exec(m[2]!)?.[1];
        const steps = [...m[2]!.matchAll(/^ {8}timeout-minutes: (\d+)$/gm)].map((x) => Number(x[1]));
        got.push(`${f} ${m[1]} ${job ?? '없음'}`);
        if (job && steps.some((s) => s >= Number(job))) bad.push(`${f} ${m[1]}: 작업 ${job}분 ≤ 단계 ${Math.max(...steps)}분`);
      }
    }
    expect([got, bad], bad.join('\n')).toEqual([
      [
        'ci.yml test 10',
        // 337차: 조각 가르기(작업 목록 받기 최대 넷 + 기다림 15초 셋 — 1분 안팎) — NC 326차와 같은 5분
        'ci.yml triage 5',
        'deploy.yml build 10',
        'deploy.yml test 15',
        // 311차: 맨 끝 실제 사이트 확인 단계(15분)를 더해 20 → 35(글꼴 깔기 15 + 확인 15 + 앞 단계)
        'deploy.yml deploy 35',
        'deploy.yml baseline-reports 20',
        'mobile-validation.yml validate-mobile 25',
        'mobile-validation.yml browser-check 20',
      ],
      [],
    ]);
  });

  // 309차(실패 진단 감사): 까닭이 작업 요약·검사 주석에 바로 보이지 않던 갈래 — 후보 빌드·두 검사(주석이 「exit code 1」뿐 — 201차), 도구 기다림 시간 끊기(뒤 기록이 사라짐),
  // 휴대폰 browser-check(아티팩트 없음) — 에 실패한 실행에서만 도는 단계를 더했다. 성공 실행은 건너뛰어 덮는 일·측정·시간 그대로: 새 단계·아티팩트는 if: failure(),
  // 아티팩트는 보존 7일. 후보 빌드 명령은 그대로 두고 사본만(tee — bash -eo pipefail이라 실패 코드 그대로)
  it('(309차) 실패 진단: 휴대폰 검사 두 작업은 실패한 실행에서만 까닭(오류 줄·뒤 도구 기록 끝)을 작업 요약에, browser-check는 작은 아티팩트(7일), 후보 빌드는 같은 명령의 사본', () => {
    const mv = read('mobile-validation.yml');
    const job = (name: string): string => new RegExp(`\\n {2}${name}:\\n([\\s\\S]*?)(?=\\n {2}[a-z-]+:\\n|$)`).exec(mv)?.[1] ?? '';
    const steps = (j: string): string[] => j.split(/\n(?=\s*- (?:name|uses):)/);
    const bad: string[] = [];
    for (const name of ['validate-mobile', 'browser-check']) {
      const diag = steps(job(name)).filter((s) => /^\s*if: failure\(\)$/m.test(s) && /GITHUB_STEP_SUMMARY/.test(s));
      if (diag.length !== 1 || !diag[0]!.includes('"$RUNNER_TEMP"/bg/*.log') || !diag[0]!.includes('tail -n 20')) bad.push(`${name}: 실패 진단 단계(요약에 뒤 도구 기록 끝) ${diag.length}개`);
    }
    const build = steps(job('validate-mobile')).find((s) => s.includes('- name: Build the candidate'));
    if (!build?.includes('shell: bash') || !build.includes('run: (npx vite build && npm run check:seo && npm run check:i18n) 2>&1 | tee "$RUNNER_TEMP/candidate-build.log"')) bad.push('후보 빌드: 같은 명령의 사본(bash pipefail·tee)이 아님');
    if (!job('validate-mobile').includes('::error title=Candidate build::')) bad.push('후보 빌드 오류 줄을 검사 주석으로 내지 않음');
    // 새 아티팩트는 실패 때만(성공 실행 시간 그대로)·보존 7일, 늘 올리던 사전 기록·휴대폰 보고서는 그대로.
    // 328차(산출물 올리기 감사): 수정일 기록(content-history)은 받아 쓰는 곳 0(받아 내리는 단계는 주석 아닌 줄에 0)이라 보관만 7일, 휴대폰 보고서는 309차 표의 실패 진단 자리라 기본 그대로
    const uploads = FLOWS.flatMap((f) =>
      steps(read(f))
        .filter((s) => /uses: actions\/upload-artifact@/.test(s))
        .map((s) => [f, /^\s*if: (.+)$/m.exec(s)?.[1] ?? '없음', /name: (\S+)/.exec(s.split('with:')[1] ?? '')?.[1], /retention-days: (\d+)/.exec(s)?.[1] ?? '기본'].join(' ')),
    );
    const takers = FLOWS.flatMap((f) => read(f).split('\n').filter((l) => !/^\s*#/.test(l) && /download-artifact/.test(l)));
    expect([uploads, takers, bad], bad.join('\n')).toEqual([['mobile-validation.yml 없음 content-history 7', 'mobile-validation.yml always() mobile-validation 기본', 'mobile-validation.yml failure() browser-check 7'], [], []]);
  });

  // 310차(main 배포 실패가 묻히지 않게 — NC 299차 꼴): 307차 main 배포 47054075836 첫 시도가 시험 조각 흔들림으로 실패해 사이트가 306차 판에 약 32분 남았는데
  // PR 검사·작업 요약 어디에도 보이지 않았다. PR 휴대폰 검사 browser-check(임계 경로 밖)가 끝난 main 배포 하나를 읽어 실패면 경고 주석·작업 요약 한 줄 — 알리기만(PR 검사를
  // 막지 않음). actions: read는 그 작업만, 단계는 조건 없이 앞쪽(러너 정보 줄 뒤 — 309차 실패 진단보다 앞)·continue-on-error·1분 끊기·|| true
  it('(310차) 끝난 main 배포가 실패면 PR 휴대폰 검사(browser-check 하나)가 경고 주석·작업 요약으로 알린다 — actions: read는 그 작업만, PR 검사를 막지 않음', () => {
    const mv = read('mobile-validation.yml');
    const job = (name: string): string => new RegExp(`\\n {2}${name}:\\n([\\s\\S]*?)(?=\\n {2}[a-z-]+:\\n|$)`).exec(mv)?.[1] ?? '';
    const steps = (j: string): string[] => j.split(/\n(?=\s*- (?:name|uses):)/);
    const bad: string[] = [];
    const where = FLOWS.flatMap((f) => steps(read(f)).filter((s) => s.includes('- name: Note a failed main deploy')).map(() => f));
    if (JSON.stringify(where) !== JSON.stringify(['mobile-validation.yml'])) bad.push(`알리는 단계 자리: ${JSON.stringify(where)}`);
    const bc = job('browser-check');
    const note = steps(bc).find((s) => s.includes('- name: Note a failed main deploy')) ?? '';
    if (!/^ {4}permissions:\n {6}contents: read\n {6}actions: read$/m.test(bc)) bad.push('browser-check 권한이 contents·actions 읽기가 아님');
    if (!/^permissions:\n {2}contents: read$/m.test(mv) || /actions: read/.test(job('validate-mobile'))) bad.push('actions: read가 browser-check 밖(워크플로 기본값·validate-mobile)에 있음');
    for (const s of ['continue-on-error: true', 'timeout-minutes: 1', 'GH_TOKEN: ${{ github.token }}', 'gh run list --repo "$GITHUB_REPOSITORY" --workflow deploy.yml --branch main --status completed --limit 1 --json conclusion,headSha,url', '|| true)', 'failure | timed_out | startup_failure)', '::warning title=Main deploy failed::', '>> "$GITHUB_STEP_SUMMARY"'])
      if (!note.includes(s)) bad.push(`알리는 단계에 없음: ${s}`);
    if (/^\s*if:/m.test(note)) bad.push('알리는 단계가 조건부(성공·실패 모두에서 한 번이어야)');
    const names = steps(bc).map((s) => /- name: (.+)/.exec(s)?.[1] ?? /- uses: (\S+)/.exec(s)?.[1] ?? '');
    const at = names.indexOf('Note a failed main deploy');
    if (at < 1 || names[at - 1] !== 'Note the runner CPU' || at > names.indexOf('Note why the browser check failed')) bad.push(`단계 차례: ${names.join(' · ')}`);
    expect(bad, bad.join('\n')).toEqual([]);
  });

  // 311차(배포 뒤 실제 사이트 확인 — NC 300차 꼴): 올리기는 gh-pages 가지에 밀고 끝나 GitHub Pages 빌드(pages-build-deployment)가 실패·멈춰 사이트가 옛 판으로 남아도
  // main 배포는 성공이었다. deploy 작업 맨 끝 단계가 이 빌드의 서비스 워커 판 줄(dist/sw.js `const CACHE = '…'` — tools/sw-source.mjs)이 실제 주소(site/metadata.json url)의
  // sw.js에 보일 때까지 3초마다 받아 보고, 660초(CDN max-age 600 실측 + 60) 안에 안 보이면 ::error·작업 요약과 함께 실패한다. 관 잇기 없이 몸통을 받아 찾고(curl 실패가 묻히지 않게),
  // 조건·continue-on-error 없이(실패가 그 실행 결과 — 310차 PR 경고가 읽는다), 단계 끊기는 끝 시간보다 넉넉히(15분 — 작업 35분, 위 307차 표)
  it('(311차) main 배포 deploy 작업 맨 끝에서 이 빌드의 판 이름이 실제 주소 sw.js에 보일 때까지 확인하고, 660초 안에 안 보이면 ::error·작업 요약으로 실패한다', () => {
    const job = /\n {2}deploy:\n([\s\S]*?)(?=\n {2}[a-z-]+:\n|$)/.exec(read('deploy.yml'))?.[1] ?? '';
    const steps = job.split(/\n(?=\s*- (?:name|uses):)/);
    const bad: string[] = [];
    const where = FLOWS.flatMap((f) => read(f).split(/\n(?=\s*- (?:name|uses):)/).filter((s) => s.includes('- name: Confirm the live site serves this build')).map(() => f));
    if (JSON.stringify(where) !== JSON.stringify(['deploy.yml'])) bad.push(`확인 단계 자리: ${JSON.stringify(where)}`);
    const last = steps[steps.length - 1] ?? '';
    if (!last.includes('- name: Confirm the live site serves this build')) bad.push(`deploy 작업 맨 끝 단계가 확인 단계가 아님: ${/- name: (.+)/.exec(last)?.[1]}`);
    for (const s of [
      'timeout-minutes: 15',
      "want=$(grep -m1 '^const CACHE = ' dist/sw.js || true)",
      'url="$(jq -r .url site/metadata.json)sw.js"',
      'body=$(curl --fail --silent --max-time 10 "$url" || true)',
      '*"$want"*)',
      '-ge 660 ]; then break; fi',
      'sleep 3',
      '::error title=Live site still old::',
      '>> "$GITHUB_STEP_SUMMARY"',
      'exit 1',
    ])
      if (!last.includes(s)) bad.push(`확인 단계에 없음: ${s}`);
    if (/^\s*(?:if|continue-on-error):/m.test(last)) bad.push('확인 단계가 조건부이거나 실패를 삼킴(continue-on-error)');
    // 관(|) 하나만 — 「|| true」(실패해도 다음 받기로)는 관이 아니다
    if (/curl[^\n]*(?<!\|)\|(?!\|)/.test(last)) bad.push('curl 출력을 관으로 넘김(실패가 묻힘)');
    // 끊기: 단계 15분 > 끝 시간 660초, 작업 35분 > 글꼴 깔기 15 + 확인 15
    const stepMin = Number(/^\s*timeout-minutes: (\d+)$/m.exec(last)?.[1]);
    if (!(stepMin * 60 > 660)) bad.push(`단계 끊기 ${stepMin}분이 끝 시간 660초보다 짧음`);
    // 찾는 판 줄은 서비스 워커 원본이 만들고, 실제 주소는 사이트 정보의 url(끝 「/」) — 둘 중 하나가 바뀌면 이 단계가 늘 실패하거나 엉뚱한 곳을 본다
    if (!readFileSync(join(DIR, '../../tools/sw-source.mjs'), 'utf8').includes("const CACHE = 'opencad-step-${version}';")) bad.push('tools/sw-source.mjs에 CACHE 줄(판 이름)이 없음');
    const url = (JSON.parse(readFileSync(join(DIR, '../../site/metadata.json'), 'utf8')) as { url?: string }).url ?? '';
    if (!/^https:\/\/[^/]+\/.*\/$/.test(url)) bad.push(`site/metadata.json url ${url} — https로 시작하고 「/」로 끝나야`);
    expect(bad, bad.join('\n')).toEqual([]);
  });

  // 312차(main 배포의 시험 되풀이 감사 — NC 301차 꼴): 스쿼시 병합한 main 트리가 PR 머리 트리와 같고 그 머리에서 PR 시험 조각(ci.yml test (k/5) — 같은 명령·같은 행렬)이
  // 모두 끝나 통과했으면 main 배포 test 조각은 첫 단계의 판정(proven)으로 나머지(checkout·setup-node·npm ci·vitest)를 건너뛴다. 판정은 push에서만·continue-on-error·
  // 2분 끊기(판정이 실패하면 전처럼 돈다), 권한은 test 작업에만 checks·pull-requests 읽기. 판정 셸을 가짜 gh로 돌려 갈래마다 본다 — ci-guard 26번: 출력·요약은
  // 이 시험이 만든 임시 폴더 안 파일(파일 끝에 지움)
  it('(312차) main 배포 test 조각은 병합 PR 머리가 같은 트리에서 조각 다섯을 모두 통과했을 때만 건너뛰고, 아니면 까닭을 요약에 적고 전처럼 돈다 — PR 조각 이름·명령이 같다', () => {
    const job = (f: string, name: string): string => new RegExp(`\\n {2}${name}:\\n([\\s\\S]*?)(?=\\n {2}[a-z-]+:\\n|$)`).exec(read(f))?.[1] ?? '';
    const steps = (j: string): string[] => j.split(/\n(?=\s*- (?:name|uses|run):)/);
    const NAME = 'Check whether a pull request already passed these test shards on this tree';
    const IF = "if: steps.proven.outputs.proven != 'true'";
    const bad: string[] = [];
    const where = FLOWS.flatMap((f) => steps(read(f)).filter((s) => s.includes(`- name: ${NAME}`)).map(() => f));
    if (JSON.stringify(where) !== JSON.stringify(['deploy.yml'])) bad.push(`판정 단계 자리: ${JSON.stringify(where)}`);
    const test = job('deploy.yml', 'test');
    const [, first = '', ...rest] = steps(test);
    if (!first.includes(`- name: ${NAME}`)) bad.push(`deploy test 첫 단계가 판정이 아님: ${/- (?:name|uses|run): (.+)/.exec(first)?.[1]}`);
    for (const s of [
      'id: proven',
      "if: github.event_name == 'push'",
      'continue-on-error: true',
      'timeout-minutes: 2',
      'GH_TOKEN: ${{ github.token }}',
      'SHARDS: ${{ strategy.job-total }}',
      `head=$(gh api "$r/commits/$GITHUB_SHA/pulls" --jq '[.[] | select(.merged_at != null and .base.ref == "main")][0].head.sha // ""')`,
      // 347차: 첫 조회가 빈 답(병합 바로 뒤 색인)이면 병합 커밋 첫 줄 끝 (#번호)의 PR — 그 PR의 병합 커밋이 이 커밋일 때만 머리로(커밋 글은 환경 변수로만)
      'HEAD_MESSAGE: ${{ github.event.head_commit.message }}',
      `n=$(printf '%s\\n' "$HEAD_MESSAGE" | sed -n '1s/.*(#\\([0-9][0-9]*\\))$/\\1/p')`,
      `got=$(gh api "$r/pulls/$n" --jq 'select(.merged_at != null and .base.ref == "main") | "\\(.merge_commit_sha) \\(.head.sha)"' || true)`,
      'if [ "${got%% *}" = "$GITHUB_SHA" ]; then head=${got#* }; fi',
      'tree=$(gh api "$r/git/commits/$GITHUB_SHA" --jq .tree.sha)',
      'head_tree=$(gh api "$r/git/commits/$head" --jq .tree.sha)',
      '"$r/commits/$head/check-runs?per_page=100"',
      'select(.name | startswith("test ("))',
      'select(.conclusion != null)',
      'select(.conclusion == "success")',
      'if [ "$runs" = "$SHARDS $SHARDS" ]; then',
      'echo "proven=true" >> "$GITHUB_OUTPUT"',
      'Test shard skipped:',
      'Test shard runs:',
    ])
      if (!first.includes(s)) bad.push(`판정 단계에 없음: ${s}`);
    // 건너뛰는 넷(받기·노드·설치·시험)은 판정이 참이 아닐 때만, 러너 정보 줄은 그대로
    for (const want of ['uses: actions/checkout@v5', 'uses: actions/setup-node@v5', '- run: npm ci', '- run: npx vitest run --shard='])
      if (!rest.some((s) => s.includes(want) && s.includes(IF))) bad.push(`${want}에 ${IF} 없음`);
    if (rest.filter((s) => s.includes(IF)).length !== 4) bad.push(`판정 조건 단계 ${rest.filter((s) => s.includes(IF)).length}(4여야)`);
    // 권한: test 작업에만 checks·pull-requests 읽기(쓰기 0 — 300차 it)
    if (!/^ {4}permissions:\n {6}contents: read\n {6}checks: read\n {6}pull-requests: read$/m.test(test)) bad.push('deploy test 권한이 contents·checks·pull-requests 읽기가 아님');
    for (const p of ['checks: read', 'pull-requests: read']) if (read('deploy.yml').split(p).length !== 2) bad.push(`deploy.yml ${p}가 test 작업 밖에도 있음`);
    // PR 머리에 붙는 test (…) 검사는 ci.yml test 조각뿐이고 이름 꼴이 deploy 조각과 같다(휴대폰 검사 두 작업은 이름이 test로 시작하지 않음)
    const TNAME = 'name: test (${{ matrix.shard }}/5)';
    if (!job('ci.yml', 'test').includes(TNAME) || !test.includes(TNAME)) bad.push('ci.yml·deploy.yml test 조각 이름 꼴이 다름');
    for (const f of ['ci.yml', 'mobile-validation.yml']) {
      const jobs = (read(f).split(/\njobs:\n/)[1] ?? '').split(/\n(?= {2}[a-z][a-z0-9_-]*:\n)/);
      for (const j of jobs) {
        const id = /^ {2}([a-z][a-z0-9_-]*):/.exec(j)?.[1] ?? '';
        const nm = /^ {4}name: (.+)$/m.exec(j)?.[1] ?? id;
        if (/^test/.test(nm) && !(f === 'ci.yml' && id === 'test')) bad.push(`${f} ${id}: 검사 이름 ${nm}이 test로 시작(판정 셈이 섞임)`);
      }
    }
    // 판정 셸을 가짜 gh로(받는 길마다 값 — 인자 둘째가 API 길)
    const script = /\n {8}run: \|\n((?: {10}.*(?:\n|$))+)/.exec(first)?.[1]?.replace(/^ {10}/gm, '') ?? '';
    const dir = mkdtempSync(join(tmpdir(), 'step-proven312-'));
    temps.push(dir);
    writeFileSync(join(dir, 'step.sh'), script);
    writeFileSync(
      join(dir, 'gh'),
      [
        '#!/bin/sh',
        '[ -n "$FAKE_FAIL" ] && exit 1',
        'case "$2" in',
        '  */pulls) echo "$FAKE_HEAD" ;;',
        '  */pulls/*) [ -z "$FAKE_PR_FAIL" ] || exit 1; echo "$FAKE_PR" ;;',
        '  */git/commits/main-sha) echo "$FAKE_TREE" ;;',
        '  */git/commits/*) echo "$FAKE_HEAD_TREE" ;;',
        '  */check-runs*) echo "$FAKE_RUNS" ;;',
        '  *) exit 2 ;;',
        'esac',
        '',
      ].join('\n'),
      { mode: 0o755 },
    );
    let n = 0;
    const sh = (fake: Record<string, string>): string => {
      const out = join(dir, `output-${n}`);
      const sum = join(dir, `summary-${n++}`);
      writeFileSync(out, '');
      writeFileSync(sum, '');
      const env = { PATH: `${dir}:${process.env.PATH ?? ''}`, GITHUB_REPOSITORY: 'o/r', GITHUB_SHA: 'main-sha', SHARDS: '5', GITHUB_OUTPUT: out, GITHUB_STEP_SUMMARY: sum, FAKE_HEAD: 'h1', FAKE_TREE: 't1', FAKE_HEAD_TREE: 't1', FAKE_RUNS: '5 5', FAKE_PR: 'main-sha h1', ...fake };
      const r = spawnSync('bash', ['--noprofile', '--norc', '-eo', 'pipefail', join(dir, 'step.sh')], { encoding: 'utf8', env, timeout: 20_000 });
      return `${r.status} ${readFileSync(out, 'utf8').trim() || '-'} | ${readFileSync(sum, 'utf8').trim()}`.trim();
    };
    expect(
      [
        sh({}),
        sh({ FAKE_HEAD_TREE: 't2' }),
        sh({ FAKE_HEAD: '' }),
        sh({ FAKE_RUNS: '5 4' }),
        sh({ FAKE_RUNS: '4 4' }),
        sh({ FAKE_FAIL: '1' }),
        // 347차: 첫 조회 빈 답 — 병합 커밋 첫 줄 (#12)의 PR 병합 커밋이 이 커밋이면 그 머리로 판정, 다른 커밋·병합 안 됨·조회 실패·첫 줄 밖 번호면 전처럼 돈다
        sh({ FAKE_HEAD: '', HEAD_MESSAGE: '[fix] 고침(347차) (#12)\n\n본문' }),
        sh({ FAKE_HEAD: '', HEAD_MESSAGE: 'fix (#12)', FAKE_PR: 'other-sha h1' }),
        sh({ FAKE_HEAD: '', HEAD_MESSAGE: 'fix (#12)', FAKE_PR: '' }),
        sh({ FAKE_HEAD: '', HEAD_MESSAGE: 'fix (#12)', FAKE_PR_FAIL: '1' }),
        sh({ FAKE_HEAD: '', HEAD_MESSAGE: 'title\n\nsee (#12)' }),
      ],
      bad.join('\n'),
    ).toEqual([
      '0 proven=true | Test shard skipped: pull request head h1 passed all 5 test shards on the same tree t1',
      '0 - | Test shard runs: tree t1 differs from the pull request head h1 (tree t2)',
      '0 - | Test shard runs: no pull request merged into main for main-sha',
      '0 - | Test shard runs: pull request head h1 test checks (completed, success) = 5 4, need 5 5',
      '0 - | Test shard runs: pull request head h1 test checks (completed, success) = 4 4, need 5 5',
      '1 - |',
      '0 proven=true | Test shard skipped: pull request head h1 passed all 5 test shards on the same tree t1',
      '0 - | Test shard runs: no pull request merged into main for main-sha',
      '0 - | Test shard runs: no pull request merged into main for main-sha',
      '0 - | Test shard runs: no pull request merged into main for main-sha',
      '0 - | Test shard runs: no pull request merged into main for main-sha',
    ]);
    expect(bad, bad.join('\n')).toEqual([]);
  });

  // 313차(단계 시간 흔들림 감사 — NC 302차 꼴): 최근 PR 열 번의 browser-check 확인 단계 6~19초 폭은 playwright-cli open(시스템 Chrome)의 찬 시작이었다(같은 CPU 판에서
  // 1.9~13.1초). validate-mobile(CI 7차)과 같은 Chrome 데우기 줄을 browser-check에도 — 글꼴 캐시 받기 뒤·checkout 앞(285차 자리), 도구 기다림이 warm.rc까지 기다리고
  // rc 검사는 글꼴·도구 둘 그대로(데우기 실패가 확인을 막지 않음). 확인 단계 명령·Chrome 설정은 그대로
  it('(313차) 휴대폰 검사 두 작업은 같은 Chrome 데우기를 뒤에서 띄우고(글꼴 캐시 받기 뒤·checkout 앞), Chrome을 띄우는 단계 앞에서 warm.rc까지 기다린다 — 데우기 실패는 막지 않음', () => {
    const mv = read('mobile-validation.yml');
    const job = (name: string): string => new RegExp(`\\n {2}${name}:\\n([\\s\\S]*?)(?=\\n {2}[a-z-]+:\\n|$)`).exec(mv)?.[1] ?? '';
    const steps = (j: string): string[] => j.split(/\n(?=\s*- (?:name|uses|run):)/);
    const WARM = 'Start warming Chrome in the background';
    const CHROME: Record<string, string> = { 'validate-mobile': 'Compare cold mobile loads', 'browser-check': 'Check the candidate build in a mobile browser' };
    const bad: string[] = [];
    const lines: string[] = [];
    for (const [name, launch] of Object.entries(CHROME)) {
      const ss = steps(job(name));
      const names = ss.map((s) => /- name: (.+)/.exec(s)?.[1] ?? /- (?:uses|run): (.+)/.exec(s)?.[1] ?? '');
      const at = names.indexOf(WARM);
      if (at < 0 || names.lastIndexOf(WARM) !== at) {
        bad.push(`${name}: 데우기 단계 ${names.filter((n) => n === WARM).length}개`);
        continue;
      }
      lines.push(/^ +(nohup sh -c .+)$/m.exec(ss[at]!)?.[1] ?? '');
      if (names[at - 1] !== 'Restore the Korean glyph files of the last install' || names[at + 1] !== 'actions/checkout@v5') bad.push(`${name}: 데우기 자리 ${names[at - 1]} → 데우기 → ${names[at + 1]}`);
      const wait = ss.findIndex((s) => /until \[[^\n]*"\$RUNNER_TEMP\/bg\/warm\.rc"/.test(s));
      if (wait < 0 || wait > names.indexOf(launch)) bad.push(`${name}: warm.rc 기다림 ${wait} · Chrome 띄움(${launch}) ${names.indexOf(launch)}`);
      if (!ss[wait]?.includes('"$RUNNER_TEMP/bg/warm.log"')) bad.push(`${name}: 기다림 단계가 데우기 기록 끝을 찍지 않음`);
      if (/cat "\$RUNNER_TEMP\/bg\/warm\.rc"/.test(job(name))) bad.push(`${name}: 데우기 rc로 실패를 냄(확인을 막음)`);
    }
    if (lines.length !== 2 || lines[0] !== lines[1] || !['timeout 60', '--user-data-dir="$RUNNER_TEMP/bg/warm-profile"', 'echo 0 > "$RUNNER_TEMP/bg/warm.rc"'].every((s) => lines[0]!.includes(s)))
      bad.push(`데우기 줄이 두 작업에서 다르거나 꼴이 아님: ${lines.join(' ‖ ')}`);
    expect(bad, bad.join('\n')).toEqual([]);
  });

  // 315차(꾸러미 취약점·낡음 감사 — NC 304차 꼴): 앱 번들(dependencies)에 알려진 high 이상 취약점이 생기면 PR 휴대폰 검사 browser-check(임계 경로 밖)가 경고 주석·작업 요약
  // 한 줄로 알린다 — 알리기만(continue-on-error·2분 끊기·조건 없음), 개발 도구(--omit=dev)는 빼고(315차: jsdom → ws high 1), 판 올리기·npm audit fix는 하지 않는다.
  // 형 검사 뒤·도구 기다림 앞(설치를 기다리는 틈 — 로컬 0.43초). 단계 셸을 가짜 npm으로 갈래마다 본다 — ci-guard 26번: 요약은 이 시험이 만든 임시 폴더 안 파일
  it('(315차) browser-check는 형 검사 뒤·도구 기다림 앞에서 앱 번들 취약점만 알린다 — 경고 주석·요약 한 줄, 검사를 막지 않고 꾸러미를 바꾸지 않음', () => {
    const mv = read('mobile-validation.yml');
    const job = (name: string): string => new RegExp(`\\n {2}${name}:\\n([\\s\\S]*?)(?=\\n {2}[a-z-]+:\\n|$)`).exec(mv)?.[1] ?? '';
    const steps = (j: string): string[] => j.split(/\n(?=\s*- (?:name|uses|run):)/);
    const NAME = 'Note known vulnerabilities in app dependencies';
    const bad: string[] = [];
    const where = FLOWS.flatMap((f) => steps(read(f)).filter((s) => s.includes(`- name: ${NAME}`)).map(() => f));
    if (JSON.stringify(where) !== JSON.stringify(['mobile-validation.yml'])) bad.push(`알리는 단계 자리: ${JSON.stringify(where)}`);
    const ss = steps(job('browser-check'));
    const names = ss.map((s) => /- name: (.+)/.exec(s)?.[1] ?? /- (?:uses|run): (.+)/.exec(s)?.[1] ?? '');
    const at = names.indexOf(NAME);
    if (at < 1 || names[at - 1] !== 'npm run typecheck' || names[at + 1] !== 'Wait for browser check tools (Korean glyphs, playwright-cli)') bad.push(`단계 차례: ${names.join(' · ')}`);
    const note = at < 0 ? '' : ss[at]!;
    for (const s of ['continue-on-error: true', 'timeout-minutes: 2', 'if out=$(npm audit --omit=dev --audit-level=high 2>&1); then', 'tail -n 1', 'tail -n 20', '::warning title=Vulnerable app dependencies::', '>> "$GITHUB_STEP_SUMMARY"'])
      if (!note.includes(s)) bad.push(`알리는 단계에 없음: ${s}`);
    if (/^\s*if:/m.test(note)) bad.push('알리는 단계가 조건부(성공·실패 모두에서 한 번이어야)');
    if (/audit fix|npm (?:install|i|update|ci)\b/.test(note.replace(/^\s*#.*$/gm, ''))) bad.push('알리는 단계가 꾸러미를 바꿈');
    // 단계 셸을 가짜 npm으로: 0이면 끝 줄만, 아니면 끝 20줄·경고 주석·요약 한 줄 — 셸은 늘 0으로 끝난다(검사를 막지 않음)
    const script = /\n {8}run: \|\n((?: {10}.*(?:\n|$))+)/.exec(note)?.[1]?.replace(/^ {10}/gm, '') ?? '';
    const dir = mkdtempSync(join(tmpdir(), 'step-audit315-'));
    temps.push(dir);
    writeFileSync(join(dir, 'step.sh'), script);
    writeFileSync(join(dir, 'npm'), ['#!/bin/sh', '[ "$*" = "audit --omit=dev --audit-level=high" ] || exit 3', 'printf "%s\\n" "$FAKE_OUT"', 'exit "$FAKE_RC"', ''].join('\n'), { mode: 0o755 });
    let n = 0;
    const sh = (fake: Record<string, string>): string => {
      const sum = join(dir, `summary-${n++}`);
      writeFileSync(sum, '');
      const env = { PATH: `${dir}:${process.env.PATH ?? ''}`, GITHUB_STEP_SUMMARY: sum, FAKE_OUT: 'found 0 vulnerabilities', FAKE_RC: '0', ...fake };
      const r = spawnSync('bash', ['--noprofile', '--norc', '-eo', 'pipefail', join(dir, 'step.sh')], { encoding: 'utf8', env, timeout: 20_000 });
      const out = r.stdout.trim().split('\n');
      const warn = out.filter((l) => l.startsWith('::warning title=Vulnerable app dependencies::')).length;
      return `${r.status} 줄 ${out.length} 경고 ${warn} 요약 ${readFileSync(sum, 'utf8').split('\n').filter(Boolean).length} 끝 ${out.at(-1 - warn)}`;
    };
    const many = Array.from({ length: 30 }, (_, i) => `line ${i}`).join('\n');
    expect([sh({}), sh({ FAKE_OUT: `${many}\nfound 0 vulnerabilities` }), sh({ FAKE_OUT: 'ws  8.0.0 - 8.22.2\nSeverity: high\n1 high severity vulnerability', FAKE_RC: '1' }), sh({ FAKE_OUT: many, FAKE_RC: '1' })], bad.join('\n')).toEqual([
      '0 줄 1 경고 0 요약 0 끝 found 0 vulnerabilities',
      '0 줄 1 경고 0 요약 0 끝 found 0 vulnerabilities',
      '0 줄 4 경고 1 요약 1 끝 1 high severity vulnerability',
      '0 줄 21 경고 1 요약 1 끝 line 29',
    ]);
    expect(bad, bad.join('\n')).toEqual([]);
  });

  // 337차(러너 잃음·배정 없음 가르기 — NC 326차 꼴, 12-04 리드 바로잡음 둘 반영): 조각이 러너를 받지 못하거나(러너 이름 빔) 러너가 보고를 멈춰(실패·취소 단계 없이 cancelled)
  // 끊기면 조각 안 332차 요약 단계는 돌지 못한다 — ci.yml 끝 작업(sort failed shards)이 조각 하나라도 failure·cancelled일 때만(실행 전체 취소는 cancelled()가 참이라 돌지 않고,
  // 모두 통과면 건너뜀) 이 실행 시도의 작업 목록을 받아 조각마다 가른다. 작업 목록 API는 끝난 작업의 단계·단계 결론을 늦게 채운다(NC #371 — 시험 실패를 「러너 없음」으로
  // 잘못 가름): 러너 없음은 러너 이름이 빌 때만, 단계 0(steps not listed yet)·실패 단계 없음(runner lost)은 RETRY_PAUSE 뒤 두 번까지 다시 받는다. 경고(코드 무관 — 실패한 조각만
  // 다시)는 no runner·runner lost·setup만. 단계 셸을 가짜 gh(부를 때마다 다른 응답 — F_JOBS_<n>, 실패 F_FAIL_<n>)·실제 jq로 돌린다 — ci-guard 26번: 요약은 이 시험이 만든 임시 폴더 안 파일
  it('(337차) 조각이 실패·취소되면 sort failed shards 작업이 작업 목록으로 조각마다 가른다 — 러너 없음·단계 늦음·러너 잃음·준비·취소·시험·그 밖, 경고는 코드 무관 셋만, 늦은 목록은 두 번까지 다시', () => {
    const ci = read('ci.yml');
    const job = (name: string): string => new RegExp(`\\n {2}${name}:\\n([\\s\\S]*?)(?=\\n {2}[a-z-]+:\\n|$)`).exec(ci)?.[1] ?? '';
    const [test, tri] = [job('test'), job('triage')];
    const bad: string[] = [];
    if (!tri) bad.push('ci.yml에 triage 작업 없음');
    for (const s of [
      'name: sort failed shards',
      'needs: test',
      "if: ${{ !cancelled() && (contains(needs.*.result, 'failure') || contains(needs.*.result, 'cancelled')) }}",
      'runs-on: ubuntu-latest',
      'timeout-minutes: 5',
      'continue-on-error: true',
      'GH_TOKEN: ${{ github.token }}',
    ])
      if (!tri.includes(s)) bad.push(`triage에 없음: ${s}`);
    if (!/^ {4}permissions:\n {6}actions: read\n {4}steps:$/m.test(tri)) bad.push('triage 권한이 actions 읽기만이 아님');
    if (/^\s*(?:- )?uses:/m.test(tri)) bad.push('triage에 uses(체크아웃 등)가 있음');
    const script = /\n {8}run: \|\n((?: {10}.*(?:\n|$))+)/.exec(tri)?.[1]?.replace(/^ {10}/gm, '') ?? '';
    if (!script || /\bnp[mx]\b|checkout/.test(script)) bad.push('run: 블록이 없거나 npm·npx·체크아웃을 부름');
    // 준비·시험 단계 이름은 test 작업의 실제 단계(uses → 「Run <액션>」, run → 「Run <명령>」 — GitHub가 이름 없는 단계에 붙이는 이름)
    const env0 = Object.fromEntries([...tri.matchAll(/^ {10}(SETUP|TEST): (.+)$/gm)].map((m) => [m[1]!, m[2]!.replace(/^'(.*)'$/, '$1')]));
    const named = [...test.matchAll(/^ {6}- (?:uses|run): (.+)$/gm)].map((m) => `Run ${m[1]}`);
    const setup = (env0.SETUP ?? '').split('|');
    // 338차: 준비 단계는 앞부분 맞춤 — npm ci에 깃발을 붙이면 단계 이름이 「Run npm ci --no-audit --no-fund」(SETUP은 그 앞 조각 「Run npm ci」)
    if (setup.length !== 4 || setup[0] !== 'Set up job' || setup.slice(1).some((s) => !named.some((n) => n.startsWith(s)))) bad.push(`SETUP ${env0.SETUP} — 작업 준비 + test 작업의 준비 단계 셋(앞 조각)이어야(${named.join(' · ')})`);
    if (!env0.TEST || !named.some((s) => s.startsWith(env0.TEST!) && s.includes('vitest'))) bad.push(`TEST ${env0.TEST} — test 작업 시험 단계의 앞 조각이어야`);
    const dir = mkdtempSync(join(tmpdir(), 'step-triage337-'));
    temps.push(dir);
    writeFileSync(join(dir, 'step.sh'), script);
    writeFileSync(
      join(dir, 'gh'),
      ['#!/bin/sh', 'echo "$1 $2" >> "$CALLS"', 'n=$(wc -l < "$CALLS" | tr -d " ")', 'eval "fail=\\${F_FAIL_$n:-}"', '[ -z "$fail" ] || exit 1', 'eval "jobs=\\${F_JOBS_$n:-\\$F_JOBS}"', '[ "$3" = "--jq" ] || exit 2', 'printf "%s\\n" "$jobs" | jq -r "$4"', ''].join('\n'),
      { mode: 0o755 },
    );
    const API = 'api repos/o/r/actions/runs/123/attempts/2/jobs?per_page=100';
    const VT = (k: number): string => `Run npx vitest run --shard=${k}/5`;
    const PREP: [string, string | null][] = [
      ['Set up job', 'success'],
      ['Note the runner CPU', 'success'],
      ['Run actions/checkout@v5', 'success'],
      ['Run actions/setup-node@v5', 'success'],
      // 338차: npm ci 깃발을 붙인 실제 단계 이름
      ['Run npm ci --no-audit --no-fund', 'success'],
    ];
    const J = (name: string, conclusion: string | null, steps: [string, string | null][], runner = 'GitHub Actions 7'): object => ({
      name,
      conclusion,
      runner_name: runner,
      steps: steps.map(([s, c]) => ({ name: s, status: c === null ? 'in_progress' : 'completed', conclusion: c })),
    });
    const jobs = (...j: object[]): string => JSON.stringify({ total_count: j.length, jobs: j });
    let n = 0;
    const sh = (fake: Record<string, string>): string => {
      const sum = join(dir, `summary-${n}`);
      const calls = join(dir, `calls-${n++}`);
      writeFileSync(sum, '');
      writeFileSync(calls, '');
      const env = { PATH: `${dir}:${process.env.PATH ?? ''}`, ...env0, RETRY_PAUSE: '0', GITHUB_REPOSITORY: 'o/r', GITHUB_RUN_ID: '123', GITHUB_RUN_ATTEMPT: '2', GITHUB_STEP_SUMMARY: sum, CALLS: calls, ...fake };
      const r = spawnSync('bash', ['--noprofile', '--norc', '-eo', 'pipefail', join(dir, 'step.sh')], { encoding: 'utf8', env, timeout: 20_000 });
      const warns = (r.stdout ?? '').split('\n').filter((l) => l.startsWith('::warning ')).length;
      const lines = readFileSync(sum, 'utf8').trim().split('\n');
      const rows = lines.filter((l) => l.startsWith('| test (')).map((l) => l.slice(2, -2).split(' | '));
      const said = rows.length ? rows.map((c) => `${c[0]} ${c.at(-1)}`).join(', ') : lines.at(-1);
      const made = readFileSync(calls, 'utf8').trim().split('\n').filter(Boolean);
      return `${r.status} 경고 ${warns} 부름 ${made.length}${made.every((c) => c === API) ? '' : ' 길 틀림'} | ${said}`;
    };
    const fail1 = J('test (1/5)', 'failure', [...PREP, [VT(1), 'failure'], ['Run npm run test:seo', 'skipped']]);
    const got = [
      // ① 갈래 넷 한 번에: 시험·러너 없음(러너 이름 빔 — 단계 0이어도)·준비·취소(성공 조각·가르기 작업 자신은 빠짐)
      sh({
        F_JOBS: jobs(
          fail1,
          J('test (2/5)', 'cancelled', [], ''),
          J('test (3/5)', 'failure', [...PREP.slice(0, 4), ['Run npm ci', 'failure']]),
          J('test (4/5)', 'cancelled', [...PREP, [VT(4), 'cancelled']]),
          J('test (5/5)', 'success', [...PREP, [VT(5), 'success']]),
          J('sort failed shards', null, [], 'GitHub Actions 9'),
        ),
      }),
      // ② 러너 잃음(시험 단계 success인데 cancelled — 335차 #379 test (2/5) 꼴)이 끝내 그대로: 두 번 더 받고 경고
      sh({ F_JOBS: jobs(J('test (2/5)', 'cancelled', [...PREP, [VT(2), 'success'], ['Complete job', 'success']])) }),
      // ③ 단계가 늦게 참(첫 응답 단계 0·러너 이름 있음 → 둘째 시험 단계 failure — NC #371): 시험 실패, 경고 없음
      sh({ F_JOBS_1: jobs(J('test (1/5)', 'failure', [])), F_JOBS: jobs(fail1) }),
      // ④ 끝내 단계 0: steps not listed yet — 「not the code」·경고 없음
      sh({ F_JOBS: jobs(J('test (1/5)', 'failure', [])) }),
      // ⑤ 단계 결론이 늦게 참(첫 응답 시험 단계 결론 null → 둘째 failure — 리드 덧고침): 시험 실패, 경고 없음
      sh({ F_JOBS_1: jobs(J('test (1/5)', 'failure', [...PREP, [VT(1), null]])), F_JOBS: jobs(fail1) }),
      // ⑥ 502 흉내(첫 부름 실패 → 쉬고 한 번 더)
      sh({ F_FAIL_1: '1', F_JOBS: jobs(fail1) }),
      // ⑦ 두 번 다 못 받음: 「읽지 못함」 한 줄과 경고
      sh({ F_FAIL_1: '1', F_FAIL_2: '1', F_JOBS: jobs(fail1) }),
      // ⑧ 그 밖(시험 뒤 빌드 단계 실패)
      sh({ F_JOBS: jobs(J('test (1/5)', 'failure', [...PREP, [VT(1), 'success'], ['Run npm run build', 'failure']])) }),
      // ⑨ 실패·취소 조각 없음(목록에 성공 조각만)
      sh({ F_JOBS: jobs(J('test (1/5)', 'success', [...PREP, [VT(1), 'success']])) }),
      // ⑩ 338차: 깃발을 붙인 npm ci 단계(Run npm ci --no-audit --no-fund) 실패도 준비 — 앞부분 맞춤(글자 같음이면 그 밖으로 갈렸다). ① 셋째 조각은 깃발 전 이름(옛 실행)
      sh({ F_JOBS: jobs(J('test (3/5)', 'failure', [...PREP.slice(0, 4), ['Run npm ci --no-audit --no-fund', 'failure']])) }),
    ];
    expect([got, bad], bad.join('\n')).toEqual([
      [
        '0 경고 2 부름 1 | test (1/5) test, test (2/5) no runner, test (3/5) setup, test (4/5) cancelled',
        '0 경고 1 부름 3 | test (2/5) runner lost',
        '0 경고 0 부름 2 | test (1/5) test',
        '0 경고 0 부름 3 | test (1/5) steps not listed yet',
        '0 경고 0 부름 2 | test (1/5) test',
        '0 경고 0 부름 2 | test (1/5) test',
        "0 경고 1 부름 2 | Failed test shards: this run attempt's job list could not be read (2 calls)",
        '0 경고 0 부름 1 | test (1/5) other',
        "0 경고 0 부름 1 | No failed or cancelled test shard in this run attempt's job list",
        '0 경고 1 부름 1 | test (3/5) setup',
      ],
      [],
    ]);
  });

  // 338차(로그 잡음·npm ci 곁일 감사 — NC 327차 꼴): npm ci는 매 실행 레지스트리에 감사 요청 한 번(망 왕복)을 보내고 감사·후원 글(설치마다 빈 줄 섞어 약 10줄)을 남겼다.
  // 앱 번들 취약점은 browser-check 「Note known vulnerabilities in app dependencies」(315차 npm audit --omit=dev)가 따로 보므로 설치 때 감사는 겹친다. 워크플로 셋의 npm ci 자리
  // (조건부 if … then npm ci; fi 포함, 주석 줄 빼고)가 모두 --no-audit --no-fund인지, 따로 보는 감사 단계가 남았는지 본다. 워크플로 env NPM_CONFIG_AUDIT 꼴은 쓰지 않는다
  // (315차 npm audit 명령과 맞물림이 불분명 — NC 꼴)
  it('(338차) npm ci 자리 여덟(ci 1·deploy 3·mobile-validation 4 — 조건부 둘 포함)이 모두 --no-audit --no-fund, 앱 번들 감사 명령은 browser-check에 그대로 하나, 감사·후원 env 0', () => {
    const bad: string[] = [];
    const sites: string[] = [];
    for (const f of FLOWS)
      read(f)
        .split('\n')
        .forEach((ln, i) => {
          if (/^\s*#/.test(ln)) return;
          // 가르기 작업의 준비 단계 이름 조각(SETUP 「Run npm ci」 — 명령 아님)은 뺀다
          for (const m of ln.matchAll(/(?<!Run )\bnpm ci\b([^;\n]*)/g)) {
            sites.push(f);
            if (!/^ --no-audit --no-fund(?:\s|$)/.test(m[1]!)) bad.push(`${f}:${i + 1} npm ci에 --no-audit --no-fund 없음: ${ln.trim()}`);
          }
        });
    const per = Object.fromEntries(FLOWS.map((f) => [f, sites.filter((s) => s === f).length]));
    if (JSON.stringify(per) !== JSON.stringify({ 'ci.yml': 1, 'deploy.yml': 3, 'mobile-validation.yml': 4 })) bad.push(`npm ci 자리 ${JSON.stringify(per)}`);
    const audits = FLOWS.flatMap((f) => read(f).split('\n').filter((l) => /^\s*if out=\$\(npm audit --omit=dev --audit-level=high 2>&1\); then$/.test(l)).map(() => f));
    if (JSON.stringify(audits) !== JSON.stringify(['mobile-validation.yml'])) bad.push(`앱 번들 감사 명령 자리 ${JSON.stringify(audits)}`);
    for (const f of FLOWS) if (/NPM_CONFIG_(?:AUDIT|FUND)/i.test(read(f))) bad.push(`${f}: NPM_CONFIG_ 감사·후원 env`);
    expect(bad, bad.join('\n')).toEqual([]);
  });
});

/** 312차 셸 시험이 만든 임시 폴더(파일 끝에 지움 — ci-guard 18·26번) */
const temps: string[] = [];
afterAll(() => {
  for (const d of temps.splice(0)) rmSync(d, { recursive: true, force: true });
});
