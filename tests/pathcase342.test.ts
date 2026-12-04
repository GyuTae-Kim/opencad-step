/**
 * 342차 (B) CI 대소문자·경로 차이 감사(NC 331차와 같은 주제 — 재발 막기 정적 시험). 작업자·리드의 로컬은 macOS(APFS가 대소문자를 가리지 않고 git core.ignorecase 참)이고
 * CI 러너는 리눅스(가림)라, 소스·시험·빌드·워크플로가 파일을 이름으로 부를 때 대소문자가 실제 이름과 다르면 로컬은 통과하고 CI만 깨진다(git도 대소문자만 바꾼 이름 바꿈을 놓친다).
 * import는 tsc가 본다(tsconfig에 forceConsistentCasingInFileNames 없음 — TypeScript 5부터 기본 참). 이 시험은 TS가 보지 않는 자리(시험의 readFileSync·readdirSync·vi.mock·.mjs 가져오기,
 * 워커 `new URL(…, import.meta.url)`, tools·site의 .mjs, 워크플로 run·path·hashFiles, package.json 스크립트)를 경로 꼴 글로 모아 견준다 — 342차 셈 4,348자리·어긋남 0(README 개발 342차 (B) 표).
 * - (1) 추적 이름(git ls-files — git이 없거나 실패하면 디스크 훑기)에 대소문자만 다른 둘(파일·폴더) 0.
 * - (2) 경로 꼴 글(src·tests·scripts·tools·.github·site 아래 글 파일과 vite.config.ts·package.json·index.html): 점으로 시작하는 상대 꼴이면 그 파일 폴더와 뿌리에서, 그 밖은 뿌리에서
 *   풀어(확장자 없는 모듈 꼴은 .ts·.mts·.mjs·.js·.json·/index.ts도) 글자 그대로 같은 추적 이름이 없는데 대소문자만 달리하면 같은 이름이 있으면 어김.
 *   찾지 못한 글(소스 글 안의 상대 import 인용·시험이 만든 이름·옛 이름)은 마지막 이름만으로도 견줘, 그 이름은 없고 대소문자만 다른 추적 이름이 있으면 어김.
 * - (3) tsconfig가 forceConsistentCasingInFileNames를 끄지 않고 TypeScript 판이 5 이상(기본 참).
 * - (4) TS가 보지 않는 꼴 자리가 셈에 실제로 든다(워커 URL·JSON 가져오기·new URL·워크플로 sh·package.json 스크립트·확장자 없는 vi.mock·카멜 이름 import).
 * 어긋나면: 글을 실제 이름으로 고친다(이름 쪽을 바꾸려면 git mv를 다른 이름을 거쳐 두 걸음으로 — 대소문자만 바꾸는 이름 바꿈은 macOS에서 git이 놓친다). 로컬 git 설정·tsconfig는 바꾸지 않는다.
 */
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, posix } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(__dirname, '..');
const read = (p: string): string => readFileSync(join(ROOT, p), 'utf8');
/** 만들어지는·내려받는 폴더(디스크 훑기에서 뺀다) */
const SKIP = new Set(['node_modules', 'dist', '.git', '.runtime', '.claude', 'coverage']);

/** 추적 파일(저장소 기준 경로) — git이 없거나 실패하면 디스크 훑기(읽은 이름은 디스크에 적힌 대소문자 그대로) */
function tracked(): { files: string[]; by: 'git' | 'disk' } {
  const r = spawnSync('git', ['ls-files', '-z'], { cwd: ROOT, encoding: 'utf8' });
  if (!r.error && r.status === 0 && r.stdout) return { files: r.stdout.split('\0').filter(Boolean), by: 'git' };
  const walk = (d: string): string[] =>
    readdirSync(join(ROOT, d)).flatMap((n) => {
      const p = d ? `${d}/${n}` : n;
      return SKIP.has(n) ? [] : statSync(join(ROOT, p)).isDirectory() ? walk(p) : [p];
    });
  return { files: walk(''), by: 'disk' };
}

const T = tracked();
/** 추적 파일과 그 폴더 이름 */
const NAMES = new Set(T.files);
for (const f of T.files) for (let d = posix.dirname(f); d !== '.'; d = posix.dirname(d)) NAMES.add(d);
/** 작은 글자 → 실제 이름들 */
const LOWER = new Map<string, string[]>();
for (const n of NAMES) LOWER.set(n.toLowerCase(), [...(LOWER.get(n.toLowerCase()) ?? []), n]);
/** 마지막 이름(파일·폴더) */
const LEAVES = new Set([...NAMES].map((n) => posix.basename(n)));
const LEAVES_LOWER = new Map([...LEAVES].map((n) => [n.toLowerCase(), n] as const));

/** 경로 꼴 글을 찾는 곳 */
const SCAN_DIRS = ['src', 'tests', 'scripts', 'tools', '.github', 'site'];
const SCAN_FILES = ['vite.config.ts', 'package.json', 'index.html'];
const TEXT = /\.(?:ts|mts|mjs|js|json|yml|yaml|sh|html)$/;
/** 경로 꼴 글: 점 상대 꼴(하나 이상의 「./」·「../」 뒤 이름) 또는 뿌리의 추적 폴더 이름으로 시작하는 이름 조각 — 앞 글자가 이름·경로 글자가 아닌 자리에서 */
const TOKEN = /(?<![\w./@$-])((?:\.{1,2}\/)+[\w@.-]+(?:\/[\w@.-]+)*|(?:src|tests|site|public|tools|scripts|\.github)(?:\/[\w@.-]+)+)/g;
/** 확장자 없는 모듈 꼴 */
const TRY = ['', '.ts', '.mts', '.mjs', '.js', '.json', '/index.ts'];

