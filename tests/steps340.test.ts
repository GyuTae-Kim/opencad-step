/**
 * 340차(재발 막기 — CI 워크플로 되풀이 단계 감사, NC 329차 꼴 ③): 같은 단계 글이 워크플로 셋·작업 여덟의 여러 자리에 복사돼 있다(11묶음 46자리 — .runtime/r340 되풀이 표).
 * 워크플로를 바꾼 최근 20커밋 가운데 다섯이 그 자리들을 손으로 함께 고쳤다(338차 npm ci 깃발 8·331차 setup-node .nvmrc 6·318차 뒤 도구 설치 3·295차 글꼴 열쇠 머리 4·
 * 289차 cache·upload-artifact 판 12). 묶지 않는다 — 로컬 복합 액션은 단계 이름이 「Run ./.github/actions/…」로 바뀌어 ci.yml 가르기 작업(triage)의 준비 단계 판정과 워크플로를
 * 읽는 시험이 함께 바뀌고, 재사용 워크플로는 검사 이름(test (k/5))이 바뀐다. 대신 묶음마다 정규화한 단계 글이 모든 자리에서 같은지 본다 — 한 자리만 고치면 이 시험이
 * 나머지 자리를 알린다. 일부러 다른 줄은 묶음마다 예외(줄 꼴·까닭·뺀 줄 수)로만 둔다. 워크플로 글은 읽기만 한다.
 * 정규화: 단계 블록(`      - `부터 다음 단계 앞까지)에서 주석 줄(셸 주석 포함)·빈 줄을 빼고 단계 들여쓰기 6칸을 뺀 글.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const DIR = join(__dirname, '../.github/workflows');
const FLOWS = ['ci.yml', 'deploy.yml', 'mobile-validation.yml'] as const;

interface Step {
  /** 「파일 작업 단계 n」 */
  at: string;
  lines: string[];
}
/** 워크플로마다 작업의 단계 블록(주석·빈 줄 뺌, 단계 들여쓰기 뺌) */
function steps(): Step[] {
  const all: Step[] = [];
  for (const f of FLOWS) {
    let job = '';
    let inSteps = false;
    let cur: Step | null = null;
    let n = 0;
    for (const raw of readFileSync(join(DIR, f), 'utf8').split('\n')) {
      const ln = raw.trimEnd();
      if (!ln.trim() || /^\s*#/.test(ln)) continue;
      const head = /^ {2}([a-z][\w-]*):$/.exec(ln);
      if (head) {
        job = head[1]!;
        inSteps = false;
        cur = null;
        n = 0;
      } else if (/^ {4}steps:$/.test(ln)) inSteps = true;
      else if (inSteps && /^ {6}- /.test(ln)) all.push((cur = { at: `${f} ${job} 단계 ${++n}`, lines: [ln.slice(6)] }));
      else if (inSteps && cur && /^ {8}/.test(ln)) cur.lines.push(ln.slice(6));
      else if (inSteps) {
        inSteps = false;
        cur = null;
      }
    }
  }
  return all;
}

/** 일부러 다른 줄: [줄 꼴, 까닭, 묶음 모든 자리에서 뺀 줄 수] */
type Drop = [RegExp, string, number];
interface Group {
  what: string;
  /** 단계 첫 줄(단계 이름·uses·run)로 고른다 */
  pick: RegExp;
  /** 자리 수(새 자리로 복사하거나 지우면 되풀이 표와 함께) */
  n: number;
  /** 견줄 글(기본: 예외 줄을 뺀 블록 전체) */
  key?: (lines: string[]) => string[];
  drop?: Drop[];
}
const PROVEN: Drop = [/^ {2}if: steps\.proven\.outputs\.proven != 'true'$/, '312차 — main 배포 test 조각은 같은 트리에서 조각 다섯을 통과한 PR이면 건너뜀', 1];
const GROUPS: Group[] = [
  { what: 'checkout', pick: /^- uses: actions\/checkout@/, n: 7, drop: [PROVEN] },
  { what: 'setup-node', pick: /^- uses: actions\/setup-node@/, n: 6, drop: [PROVEN] },
  { what: 'npm ci 단계', pick: /^- run: npm ci\b/, n: 6, drop: [PROVEN] },
  { what: '러너 줄', pick: /^- name: Note the runner CPU$/, n: 4 },
  {
    what: '글꼴 열쇠',
    pick: /^- name: Pick the Korean glyph cache key$/,
    n: 4,
    drop: [[/^ {4}echo "prefix=noto-cjk-sans-\$\{ImageOS:-\}-\$RUNNER_ARCH-" >> "\$GITHUB_OUTPUT"$/, '295차 — PR 휴대폰 검사 두 작업만 앞 이미지 판 머리(restore-keys)로도 받는다', 2]],
  },
  {
    what: '글꼴 받기',
    pick: /^- name: Restore the Korean glyph files of the last install$/,
    n: 3,
    drop: [
      [/^ {2}id: glyph-cache$/, 'validate-mobile 끝 남기기 단계가 cache-hit을 읽는다', 1],
      [/^ {4}restore-keys: \$\{\{ steps\.glyph-key\.outputs\.prefix \}\}$/, '295차 — PR 휴대폰 검사 두 작업만 앞 이미지 판 캐시도 받는다', 2],
    ],
  },
  { what: 'Chrome 데우기', pick: /^- name: Start warming Chrome in the background$/, n: 3 },
  {
    what: '뒤 글꼴 깔기(명령 줄 — validate-mobile GLYPH_STAGE·browser-check 폴더 만들기는 둘레)',
    pick: /^- name: Start installing Korean glyphs in the background$/,
    n: 3,
    key: (l) => l.filter((x) => x.includes('korean-glyphs.sh')).map((x) => x.trim().replace(/^run: /, '')),
  },
  {
    what: '뒤 도구 설치(lighthouse 둘·playwright-cli — 꾸러미 판만 다름, 318차 같은 줄 꼴)',
    pick: /^- name: Start installing (?:lighthouse|browser check tools) in the background$/,
    n: 3,
    key: (l) => l.slice(1).map((x) => x.replace(/ (?:lighthouse|@playwright\/cli)@[\d.]+;/, ' <도구>;')),
  },
  {
    what: '도구 기다림(단계 이름은 기다리는 도구)',
    pick: /^- name: Wait for (?:mobile audit|browser check) tools \(Korean glyphs, (?:lighthouse|playwright-cli)\)$/,
    n: 3,
    key: (l) => l.slice(1),
    drop: [
      [/^ {2}id: audit-tools$/, 'validate-mobile 끝 남기기 단계가 glyphs-staged를 읽는다', 1],
      [/glyph-staged/, '285차 — 캐시를 못 받아 apt로 깐 PR만 다시 돌리기용 글꼴을 남긴다(validate-mobile)', 1],
    ],
  },
  { what: '시험 조각', pick: /^- run: npx vitest run --shard=/, n: 2, drop: [PROVEN] },
];

describe('340차 워크플로 되풀이 단계(소스 글)', () => {
  it('단계 나누기가 작업 여덟의 단계를 모두 본다 — 워크플로 꼴이 바뀌어 나누기가 빗나가면 아래 같음 시험이 조용히 적게 세지 않게', () => {
    const all = steps();
    expect([...new Set(all.map((s) => s.at.replace(/ 단계 \d+$/, '')))]).toEqual([
      'ci.yml test',
      'ci.yml triage',
      'deploy.yml build',
      'deploy.yml test',
      'deploy.yml deploy',
      'deploy.yml baseline-reports',
      'mobile-validation.yml validate-mobile',
      'mobile-validation.yml browser-check',
    ]);
    const items = FLOWS.map((f) => [f, readFileSync(join(DIR, f), 'utf8').split('\n').filter((l) => /^ {6}- /.test(l)).length]);
    expect(FLOWS.map((f) => [f, all.filter((s) => s.at.startsWith(`${f} `)).length])).toEqual(items);
  });

  it('되풀이 묶음 11(46자리)마다 정규화한 단계 글이 모든 자리에서 같다 — 일부러 다른 줄은 예외(줄 꼴·까닭·셈)로만, 자리 수가 바뀌면(새로 복사·지움) 표와 함께', () => {
    const all = steps();
    const bad: string[] = [];
    let sites = 0;
    for (const g of GROUPS) {
      const got = all.filter((s) => g.pick.test(s.lines[0]!));
      sites += got.length;
      if (got.length !== g.n) bad.push(`${g.what}: 자리 ${got.length}(표 ${g.n}) — ${got.map((s) => s.at).join(', ')}`);
      const cut = new Map<RegExp, number>();
      const keys = got.map((s) => {
        const kept = s.lines.filter((l) => {
          const d = g.drop?.find(([re]) => re.test(l));
          if (d) cut.set(d[0], (cut.get(d[0]) ?? 0) + 1);
          return !d;
        });
        return (g.key ?? ((l: string[]) => l))(kept).join('\n');
      });
      for (const [re, why, n] of g.drop ?? []) if ((cut.get(re) ?? 0) !== n) bad.push(`${g.what}: 예외 줄 ${re} ${cut.get(re) ?? 0}번(표 ${n} — ${why})`);
      if (new Set(keys).size !== 1)
        bad.push(`${g.what}: 자리마다 글이 다름 — 한 자리만 고쳤으면 나머지도 함께(일부러면 예외에 까닭과 함께)\n${got.map((s, i) => `  ${s.at}: ${JSON.stringify(keys[i])}`).join('\n')}`);
    }
    // 조건부 npm ci 줄(validate-mobile 기준 빌드 — 기준·후보 의존성이 다를 때만, 기준으로 갔다 후보로 돌아옴)
    const cond = all.flatMap((s) => s.lines.filter((l) => /\bthen npm ci\b/.test(l)).map((l) => l.trim()));
    if (cond.length !== 2 || new Set(cond).size !== 1) bad.push(`조건부 npm ci 줄 ${cond.length}: ${JSON.stringify(cond)}`);
    expect([GROUPS.length, sites + cond.length, bad], bad.join('\n')).toEqual([11, 46, []]);
  });
});
