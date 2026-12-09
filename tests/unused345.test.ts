/**
 * 345차 (B) 쓰지 않는 것(NC 334차 꼴 — 정적): 다른 파일이 부르지 않는 src 내보내기(tsc noUnusedLocals가 못 잡음)·가리키는 곳 없는 src 파일·
 * 부르는 곳 없는 npm 스크립트가 typecheck·시험·읽는 짐을 늘리지 않게 — 아무도 부르지 않는 것은 0이거나 둔 표(까닭과 함께)에 있다.
 * 셈: 내보내기마다 그 모듈을 경로로 가리키는 다른 파일(가져오기·다시 내보내기·동적 import()·typeof import()·new URL·vi.mock·index.html src)이
 * 그 이름을 낱말로 품는지(주석 뺀 글 — 넘쳐 잡으면 「씀」 쪽이라 쓰는 것을 지울 거리로 잡지 않는다). 이름을 다시 내보내는 파일은 건너 그 파일을 가리키는 쪽에서 찾고,
 * 꾸러미 입구(src/index.ts)가 다시 내보내면 공개로 친다.
 * 345차 셈: src 107파일·`^export ` 1,014줄·이름 970 — 공개 39·시험 밖이 부름 574·시험만 211(둠)·그 파일 안에서만 139(export만 뗄 거리 — 표와 판단만)·
 * 아무도 7 → 앱 모듈 둘 지움(entmeasure.ts entityAnnotation·exactbound.ts certifyConcave), 라이브러리 다섯 둠(아래 KEEP). 쓰지 않는 파일 0·스크립트 1(test:watch 둠).
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SELF = 'tests/unused345.test.ts';
const read = (f: string): string => readFileSync(join(ROOT, f), 'utf8');
/** dir 아래 파일 전부(저장소 기준 경로 — node_modules 빼고) */
function walk(dir: string): string[] {
  return readdirSync(join(ROOT, dir))
    .sort()
    .flatMap((f) => (f === 'node_modules' ? [] : statSync(join(ROOT, dir, f)).isDirectory() ? walk(`${dir}/${f}`) : [`${dir}/${f}`]));
}

type Kind = 'public' | 'prod' | 'test' | 'own' | 'nobody';
/** 주석을 뺀 글(블록 주석·줄 주석 — 문자열 안 「//」는 앞 글자가 빈칸·괄호일 때만 잘린다) */
const strip = (t: string): string => t.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[\s;{}(),])\/\/[^\n]*/g, '$1');
/** 모듈을 경로로 가리키는 꼴 */
const SPEC = /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+|new URL\(\s*|vi\.(?:do)?[mM]ock\(\s*|\bsrc=)['"]([^'"]+)['"]/g;
/** 내보내기 선언(이름) */
const DECL = /^export\s+(?:declare\s+)?(?:default\s+)?(?:async\s+)?(?:abstract\s+)?(?:function\*?|class|const|let|var|interface|type|enum|namespace)\s+([A-Za-z_$][\w$]*)/gm;
const LOCAL_LIST = /^export\s*(?:type\s*)?\{([^}]*)\}\s*;?\s*$/gm;
const word = (n: string): RegExp => new RegExp(`(?<![\\w$])${n.replace(/\$/g, '\\$')}(?![\\w$])`, 'g');

