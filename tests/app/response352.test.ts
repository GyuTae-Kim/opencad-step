// @vitest-environment jsdom
/**
 * 352차 (A) 주소로 열기 응답 처리(NC 341 꼴 — 공통 기준 topic-nc341): 받는 길 하나(app.ts openUrl — ?open=·자동화 API·「다시 시도」·곡면 품질 다시 읽기)가
 * 서버 응답의 머리·상태·몸을 어떻게 다루는지 갈래마다 단언한다(어긴 것 목록 전체를 메시지로).
 * - 1부 순수 함수 downloadName(files.ts): 서버 이름(Content-Disposition filename*·filename — 머리 값은 바이트가 latin1 글자로 오니 날 UTF-8은 다시 풂) >
 *   넘겨진 끝 주소 > 준 주소의 끝(% 풂), 경로 나눔 앞·제어 글자 걷음, 끝이 빈 주소는 다음 후보.
 * - 2부 실제 앱(StepApp — jsdom, 가짜 WebGL2, 해석은 가짜 Worker가 같은 해석 함수로 — openlink302 꼴): 가짜 fetch가 돌려주는 진짜 Response(시험 안 글·바이트 —
 *   파일 픽스처 0)로 ① 문서 이름·제목·저장 이름 줄기·최근 문서(주소로 연 문서는 넣지 않음 — 302차 판단 그대로), ②④⑤ 오류 알림 글,
 *   ③ 받기 진행(전송 압축이면 처음부터 크기 모름 꼴 — 값 있는 막대가 모름 꼴로 되감기지 않음·받기 몫 0.3을 넘지 않음).
 * 352차 고침: ① 서버 이름·끝 주소·끝이 빈 주소·%2F·제어 글자, ③ content-encoding, ④ 204·205·206 → 「HTTP n」. ② HTML은 해석 전 몸 앞머리 판정(그대로 통과).
 * ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저. 13번: 기다림은 마감 안 DOM 조용함뿐. 18·19번: 파일 끝에 전역·가짜를 되돌리고 앱 시계는 setupFiles가 비운다.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { StepApp } from '../../src/app/app';
import { closeDialog } from '../../src/app/dialog';
import { downloadName, stemName } from '../../src/app/files';
import { isolateText } from '../../src/app/ftext';
import { parseStepFile } from '../../src/app/job';
import { closeMenu } from '../../src/app/menu';
import { packSceneNormals } from '../../src/app/normals';
import { errorText, type ParseOptions } from '../../src/app/protocol';
import { sampleStepText } from '../../src/app/sample';
import { fake2d, fakeGL } from './fakeview';

/** 이미 있는 원문(새 원문 0) */
const NET = '주소에서 파일을 받지 못했습니다 — 인터넷 연결을 확인하십시오.';
const OPEN_ERR = '?open 주소는 이 페이지와 같은 사이트의 파일만 열 수 있습니다.';
const NOT_STEP = 'STEP 파일이 아닙니다(ISO-10303-21 머리가 없습니다).';
const EMPTY = '빈 파일입니다.';
const http = (n: number): string => `주소에서 파일을 받지 못했습니다(HTTP ${n}).`;
/** 날 UTF-8 바이트를 브라우저가 머리 값으로 주는 꼴(바이트 하나 = latin1 글자 하나) */
const latin1 = (s: string): string => String.fromCharCode(...new TextEncoder().encode(s));
const ctl = (n: number): string => String.fromCharCode(n);

// ───────────────────────── 1부 순수 함수 ─────────────────────────

