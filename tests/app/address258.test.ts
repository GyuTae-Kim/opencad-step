// @vitest-environment jsdom
/**
 * 258차(재발 막기): 주소로 받는 값 견딤 — 앱이 주소(URL)에서 받는 값(보기 링크 `#view=…` — 카메라·단면·고른 것·격리·분해·손질, 시작 물음 `?open=`·`?sample`·
 * `?recent=`·`?share-error=`, 파일 이름 — 주소 끝 마디)이 깨졌거나 이상하거나 남이 만든 것이어도 (가) 잡히지 않은 예외·약속 거부 0, (나) 화면이 깨지지 않음(못 쓰는
 * 카메라·단면 값은 버리고 기본 보기, 없는 번호는 건너뜀, 아주 긴 해시·많은 항목은 상한), (다) 남이 만든 글이 HTML로 풀리지 않음, (라) `?open=`이 가리키는 주소를
 * 받을 수 없으면 이미 있는 받기 실패 알림·덮개 없음, (마) 깨진 링크는 조용히 기본 보기(같은 실패를 되풀이 알리지 않음), (바) hashchange도 같은 기준(리드가 적어 둔 기준).
 * 302차(openlink302 — 리드 기준 「조용히 아무 일도 안 함 = 어김」): (마)를 바꿈 — 읽을 칸이 하나도 없는 보기 링크는 기본 보기 그대로에 한 줄 경고(시작·해시 바꿈마다),
 * 빈 ?open=은 「비어 있습니다」 오류, 받기 실패(TypeError)는 영어 원문 대신 「인터넷 연결」 글. 칸 하나라도 읽히면 그 칸만 버리는 것은 그대로.
 * - 감사 표(README 개발 절 258차 문단·.runtime 표와 같은 id — U1~U13): src 전체 .ts에서 주소에서 받는 꼴을 파일마다 세어 표(SITES)와 같다 — 표 밖으로 새 자리가
 *   생기면 실패(새 자리는 이 기준으로 먼저 가린다).
 * - 순수 함수: decodeViewLink·decodeTweakLink·parseStartQuery·baseName에 깨진 꼴·큰 수·많은 항목(1 MiB 해시는 한 번 — 메모리에서 만든다).
 * - 실제 앱(StepApp — jsdom, main.ts 차례: 앱 → 번역층 → start, 실제 코어·가짜 WebGL2, 해석은 가짜 Worker가 같은 해석 함수로 — storage256 꼴): 주소를
 *   history.replaceState로 그 꼴에 두고 앱을 세운다(start가 주소를 읽는다). 해시 바꿈은 replaceState 뒤 hashchange 사건. 받기는 가짜 fetch(네트워크 없음 —
 *   TypeError·404·예제 바이트). 끝나면 가짜를 모두 거두고 주소를 원래대로.
 * - ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저(257차와 같은 목록). 13번: 기다림은 마감 안 DOM 조용함·vi.waitFor(조건·상한)뿐.
 * src를 소스 글로 읽는다(ci-guard 12번 — 아래 파일의 주소 줄·고침 줄을 바꾸면 이 시험도).
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { StepApp } from '../../src/app/app';
import { closeDialog } from '../../src/app/dialog';
import type { ExplodeAxis } from '../../src/app/explode';
import { decodeTweakLink } from '../../src/app/explodetweak';
import { baseName, OPEN_REFUSED, parseStartQuery, SAMPLE_NAME } from '../../src/app/files';
import { clipText } from '../../src/app/ftext';
import { installLocalization } from '../../src/app/i18n';
import { parseStepFile } from '../../src/app/job';
import { closeMenu } from '../../src/app/menu';
import { packSceneNormals } from '../../src/app/normals';
import { errorText, type ParseOptions } from '../../src/app/protocol';
import { sampleStepText } from '../../src/app/sample';
import { decodeViewLink } from '../../src/app/viewlink';
import { fake2d, fakeGL } from './fakeview';

const ROOT = join(__dirname, '../..');
const read = (p: string): string => readFileSync(join(ROOT, p), 'utf8');
/** src 아래 .ts 전부(저장소 기준 경로, 이름 차례) */
function tsFiles(dir: string): string[] {
  return readdirSync(join(ROOT, dir))
    .sort()
    .flatMap((f) => (statSync(join(ROOT, dir, f)).isDirectory() ? tsFiles(`${dir}/${f}`) : f.endsWith('.ts') ? [`${dir}/${f}`] : []));
}
const SRC: [file: string, text: string][] = tsFiles('src').map((f) => [f, read(f)]);
const textOf = (file: string): string => SRC.find(([f]) => f === file)?.[1] ?? read(file);

const APP = 'src/app/app.ts';
const FILES = 'src/app/files.ts';
const I18N = 'src/app/i18n.ts';
const TWEAK = 'src/app/explodetweak.ts';
const VIEWLINK = 'src/app/viewlink.ts';
const EXTFILES = 'src/extfiles.ts';

// ───────────────────────── 감사 표 ─────────────────────────

