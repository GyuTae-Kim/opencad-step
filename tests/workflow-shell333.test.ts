/**
 * 333차 (B) CI 재발 막기 — 워크플로 셸 문법 미리 검사(NC 322차 꼴): 319·321·330·332차로 워크플로 run: 블록에 셸(gh·jq·case·while read·here-string)이 늘었는데,
 * 문법 오류(닫지 않은 if·case·따옴표)는 그 단계가 러너에서 돌 때에야 드러난다 — 실패·취소 때만 도는 단계(if: failure()·cancelled())는 더 늦게.
 * 워크플로 글을 줄 단위로 읽어(yaml 꾸러미 없이 — 들여쓰기로 `run: |` 덩이와 맨 한 줄 `run:`을 뽑는 작은 함수) 블록마다 `${{ … }}`를 자리 글자로 바꾸고
 * 그 단계 셸(shell: 없으면 러너 기본 bash, sh면 sh)의 `-n`(문법만 — 돌리지 않음)으로 본다. 어긴 블록은 파일·줄·작업·단계와 블록 전체를 메시지로.
 * 뽑개가 모르는 꼴(접는 `run: >`·따옴표·흐름 글·한 줄 주석·「: 」 든 맨 한 줄·여러 줄 맨 글·`defaults:`·bash·sh 밖 셸)이 생기면 어김으로 알린다(조용히 건너뛰지 않게).
 * 로컬 macOS bash 3.2·러너 bash 5: bash 4+ 전용 문법(declare -A·${x,,}·mapfile·|&·coproc·;&·${x@Q}·&>>)이 든 블록은 bash 4 밑에서만 셈 밖(까닭과 함께) — 333차 0.
 * 333차: run: 54블록(ci 7·deploy 18·mobile-validation 29 — 기본 bash 52·shell: bash 2·sh 0, ${{ }} 든 블록 2), 문법 오류 0, 모르는 꼴 0.
 * 셈 밖: run: 블록 안 `sh -c '…'` 따옴표 글(셸이 글로 넘김 — 바깥 문법만), .github/korean-glyphs.sh(workflows289가 돌린다).
 * ci-guard 6번: 워크플로를 글로 읽는다(run: 블록을 바꾸면 이 시험도 돈다). 26번: 셸을 돌리지 않고 -n만이라 출력 대상·요약 파일을 주지 않는다.
 */
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const DIR = join(__dirname, '../.github/workflows');
const FLOWS = readdirSync(DIR)
  .filter((f) => f.endsWith('.yml'))
  .sort();
const read = (f: string): string => readFileSync(join(DIR, f), 'utf8');

interface Block {
  /** 파일:줄 작업 「단계」 */
  at: string;
  shell: 'bash' | 'sh';
  script: string;
  /** 블록 첫 줄의 워크플로 줄 번호(셸 오류 「line N」을 워크플로 줄로) */
  line0: number;
  /** ${{ … }} 식 수 */
  exprs: number;
}

const indentOf = (s: string): number => s.length - s.trimStart().length;
const skip = (s: string): boolean => !s.trim() || /^\s*#/.test(s);