describe('352차 1부 순수: downloadName — 서버 이름 > 끝 주소 > 준 주소 끝, 경로 나눔·제어 글자 걷음', () => {
  it('표 하나(경우마다 기대 값)', () => {
    const U = 'https://h.test/m/a.stp';
    const table: [why: string, disposition: string | null, urls: (string | undefined)[], want: string][] = [
      ['% 풂·쿼리·해시 뗌', null, ['https://h.test/m/%ED%95%9C%EA%B8%80.stp?x=1#v'], '한글.stp'],
      ['filename*(UTF-8)가 filename보다 앞', `attachment; filename*=UTF-8''%EB%B6%80%ED%92%88.stp; filename="fallback.stp"`, [U], '부품.stp'],
      ['날 UTF-8 filename(latin1 글자) → 다시 풂', `attachment; filename="${latin1('브래킷.stp')}"`, [U], '브래킷.stp'],
      ['진짜 latin1 filename(UTF-8로 못 풂) → 그대로', `attachment; filename="caf${String.fromCharCode(0xe9)}.stp"`, [U], `caf${String.fromCharCode(0xe9)}.stp`],
      // 531차: 전에는 이름을 보지 않고 UTF-8로만 풀어 버리고 filename(「cafe.stp」) — 이제 ISO-8859-1 이름대로(아래 531차 표)
      ['ISO-8859-1 filename*가 filename보다 앞', `attachment; filename*=ISO-8859-1''caf%E9.stp; filename="cafe.stp"`, [U], `caf${String.fromCharCode(0xe9)}.stp`],
      ['경로 나눔(/) 앞 걷음', 'attachment; filename="../../etc/x.stp"', [U], 'x.stp'],
      ['따옴표 안 역빗금 풂 뒤 경로 나눔(\\) 앞 걷음', 'attachment; filename="a\\\\b.stp"', [U], 'b.stp'],
      ['따옴표 없는 filename·뒤 매개변수', 'attachment; filename=plain.stp; size=3', [U], 'plain.stp'],
      ['따옴표 안 쌍반점', 'attachment; filename="a;b.stp"', [U], 'a;b.stp'],
      ['제어 글자 걷음(머리)', `attachment; filename="a${ctl(1)}b.stp"`, [U], 'ab.stp'],
      ['빈 이름 → 다음 후보', 'attachment; filename="  "', [U], 'a.stp'],
      ['이름 없는 머리(inline) → 끝 주소', 'inline', ['https://h.test/m/real.stp', U], 'real.stp'],
      ['끝이 빈 끝 주소 → 준 주소', null, ['https://h.test/m/', U], 'a.stp'],
      ['끝이 빈 주소뿐 → 빈 글(앱은 model.stp)', null, ['https://h.test/m/?x=1', undefined], ''],
      ['%2F → 경로 나눔 앞 걷음', null, ['https://h.test/m/a%2Fb.stp'], 'b.stp'],
      ['%0A·%7F → 제어 글자 걷음', null, ['https://h.test/m/a%0Ab%7F.stp'], 'ab.stp'],
      ['깨진 % → 원문(baseName 그대로)', null, ['https://h.test/m/%E0%A4%A.stp'], '%E0%A4%A.stp'],
      ['상대 주소', null, [undefined, 'files/없는.stp'], '없는.stp'],
      ['확장자 없음 → 그대로', null, ['https://h.test/m/download?id=3'], 'download'],
    ];
    const bad = table.flatMap(([why, d, urls, want]) => {
      const got = downloadName(d, ...urls);
      return got === want ? [] : [`${why}: ${JSON.stringify(got)} (기대 ${JSON.stringify(want)})`];
    });
    expect(bad, `어긴 것 ${bad.length}:\n${bad.join('\n')}`).toEqual([]);
  });

  /**
   * 531차: filename*(RFC 8187 ext-value — 문자 집합 ' 언어 ' %바이트)는 그 문자 집합 이름대로 푼다. 전에는 이름을 보지 않고 UTF-8로만 풀어 ISO-8859-1 이름은 버리고
   * (filename이 없으면 주소 끝 「dl」) ISO-8859-1이라 적은 UTF-8 바이트는 UTF-8로 읽었다. RFC 5987 3.2는 받는 쪽이 ISO-8859-1 · UTF-8을 반드시 지원한다고, 그것을 대신한
   * RFC 8187 3.2.2는 옛 코드와 맞추려고 ISO-8859-1도 지원하기를 권한다고 적는다. 이름은 브라우저가 아는 문자 집합 이름(TextDecoder — ISO-8859-1은 windows-1252)으로 읽고,
   * 모르는 이름 · 문법 밖(따옴표로 싼 값 · 빈 이름) · 깨진 % · 그 문자 집합으로 못 푸는 바이트면 그 매개변수를 버린다(RFC 8187 3.2.1 — 버림도 받아들일 수 있는 처리)
   */
  it('531차 표: filename*는 문자 집합 이름대로 — ISO-8859-1 · 대소문자 · 언어 칸, 모르는 이름 · 문법 밖이면 버리고 다음 후보', () => {
    const U = 'https://h.test/m/dl?id=7';
    const e = (n: number): string => String.fromCharCode(n);
    const table: [why: string, disposition: string, want: string][] = [
      ['ISO-8859-1(filename 없음) → 주소 끝이 아니라 그 이름', `attachment; filename*=ISO-8859-1''Geh%E4use.stp`, `Geh${e(0xe4)}use.stp`],
      ['소문자 이름 · 언어 칸', `attachment; filename*=iso-8859-1'en'%A3%20rates.stp`, `${e(0xa3)} rates.stp`],
      ['ISO-8859-1이라 적은 UTF-8 바이트는 적힌 이름대로(바이트 하나가 글자 하나)', `attachment; filename*=ISO-8859-1''%C3%A4.stp`, `${e(0xc3)}${e(0xa4)}.stp`],
      ['ISO-8859-1의 0x80은 브라우저 라벨대로 windows-1252(€)', `attachment; filename*=ISO-8859-1''%80uro.stp`, `${e(0x20ac)}uro.stp`],
      ['ISO-8859-1의 깨진 % → filename', `attachment; filename*=ISO-8859-1''a%E.stp; filename="b.stp"`, 'b.stp'],
      ['ISO-8859-1의 %u 꼴(ext-value 밖) → filename', `attachment; filename*=ISO-8859-1''a%u00E4.stp; filename="b.stp"`, 'b.stp'],
      ['모르는 문자 집합 이름 → filename', `attachment; filename*=x-unknown''a.stp; filename="b.stp"`, 'b.stp'],
      ['따옴표로 싼 filename*(문법 밖) → filename', `attachment; filename*="UTF-8''q.stp"; filename="r.stp"`, 'r.stp'],
      ['문자 집합 이름 없음(문법 밖) → 주소 끝', `attachment; filename*=''a.stp`, 'dl'],
      ['UTF-8 그대로 · 언어 칸', `attachment; filename*=utf-8'en'%E2%82%AC%20rates.stp`, `${e(0x20ac)} rates.stp`],
      ['UTF-8로 못 푸는 바이트 → filename(전과 같음)', `attachment; filename*=UTF-8''%FF.stp; filename="c.stp"`, 'c.stp'],
      ['UTF-8의 깨진 % → filename(전과 같음)', `attachment; filename*=UTF-8''a%.stp; filename="c.stp"`, 'c.stp'],
      ['푼 뒤 경로 나눔 앞 · 제어 글자 걷음(전과 같음)', `attachment; filename*=ISO-8859-1''..%2F%E4%0A.stp`, `${e(0xe4)}.stp`],
    ];
    const bad = table.flatMap(([why, d, want]) => {
      const got = downloadName(d, U);
      return got === want ? [] : [`${why}: ${JSON.stringify(got)} (기대 ${JSON.stringify(want)})`];
    });
    expect(bad, `어긴 것 ${bad.length}:\n${bad.join('\n')}`).toEqual([]);
  });
});