/** 세는 꼴(차례 그대로 SITES의 수) */
const KINDS: [name: string, re: RegExp][] = [
  ['location.hash', /\blocation\.hash\b/g],
  ['location.search', /\blocation\.search\b/g],
  ['location.href', /\blocation\.href\b/g],
  ['location.pathname·hostname', /\blocation\.(?:pathname|hostname)\b/g],
  ['URLSearchParams', /\bURLSearchParams\b/g],
  ['.searchParams', /\.searchParams\b/g],
  ["'hashchange'·'popstate'", /'(?:hashchange|popstate)'/g],
  ['decodeURI(Component)(', /\bdecodeURI(?:Component)?\(/g],
];
/**
 * 파일 → [location.hash, location.search, location.href, location.pathname·hostname, URLSearchParams, .searchParams, 'hashchange'·'popstate', decodeURI] — 258차 표.
 * app.ts: 시작 해시(U1)·해시 바꿈(U2 — 듣기 하나·읽기 하나), 시작 물음(U7 — search·href), 한 번 쓰는 인자 지우기(U9 — href), 보기 링크 복사(U13 — href 둘).
 * 302차: U1·U2는 같은 hashView가 한 번 읽고(hash 2 → 1), U7은 문서 기준 주소 document.baseURI로 상대 ?open=을 푼다(언어 쪽 <base href="../"> — href 4 → 3).
 * files.ts: parseStartQuery(U7)·withoutOnceParams(U9 — searchParams 넷)·baseName(U11). i18n.ts: 언어(site-kit currentLanguage — 경로·?lang=, 바꿀 때 나가는 주소 — site-kit 몫).
 * 352차: files.ts downloadName의 % 풀기 도우미 decoded(서버가 준 이름 filename*·날 UTF-8 filename — 받은 응답 머리, 깨졌으면 원문·다음 후보 — response352) — decodeURI 1 → 2.
 * viewlink.ts: 해시 몸 풀기(U3)
 * 파일 주소로 열기(opencad-site-kit/open-url): app.ts href 3 → 5 — 다른 사이트 파일 열기를 취소하면 ?open을 지우는 주소(U9와 같은 withoutOnceParams 길)·
 * 「파일 링크 복사」의 앱 주소(openUrlLink — 다른 인자·해시를 빼고 ?open=<받은 주소>, U13 보기 링크 복사와 같은 꼴). files.ts searchParams 4 → 3 —
 * withoutOnceParams가 지울 이름 목록을 돌며 지운다(?recent·?share-error 그대로, 취소한 ?open). ?open 값 풀기는 site-kit resolveOpenUrl(같은 URL 풀기 — 셈 밖)
 * 484차(startparam484): app.ts href 5 → 4 — 보기 링크 복사(U13)의 두 자리가 바탕 주소 viewBase 하나로(지금 문서를 가리키지 않는 ?open·?sample을 뺌 —
 * 시작 물음 U7과 같은 parseStartQuery로 읽고 U9와 같은 withoutOnceParams로 뺌, 주소 줄은 그대로)
 * 493차(addressfit493): app.ts href 4 → 5 — 다른 파일을 연 뒤 주소 줄 맞추기(fitAddress — viewBase 판정 한 곳을 지금 주소와 견줘 다르면 replaceState,
 * 리드 결정 12-11: 12-10 결정 고침)
 * 554차(outside554): extfiles.ts uriFile — STEP 셋째 판 REFERENCE 절에 적힌 다른 파일 이름의 % 풀기(보이는 이름일 뿐 — 그 주소로 가거나 요청하지 않음, 깨졌으면 적힌 대로)
 */
const SITES: Record<string, number[]> = {
  [APP]: [1, 1, 5, 0, 0, 0, 1, 0],
  [FILES]: [0, 0, 0, 0, 1, 3, 0, 2],
  [I18N]: [0, 0, 2, 3, 0, 0, 0, 0],
  [VIEWLINK]: [0, 0, 0, 0, 0, 0, 0, 1],
  [EXTFILES]: [0, 0, 0, 0, 0, 0, 0, 1],
  // 555차: 조립이 적은 부품 파일의 위치(주소 꼴) 풀기 — 함께 받은 파일 이름과 견주는 데만 쓰고 받으러 가지 않는다(깨진 꼴은 그대로)
  'src/join.ts': [0, 0, 0, 0, 0, 0, 0, 1],
};

describe('258차 감사 표(소스 글): 주소에서 받는 자리', () => {
  it('주소에서 받는 꼴을 파일마다 센 수가 표(SITES)와 같고, document.referrer·document.URL·document.location·window.name·location[…]은 0, 남의 글을 innerHTML로 넣는 h() html 칸은 쓰지 않는다', () => {
    const got: Record<string, number[]> = {};
    for (const [f, text] of SRC) {
      const n = KINDS.map(([, re]) => [...text.matchAll(re)].length);
      if (n.some(Boolean)) got[f] = n;
    }
    expect(got).toEqual(SITES);
    expect(SRC.filter(([, t]) => /document\.referrer|document\.URL|document\.location|window\.name|location\[/.test(t)).map(([f]) => f)).toEqual([]);
    // dom.ts h()의 html 칸(innerHTML)을 부르는 곳 0 — 파일 이름·주소 글은 글 마디·속성 값으로만(U12)
    expect(SRC.filter(([f, t]) => f !== 'src/app/dom.ts' && /\bhtml: /.test(t)).map(([f]) => f)).toEqual([]);
  });

  it('258차 고침 줄: 보기 링크 카메라 대상점·거리와 단면 위치는 LIMIT(1e15 — 코어 COORD_LIMIT와 같음) 안만(U3), 손질 링크는 곱한 성분을 파일 길과 같은 okComps로(U5)', () => {
    expect([
      textOf(VIEWLINK).includes('const inLimit = (x: number): boolean => Math.abs(x) <= LIMIT;'),
      textOf(VIEWLINK).includes('nums[3]! > 0 && nums.slice(0, 4).every(inLimit)'),
      textOf(VIEWLINK).includes('len > 0 && len < Infinity && inLimit(nums[3]! / len)'),
      textOf(TWEAK).includes('if (okComps(c, dims)) out.push([k, c]);'),
    ]).toEqual([true, true, true, true]);
  });
});

// ───────────────────────── 순수 함수 ─────────────────────────

describe('258차 순수: 보기 링크·손질 링크·시작 물음·주소 끝 이름', () => {
  it('깨진 보기 링크(끊긴 퍼센트·JSON·꼴이 아닌 몸·NaN·Infinity·거리 0·음수·법선 0·위치 무한·exp 없는 exm)는 null(조용히 기본 보기 — 던지지 않음), 옛 판 꼴은 그대로 읽는다', () => {
    const broken = [
      '#view=%E0%A4%A',
      '#view=cam%3A%E0%A4%A',
      `#view=${encodeURIComponent('{"cam":[1,2,3],"sec":null}')}`,
      '#view={"cam":1}',
      '#view=garbage',
      '#view=;;;:::,,,',
      '#view=cam:NaN,0,0,100,0,0,p',
      '#view=cam:Infinity,0,0,100,0,0,p',
      '#view=cam:0,0,0,1e999,0,0,p',
      '#view=cam:0,0,0,0,0,0,p',
      '#view=cam:0,0,0,-5,0,0,p',
      '#view=cam:1,2,3',
      '#view=sec:NaN,0,1,0',
      '#view=sec:0,0,0,1',
      '#view=sec:1,0,0,Infinity',
      '#view=sel:x',
      '#view=exp:NaN',
      '#view=exm:1+0/1:1',
      '#views=cam:0,0,0,1,0,0,p',
    ];
    expect(broken.map((h) => [h, decodeViewLink(h)])).toEqual(broken.map((h) => [h, null]));
    // 옛 판: 투영 없는 카메라(원근)·방식 없는 분해(조립 단계별)·마디 하나 고른 것
    expect(decodeViewLink('#view=cam:1,2,3,50,0.5,-0.25;exp:40;sel:0/2/1')).toEqual({
      cam: { target: [1, 2, 3], distance: 50, yaw: 0.5, pitch: -0.25, projection: 'perspective' },
      exp: { t: 0.4, mode: 'step' },
      sel: ['0/2/1'],
    });
  });

  it('큰 수(1e308·1e16)인 카메라 대상점·거리와 단면 위치는 그 값만 버리고(남은 것이 없으면 null), 한도(1e15) 안은 그대로 — 각은 유한이면 둔다', () => {
    const huge = [
      '#view=cam:1e308,0,0,100,0.5,0.3,p',
      '#view=cam:0,0,0,1e308,0.5,0.3,p',
      '#view=cam:0,0,0,1e16,0.5,0.3,p',
      '#view=cam:-1e16,0,0,100,0,0,o',
      '#view=sec:1,0,0,-1e308',
      '#view=sec:1,0,0,1e308',
      '#view=sec:1e-300,0,0,1e-280',
    ];
    expect(huge.map((h) => [h, decodeViewLink(h)])).toEqual(huge.map((h) => [h, null]));
    expect(decodeViewLink('#view=cam:1e308,0,0,100,0,0,p;sec:0,0,1,5;exp:50')).toEqual({ sec: { normal: [0, 0, 1], offset: 5 }, exp: { t: 0.5, mode: 'step' } });
    expect(decodeViewLink('#view=cam:1e15,-1e15,0,1e15,1e308,-1e308,o;sec:0,0,2,2e15')).toEqual({
      cam: { target: [1e15, -1e15, 0], distance: 1e15, yaw: 1e308, pitch: -1e308, projection: 'orthographic' },
      sec: { normal: [0, 0, 2], offset: 2e15 },
    });
  });

  it('많은 항목·긴 해시: 없는 부품 번호 13만 개(1 MiB 해시)는 고른 것 상한(5,000)을 넘어 통째로 버리고 한 번 푸는 데 0.5초 밑, 4,000자 넘는 손질 글도 버린다', () => {
    const big = `#view=sel:${'0/99999,'.repeat(131_072)}cam:0,0,0,1,0,0,p`;
    expect(big.length).toBeGreaterThan(1 << 20);
    const t0 = performance.now();
    const got = decodeViewLink(big);
    const ms = performance.now() - t0;
    expect([got, ms < 500]).toEqual([null, true]);
    expect(decodeViewLink(`#view=sel:${Array(5000).fill('0/99999').join(',')}`)?.sel?.length).toBe(5000);
    expect(decodeViewLink(`#view=exp:60,step,z;exm:1+${'0/1:1+'.repeat(800)}0/1:1`)).toEqual({ exp: { t: 0.6, mode: 'step', axis: 'z' } });
  });

  it('손질 링크: 양자×정수가 한도(okComps — 유한·1e15 밑) 밖인 항목만 건너뛴다(큰 양자로 Infinity·1e16 mm 이동이 손질 표에 들지 않게)', () => {
    expect(decodeTweakLink('0.5+0/1:4', 1)).toEqual([['0/1', [2]]]);
    expect(decodeTweakLink('1e300+0/1:1', 1)).toEqual([]);
    expect(decodeTweakLink('1e14+0/1:1+0/2:100+0/3:-10', 1)).toEqual([['0/1', [1e14]]]);
    expect(decodeTweakLink('1e300+0/1:1,0,0+0/2:0,0,0', 3)).toEqual([]);
  });

  it('시작 물음: ?open=의 javascript:·data:·file:·blob:·사용자 이름이 든 꼴은 받기 전에 그 까닭 글로 거르고, 다른 출처 https·//·\\\\ 꼴은 사이트 이름(받기 전 확인 창 — 파일 주소로 열기), 빈 값·빈칸은 「비어 있습니다」(302차 — 전에는 없음과 같음), 깨진 퍼센트에도 던지지 않는다. ?sample은 값과 상관없이 예제', () => {
    const page = 'https://example.test/app/';
    const EMPTY = '?open 주소가 비어 있습니다.';
    const none = { open: null, openSite: null, openPage: null, sample: false, recent: null, shareError: null };
    const bad: [string, string][] = [
      ['javascript:alert(1)', OPEN_REFUSED.scheme],
      ['data:text/plain,hello', OPEN_REFUSED.scheme],
      ['file:///etc/passwd', OPEN_REFUSED.scheme],
      ['blob:https://example.test/x', OPEN_REFUSED.scheme],
      ['http://example.test@other.test/a.stp', OPEN_REFUSED.credentials],
      ['http://other.test/a.stp', OPEN_REFUSED.insecure],
    ];
    expect(bad.map(([x]) => [x, parseStartQuery(`?open=${encodeURIComponent(x)}`, page)])).toEqual(bad.map(([x, why]) => [x, { ...none, openError: why }]));
    const cross = ['https://other.test/a.stp', '//other.test/a.stp', '\\\\other.test\\a.stp'];
    expect(cross.map((x) => [x, parseStartQuery(`?open=${encodeURIComponent(x)}`, page)])).toEqual(cross.map((x) => [x, { ...none, open: 'https://other.test/a.stp', openSite: 'other.test', openPage: 'https://other.test/a.stp', openError: null }]));
    for (const empty of ['?open=', '?open=%20%20', '?open', '']) expect([empty, parseStartQuery(empty, page).open, parseStartQuery(empty, page).openError]).toEqual([empty, null, empty ? EMPTY : null]);
    expect(parseStartQuery('?open=models/a.stp&sample=%3Cscript%3E', page)).toEqual({ open: 'https://example.test/app/models/a.stp', openSite: null, openPage: null, openError: null, sample: true, recent: null, shareError: null });
    expect(() => parseStartQuery('?%E0%A4%A=1&open=%E0%A4%A&recent=%E0%A4', page)).not.toThrow();
    expect(parseStartQuery('?open=%E0%A4%A', page).openError).toBeNull();
  });

  it('주소 끝 이름: 끊긴 퍼센트는 풀지 않은 글 그대로(던지지 않음), 꺾쇠가 든 이름은 글로 풀린다(화면에는 글 마디로만 — 아래 실제 앱)', () => {
    expect(baseName('https://example.test/m/%E0%A4%A.stp')).toBe('%E0%A4%A.stp');
    expect(baseName('https://example.test/m/%3Cimg%20src%3Dx%20onerror%3Dalert(1)%3E.step')).toBe('<img src=x onerror=alert(1)>.step');
    expect(baseName('https://example.test/m/a.stp?x=%E0#view=cam:1')).toBe('a.stp');
  });
});

// ───────────────────────── 실제 앱 ─────────────────────────

const SAMPLE = new TextEncoder().encode(sampleStepText());
const N = SAMPLE.length;
/** 끝나야 하는 상한(ms) */
const LIMIT_MS = 5_000;
const APPLIED = '주소의 보기(카메라·단면·고른 것·분해)를 적용했습니다.';
/** 302차: 읽을 칸이 하나도 없는 보기 링크의 한 줄 경고(app.ts start hashView) */
const VIEW_BAD = '주소의 보기 링크를 읽지 못했습니다(잘렸거나 바뀐 링크).';
/** 302차: 받기 거절(TypeError)의 알기 쉬운 글(app.ts openUrl net) */
const NET = '주소에서 파일을 받지 못했습니다 — 인터넷 연결을 확인하십시오.';
/** 남이 만든 글이 HTML로 풀렸다면 생길 요소(앱 머리의 img.brand-icon은 앱이 만든 것 — 셈 밖) */
const PLANTED = 'img[src="x"], [onerror]';
/** [loading, 덮개 숨음, 해석 기다림] — 다 끝난 앱 */
const IDLE = [null, true, false];
/** 가짜 fetch가 받은 주소 */
const fetched: string[] = [];
/** 가짜 fetch: …/net.stp는 TypeError(다른 출처로 넘겨짐·네트워크 끊김), …/missing.stp는 404, 그 밖에는 예제 바이트(네트워크 없음) */
function fakeFetch(input: unknown): Promise<unknown> {
  const url = String(input);
  fetched.push(url);
  const path = new URL(url).pathname;
  if (path.endsWith('/net.stp')) return Promise.reject(new TypeError('Failed to fetch'));
  if (path.endsWith('/missing.stp')) return Promise.resolve({ ok: false, status: 404, headers: { get: () => null }, body: null });
  return Promise.resolve({ ok: true, status: 200, headers: { get: (k: string) => (k === 'content-length' ? String(N) : null) }, body: null, arrayBuffer: async () => SAMPLE.slice().buffer });
}

/** 해석 워커 대신(화면 쪽 — storage256 꼴: 같은 해석 함수) */
class FakeWorker {
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  onmessageerror: ((ev: unknown) => void) | null = null;
  postMessage(m: { id: number; type: string; name?: string; bytes?: ArrayBuffer; options?: ParseOptions }): void {
    setTimeout(() => {
      if (m.type === 'parse')
        void parseStepFile(m.name!, m.bytes!, () => {}, m.options).then(
          (result) => {
            packSceneNormals(result.scene);
            this.onmessage?.({ data: { id: m.id, type: 'done', result } });
          },
          (e: unknown) => this.onmessage?.({ data: { id: m.id, type: 'error', message: String(e) } }),
        );
      else if (m.type === 'surfaces') this.onmessage?.({ data: { id: m.id, type: 'surfaces', data: null } });
    }, 0);
  }
  terminate(): void {}
}

/** 앱 안쪽(시험에서만 읽는다) */
interface Inner {
  client: { busy: boolean };
  busyEl: HTMLElement;
  startError: HTMLElement;
  docNameEl: HTMLElement;
}
interface Tweaks {
  moves(axis: ExplodeAxis): ReadonlyMap<string, readonly number[]>;
}

type G = Record<string, unknown>;
const g = globalThis as unknown as G;

describe('258차 실제 앱: 주소의 값이 깨졌거나 이상하거나 남이 만든 것이어도 화면·알림·덮개가 바르다', () => {
  let root: HTMLElement;
  let app: StepApp;
  let unlocalize: (() => void) | null = null;
  const saved = {
    href: location.href,
    worker: g.Worker,
    fetch: g.fetch,
    alert: window.alert,
    getContext: HTMLCanvasElement.prototype.getContext,
    rect: Element.prototype.getBoundingClientRect,
    ro: g.ResizeObserver,
    mm: g.matchMedia,
  };
  /** 막은 alert 부름(남이 만든 글이 스크립트로 돌면 센다) */
  let alerts = 0;
  /** 잡히지 않은 약속 거부·예외(process·창) */
  const uncaught: string[] = [];
  const onRejection = (r: unknown): void => void uncaught.push(`unhandledRejection: ${errorText(r)}`);
  const onException = (e: unknown): void => void uncaught.push(`uncaughtException: ${errorText(e)}`);
  const onWindowError = (ev: ErrorEvent): void => void uncaught.push(`window error: ${ev.message}`);
  /** 시험 끝에 떼는 앱 뿌리 */
  const roots: HTMLElement[] = [];

  /** H 앱 시작 주소: 예제(값은 스크립트 꼴 — 쓰지 않음) + 큰 수 카메라·단면 링크 */
  const H_URL = `/?sample=${encodeURIComponent('<script>alert(1)</script>')}#view=cam:1e308,0,0,100,0.5,0.3,p;sec:1,0,0,-1e308`;

  beforeAll(async () => {
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(257차와 같은 목록 — 맨 위 곁효과는 뷰어 조각의 warmMerging 하나)
    await import('opencad-viewer3d/mergegl');
    await import('opencad-viewer3d/pickpreview');
    await import('../../src/app/viewerkit');
    await import('../../src/app/tangent');
    await import('../../src/app/export');
    await import('../../src/app/selink');
    await import('../../src/app/explodebar');
    await import('../../src/app/sample');
    await import('../../src/facesurf');
    process.on('unhandledRejection', onRejection);
    process.on('uncaughtException', onException);
    window.addEventListener('error', onWindowError);
    // jsdom에 없는 ResizeObserver·matchMedia는 하는 일 없는 꼴로(넓은 화면 — 패널이 열린다, 시스템 테마는 밝음)
    g.ResizeObserver = class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    };
    g.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
    g.Worker = FakeWorker;
    g.fetch = fakeFetch;
    window.alert = () => void alerts++;
    const gls = new WeakMap<object, unknown>();
    (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = function (this: HTMLCanvasElement, type: string): unknown {
      if (type === '2d') return fake2d();
      if (type !== 'webgl2') return null;
      let gl = gls.get(this);
      if (!gl) gls.set(this, (gl = fakeGL(this)));
      return gl;
    };
    Element.prototype.getBoundingClientRect = function (): DOMRect {
      return { left: 0, top: 0, right: 800, bottom: 600, width: 800, height: 600, x: 0, y: 0, toJSON: () => ({}) } as DOMRect;
    };
    // main.ts와 같은 차례: 앱 → 번역층(document.body에 하나 — 뒤 앱들도 같은 층) → start. 주소는 그 꼴로 먼저
    history.replaceState(null, '', H_URL);
    root = document.createElement('div');
    root.id = 'app';
    document.body.append(root);
    roots.push(root);
    app = new StepApp(root);
    unlocalize = await installLocalization(root);
    await app.start();
    await settle();
  });

  afterAll(() => {
    closeMenu();
    closeDialog();
    unlocalize?.();
    for (const r of roots) r.remove();
    process.off('unhandledRejection', onRejection);
    process.off('uncaughtException', onException);
    window.removeEventListener('error', onWindowError);
    (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = saved.getContext;
    Element.prototype.getBoundingClientRect = saved.rect;
    g.ResizeObserver = saved.ro;
    g.matchMedia = saved.mm;
    g.Worker = saved.worker;
    g.fetch = saved.fetch;
    window.alert = saved.alert;
    // 주소를 원래대로(같은 조각의 다른 파일에 새지 않게)
    history.replaceState(null, '', saved.href);
  });

  const frame = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
  /** 그림 두 번 뒤 DOM이 40 ms 잇달아 조용할 때까지(마감 15 s — ci-guard 13번, 252~257차와 같음) */
  async function settle(): Promise<void> {
    await frame();
    await frame();
    let last = Date.now();
    const end = last + 15_000;
    const mo = new MutationObserver(() => (last = Date.now()));
    mo.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
    try {
      while (Date.now() - last < 40 && Date.now() < end) await new Promise((r) => setTimeout(r, 10));
    } finally {
      mo.disconnect();
    }
    if (Date.now() - last < 40) throw new Error('기다림 끝: DOM이 조용해지지 않음');
  }
  const toastsOf = (r: HTMLElement): HTMLElement[] => [...r.querySelectorAll<HTMLElement>('.toasts > .toast')];
  const textOfToast = (t: HTMLElement): string => t.querySelector(':scope > span')?.textContent ?? '';
  /** [갈래, 글] — 그 앱 뿌리의 알림 */
  const toastList = (r: HTMLElement): [string, string][] => toastsOf(r).map((t) => [t.classList.contains('error') ? 'error' : t.classList.contains('warn') ? 'warn' : 'info', textOfToast(t)]);
  const idleOf = (a: StepApp): unknown[] => {
    const i = a as unknown as Inner;
    return [a.loading, i.busyEl.hidden, i.client.busy];
  };
  /** 해시만 바꾸고 hashchange(브라우저가 주소 막대·링크로 해시를 바꾼 꼴) */
  function go(hash: string): void {
    history.replaceState(history.state, '', hash);
    window.dispatchEvent(new Event('hashchange'));
  }
  /** 주소를 그 꼴로 두고 새 앱을 세워 시작(start가 주소를 읽는다) */
  async function startAt(url: string): Promise<{ a: StepApp; r: HTMLElement }> {
    history.replaceState(null, '', url);
    const r = document.createElement('div');
    document.body.append(r);
    roots.push(r);
    const a = new StepApp(r);
    await a.start();
    await settle();
    return { a, r };
  }
  /** 이름이 든 링크 낱말 꼴(n7 — 유효 숫자 7자리) */
  const n7 = (v: number): string => String(Number(v.toPrecision(7)));
  const tweaksOf = (a: StepApp): Tweaks | undefined => (a.doc as unknown as { tweaks?: Tweaks } | null)?.tweaks;
  const snapMoves = (a: StepApp, axis: ExplodeAxis): string => JSON.stringify([...(tweaksOf(a)?.moves(axis) ?? new Map())]);

  it('시작: 큰 수 카메라(대상점 1e308)·단면(위치 −1e308) 링크로 예제를 열면 그 값을 버려 홈 보기 그대로(모형 가운데가 화면 안), 단면 없음, 「적용했습니다」 안내 없음', () => {
    const v = app.viewer!;
    const d = app.doc!;
    expect([d.name, idleOf(app)]).toEqual([SAMPLE_NAME, IDLE]);
    expect(d.home).toBeTruthy();
    expect([v.getCamera(), v.section, v.project(d.home!.target)?.onScreen ?? false]).toEqual([d.home, null, true]);
    expect([toastList(root).filter(([, t]) => t === APPLIED || /오류|받지 못했습니다/.test(t)), alerts, uncaught]).toEqual([[], 0, []]);
  });

  /** 해시 바꿈 시험의 기준 카메라(쓸 수 있는 링크로 건 것) */
  let ctl: ReturnType<NonNullable<StepApp['viewer']>['getCamera']>;

  it('해시 바꿈(바): 쓸 수 있는 링크는 곧 걸고, 깨진 링크(끊긴 퍼센트·JSON·NaN·Infinity·거리 0·음수·법선 0)는 카메라·단면 그대로 — 302차: 한 줄 경고(view 없는 해시는 조용히)', () => {
    const v = app.viewer!;
    const home = app.doc!.home!;
    // 이 시험은 깨진 꼴만 본다: 앞 시험(시작 링크)이 고치기 전에 남긴 단면을 걷는다(고친 뒤에는 없음 — 그대로)
    v.setSection(null);
    const p = home.projection === 'orthographic' ? 'o' : 'p';
    const h = `#view=cam:${[...home.target, home.distance * 1.5, home.yaw + 0.3, home.pitch].map(n7).join(',')},${p}`;
    const before = v.getCamera();
    go(h);
    ctl = v.getCamera();
    expect(ctl).toEqual({ ...before, ...decodeViewLink(h)!.cam });
    expect(v.project(home.target)?.onScreen).toBe(true);
    for (const bad of ['#view=%E0%A4%A', `#view=${encodeURIComponent('{"cam":1}')}`, '#view=cam:NaN,0,0,100,0,0,p', '#view=cam:Infinity,0,0,100,0,0,p', '#view=cam:0,0,0,0,0,0,p', '#view=cam:0,0,0,-5,0,0,p', '#view=sec:0,0,0,1', '#nothing']) {
      // 새로 뜬 알림만(알림 칸은 셋까지 — 넘치면 오래된 것이 빠져 수로는 못 센다)
      const seen = new Set(toastsOf(root));
      go(bad);
      const fresh = toastsOf(root).filter((t) => !seen.has(t)).map(textOfToast);
      expect([bad, v.getCamera(), v.section, fresh]).toEqual([bad, ctl, null, bad === '#nothing' ? [] : [VIEW_BAD]]);
    }
    expect(uncaught).toEqual([]);
  });

  it('해시 바꿈(바): 큰 수 카메라(거리·대상점 1e308)·단면(위치 ±1e308)은 그 값을 버려 카메라·단면 그대로', () => {
    const v = app.viewer!;
    for (const huge of ['#view=cam:0,0,0,1e308,0.5,0.3,p', '#view=cam:1e308,0,0,100,0.5,0.3,p', '#view=cam:0,0,0,1e16,0.5,0.3,o', '#view=sec:1,0,0,1e308', '#view=sec:1,0,0,-1e308']) {
      go(huge);
      expect([huge, v.getCamera(), v.section?.position ?? null]).toEqual([huge, ctl, null]);
    }
    expect(v.project(app.doc!.home!.target)?.onScreen).toBe(true);
    expect(uncaught).toEqual([]);
  });

  it('해시 바꿈(바): 분해 손질 링크의 큰 양자(1e14·1e300)로 한도 밖이 되는 항목만 버린다(쓸 수 있는 항목은 받음)', async () => {
    // 쓸 수 있는 손질(양자 1)로 이 문서 계획에 든 낱말을 찾는다
    go('#view=exp:60,step,z;exm:1+0/0:2+0/1:3+0/2:4+0/3:5');
    await vi.waitFor(
      () => {
        if (app.explodeAxis !== 'z' || !tweaksOf(app)?.moves('z').size) throw new Error('손질 링크를 아직 걸지 않음');
      },
      { timeout: LIMIT_MS, interval: 10 },
    );
    await settle();
    const keys = [...tweaksOf(app)!.moves('z').keys()];
    expect(keys.length).toBeGreaterThanOrEqual(2);
    const [k1, k2] = keys as [string, string];
    let prev = snapMoves(app, 'z');
    const apply = async (exm: string): Promise<[string, readonly number[]][]> => {
      go(`#view=exp:60,step,z;exm:${exm}`);
      await vi.waitFor(
        () => {
          if (snapMoves(app, 'z') === prev) throw new Error('손질이 아직 바뀌지 않음');
        },
        { timeout: LIMIT_MS, interval: 10 },
      );
      await settle();
      prev = snapMoves(app, 'z');
      return [...tweaksOf(app)!.moves('z')];
    };
    // 1e14 × 1 = 1e14(한도 안 — 받음), 1e14 × 100 = 1e16(한도 밖 — 버림)
    expect(await apply(`1e14+${k1}:1+${k2}:100`)).toEqual([[k1, [1e14]]]);
    // 1e300 × 1 = 1e300(한도 밖 — 버림): 손질 없음
    expect(await apply(`1e300+${k1}:1+${k2}:2`)).toEqual([]);
    expect(uncaught).toEqual([]);
  });

  it('해시 바꿈(바): 없는 부품 번호 13만 개 1 MiB 해시는 한 번 푸는 데 0.5초 밑·아무것도 바꾸지 않고, 5,000개(상한 안)는 건너뛰어 고른 것 없음', async () => {
    const v = app.viewer!;
    const before = [v.getCamera(), app.doc!.selKey ?? null];
    const seen = new Set(toastsOf(root));
    // 주소 바꾸기(jsdom URL 풀기)는 재지 않고 앱의 hashchange 처리만 잰다
    history.replaceState(history.state, '', `#view=sel:${'0/99999,'.repeat(131_072)}0/99999`);
    expect(location.hash.length).toBeGreaterThan(1 << 20);
    const t0 = performance.now();
    window.dispatchEvent(new Event('hashchange'));
    const ms = performance.now() - t0;
    // 302차: 상한을 넘어 읽을 칸이 없는 링크라 한 줄 경고(openlink302) — 그 밖은 그대로
    expect([ms < 500, v.getCamera(), app.doc!.selKey ?? null, toastsOf(root).filter((t) => !seen.has(t)).map(textOfToast)]).toEqual([true, ...before, [VIEW_BAD]]);
    go(`#view=sel:${Array(5000).fill('0/99999').join(',')}`);
    await settle();
    expect([v.getCamera(), app.doc!.selKey ?? null, !!app.doc!.vis.isolated, idleOf(app)]).toEqual([before[0], null, false, IDLE]);
    expect(uncaught).toEqual([]);
  });

  // 파일 주소로 열기(opencad-site-kit/open-url): 다른 출처의 https 파일은 받기 전에 확인 창(그 길은 openurl 시험) — 여기는 받지 않는 꼴만, 까닭마다 그 글.
  // 이 쪽(jsdom)은 http://localhost:3000이라 // 꼴은 다른 사이트의 http(https만 받음)
  it('시작 물음: ?open=의 javascript:·data:·file:·다른 출처 http·// 꼴은 받지 않고(fetch 0) 까닭 글 오류 알림 하나·시작 화면 오류 줄, 문서·덮개 없음', async () => {
    const cases: [string, string][] = [
      ['javascript:alert(1)', OPEN_REFUSED.scheme],
      ['data:text/plain,hello', OPEN_REFUSED.scheme],
      ['file:///etc/passwd', OPEN_REFUSED.scheme],
      ['http://other.example/a.stp', OPEN_REFUSED.insecure],
      ['//other.example/a.stp', OPEN_REFUSED.insecure],
    ];
    for (const [x, why] of cases) {
      const calls = fetched.length;
      const { a, r } = await startAt(`/?open=${encodeURIComponent(x)}`);
      const i = a as unknown as Inner;
      expect([x, toastList(r), fetched.length - calls, a.doc, idleOf(a), i.startError.hidden, i.startError.textContent]).toEqual([x, [['error', why]], 0, null, IDLE, false, why]);
      r.remove();
    }
    expect([alerts, uncaught]).toEqual([0, []]);
  });

  it('시작 물음: ?open= 빈 값은 「비어 있습니다」 오류 하나(302차 — 전에는 없음과 같음, 받기 0), 꺾쇠가 든 ?share-error=는 이미 있는 공유 실패 알림 하나(까닭 글은 넣지 않음)·주소에서 지움, 없는 ?recent=는 「찾지 못했습니다」 하나·주소에서 지움', async () => {
    const calls = fetched.length;
    const one = await startAt(`/?open=&share-error=${encodeURIComponent('<img src=x onerror=alert(1)>')}`);
    expect([toastList(one.r), fetched.length - calls, one.a.doc, idleOf(one.a), location.search, document.querySelectorAll(PLANTED).length]).toEqual([
      [
        ['error', '?open 주소가 비어 있습니다.'],
        ['warn', '공유한 파일을 받지 못했습니다 — 파일 열기로 여십시오.'],
      ],
      0,
      null,
      IDLE,
      '?open=',
      0,
    ]);
    one.r.remove();
    const two = await startAt(`/?recent=${encodeURIComponent('<b>no-such</b>')}&sample`);
    expect([toastList(two.r), two.a.doc, idleOf(two.a), location.search]).toEqual([[['warn', '공유한 파일을 찾지 못했습니다.']], null, IDLE, '?sample=']);
    two.r.remove();
    expect([alerts, uncaught]).toEqual([0, []]);
  });

  it('받을 수 없는 ?open=(다른 출처로 넘겨짐·끊김 — fetch TypeError, 없는 파일 — 404)은 이미 있는 열기 오류 알림 하나, 덮개·바쁨이 남지 않는다 — 302차: TypeError는 영어 원문 대신 「인터넷 연결」 글', async () => {
    for (const [file, why] of [
      ['net.stp', NET],
      ['missing.stp', '주소에서 파일을 받지 못했습니다(HTTP 404).'],
    ] as const) {
      const calls = fetched.length;
      const { a, r } = await startAt(`/?open=${encodeURIComponent(`/m/${file}`)}`);
      const i = a as unknown as Inner;
      expect([file, toastList(r), fetched.slice(calls), a.doc, idleOf(a), i.startError.hidden]).toEqual([
        file,
        [['error', `⁨${file}⁩: 파일을 열지 못했습니다. ${why}`]],
        [`${location.origin}/m/${file}`],
        null,
        IDLE,
        false,
      ]);
      r.remove();
    }
    expect(uncaught).toEqual([]);
  });

  it('주소 끝 이름: 끊긴 퍼센트 이름은 그대로 열고, <img onerror>·아주 긴 이름은 글로만(요소·스크립트 0) 1,000자에서 잘라 보인다', async () => {
    const odd = await startAt(`/?open=${encodeURIComponent('/m/%E0%A4%A.stp')}`);
    expect([odd.a.doc?.name, idleOf(odd.a), toastList(odd.r).filter(([k]) => k === 'error')]).toEqual(['%E0%A4%A.stp', IDLE, []]);
    odd.r.remove();
    const name = `<img src=x onerror=alert(1)>${'a'.repeat(3000)}.step`;
    const { a, r } = await startAt(`/?open=${encodeURIComponent(`/m/${encodeURIComponent(name)}`)}`);
    const i = a as unknown as Inner;
    expect([a.doc?.name === name, idleOf(a), document.querySelectorAll(PLANTED).length, alerts]).toEqual([true, IDLE, 0, 0]);
    expect([i.docNameEl.textContent === clipText(name), i.docNameEl.textContent!.length, document.title.startsWith('⁨<img src=x onerror=alert(1)>')]).toEqual([true, 1001, true]);
    r.remove();
    expect(uncaught).toEqual([]);
  });

  it('처음부터 잡히지 않은 약속 거부·예외가 없고, 막은 alert 부름 0', () => {
    expect([uncaught, alerts]).toEqual([[], 0]);
  });
});
