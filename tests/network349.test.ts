/**
 * 349차 (B) CI: 시험 중 바깥 망 요청 감사(NC 338차와 같은 주제 — 재발 막기 정적 시험). 시험이 실제 바깥 망(fetch·XHR·소켓·스크립트·글꼴·그림·서비스 워커·방문 통계)을
 * 부르면 CI에서 느리거나 망 탓으로 흔들린다. tests/ 전체(이 파일 빼고)와 앱 소스의 망 길을 글로 읽는다.
 * - 349차 셈(README 개발 349차 (B) 표): 주소 글이 든 시험 파일 24 — 호스트는 모두 예약 이름(.test·.example·example.com·한 낱말 — RFC 2606·6761)이거나
 *   이 앱의 공개 주소(주소 풀이·기대 href·흉내 오류 글·가짜 gh 출력 글 — 부르지 않음). 앱 망 길은 주소로 열기 fetch 하나(app.ts openUrl)이고 그 길을 여는 시험 8파일은
 *   모두 fetch 대역, 방문 통계는 main.ts만(시험은 가져오지 않음), jsdom은 하위 자원을 받지 않음(설정 없음). 의심 파일 셋을 소켓·dns·fetch 셈 도구로 돌려 바깥 부름 0,
 *   최근 실패 실행 여섯 로그의 망 탓 실패(ENOTFOUND·ECONNRESET·fetch failed·getaddrinfo 등) 0.
 * - 새로 걸리면: 실제로 부르는 시험은 대역(vi.stubGlobal('fetch', …) 또는 g.fetch 바꿔 끼우기 — 파일 끝에 되돌림)으로 막고 부른 주소를 단언한다. 주소 글은 예약 이름으로.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(__dirname, '..');
const SELF = 'tests/network349.test.ts';
const read = (f: string): string => readFileSync(join(ROOT, f), 'utf8');
/** dir 아래 파일 전부(저장소 기준 경로, 이름 차례) */
function walk(dir: string): string[] {
  return readdirSync(join(ROOT, dir))
    .sort()
    .flatMap((f) => (statSync(join(ROOT, dir, f)).isDirectory() ? walk(`${dir}/${f}`) : [`${dir}/${f}`]));
}
/** 주석 줄을 비운 글(줄 차례 그대로) */
const code = (text: string): string =>
  text
    .split('\n')
    .map((l) => (/^\s*(?:\/\/|\*|\/\*)/.test(l) ? '' : l))
    .join('\n');