/** 파일들(경로 → 글)의 src 내보내기를 가른다. entry는 꾸러미 입구(가리키는 곳이 없어도 쓰는 파일 — 다시 내보내면 공개) */
function classify(files: ReadonlyMap<string, string>, entry: string): { rows: [file: string, name: string, kind: Kind][]; lonely: string[]; exportLines: number } {
  const code = new Map([...files].map(([f, t]) => [f, strip(t)] as const));
  const src = [...files.keys()].filter((f) => f.startsWith('src/') && f.endsWith('.ts') && !f.endsWith('.d.ts'));
  const srcSet = new Set(src);
  const resolve = (from: string, spec: string): string | null => {
    if (/\?raw\b/.test(spec)) return null;
    const s = spec.replace(/\?.*$/, '');
    const base = s.startsWith('.') ? posix.normalize(posix.join(posix.dirname(from), s)) : s.startsWith('/src/') ? s.slice(1) : null;
    if (!base) return null;
    return [base, base.replace(/\.js$/, '.ts'), `${base}.ts`, `${base}/index.ts`].find((c) => srcSet.has(c)) ?? null;
  };
  const refs: [from: string, to: string, how: 'import' | 'all' | 'names', names: string[]][] = [];
  for (const [f, t] of code) {
    for (const m of t.matchAll(SPEC)) {
      const to = resolve(f, m[1]!);
      if (!to || to === f) continue;
      const head = t.slice(Math.max(0, m.index - 400), m.index + m[0].length);
      const names = /export\s*(?:type\s*)?\{([^}]*)\}\s*from\s*['"][^'"]+['"]$/.exec(head);
      if (/export\s*\*\s*from\s*['"][^'"]+['"]$/.test(head)) refs.push([f, to, 'all', []]);
      else if (names) refs.push([f, to, 'names', names[1]!.split(',').map((x) => x.trim().replace(/^type\s+/, '').split(/\s+as\s+/)[0]!).filter(Boolean)]);
      else refs.push([f, to, 'import', []]);
    }
  }
  const users = (to: string, name: string, seen = new Set<string>()): Kind[] => {
    if (seen.has(to)) return [];
    seen.add(to);
    const out: Kind[] = [];
    for (const [f, t, how, names] of refs) {
      if (t !== to) continue;
      if (how === 'import') {
        if (word(name).test(code.get(f)!)) out.push(f.startsWith('tests/') ? 'test' : 'prod');
      } else if (how === 'all' || names.includes(name)) out.push(...(f === entry ? ['public' as const] : []), ...users(f, name, seen));
    }
    return out;
  };
  const rows: [string, string, Kind][] = [];
  let exportLines = 0;
  for (const f of src) {
    const t = files.get(f)!;
    exportLines += (t.match(/^export /gm) ?? []).length;
    const names = new Set([...t.matchAll(DECL)].map((m) => m[1]!));
    for (const m of t.matchAll(LOCAL_LIST)) for (const x of m[1]!.split(',')) names.add(x.trim().replace(/^type\s+/, '').split(/\s+as\s+/).pop()!);
    names.delete('');
    for (const n of names) {
      const u = users(f, n);
      const own = (code.get(f)!.match(word(n)) ?? []).length;
      rows.push([f, n, u.includes('public') ? 'public' : u.includes('prod') ? 'prod' : u.length ? 'test' : own > 1 ? 'own' : 'nobody']);
    }
  }
  const pointed = new Set([entry, ...refs.map(([, t]) => t)]);
  return { rows, lonely: src.filter((f) => !pointed.has(f)), exportLines };
}

/** 아무도 부르지 않지만 두는 내보내기(「파일 이름」 → 까닭) */
const KEEP: Record<string, string> = {
  'src/curves.ts polylineLength': '라이브러리 모듈 — package.json exports "./*"로 opencad-step/curves 하위 경로가 공개 꼴(지우는 것은 판단 거리 — README 개발 345차)',
  'src/math.ts v3': '라이브러리 벡터 도구 — 위와 같음(opencad-step/math)',
  'src/math.ts wrapPi': '위와 같음',
  'src/math.ts transformDir': '위와 같음(transformPoint의 짝)',
  'src/math.ts scaleTranslation': '위와 같음',
};
/** 부르는 곳(워크플로·README·다른 스크립트·scripts/) 없는 npm 스크립트 → 까닭 */
const KEEP_SCRIPTS: Record<string, string> = {
  'test:watch': '개발자 지켜보기(vitest 기본 꼴) — package.json은 이번 차수에 바꾸지 않음(판단 거리)',
};