/** 워크플로 글 → run: 블록. 뽑개가 모르는 꼴은 unknown(어김)에 */
function runBlocks(file: string, text: string): { blocks: Block[]; unknown: string[] } {
  const lines = text.split('\n');
  const blocks: Block[] = [];
  const unknown: string[] = [];
  let job = '-';
  let inJobs = false;
  /** 덩이 글(| ·>) 안 줄은 키가 아니다 — 그 덩이 끝까지 건너뛴다 */
  let skipTo = -1;
  lines.forEach((ln, i) => {
    if (i < skipTo || skip(ln)) return;
    if (/^\S/.test(ln)) inJobs = /^jobs:\s*$/.test(ln);
    const jm = inJobs ? /^ {2}([A-Za-z0-9_-]+):\s*$/.exec(ln) : null;
    if (jm) job = jm[1]!;
    if (/^\s*(?:- )?defaults:/.test(ln)) unknown.push(`${file}:${i + 1} defaults: — 기본 셸·폴더를 뽑개가 따르지 않음(단계마다 shell:로)`);
    const bk = /^(\s*)(- )?[\w.-]+:\s*[|>][-+0-9]*\s*$/.exec(ln);
    if (bk) {
      const kc = bk[1]!.length + (bk[2] ? 2 : 0);
      let j = i + 1;
      while (j < lines.length && (!lines[j]!.trim() || indentOf(lines[j]!) > kc)) j++;
      skipTo = j;
    }
    const m = /^(\s*)(- )?run:(.*)$/.exec(ln);
    if (!m) return;
    // 키 자리(「- run:」이면 「- 」 뒤). 단계 = 위로 그 자리 − 2의 「- 」 줄부터 아래로 그 자리보다 얕은 첫 줄 앞까지
    const col = m[1]!.length + (m[2] ? 2 : 0);
    let s = i;
    while (s > 0 && !(indentOf(lines[s]!) === col - 2 && /^\s*- /.test(lines[s]!))) s--;
    let e = i + 1;
    while (e < lines.length && (!lines[e]!.trim() || indentOf(lines[e]!) >= col)) e++;
    const step = lines.slice(s, e);
    const key = (k: string): string | null => {
      const re = new RegExp(`^(?: {${col}}| {${Math.max(0, col - 2)}}- )${k}:\\s*(.*)$`);
      for (const l of step) {
        const x = re.exec(l);
        if (x) return x[1]!.trim();
      }
      return null;
    };
    const rest = m[3]!.trim();
    const at = `${file}:${i + 1} ${job} 「${key('name') ?? `run: ${rest.slice(0, 40)}`}」`;
    const sh = key('shell') ?? 'bash';
    if (sh !== 'bash' && sh !== 'sh') return void unknown.push(`${at}: shell: ${sh} — bash·sh만 검사`);
    let script: string;
    let line0: number;
    if (/^\|[-+]?$/.test(rest)) {
      const body: string[] = [];
      for (let j = i + 1; j < lines.length && (!lines[j]!.trim() || indentOf(lines[j]!) > col); j++) body.push(lines[j]!);
      while (body.length && !body.at(-1)!.trim()) body.pop();
      const first = body.find((l) => l.trim());
      if (!first) return void unknown.push(`${at}: 빈 run: | 블록`);
      const ind = indentOf(first);
      if (body.some((l) => l.trim() && indentOf(l) < ind)) return void unknown.push(`${at}: 블록 첫 줄보다 얕게 들여 쓴 줄`);
      script = `${body.map((l) => l.slice(ind)).join('\n')}\n`;
      line0 = i + 2;
    } else if (!rest || /^[>|'"&*!%@`{[]/.test(rest) || /\s#/.test(rest) || /:\s/.test(rest)) {
      return void unknown.push(`${at}: 뽑개가 모르는 꼴 「run: ${rest}」(접는 >·따옴표·앵커·흐름 글·한 줄 주석·「: 」 — run: | 블록이나 맨 한 줄로)`);
    } else {
      const next = lines.slice(i + 1).find((l) => !skip(l));
      if (next && indentOf(next) > col) return void unknown.push(`${at}: 맨 한 줄 run: 뒤에 더 깊은 줄(여러 줄 맨 글 — run: | 블록으로)`);
      script = `${rest}\n`;
      line0 = i + 1;
    }
    const exprs = (script.match(/\$\{\{/g) ?? []).length;
    blocks.push({ at, shell: sh, script: script.replace(/\$\{\{[\s\S]*?\}\}/g, '_GH_EXPR_'), line0, exprs });
  });
  return { blocks, unknown };
}

/** bash 4+ 전용 문법(로컬 macOS bash 3.2의 -n이 읽지 못함) */
const BASH4: [string, RegExp][] = [
  ['declare -A', /\b(?:declare|local|typeset)\s+-[a-zA-Z]*A/],
  ['${x,,}·${x^^}', /\$\{[A-Za-z_]\w*(?:\[[^\]]*\])?(?:,,?|\^\^?)[^}]*\}/],
  ['mapfile·readarray', /\b(?:mapfile|readarray)\b/],
  ['|&', /\|&/],
  ['coproc', /\bcoproc\b/],
  [';&·;;&', /;;?&/],
  ['${x@Q}', /\$\{[^}]*@[QEPAaKkUuL]\}/],
  ['&>>', /&>>/],
];
const BASH_MAJOR = Number(spawnSync('bash', ['-c', 'echo "${BASH_VERSINFO[0]}"'], { encoding: 'utf8' }).stdout.trim());

/** 블록 하나의 문법(-n). 어기면 메시지(셸 오류 줄을 워크플로 줄로 + 블록 전체), 아니면 null */
function syntax(b: Block): string | null {
  const r = spawnSync(b.shell, ['-n'], { input: b.script, encoding: 'utf8', timeout: 10_000 });
  if (r.error) return `${b.at}: ${b.shell} -n을 돌리지 못함 — ${r.error.message}`;
  if (r.status === 0) return null;
  const why = r.stderr.trim().replace(/line (\d+)/g, (_, n: string) => `워크플로 줄 ${b.line0 + Number(n) - 1}`);
  const body = b.script
    .trimEnd()
    .split('\n')
    .map((l, k) => `  ${b.line0 + k}| ${l}`)
    .join('\n');
  return `${b.at}: ${b.shell} -n 실패(${r.status}) — ${why}\n${body}`;
}