// ───────────────────────── 2부 실제 앱 ─────────────────────────

const SAMPLE = new TextEncoder().encode(sampleStepText());

/** 해석 워커 대신(화면 쪽 — openlink302 꼴: 같은 해석 함수) */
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
          (e: unknown) => this.onmessage?.({ data: { id: m.id, type: 'error', message: errorText(e) } }),
        );
      else if (m.type === 'surfaces') this.onmessage?.({ data: { id: m.id, type: 'surfaces', data: null } });
    }, 0);
  }
  terminate(): void {}
}

/** 조각을 차례로 넘기는 몸(error면 그 자리에서 끊김 — 브라우저 TypeError) */
function stream(chunks: (Uint8Array | 'error')[]): ReadableStream<Uint8Array> {
  let i = 0;
  return new ReadableStream<Uint8Array>({
    pull(c) {
      const next = chunks[i++];
      if (next === undefined) c.close();
      else if (next === 'error') c.error(new TypeError('network error'));
      else c.enqueue(next);
    },
  });
}
/** 진짜 Response(넘겨진 끝 주소는 url 칸만 덮는다 — 만든 Response의 url은 빈 글) */
function reply(body: BodyInit | null, init: ResponseInit, finalUrl?: string): Response {
  const r = new Response(body, init);
  if (finalUrl) Object.defineProperty(r, 'url', { value: finalUrl });
  return r;
}
/** 같은 크기 조각 n개(받기 진행 셈) */
const pieces = (n: number, size: number, fill = 0): Uint8Array[] => Array.from({ length: n }, () => new Uint8Array(size).fill(fill));