interface Ref {
  file: string;
  tok: string;
  /** 풀린 추적 이름 */
  at: string;
}
const SCAN = [...T.files.filter((f) => SCAN_DIRS.some((d) => f.startsWith(`${d}/`)) && TEXT.test(f)), ...SCAN_FILES.filter((f) => NAMES.has(f))];
const OK: Ref[] = [];
const BAD: string[] = [];
const MISS: string[] = [];
for (const file of SCAN) {
  for (const m of read(file).matchAll(TOKEN)) {
    const tok = m[1]!.replace(/\/+$/, '');
    const bases = tok.startsWith('.') ? [posix.dirname(file), '.'] : ['.'];
    const rels = bases.map((b) => posix.normalize(posix.join(b, tok))).filter((r) => r !== '.' && !r.startsWith('..'));
    if (!rels.length) continue;
    const cands = rels.flatMap((r) => TRY.map((e) => r + e));
    const hit = cands.find((p) => NAMES.has(p));
    if (hit) {
      OK.push({ file, tok, at: hit });
      continue;
    }
    const near = cands.map((p) => LOWER.get(p.toLowerCase())).find(Boolean);
    const leaf = posix.basename(tok);
    const leafNear = TRY.some((e) => LEAVES.has(leaf + e)) ? undefined : TRY.map((e) => LEAVES_LOWER.get((leaf + e).toLowerCase())).find(Boolean);
    if (near) BAD.push(`${file}: 「${tok}」 — 실제 이름 ${near.join(' · ')}`);
    else if (leafNear) BAD.push(`${file}: 「${tok}」 — 마지막 이름의 실제 꼴 ${leafNear}`);
    else MISS.push(`${file}: ${tok}`);
  }
}

describe('342차 (B) 대소문자·경로 차이(정적): 추적 이름과 글로 부르는 경로가 대소문자까지 같다', () => {
  it('(1) 추적 이름(파일·폴더)에 대소문자만 다른 둘이 없다(리눅스 러너에서 둘로 갈리고 macOS에서는 하나로 겹침)', () => {
    const dup = [...LOWER.values()].filter((v) => v.length > 1).map((v) => v.join(' · '));
    expect(T.files.length).toBeGreaterThan(300);
    expect(dup, `대소문자만 다른 이름 ${dup.length}(${T.by}):\n${dup.join('\n')}`).toEqual([]);
  });

  it('(2) 시험·스크립트·설정·워크플로·소스의 경로 꼴 글이 실제 이름과 대소문자까지 같다(342차 4,348자리 — 어긋남 0)', () => {
    expect(SCAN.length).toBeGreaterThan(300);
    expect(OK.length).toBeGreaterThan(3000);
    expect(BAD, `대소문자 어긋남 ${BAD.length}(${T.by} — 찾지 못한 글 ${MISS.length}은 셈 밖):\n${BAD.join('\n')}`).toEqual([]);
  });

  it('(3) tsconfig가 import 대소문자 검사(forceConsistentCasingInFileNames)를 끄지 않고 TypeScript 판이 5 이상(기본 참)', () => {
    const ts = JSON.parse(read('tsconfig.json')) as { compilerOptions?: Record<string, unknown> };
    const ver = (JSON.parse(readFileSync(join(ROOT, 'node_modules/typescript/package.json'), 'utf8')) as { version: string }).version;
    expect([ts.compilerOptions?.forceConsistentCasingInFileNames !== false, Number(ver.split('.')[0]) >= 5]).toEqual([true, true]);
  });

  it('(4) TS가 보지 않는 꼴 자리가 셈에 든다(워커 URL·JSON 가져오기·new URL·vite 설정·package.json·워크플로 sh·확장자 없는 vi.mock·카멜 이름 import)', () => {
    const MUST: [file: string, target: string][] = [
      ['src/app/client.ts', 'src/worker/parse.worker.ts'],
      ['src/app/app.ts', 'src/worker/check.worker.ts'],
      ['site/i18n.mjs', 'site/locales/zh-CN.json'],
      ['tools/site.mjs', 'public/manifest.webmanifest'],
      ['vite.config.ts', 'tools/site.mjs'],
      ['package.json', 'scripts/sweep/sweep.mjs'],
      ['.github/workflows/mobile-validation.yml', '.github/korean-glyphs.sh'],
      ['tests/app/remain248.test.ts', 'src/app/core.ts'],
      ['tests/app/remain248.test.ts', 'tests/stepText.ts'],
    ];
    const lost = MUST.filter(([f, t]) => !OK.some((r) => r.file === f && r.at === t)).map(([f, t]) => `${f} → ${t}`);
    expect(lost, `셈에 들지 않은 자리:\n${lost.join('\n')}`).toEqual([]);
  });
});