describe('333차 (B) 워크플로 셸 문법 미리 검사', () => {
  it('뽑개·검사 스스로: | 블록·맨 한 줄·shell: sh를 뽑고 ${{ }}를 자리 글자로, 닫지 않은 if는 워크플로 줄과 함께 잡고, 모르는 꼴 여섯을 어김으로', () => {
    const yml = [
      'jobs:', //                                   1
      '  a:', //                                    2
      '    steps:', //                              3
      '      - name: good', //                      4
      '        run: |', //                          5
      '          if true; then', //                 6
      '            echo ok', //                     7
      '          fi', //                            8
      '      - name: broken', //                    9
      '        run: |', //                          10
      '          echo before', //                   11
      '          if true; then', //                 12
      '            echo no end', //                 13
      '      - run: echo "${{ matrix.x }}"', //     14
      '      - name: posix', //                     15
      '        shell: sh', //                       16
      '        run: |', //                          17
      '          case "$x" in', //                  18
      '            a) echo a ;;', //                19
      '          esac', //                          20
      '      - name: folded', //                    21
      '        run: >', //                          22
      '          echo a', //                        23
      '      - name: quoted', //                    24
      "        run: 'echo a'", //                   25
      '      - name: pwsh', //                      26
      '        shell: pwsh', //                     27
      '        run: Write-Host a', //               28
      '  b:', //                                    29
      '    defaults:', //                           30
      '      run:', //                              31
      '        shell: bash', //                     32
      '    steps:', //                              33
      '      - run: echo b # note', //              34
      '',
    ].join('\n');
    const { blocks, unknown } = runBlocks('self.yml', yml);
    expect(blocks.map((b) => [b.at, b.shell, b.line0, b.exprs])).toEqual([
      ['self.yml:5 a 「good」', 'bash', 6, 0],
      ['self.yml:10 a 「broken」', 'bash', 11, 0],
      ['self.yml:14 a 「run: echo "${{ matrix.x }}"」', 'bash', 14, 1],
      ['self.yml:17 a 「posix」', 'sh', 18, 0],
    ]);
    expect(blocks[2]!.script).toBe('echo "_GH_EXPR_"\n');
    expect(unknown.map((u) => Number(/^self\.yml:(\d+) /.exec(u)?.[1]))).toEqual([22, 25, 28, 30, 31, 34]);
    const bad = blocks.map(syntax).filter((x): x is string => !!x);
    expect(bad.length, bad.join('\n')).toBe(1);
    expect(bad[0]).toMatch(/^self\.yml:10 a 「broken」: bash -n 실패\(2\) — [\s\S]*워크플로 줄 1[34]/);
    expect(bad[0]).toContain('  12| if true; then');
  });

  it('워크플로 셋의 run: 블록을 빠짐없이 뽑고(모르는 꼴 0), 모두 그 셸의 -n을 통과한다(bash 4 밑이면 bash 4+ 전용 문법 블록만 셈 밖)', () => {
    const bad: string[] = [];
    const skipped: string[] = [];
    let total = 0;
    for (const f of FLOWS) {
      const text = read(f);
      const { blocks, unknown } = runBlocks(f, text);
      bad.push(...unknown);
      const raw = text.split('\n').filter((l) => /^\s*(?:- )?run:/.test(l)).length;
      if (!blocks.length || blocks.length + unknown.filter((u) => !u.includes(' defaults: ')).length !== raw) bad.push(`${f}: 뽑은 블록 ${blocks.length} — run: 줄 ${raw}과 다름`);
      total += blocks.length;
      for (const b of blocks) {
        const hit = b.shell === 'bash' && BASH_MAJOR < 4 ? BASH4.filter(([, re]) => re.test(b.script)).map(([n]) => n) : [];
        if (hit.length) skipped.push(`${b.at}: bash ${BASH_MAJOR}의 -n이 읽지 못하는 ${hit.join('·')} — 셈 밖`);
        else {
          const why = syntax(b);
          if (why) bad.push(why);
        }
      }
    }
    expect(FLOWS).toEqual(['ci.yml', 'deploy.yml', 'mobile-validation.yml']);
    expect(total).toBeGreaterThan(40);
    expect(bad, `어긴 것 ${bad.length}:\n${bad.join('\n')}\n— 셈 밖 ${skipped.length}: ${skipped.join(' / ')}`).toEqual([]);
  });
});