/** 주소 글의 호스트 */
const HOST = /\bhttps?:\/\/([A-Za-z0-9.-]+)/g;
/** 예약 이름(부를 수 없는 — RFC 2606·6761)·한 낱말(점 없음 — 망 이름 아님)·제 기계 */
const RESERVED = /(?:^|\.)(?:test|example|invalid|localhost)$|^(?:example\.(?:com|net|org)|localhost|127\.0\.0\.1)$|^[^.]+$/;
/** 이 앱의 공개 주소: 글로만 쓴다(부르는 꼴은 아래 CALL이 막는다) */
const OWN: Record<string, string> = {
  'gyutae-kim.github.io': '이 앱·도구 모음 공개 주소 — 주소 풀이(parseStartQuery·languageUrl)·기대 href·흉내 오류 글·JSDOM url(하위 자원 받지 않음)',
  'github.com': '소스 저장소 링크 기대 href·가짜 gh 출력 글',
};
/** 실제로 부르는 꼴: 주소 글을 바로 부름·소켓·XHR·비컨·워커 스크립트·JSDOM 자원 받기 */
const CALL = [
  /\bfetch\(\s*['"`]https?:\/\//,
  /\b(?:https?|net|tls|dns)\.(?:get|request|connect|lookup)\(/,
  /\bnew (?:WebSocket|EventSource|XMLHttpRequest)\(/,
  /\bsendBeacon\(/,
  /\bimportScripts\(/,
  /\bresources:\s*['"]usable['"]/,
];
/** 시험이 앱에게 주소를 받게 함: 앱의 openUrl 부름·?open= 주소로 앱 세우기 */
const OPENS = /(?<![\w.])(?:app|a)\.openUrl\(|startAt\(\s*[`'"][^`'"\n]*\?open=/;
/** fetch 대역 */
const STUB = /vi\.stubGlobal\(\s*['"]fetch['"]|\b(?:g|globalThis|window)\.fetch\s*=(?!=)/;

/** 시험 글 하나 → 바깥 호스트(예약·이 앱 공개 주소 밖)·부르는 꼴·앱에 주소를 받게 하는데 대역이 없는지 */
function judge(text: string): { hosts: string[]; calls: string[]; opens: boolean; unstubbed: boolean } {
  const c = code(text);
  const hosts = [...new Set([...c.matchAll(HOST)].map((m) => m[1]!.toLowerCase()))];
  const calls = c.split('\n').filter((l) => CALL.some((re) => re.test(l)));
  const opens = OPENS.test(c);
  return { hosts, calls, opens, unstubbed: opens && !STUB.test(c) };
}

const TESTS = walk('tests').filter((f) => f !== SELF && /\.(?:ts|mts|mjs|js)$/.test(f));
const JUDGED = TESTS.map((f): [string, ReturnType<typeof judge>] => [f, judge(read(f))]);

describe('349차 (B) 시험 중 바깥 망 요청(정적)', () => {
  it('tests/의 주소 글은 예약 이름이거나 이 앱의 공개 주소(글로만)이고, 실제로 부르는 꼴(주소 바로 fetch·소켓·XHR·비컨·JSDOM 자원 받기)은 0', () => {
    const withUrl = JUDGED.filter(([, j]) => j.hosts.length);
    const outside = withUrl.flatMap(([f, j]) => j.hosts.filter((h) => !RESERVED.test(h) && !(h in OWN)).map((h) => `${f} ${h}`));
    expect(outside).toEqual([]);
    expect(JUDGED.flatMap(([f, j]) => j.calls.map((l) => `${f}: ${l.trim()}`))).toEqual([]);
    // 셈이 비지 않았는지(정규식이 낡아 아무것도 못 찾으면 위 같음이 헛되다): 349차 주소 글 파일 24
    expect(withUrl.length).toBeGreaterThanOrEqual(20);
    expect(Object.keys(OWN).filter((h) => !withUrl.some(([, j]) => j.hosts.includes(h)))).toEqual([]);
  });

  it('앱에게 주소를 받게 하는 시험(openUrl·?open= 주소로 세우기)은 모두 같은 파일에 fetch 대역이 있다 — 349차 8파일', () => {
    const opens = JUDGED.filter(([, j]) => j.opens);
    expect(opens.filter(([, j]) => j.unstubbed).map(([f]) => f)).toEqual([]);
    expect(opens.length).toBeGreaterThanOrEqual(8);
  });

  // STEP STL 변환 쪽: 도구 쪽 입구(src/convert/main.ts)도 방문 통계를 연다(앱 step으로 센다 — 쪽 HTML의 입구, 앱 입구와 같은 판정). 시험은 두 입구 모두 가져오지 않는다
  // 규격 부품 CAD 쪽: 셋째 입구(src/parts/main.ts) — 같은 판정(앱 step으로 센다), 시험은 가져오지 않는다
  it('앱의 망 길: src의 fetch 부름은 주소로 열기 하나(app.ts), 방문 통계 시작은 세 입구(앱 main.ts·도구 쪽 convert/main.ts·parts/main.ts)만이고 시험은 입구를 가져오지 않는다, XHR·비컨·그림·소켓 0, vite 시험 설정은 jsdom 자원 받기 없음', () => {
    const src = walk('src').filter((f) => /\.ts$/.test(f));
    const at = (re: RegExp) => src.flatMap((f) => code(read(f)).split('\n').filter((l) => re.test(l)).map(() => f));
    expect(at(/\bfetch\(/)).toEqual(['src/app/app.ts']);
    expect(at(/\binitAnalytics\(/)).toEqual(['src/app/main.ts', 'src/convert/main.ts', 'src/parts/main.ts']);
    expect(at(/\bXMLHttpRequest\b|\bsendBeacon\(|\bnew Image\(|\bnew (?:WebSocket|EventSource)\(|\bimportScripts\(/)).toEqual([]);
    const importsMain = /from\s+['"][^'"]*src\/(?:app|convert|parts)\/main['"]|import\(\s*['"][^'"]*src\/(?:app|convert|parts)\/main['"]\s*\)/;
    expect(TESTS.filter((f) => importsMain.test(code(read(f))))).toEqual([]);
    expect(/environmentOptions|resources:/.test(read('vite.config.ts'))).toBe(false);
  });

  it('판정 꼴 자체: 바깥 호스트·주소 바로 부름·대역 없는 주소 열기는 걸리고, 예약 이름·주석·대역 있는 열기는 걸리지 않는다', () => {
    const q = String.fromCharCode(39);
    const far = `const u = ${q}https://cdn.example.org/x.js${q};`;
    const direct = `await fetch(${q}https://x.test/a.stp${q});`;
    const reserved = `expect(parse(${q}https://x.test/?open=a${q})).toBe(1);`;
    const comment = `// fetch(${q}https://cdn.other.org/a${q})`;
    const open = `const r = await app.openUrl(${q}files/a.stp${q});`;
    const stubbed = `vi.stubGlobal(${q}fetch${q}, f);\n${open}`;
    const out = [far, direct, reserved, comment, open, stubbed].map(judge);
    expect(out.map((j) => [j.hosts.filter((h) => !RESERVED.test(h) && !(h in OWN)).length, j.calls.length, j.unstubbed])).toEqual([
      [1, 0, false],
      [0, 1, false],
      [0, 0, false],
      [0, 0, false],
      [0, 0, true],
      [0, 0, false],
    ]);
  });
});
