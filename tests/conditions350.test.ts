/**
 * 350차 (B) CI 워크플로 조건 단계 감사(재발 막기 — NC 339·SKP 353·DWG 461차와 같은 주제, 리드가 적어 둔 기준): .github/workflows 세 파일의 `if:` 26
 * (ci.yml 5·deploy.yml 9·mobile-validation.yml 12)마다 그 워크플로 `on:`의 이벤트·입력만 보는지(늘 거짓 0)와 판정 표(뜻 있음 22·호스트 러너에서 늘 참 4 — 285차가
 * 까닭을 적어 둠)가 같은지, `id`마다 같은 작업에서 읽는 곳이 있는지, `$GITHUB_OUTPUT`에 쓰는 열쇠마다 같은 작업에서 `steps.<id>.outputs.<열쇠>`로 읽는지,
 * 조건이 읽는 단계 출력이 그 앞 단계의 것인지, 한 작업 안에 같은 일(같은 run·같은 uses와 with)을 하는 단계가 둘 이상인지(작업 사이 되풀이는 steps340이 고정).
 * 실행 기록 확인(gh — 읽기만, 9번)은 .runtime/r350/progress.md (B) 표: 최근 실행 CI 100·Mobile 100 모두 pull_request(main), Deploy 100 모두 push —
 * main 밖 길(ci.yml 형 검사·test:seo·build) 셋은 늘 건너뜀(뜻 있음 — base가 main이 아닌 PR·손 실행). 워크플로 글은 읽기만 한다.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const DIR = join(__dirname, '../.github/workflows');
const FLOWS = ['ci.yml', 'deploy.yml', 'mobile-validation.yml'] as const;

interface Cond {
  /** 「파일 작업 단계 이름」(작업 조건이면 단계 이름 자리에 「(작업)」) */
  at: string;
  job: string;
  cond: string;
  /** 단계 차례(작업 조건은 -1) */
  index: number;
}
interface StepInfo {
  job: string;
  index: number;
  id: string | null;
  name: string;
  /** 단계 블록(주석·빈 줄 뺌, 들여쓰기 6칸 뺌) */
  text: string;
}
interface Flow {
  file: string;
  events: string[];
  /** workflow_dispatch 입력 이름 */
  inputs: string[];
  conds: Cond[];
  steps: StepInfo[];
  /** 작업 → 작업 글 전체(주석 뺌) */
  jobs: Map<string, string>;
}