// 쪽 HTML 둘: 앱 뿌리(index.html → src/app/main.ts)와 앱 안 도구 쪽(STEP STL 변환 step-stl-converter/index.html → src/convert/main.ts) — 입구 스크립트를 가리킨다
const PAGES = ['index.html', 'step-stl-converter/index.html'];
const FILES = new Map(
  [...walk('src'), ...walk('tests'), ...walk('scripts'), ...walk('tools'), 'vite.config.ts', ...PAGES]
    .filter((f) => f !== SELF && (PAGES.includes(f) || (/\.(?:ts|mts|mjs|js)$/.test(f) && !/\.d\.m?ts$/.test(f))))
    .map((f) => [f, read(f)] as const),
);

describe('345차 (B) 쓰지 않는 것(정적): 아무도 부르지 않는 src 내보내기·파일·npm 스크립트는 0 또는 둔 표', () => {
  const { rows, lonely, exportLines } = classify(FILES, 'src/index.ts');
  const count = (k: Kind): number => rows.filter(([, , x]) => x === k).length;

  it('셈이 비지 않았다(정규식이 낡아 아무것도 못 찾으면 아래 같음이 헛되다) — 345차 src 107파일·export 줄 1,014·이름 970', () => {
    const src = [...FILES.keys()].filter((f) => f.startsWith('src/'));
    expect([src.length >= 100, exportLines >= 900, rows.length >= 900, count('public') >= 30, count('prod') >= 500, count('test') >= 150, count('own') >= 100]).toEqual([true, true, true, true, true, true, true]);
  });

  it('아무도 부르지 않는 내보내기는 둔 표(KEEP — 라이브러리 하위 경로 공개 꼴)뿐, 가리키는 곳 없는 src 파일 0', () => {
    const nobody = rows.filter(([, , k]) => k === 'nobody').map(([f, n]) => `${f} ${n}`);
    expect(nobody.sort()).toEqual(Object.keys(KEEP).sort());
    expect(Object.values(KEEP).filter((why) => why.length < 4)).toEqual([]);
    expect(lonely).toEqual([]);
  });

  it('npm 스크립트마다 워크플로·README·다른 스크립트·scripts/가 부른다(둔 표 KEEP_SCRIPTS 빼고)', () => {
    const pkg = JSON.parse(read('package.json')) as { scripts: Record<string, string> };
    const callers = [...walk('.github').map(read), read('README.md'), ...Object.values(pkg.scripts), ...walk('scripts').map(read)].join('\n');
    const esc = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const lone = Object.keys(pkg.scripts).filter((n) => !new RegExp(`npm (?:run )?(?:-s )?${esc(n)}(?![\\w:-])`).test(callers));
    expect(lone).toEqual(Object.keys(KEEP_SCRIPTS));
  });

  it('판정 꼴 자체: 가져와 씀·typeof import 이름·시험만·그 파일 안에서만·주석에만·입구가 다시 내보냄을 가른다', () => {
    const files = new Map([
      ['src/mod345/a.ts', 'export const used = 1;\nexport type Shape = { n: number };\nexport function inner(): number {\n  return 2;\n}\nexport const dead = inner();\nexport const viaType = 3;\nexport const onlyTest = 4;\nexport const commented = 5;\n'],
      ['src/mod345/b.ts', "import { used, type Shape } from './a';\n// commented\ntype K = Pick<typeof import('./a'), 'viaType'>;\nexport const x: Shape = { n: used };\nexport type { K };\n"],
      ['src/mod345/entry.ts', "export { x } from './b';\n"],
      ['tests/mod345.test.ts', "import { onlyTest } from '../src/mod345/a';\nexpect(onlyTest).toBe(4);\n"],
    ]);
    const got = classify(files, 'src/mod345/entry.ts');
    expect(got.rows.map(([f, n, k]) => `${f.slice(11)} ${n} ${k}`)).toEqual(['a.ts used prod', 'a.ts Shape prod', 'a.ts inner own', 'a.ts dead nobody', 'a.ts viaType prod', 'a.ts onlyTest test', 'a.ts commented nobody', 'b.ts x public', 'b.ts K own']);
    expect(got.lonely).toEqual([]);
  });
});
