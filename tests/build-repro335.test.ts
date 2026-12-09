/**
 * 335차(CI 빌드 재현성 — NC 324차와 같은 주제 — 재발 막기): check:seo는 앱 지문(opencad-site-kit seo/app-fingerprint — dist/index.html의 main 나무·검색 정보
 * (dateModified·datePublished 뺌)·main 그림 + assets의 JS·CSS를 이름 차례로 sha256)을 site/content-history.json 기록과 견준다(「unchanged application fingerprint」).
 * 같은 커밋을 두 번 빌드해 dist가 달라지면 수정일 검사가 헛실패하거나, 앱이 바뀌지 않았는데 수정일을 바꿔야 한다. 335차는 두 빌드 dist가 바이트까지 같고
 * CI(main 배포·PR 휴대폰 검사)와 로컬의 자산 이름(내용 해시)이 같음을 확인했다(README 개발 335차 표) — 그 상태를 지키려고 빌드가 읽는 설정·도구 글에
 * 빌드 때 값(시각·임의 값·환경·머신·작업 폴더·절대 경로)이 새로 들면 실패한다.
 * - 서비스 워커 틀(tools/sw-source.mjs)의 Date.now는 틀 글 안(sw.js에 글로 들어가 실행 때 부르는 코드) 하나뿐, 틀이 빌드 때 끼우는 값은 판 이름·미리 담을 목록뿐.
 * - import.meta.url은 tools/site.mjs의 앱 정보 원본 자리 하나뿐(빌드가 파일을 읽는 데만 — 산출물에 들지 않음).
 * - vite 설정에 define(빌드 때 값 끼우기) 없음, 빌드 명령에 날짜·환경 값 끼우기 없음.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(__dirname, '..');
const read = (f: string): string => readFileSync(join(ROOT, f), 'utf8');

/** 빌드가 읽는 설정·도구 글(vite.config.ts가 가져오는 차례) */
const INPUTS = ['vite.config.ts', 'tools/site.mjs', 'tools/sw-source.mjs', 'site/i18n.mjs', 'site/i18n-core.mjs'];
/** 빌드 때 값 갈래 */
const VOLATILE: [string, RegExp][] = [
  ['시각', /\bDate\.now\(|\bnew Date\(|\bperformance\.now\(|\bprocess\.hrtime\b/g],
  ['임의 값', /\bMath\.random\(|\brandomUUID\(|\bgetRandomValues\(|\brandomBytes\(/g],
  ['환경', /\bprocess\.env\b|\bimport\.meta\.env\b/g],
  ['머신', /\bhostname\(|\buserInfo\(|\bos\.(?:hostname|userInfo|cpus|platform|arch)\b/g],
  ['작업 폴더', /\bprocess\.cwd\(/g],
  ['절대 경로', /['"`](?:\/Users\/|\/home\/|\/private\/|\/tmp\/|\/var\/folders\/|[A-Z]:\\\\)/g],
];

/** 서비스 워커 틀 글(return ` … `;) 자리 */
function swTemplate(text: string): [number, number] {
  const start = text.indexOf('return `');
  const end = text.lastIndexOf('`;');
  expect(start, 'tools/sw-source.mjs 틀 글').toBeGreaterThan(0);
  expect(end).toBeGreaterThan(start);
  return [start, end];
}

describe('335차 빌드 재현성: 빌드가 읽는 설정·도구 글에 빌드 때 값이 없다', () => {
  it('vite 설정·tools·site 스크립트에 시각·임의 값·환경·머신·작업 폴더·절대 경로 0(서비스 워커 틀 안 실행 코드 Date.now 하나 빼고)', () => {
    const found: string[] = [];
    for (const f of INPUTS) {
      const text = read(f);
      const [a, b] = f === 'tools/sw-source.mjs' ? swTemplate(text) : [-1, -1];
      for (const [kind, re] of VOLATILE)
        for (const m of text.matchAll(re)) {
          const inTemplate = m.index > a && m.index < b;
          if (!(inTemplate && m[0] === 'Date.now(')) found.push(`${f}:${text.slice(0, m.index).split('\n').length} ${kind} ${m[0]}`);
        }
    }
    expect(found, `빌드 때 값 ${found.length}:\n${found.join('\n')}`).toEqual([]);
    // 틀 안 실행 코드의 Date.now는 하나(최근 문서 시각 — 공유 받기), 틀이 빌드 때 끼우는 값은 판 이름(둘)·미리 담을 목록뿐
    const sw = read('tools/sw-source.mjs');
    const [a, b] = swTemplate(sw);
    const tpl = sw.slice(a, b);
    expect([tpl.match(/\bDate\.now\(/g)?.length, tpl.match(/\$\{[^}]*\}/g)]).toEqual([1, ['${version}', '${version}', '${JSON.stringify(urls)}']]);
  });

  it('import.meta.url은 앱 정보 원본 자리 하나, vite 설정에 define 없음, 빌드 명령에 날짜·환경 끼우기 없음', () => {
    const urls = INPUTS.flatMap((f) => [...read(f).matchAll(/import\.meta\.url/g)].map(() => f));
    expect(urls).toEqual(['tools/site.mjs']);
    expect(read('tools/site.mjs')).toContain("manifest: { source: new URL('../public/manifest.webmanifest', import.meta.url) }");
    expect(read('vite.config.ts')).not.toMatch(/\bdefine\s*:/);
    const scripts = (JSON.parse(read('package.json')) as { scripts: Record<string, string> }).scripts;
    expect(scripts.build).toBe('tsc --noEmit && vite build && npm run check:seo && npm run check:i18n');
    // STEP STL 변환 쪽: 공용 명령이 도구 쪽도 기록하게 사이트 설정 모듈을 넘긴다(--site tools/site.mjs — 날짜·환경 끼우기 아님)
    expect(scripts['update:content-dates']).toMatch(/^vite build && opencad-site update-content-dates --site tools\/site\.mjs$/);
  });

  it('지문 셈(site-kit): assets의 JS·CSS를 이름 차례로(소스 맵·sw.js·언어 쪽 페이지는 빠짐), 문서 지문은 날짜 칸을 뺀다 — 바뀌면 이 감사를 다시', () => {
    const fp = readFileSync(join(ROOT, 'node_modules/opencad-site-kit/seo/app-fingerprint.mjs'), 'utf8');
    expect(fp).toContain(".filter(file => /\\.(?:js|mjs|css)$/.test(file)).sort()");
    expect(fp).toContain("readFileSync(join(root, 'index.html'), 'utf8')");
    const dates = readFileSync(join(ROOT, 'node_modules/opencad-site-kit/seo/content-dates.mjs'), 'utf8');
    expect(dates).toContain("!['dateModified', 'datePublished'].includes(key)");
  });
});