/** 워크플로 글 하나 → 이벤트·조건·단계(줄 꼴 — steps340과 같은 들여쓰기 규칙) */
function readFlow(file: string, text: string): Flow {
  const flow: Flow = { file, events: [], inputs: [], conds: [], steps: [], jobs: new Map() };
  let top = '';
  let job = '';
  let inSteps = false;
  let cur: StepInfo | null = null;
  let inInputs = false;
  /** 조건 줄 번호(작업 조건·단계 조건을 글 차례대로 세우려고) */
  const at = new Map<Cond, number>();
  let no = 0;
  for (const raw of text.split('\n')) {
    no++;
    const ln = raw.trimEnd();
    if (!ln.trim() || /^\s*#/.test(ln)) continue;
    const t = /^([a-z][\w-]*):/.exec(ln);
    if (t) {
      top = t[1]!;
      continue;
    }
    if (top === 'on') {
      const ev = /^ {2}([a-z_]+):/.exec(ln);
      if (ev) {
        flow.events.push(ev[1]!);
        inInputs = false;
      } else if (/^ {4}inputs:$/.test(ln)) inInputs = true;
      else if (inInputs && /^ {6}([\w-]+):$/.test(ln)) flow.inputs.push(/^ {6}([\w-]+):$/.exec(ln)![1]!);
      continue;
    }
    if (top !== 'jobs') continue;
    const head = /^ {2}([a-z][\w-]*):$/.exec(ln);
    if (head) {
      job = head[1]!;
      inSteps = false;
      cur = null;
      flow.jobs.set(job, '');
      continue;
    }
    flow.jobs.set(job, `${flow.jobs.get(job)}${ln}\n`);
    const jobIf = /^ {4}if: (.+)$/.exec(ln);
    if (jobIf) {
      const c: Cond = { at: `${file} ${job} (작업)`, job, cond: jobIf[1]!, index: -1 };
      flow.conds.push(c);
      at.set(c, no);
    }
    if (/^ {4}steps:$/.test(ln)) inSteps = true;
    else if (inSteps && /^ {6}- /.test(ln)) {
      cur = { job, index: flow.steps.filter((s) => s.job === job).length, id: null, name: '', text: ln.slice(6) };
      flow.steps.push(cur);
    } else if (inSteps && cur && /^ {8}/.test(ln)) cur.text += `\n${ln.slice(6)}`;
    else if (inSteps && !/^ {6}/.test(ln)) {
      inSteps = false;
      cur = null;
    }
    const stepIf = inSteps && cur ? /^ {6}(?:- | {2})if: (.+)$/.exec(ln) : null;
    if (stepIf && cur) {
      const c: Cond = { at: '', job, cond: stepIf[1]!, index: cur.index };
      flow.conds.push(c);
      at.set(c, no);
    }
  }
  for (const s of flow.steps) {
    s.id = /^(?:- | {2})id: ([\w-]+)$/m.exec(s.text)?.[1] ?? null;
    s.name = /^- name: (.+)$|^ {2}name: (.+)$/m.exec(s.text)?.slice(1).find(Boolean) ?? (/^- (?:uses|run): (.+)$/m.exec(s.text)?.[1] ?? '');
  }
  for (const c of flow.conds) if (c.index >= 0) c.at = `${file} ${c.job} ${flow.steps.find((s) => s.job === c.job && s.index === c.index)!.name}`;
  flow.conds.sort((a, b) => at.get(a)! - at.get(b)!);
  return flow;
}

/** 단계 출력: 셸이 $GITHUB_OUTPUT에 쓰는 열쇠 + 캐시 받기 액션의 cache-hit */
function written(s: StepInfo): string[] {
  const keys = [...s.text.matchAll(/echo "([\w-]+)=[^"\n]*" >> "\$GITHUB_OUTPUT"/g)].map((m) => m[1]!);
  if (/uses: actions\/cache\/restore@/.test(s.text)) keys.push('cache-hit');
  return keys;
}

/** 워크플로 하나의 어긴 것(늘 거짓·읽는 곳 없는 id·출력·앞에 없는 출력을 읽는 조건·한 작업 안 같은 일) */
function judge(flow: Flow): string[] {
  const bad: string[] = [];
  const has = (e: string) => flow.events.includes(e);
  for (const c of flow.conds) {
    // 그 워크플로 on:에 없는 이벤트를 견주는 조건(늘 거짓·늘 참)
    for (const m of c.cond.matchAll(/github\.event_name\s*[!=]=\s*'([\w-]+)'/g)) if (!has(m[1]!)) bad.push(`늘 거짓·늘 참 ${c.at}: on:에 없는 이벤트 ${m[1]} — ${c.cond}`);
    if (/github\.(?:base_ref|head_ref|event\.pull_request)/.test(c.cond) && !has('pull_request') && !has('pull_request_target')) bad.push(`늘 거짓 ${c.at}: pull_request 없는 워크플로에서 PR 값 — ${c.cond}`);
    for (const m of c.cond.matchAll(/\b(?:inputs|github\.event\.inputs)\.([\w-]+)/g)) if (!flow.inputs.includes(m[1]!)) bad.push(`늘 거짓 ${c.at}: 없는 입력 ${m[1]} — ${c.cond}`);
    for (const m of c.cond.matchAll(/\bneeds\.([\w-]+)\.outputs\.([\w-]+)/g)) bad.push(`늘 거짓 ${c.at}: 작업 출력 ${m[1]}.${m[2]}(이 저장소에 작업 outputs 없음) — ${c.cond}`);
    // 조건이 읽는 단계 출력은 같은 작업의 앞 단계가 쓰는 것이어야(아니면 늘 빈 값)
    for (const m of c.cond.matchAll(/\bsteps\.([\w-]+)\.outputs\.([\w-]+)/g)) {
      const src = flow.steps.find((s) => s.job === c.job && s.id === m[1]);
      if (!src || src.index >= c.index || !written(src).includes(m[2]!)) bad.push(`늘 빈 값 ${c.at}: steps.${m[1]}.outputs.${m[2]}를 앞 단계가 쓰지 않음 — ${c.cond}`);
    }
  }
  for (const s of flow.steps) {
    const body = flow.jobs.get(s.job) ?? '';
    if (s.id && !body.includes(`steps.${s.id}.`)) bad.push(`읽는 곳 없는 id ${flow.file} ${s.job} ${s.name}: ${s.id}`);
    if (s.id) for (const k of written(s)) if (k !== 'cache-hit' && !body.includes(`steps.${s.id}.outputs.${k}`)) bad.push(`읽는 곳 없는 출력 ${flow.file} ${s.job} ${s.name}: ${k}`);
    if (!s.id && written(s).some((k) => k !== 'cache-hit')) bad.push(`id 없이 쓰는 출력 ${flow.file} ${s.job} ${s.name}`);
  }
  // 한 작업 안 같은 일: 이름·id·조건 줄을 뺀 블록이 같은 단계
  const work = (s: StepInfo) => s.text.split('\n').filter((l) => !/^(?:- | {2})(?:name|id|if):/.test(l)).map((l) => l.replace(/^- /, '  ')).join('\n');
  const seen = new Map<string, string>();
  for (const s of flow.steps) {
    const k = `${s.job}\n${work(s)}`;
    if (seen.has(k)) bad.push(`한 작업 안 같은 일 ${flow.file} ${s.job}: 「${seen.get(k)}」·「${s.name}」`);
    else seen.set(k, s.name);
  }
  return bad;
}

const FLOWS_READ = FLOWS.map((f) => readFlow(f, readFileSync(join(DIR, f), 'utf8')));

/** 판정 표(.runtime/r350/progress.md (B) — 350차): 조건 글 → 갈래(파일마다 차례대로) */
const HOST_TRUE = "steps.glyph-key.outputs.key != 'none'";
const TABLE: Record<(typeof FLOWS)[number], [cond: string, kind: '뜻 있음' | '호스트 러너 늘 참'][]> = {
  'ci.yml': [
    ["${{ matrix.shard == 1 && !(github.event_name == 'pull_request' && github.base_ref == 'main') }}", '뜻 있음'],
    ["${{ matrix.shard == 1 && !(github.event_name == 'pull_request' && github.base_ref == 'main') }}", '뜻 있음'],
    ["${{ matrix.shard == 1 && !(github.event_name == 'pull_request' && github.base_ref == 'main') }}", '뜻 있음'],
    ['cancelled()', '뜻 있음'],
    ["${{ !cancelled() && (contains(needs.*.result, 'failure') || contains(needs.*.result, 'cancelled')) }}", '뜻 있음'],
  ],
  'deploy.yml': [
    ["github.event_name == 'push'", '뜻 있음'],
    ["steps.proven.outputs.proven != 'true'", '뜻 있음'],
    ["steps.proven.outputs.proven != 'true'", '뜻 있음'],
    ["steps.proven.outputs.proven != 'true'", '뜻 있음'],
    ["steps.proven.outputs.proven != 'true'", '뜻 있음'],
    [HOST_TRUE, '호스트 러너 늘 참'],
    [`${HOST_TRUE} && steps.glyph-cache.outputs.cache-hit != 'true'`, '뜻 있음'],
    ["steps.glyphs.outputs.staged == 'true'", '뜻 있음'],
    [HOST_TRUE, '호스트 러너 늘 참'],
  ],
  'mobile-validation.yml': [
    [HOST_TRUE, '호스트 러너 늘 참'],
    ["steps.baseline-reports.outputs.cache-hit == 'true'", '뜻 있음'],
    ["steps.baseline-measured.outputs.use != 'true'", '뜻 있음'],
    ["steps.baseline-measured.outputs.use != 'true' && steps.baseline-cache.outputs.cache-hit == 'true'", '뜻 있음'],
    ["steps.baseline-measured.outputs.use != 'true' && steps.baseline-cache.outputs.cache-hit != 'true'", '뜻 있음'],
    ["${{ !cancelled() && hashFiles('.runtime/performance/comparison.json') != '' }}", '뜻 있음'],
    ['failure()', '뜻 있음'],
    ['always()', '뜻 있음'],
    ["${{ !cancelled() && steps.audit-tools.outputs.glyphs-staged == 'true' }}", '뜻 있음'],
    [HOST_TRUE, '호스트 러너 늘 참'],
    ['failure()', '뜻 있음'],
    ['failure()', '뜻 있음'],
  ],
};

describe('350차 (B) 워크플로 조건 단계(정적): 늘 거짓 0·읽는 곳 없는 id·출력 0·한 작업 안 같은 일 0, 조건 26은 판정 표대로', () => {
  it('파일마다 if: 수(ci 5·deploy 9·mobile 12 — 합 26)와 조건 글·갈래가 판정 표와 같다(뜻 있음 22·호스트 러너 늘 참 4), 호스트 러너 늘 참은 285차 까닭이 남아 있다', () => {
    const got = Object.fromEntries(FLOWS_READ.map((f) => [f.file, f.conds.map((c) => c.cond)]));
    const want = Object.fromEntries(FLOWS.map((f) => [f, TABLE[f].map(([c]) => c)]));
    expect(got).toEqual(want);
    const all = FLOWS.flatMap((f) => TABLE[f]);
    expect([all.length, all.filter(([, k]) => k === '뜻 있음').length, all.filter(([, k]) => k === '호스트 러너 늘 참').length]).toEqual([26, 22, 4]);
    // 호스트 러너(ImageOS·ImageVersion이 늘 있음)에서 늘 참 — 자체 러너에서는 캐시를 쓰지 않으려는 갈래(285차 까닭, 열쇠 단계가 그 값을 만든다)
    const mobile = readFileSync(join(DIR, 'mobile-validation.yml'), 'utf8');
    expect(mobile).toContain('이미지 값을 모르면(자체 러너) 캐시를 쓰지 않는다');
    for (const f of FLOWS_READ) for (const s of f.steps.filter((x) => x.id === 'glyph-key')) expect(s.text, `${f.file} ${s.job}`).toContain('else k=none; fi');
  });

  it('세 워크플로 모두 어긴 것 0: on:에 없는 이벤트·입력·작업 출력을 보는 조건, 앞 단계가 쓰지 않는 출력을 읽는 조건, 읽는 곳 없는 id·출력, 한 작업 안 같은 일', () => {
    const bad = FLOWS_READ.flatMap(judge);
    expect(bad, `어긴 것 ${bad.length}:\n${bad.join('\n')}`).toEqual([]);
    // 셈이 비지 않음: 이벤트(ci pull_request·workflow_dispatch / deploy push·workflow_dispatch / mobile pull_request), id 12, 쓰는 출력 열쇠 10
    expect(FLOWS_READ.map((f) => f.events.join(' '))).toEqual(['pull_request workflow_dispatch', 'push workflow_dispatch', 'pull_request']);
    const steps = FLOWS_READ.flatMap((f) => f.steps);
    expect([steps.filter((s) => s.id).length, steps.flatMap((s) => written(s).filter((k) => k !== 'cache-hit')).length]).toEqual([12, 10]);
  });

  it('판정 꼴 자체: on:에 없는 이벤트·없는 입력·뒤 단계 출력·읽는 곳 없는 id·출력·같은 일 둘은 걸리고, 뜻 있는 조건은 걸리지 않는다', () => {
    const sample = [
      'name: t',
      'on:',
      '  pull_request:',
      'jobs:',
      '  a:',
      '    steps:',
      "      - run: echo one",
      "        if: github.event_name == 'schedule'",
      '      - name: Uses later',
      "        if: steps.late.outputs.k == 'x'",
      '        run: echo two',
      '      - name: Late',
      '        id: late',
      '        run: echo "k=1" >> "$GITHUB_OUTPUT"',
      '      - name: Lonely',
      '        id: lonely',
      '        run: echo "q=1" >> "$GITHUB_OUTPUT"',
      '      - name: Input',
      '        if: inputs.mode == 1',
      '        run: echo one',
      '      - name: Fine',
      "        if: github.event_name == 'pull_request' && failure()",
      '        run: echo three',
    ].join('\n');
    const bad = judge(readFlow('t.yml', sample)).map((b) => b.split(':')[0]);
    expect(bad).toEqual(['늘 거짓·늘 참 t.yml a echo one', '늘 빈 값 t.yml a Uses later', '늘 거짓 t.yml a Input', '읽는 곳 없는 id t.yml a Lonely', '읽는 곳 없는 출력 t.yml a Lonely', '한 작업 안 같은 일 t.yml a']);
  });
});