/** 경로(쿼리 포함) → 응답. 없는 경로는 예제 바이트 200 */
function route(path: string): Response | 'offline' {
  const o = location.origin;
  const cd = (v: string): ResponseInit => ({ status: 200, headers: { 'content-disposition': v } });
  switch (path) {
    case '/m/download?id=7':
      return reply(SAMPLE.slice(), cd(`attachment; filename*=UTF-8''%EB%B6%80%ED%92%88.stp; filename="part.stp"`));
    case '/m/get':
      return reply(SAMPLE.slice(), cd(`attachment; filename="${latin1('브래킷.stp')}"`));
    // 531차: ISO-8859-1 filename*(filename 없음 — 전에는 주소 끝 「latin」)
    case '/m/latin?id=1':
      return reply(SAMPLE.slice(), cd(`attachment; filename*=iso-8859-1''Geh%E4use.stp`));
    case '/m/x':
      return reply(SAMPLE.slice(), cd('attachment; filename="../../etc/핀.stp"'.replace('핀', latin1('핀'))));
    case '/m/latest':
      return reply(SAMPLE.slice(), { status: 200 }, `${o}/m/real.stp`);
    case '/m/page.stp':
      return reply(new TextEncoder().encode('<!doctype html><html><body>로그인</body></html>'), { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } });
    case '/m/bare.stp':
      return reply(new TextEncoder().encode('<html><body>404</body></html>'), { status: 200 });
    case '/m/typed.stp':
      return reply(SAMPLE.slice(), { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } });
    case '/m/none.stp':
      return reply(null, { status: 204 });
    case '/m/reset.stp':
      return reply(null, { status: 205 });
    case '/m/part.stp':
      return reply(SAMPLE.slice(0, SAMPLE.length >> 1), { status: 206, headers: { 'content-range': `bytes 0-${(SAMPLE.length >> 1) - 1}/${SAMPLE.length}` } });
    case '/m/empty.stp':
      return reply(new Uint8Array(0), { status: 200 });
    case '/m/same.stp':
      return reply(null, { status: 304 });
    case '/m/cut.stp':
      return reply(stream([SAMPLE.slice(0, 200), 'error']), { status: 200 });
    case '/m/away.stp':
      return reply(SAMPLE.slice(), { status: 200 }, 'https://other.example/m/away.stp');
    case '/m/net.stp':
      return 'offline';
    case '/m/gzip.stp':
      // 전송 압축: content-length는 압축 크기(몸의 1/4) — 브라우저가 푼 몸을 준다(STEP 아닌 바이트 — 해석 전에 끝나 진행만 본다)
      return reply(stream(pieces(8, 1000)), { status: 200, headers: { 'content-encoding': 'gzip', 'content-length': '2000' } });
    case '/m/plain.stp':
      return reply(stream(pieces(8, 1000)), { status: 200, headers: { 'content-length': '8000' } });
    default:
      return reply(SAMPLE.slice(), { status: 200 });
  }
}
/** 가짜 fetch가 받은 주소 */
const fetched: string[] = [];
function fakeFetch(input: unknown): Promise<Response> {
  const url = new URL(String(input), location.href);
  fetched.push(url.href);
  const r = route(url.pathname + url.search);
  return r === 'offline' ? Promise.reject(new TypeError('Failed to fetch')) : Promise.resolve(r);
}

/** 앱 안쪽(시험에서만 읽는다) */
interface Inner {
  setLoading(l: { name: string; fraction: number; stage: string; amount?: string; unknown?: boolean } | null): void;
  recent: { add(...a: unknown[]): unknown };
}
type G = Record<string, unknown>;
const g = globalThis as unknown as G;

describe('352차 2부 실제 앱: 주소로 열기 응답 — 이름·HTML·전송 압축 진행·200 아닌 2xx·끊김', () => {
  const saved = {
    href: location.href,
    title: document.title,
    worker: g.Worker,
    fetch: g.fetch,
    getContext: HTMLCanvasElement.prototype.getContext,
    rect: Element.prototype.getBoundingClientRect,
    ro: g.ResizeObserver,
    mm: g.matchMedia,
  };
  const uncaught: string[] = [];
  const onRejection = (r: unknown): void => void uncaught.push(`unhandledRejection: ${errorText(r)}`);
  const onException = (e: unknown): void => void uncaught.push(`uncaughtException: ${errorText(e)}`);
  const onWindowError = (ev: ErrorEvent): void => void uncaught.push(`window error: ${ev.message}`);
  const roots: HTMLElement[] = [];

  beforeAll(async () => {
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(openlink302와 같은 목록)
    await import('opencad-viewer3d/mergegl');
    await import('opencad-viewer3d/pickpreview');
    await import('../../src/app/viewerkit');
    await import('../../src/app/tangent');
    await import('../../src/app/export');
    await import('../../src/app/selink');
    await import('../../src/app/explodebar');
    await import('../../src/facesurf');
    process.on('unhandledRejection', onRejection);
    process.on('uncaughtException', onException);
    window.addEventListener('error', onWindowError);
    g.ResizeObserver = class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    };
    g.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
    g.Worker = FakeWorker;
    g.fetch = fakeFetch;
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
  });

  afterAll(() => {
    closeMenu();
    closeDialog();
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
    history.replaceState(null, '', saved.href);
    document.title = saved.title;
  });

  /** 새 앱(시험마다 — `-t` 하나만 돌려도 같은 결과) */
  async function fresh(): Promise<{ a: StepApp; r: HTMLElement; adds: () => number }> {
    history.replaceState(null, '', '/');
    const r = document.createElement('div');
    document.body.append(r);
    roots.push(r);
    const a = new StepApp(r);
    await a.start();
    const add = vi.spyOn((a as unknown as Inner).recent, 'add');
    return { a, r, adds: () => add.mock.calls.length };
  }
  /** [갈래, 글] — 그 앱 뿌리의 알림(skip에 든 것 빼고) */
  const toastList = (r: HTMLElement, skip?: Set<Element>): [string, string][] =>
    [...r.querySelectorAll<HTMLElement>('.toasts > .toast')].filter((t) => !skip?.has(t)).map((t) => [
      t.classList.contains('error') ? 'error' : t.classList.contains('warn') ? 'warn' : 'info',
      t.querySelector(':scope > span')?.textContent ?? '',
    ]);
  const shownOf = (r: HTMLElement): Set<Element> => new Set(r.querySelectorAll('.toasts > .toast'));
  const openErr = (name: string, why: string): string => `${isolateText(name)}: 파일을 열지 못했습니다. ${why}`;
  const at = (p: string): string => `${location.origin}${p}`;

  it('① 문서 이름·제목·저장 이름 줄기: 서버 이름(filename* — 531차 ISO-8859-1도·날 UTF-8 filename·경로 나눔 걷음) > 넘겨진 끝 주소 > 준 주소 끝(% 풂), 끝이 빈 주소는 model.stp — 오류 0·최근 문서 넣기 0', async () => {
    const { a, r, adds } = await fresh();
    const cases: [path: string, name: string][] = [
      ['/m/%ED%95%9C%EA%B8%80.stp', '한글.stp'],
      ['/m/download?id=7', '부품.stp'],
      ['/m/get', '브래킷.stp'],
      ['/m/latin?id=1', `Geh${String.fromCharCode(0xe4)}use.stp`],
      ['/m/x', '핀.stp'],
      ['/m/latest', 'real.stp'],
      ['/m/', 'model.stp'],
      ['/m/a%2Fb.stp', 'b.stp'],
      ['/m/a%0Ab.stp', 'ab.stp'],
      ['/m/download?id=3', 'download'],
    ];
    const bad: string[] = [];
    for (const [path, name] of cases) {
      const before = shownOf(r);
      const ok = await a.openUrl(at(path));
      const got = [ok, a.doc?.name ?? null, document.title, a.doc ? stemName(a.doc.name) : null, toastList(r, before).filter(([k]) => k === 'error')];
      const want = [true, name, `${isolateText(name)} - OpenCAD STEP 뷰어`, stemName(name), []];
      if (JSON.stringify(got) !== JSON.stringify(want)) bad.push(`${path} → ${JSON.stringify(got)} (기대 ${JSON.stringify(want)})`);
    }
    if (adds() !== 0) bad.push(`최근 문서 넣기 ${adds()}(302차 판단 — 주소로 연 문서는 넣지 않음)`);
    expect(bad, `어긴 것 ${bad.length}:\n${bad.join('\n')}`).toEqual([]);
    expect(uncaught).toEqual([]);
  });

  it('②④⑤ 받지 못한 것은 알기 쉬운 까닭 하나씩(HTML·204·205·206·빈 200·304·끊김·다른 출처·오프라인 — 문서 없음), text/html이어도 STEP 몸이면 연다', async () => {
    const { a, r } = await fresh();
    const cases: [path: string, why: string | null][] = [
      ['/m/page.stp', NOT_STEP],
      ['/m/bare.stp', NOT_STEP],
      ['/m/none.stp', http(204)],
      ['/m/reset.stp', http(205)],
      ['/m/part.stp', http(206)],
      ['/m/empty.stp', EMPTY],
      ['/m/same.stp', http(304)],
      ['/m/cut.stp', NET],
      ['/m/away.stp', OPEN_ERR],
      ['/m/net.stp', NET],
      ['/m/typed.stp', null],
    ];
    const bad: string[] = [];
    for (const [path, why] of cases) {
      const before = shownOf(r);
      const ok = await a.openUrl(at(path));
      const name = path.slice(3);
      const got = [ok, a.doc?.name ?? null, toastList(r, before).filter(([k]) => k === 'error').map(([, t]) => t)];
      const want = why ? [false, null, [openErr(name, why)]] : [true, name, []];
      if (JSON.stringify(got) !== JSON.stringify(want)) bad.push(`${path} → ${JSON.stringify(got)} (기대 ${JSON.stringify(want)})`);
    }
    if (/Failed to fetch|network error|TypeError/.test(r.textContent ?? '')) bad.push('영어 원문이 화면에');
    expect(bad, `어긴 것 ${bad.length}:\n${bad.join('\n')}`).toEqual([]);
    expect(uncaught).toEqual([]);
  });

  it('③ 받기 진행: 전송 압축(content-encoding — content-length가 압축 크기)이면 처음부터 크기 모름 꼴(값 있는 막대 → 모름 꼴 되감김 0), 크기를 알면 늘기만·받기 몫 0.3 안', async () => {
    const { a } = await fresh();
    const inner = a as unknown as Inner;
    const log: [unknown: boolean, fraction: number, amount: string][] = [];
    const orig = inner.setLoading.bind(a);
    inner.setLoading = (l) => {
      if (l?.amount !== undefined) log.push([!!l.unknown, Math.round(l.fraction * 1000) / 1000, l.amount]);
      orig(l);
    };
    // 받기 고리는 앞 진행에서 80 ms가 지나야 다음 진행을 넘긴다 — 시계를 부를 때마다 100 ms씩(remain248 꼴)
    let t = performance.now();
    const now = vi.spyOn(performance, 'now').mockImplementation(() => (t += 100));
    const bad: string[] = [];
    try {
      for (const [path, packed] of [
        ['/m/gzip.stp', true],
        ['/m/plain.stp', false],
      ] as const) {
        log.length = 0;
        const ok = await a.openUrl(at(path));
        if (ok) bad.push(`${path}: STEP 아닌 몸이 열림`);
        if (log.length < 4) bad.push(`${path}: 받기 진행 ${log.length}번(조각 8 — 4번 넘게 기대)`);
        const shown = log.map(([u, f]) => (u ? null : f));
        if (packed) {
          if (shown.some((f) => f !== null)) bad.push(`${path}: 전송 압축인데 값 있는 막대 ${JSON.stringify(shown)}`);
          if (log.some(([, , m]) => m.includes(' / '))) bad.push(`${path}: 전송 압축인데 「받은 양 / 크기」 ${JSON.stringify(log.map(([, , m]) => m))}`);
        } else {
          const back = shown.some((f, i) => f === null || (i > 0 && f < shown[i - 1]!));
          if (back || shown.some((f) => f! > 0.3) || shown.at(-1) !== 0.3) bad.push(`${path}: 크기를 아는 받기 ${JSON.stringify(shown)}(늘기만·끝 0.3)`);
        }
      }
    } finally {
      now.mockRestore();
      inner.setLoading = orig;
    }
    expect(bad, `어긴 것 ${bad.length}:\n${bad.join('\n')}`).toEqual([]);
    expect(uncaught).toEqual([]);
  });
});
