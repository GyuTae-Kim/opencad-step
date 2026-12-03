// @vitest-environment jsdom
/**
 * 301차(재발 막기): 새 판 배포 뒤 열린 탭 견딤 — 앱은 차수마다 main에 배포되고(하루 여러 번), 사용자는 앱 탭을 연 채(모형을 연 채) 새 판을 맞는다.
 * 리드가 적어 둔 기준: (가) 옛 탭이 새 배포 뒤 처음 받는 나눠 받는 조각·워커가 404면 알아듣는 글과 새로 고침 길(흰 화면·잡히지 않은 오류·조용한 누름 0),
 * (나) 한 탭이 「새로 고침」을 고르면(SKIP_WAITING → activate가 옛 캐시를 지우고 claim) 다른 옛 탭도 (가)와 같은 안내, (다) 새 판 알림이 초점을 빼앗거나
 * 판이 거듭 바뀔 때(A→B→C) 쌓이지 않음, (라) 설치(addAll)가 조각 하나 404·용량 부족이면 새 판은 서지 않고 옛 판이 그대로(반쯤 담긴 캐시 0),
 * (마) 섞임 — 오프라인에서 내준 페이지의 조각이 모두 담겨 있음(옛 판이 온전히), (바) 판마다 쌓이지 않고 다른 앱 캐시·최근 문서 IndexedDB를 건드리지 않음.
 * - 1부 서비스 워커(tools/sw-source.mjs 본문을 가짜 self·caches·fetch·Request·Response로 — sw.test·storagefail289 꼴): 판 A → 판 B 설치·활성·옛 탭 조각 요청.
 *   가짜 caches.addAll은 브라우저처럼 한 덩어리(모두 받아 모두 ok일 때만 넣음), caches.match는 만든 차례로 찾는다.
 * - 2부 실제 앱(StepApp — jsdom, main.ts 차례: 앱 → 번역층 → start, 실제 코어·가짜 WebGL2, 해석은 가짜 Worker가 같은 해석 함수로 — storagefail289 꼴):
 *   가짜 SwContainer(vi.stubEnv DEV false — 배포 빌드에서만 등록하는 길)로 새 판 알림(다른 탭이 고름·판이 거듭 바뀜), 가짜 Worker가 워커 파일을 받지 못함
 *   (까닭 글 없는 Event — 브라우저가 워커 스크립트 받기에 실패할 때 워커 객체에 쏘는 꼴, HTML 「run a worker」)으로 열기·간섭 검사.
 *   알림 글·단추·알림 수·초점·새로 고침 부름(dom.ts page.reload)·덮개·unhandledrejection·error 0을 단언 — 시험은 어긴 것 목록 전체를 메시지로 낸다.
 * - ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저(storagefail289와 같은 목록). 13번: 기다림은 마감 안 DOM 조용함·vi.waitFor뿐.
 *   18·19번: 파일 끝에 가짜(Worker·matchMedia·getContext·ResizeObserver·rect·Blob arrayBuffer·navigator.serviceWorker)·환경 값(DEV)·감시를 되돌린다.
 * src·tools를 소스 글로 읽지 않는다(동작으로만 — 서비스 워커 본문은 함수로 받아 돌린다). 사전(site/locales)만 글로 읽어 새 원문 둘의 값을 본다.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { SwRegistration, SwWorker } from 'opencad-site-kit/pwa/client';
import { StepApp } from '../../src/app/app';
import { closeDialog } from '../../src/app/dialog';
import * as dom from '../../src/app/dom';
import { SAMPLE_NAME } from '../../src/app/files';
import { isolateText } from '../../src/app/ftext';
import { installLocalization } from '../../src/app/i18n';
import { parseStepFile } from '../../src/app/job';
import { closeMenu } from '../../src/app/menu';
import { packSceneNormals } from '../../src/app/normals';
import { errorText, type ParseOptions } from '../../src/app/protocol';
import { sampleStepText } from '../../src/app/sample';
import { translate } from '../../site/i18n.mjs';
import { serviceWorkerSource } from '../../tools/sw-source.mjs';
import { fake2d, fakeGL } from './fakeview';

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
const tick = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

/** 잡히지 않은 약속 거부·예외(process·창 — 파일 전체) */
const uncaught: string[] = [];
const onRejection = (r: unknown): void => void uncaught.push(`unhandledRejection: ${errorText(r)}`);
const onException = (e: unknown): void => void uncaught.push(`uncaughtException: ${errorText(e)}`);
const onWindowError = (ev: ErrorEvent): void => void uncaught.push(`window error: ${ev.message}`);
beforeAll(() => {
  process.on('unhandledRejection', onRejection);
  process.on('uncaughtException', onException);
  window.addEventListener('error', onWindowError);
});
afterAll(() => {
  process.off('unhandledRejection', onRejection);
  process.off('uncaughtException', onException);
  window.removeEventListener('error', onWindowError);
});

// ───────────────────────── 1부: 서비스 워커 ─────────────────────────

const ORIGIN = 'https://x.test';
const SCOPE = `${ORIGIN}/app/`;
/** 판 v의 미리 담을 주소: 페이지 하나와 지문 이름 조각 셋(첫 화면·3D 보기·해석 워커 — 뒤 둘은 나눠 받는 조각) */
const urlsOf = (v: string): string[] => ['./', `assets/index-${v}.js`, `assets/viewerkit-${v}.js`, `assets/parse.worker-${v}.js`];
/** 판 v의 페이지 글 — 빌드처럼 첫 화면 조각만 부른다(뷰어·워커는 나중에 받는 조각) */
const pageOf = (v: string): string => `<!doctype html><title>page ${v}</title><script type="module" crossorigin src="./assets/index-${v}.js"></script>`;
/** 페이지 글의 판(없으면 undefined) */
const versionOf = (page: string): string | undefined => /<title>page (\w)<\/title>/.exec(page)?.[1];
const OTHERS = ['opencad-nc-0a1b2c3d4e5f', 'opencad-skp-9f8e7d6c5b4a'];

interface Res {
  ok: boolean;
  status: number;
  type: string;
  url: string;
  body: string;
  clone(): Res;
  text(): Promise<string>;
}
const res = (url: string, status: number, body: string): Res => ({
  ok: status >= 200 && status < 300,
  status,
  type: 'basic',
  url,
  body,
  clone() {
    return this;
  },
  text: async () => body,
});

/** 한 브라우저(출처 하나): 캐시 저장소·네트워크(배포된 판)·IndexedDB 열기 셈, 그 위에 판마다 서비스 워커를 세운다 */
function world() {
  const stores = new Map<string, Map<string, Res>>();
  const net = { deployed: new Map<string, string>(), offline: false, quota: false };
  let idbOpens = 0;
  const keyOf = (r: unknown): string => (typeof r === 'string' ? r : (r as { url: string }).url);
  const strip = (u: string): string => u.replace(/\?.*$/, '');
  const fetch = async (r: unknown): Promise<Res> => {
    const url = keyOf(r);
    if (net.offline) throw new TypeError('Failed to fetch');
    const body = net.deployed.get(strip(url));
    return body === undefined ? res(url, 404, 'Not Found') : res(url, 200, body);
  };
  const cacheOf = (m: Map<string, Res>) => ({
    match: async (r: unknown) => m.get(keyOf(r)),
    put: async (r: unknown, x: Res) => void m.set(keyOf(r), x),
    // 브라우저 addAll: 모두 받아 모두 ok여야 한꺼번에 넣는다(하나라도 실패·용량 부족이면 아무것도 넣지 않고 거절)
    addAll: async (rs: unknown[]) => {
      const got = await Promise.all(rs.map((r) => fetch(r)));
      const bad = got.find((x) => !x.ok);
      if (bad) throw new TypeError(`Request failed: ${bad.url} ${bad.status}`);
      if (net.quota) throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
      for (const x of got) m.set(x.url, x);
    },
  });
  const caches = {
    open: async (n: string) => {
      let m = stores.get(n);
      if (!m) stores.set(n, (m = new Map()));
      return cacheOf(m);
    },
    match: async (r: unknown, o?: { ignoreSearch?: boolean }) => {
      const k = o?.ignoreSearch ? strip(keyOf(r)) : keyOf(r);
      for (const m of stores.values()) {
        const hit = m.get(k);
        if (hit) return hit;
      }
      return undefined;
    },
    keys: async () => [...stores.keys()],
    delete: async (n: string) => stores.delete(n),
  };
  class Request {
    readonly url: string;
    constructor(u: unknown, readonly init?: unknown) {
      this.url = String(u);
    }
  }
  const Response = { error: () => res('', 0, 'error') };
  const indexedDB = {
    open: () => {
      idbOpens++;
      throw new Error('IndexedDB가 열렸다');
    },
  };
  /** 판 v를 배포한다(GitHub Pages — 앞 판 파일은 지워진다). missing은 아직 올라오지 않은 파일 */
  const deploy = (v: string, missing: string[] = []): void => {
    net.deployed = new Map(urlsOf(v).filter((u) => !missing.includes(u)).map((u) => [new URL(u, SCOPE).href, u === './' ? pageOf(v) : `${u} body`]));
  };
  function boot(v: string) {
    const on = new Map<string, (e: unknown) => void>();
    const calls = { skip: 0, claim: 0 };
    const self = {
      location: { origin: ORIGIN },
      registration: { scope: SCOPE },
      clients: { claim: async () => void calls.claim++ },
      skipWaiting: () => void calls.skip++,
      addEventListener: (t: string, f: (e: unknown) => void) => on.set(t, f),
    };
    new Function('self', 'caches', 'fetch', 'indexedDB', 'Request', 'Response', serviceWorkerSource({ version: v, urls: urlsOf(v) }))(self, caches, fetch, indexedDB, Request, Response);
    const life = async (type: string): Promise<boolean> => {
      let p: Promise<unknown> = Promise.resolve();
      on.get(type)!({ waitUntil: (x: Promise<unknown>) => (p = x) });
      return p.then(
        () => true,
        () => false,
      );
    };
    /** 이 워커가 맡은 탭의 요청 → 응답 글(ok면 몸, 아니면 HTTP 상태), 던지면 rejected, 가로채지 않으면 network */
    const get = async (path: string, navigate = false): Promise<string> => {
      let p: Promise<Res> | undefined;
      on.get('fetch')!({
        request: { url: new URL(path, SCOPE).href, method: 'GET', mode: navigate ? 'navigate' : 'no-cors', headers: { get: () => (navigate ? 'text/html' : null) } },
        respondWith: (x: Promise<Res>) => (p = x),
      });
      if (!p) return 'network';
      const out = await p.then(
        (r) => (r.ok ? r.body : `HTTP ${r.status}`),
        (e: unknown) => `rejected ${errorText(e)}`,
      );
      // 응답 뒤 캐시 넣기(기다리지 않는 줄)까지
      await tick();
      return out;
    };
    return { install: () => life('install'), activate: () => life('activate'), get, skip: () => on.get('message')!({ data: { type: 'SKIP_WAITING' } }), calls };
  }
  const own = (): string[] => [...stores.keys()].filter((k) => k.startsWith('opencad-step-'));
  const others = (): string[] => [...stores.keys()].filter((k) => !k.startsWith('opencad-step-'));
  return { stores, net, caches, deploy, boot, own, others, idbOpens: () => idbOpens };
}

/** 판 A를 세워 둔 브라우저(다른 앱 캐시 둘과 함께) */
async function withA() {
  const w = world();
  for (const n of OTHERS) await (await w.caches.open(n)).put(`${ORIGIN}/${n}/`, res(`${ORIGIN}/${n}/`, 200, n));
  w.deploy('A');
  const A = w.boot('A');
  const up = (await A.install()) && (await A.activate());
  return { w, A, up };
}

describe('301차 1부: 서비스 워커 — 판 A가 맡은 탭이 판 B 배포를 맞는다', () => {
  it('(가)(나)(바) 새 판이 기다리는 동안 옛 탭 조각은 옛 캐시에서, 다른 탭이 새로 고침을 고르면 활성이 이 앱의 옛 판 캐시만 지우고 claim — 그 뒤 옛 조각은 404 응답(던짐 아님 — 앱이 안내, 2부), 다른 앱 캐시·IndexedDB 그대로, 판마다 쌓이지 않음', async () => {
    const bad: string[] = [];
    const { w, A, up } = await withA();
    if (!up) bad.push('판 A가 서지 않음(시험 잘못)');
    w.deploy('B');
    const B = w.boot('B');
    if (!(await B.install())) bad.push('판 B 설치가 실패(시험 잘못)');
    for (const u of urlsOf('A').slice(1)) {
      const got = await A.get(u);
      if (got !== `${u} body`) bad.push(`B가 기다리는 동안 옛 탭이 처음 받는 ${u}: ${got}`);
    }
    // 다른 탭이 「새로 고침」(SKIP_WAITING) → 활성
    B.skip();
    if (B.calls.skip !== 1) bad.push(`SKIP_WAITING에 skipWaiting ${B.calls.skip}번`);
    if (!(await B.activate()) || B.calls.claim !== 1) bad.push(`B 활성·claim ${B.calls.claim}번`);
    if (!same(w.own(), ['opencad-step-B'])) bad.push(`B 활성 뒤 이 앱 캐시 ${JSON.stringify(w.own())}`);
    // 넘겨받은 옛 탭(옛 페이지 그대로): 옛 조각은 404 응답 — 다른 판 조각을 내주거나 던지지 않는다
    for (const u of urlsOf('A').slice(2)) {
      const got = await B.get(u);
      if (got !== 'HTTP 404') bad.push(`B 활성 뒤 옛 탭이 처음 받는 ${u}: ${got}`);
    }
    // C까지: 판마다 하나
    w.deploy('C');
    const C = w.boot('C');
    if (!(await C.install())) bad.push('판 C 설치가 실패(시험 잘못)');
    C.skip();
    await C.activate();
    if (!same(w.own(), ['opencad-step-C'])) bad.push(`C 활성 뒤 이 앱 캐시 ${JSON.stringify(w.own())}(판마다 쌓임)`);
    if (!same(w.others(), OTHERS)) bad.push(`같은 출처 다른 앱 캐시가 바뀜: ${JSON.stringify(w.others())}`);
    if (w.idbOpens()) bad.push(`판 바뀜에 최근 문서 IndexedDB를 ${w.idbOpens()}번 엶`);
    expect([bad, uncaught], bad.join('\n')).toEqual([[], []]);
  });

  it('(라) 새 판 설치가 조각 하나 404·용량 부족이면 새 판은 서지 않고(반쯤 담긴 캐시 0) 옛 탭은 옛 캐시 그대로 — 다음 판이 서면 남은 빈 캐시도 지운다', async () => {
    const bad: string[] = [];
    for (const how of ['조각 하나 404', '용량 부족'] as const) {
      const { w, A, up } = await withA();
      if (!up) bad.push(`${how}: 판 A가 서지 않음(시험 잘못)`);
      if (how === '용량 부족') {
        w.deploy('B');
        w.net.quota = true;
      } else w.deploy('B', ['assets/viewerkit-B.js']);
      const B = w.boot('B');
      if (await B.install()) bad.push(`${how}: 새 판 설치가 성공으로 끝남`);
      const half = [...(w.stores.get('opencad-step-B')?.keys() ?? [])];
      if (half.length) bad.push(`${how}: 반쯤 담긴 새 캐시 ${half.length}개(${half.join('·')})`);
      for (const u of urlsOf('A').slice(1)) {
        const got = await A.get(u);
        if (got !== `${u} body`) bad.push(`${how}: 옛 탭이 처음 받는 ${u}: ${got}`);
      }
      w.net.quota = false;
      w.deploy('C');
      const C = w.boot('C');
      if (!(await C.install())) bad.push(`${how}: 판 C 설치가 실패(시험 잘못)`);
      C.skip();
      await C.activate();
      if (!same(w.own(), ['opencad-step-C'])) bad.push(`${how}: C 활성 뒤 이 앱 캐시 ${JSON.stringify(w.own())}`);
      if (!same(w.others(), OTHERS)) bad.push(`${how}: 다른 앱 캐시가 바뀜`);
    }
    expect([bad, uncaught], bad.join('\n')).toEqual([[], []]);
  });

  it('(마) 오프라인에서 내준 페이지의 조각이 모두 담겨 있다 — 온라인에서 새 판 페이지를 받은 뒤 새 판 설치가 끊겨도 옛 판이 온전히(옛 워커가 새 판 페이지를 옛 캐시에 덮어쓰지 않음), 새 판이 기다리는 동안도', async () => {
    const bad: string[] = [];
    for (const how of ['새 판 설치 끊김', '새 판 기다림'] as const) {
      const { w, A, up } = await withA();
      if (!up) bad.push(`${how}: 판 A가 서지 않음(시험 잘못)`);
      w.deploy('B');
      const B = w.boot('B');
      if (how === '새 판 기다림' && !(await B.install())) bad.push(`${how}: 판 B 설치가 실패(시험 잘못)`);
      // 온라인에서 앱을 다시 엶(옛 워커 A가 맡은 채): 페이지는 네트워크 먼저(새 판), 그 페이지가 첫 화면 조각을 받는다
      const online = await A.get('', true);
      if (online !== pageOf('B')) bad.push(`${how}: 온라인 페이지가 새 판이 아님(${online})`);
      await A.get('assets/index-B.js');
      // 흔들리는 네트워크: 새 판 설치가 끊긴다
      w.net.offline = true;
      if (how === '새 판 설치 끊김' && (await B.install())) bad.push(`${how}: 끊긴 설치가 성공(시험 잘못)`);
      const page = await A.get('', true);
      const v = versionOf(page);
      if (!v) {
        bad.push(`${how}: 오프라인에서 페이지를 내주지 못함(${page})`);
        continue;
      }
      const miss: string[] = [];
      for (const u of urlsOf(v).slice(1)) if ((await A.get(u)) !== `${u} body`) miss.push(u);
      if (miss.length) bad.push(`${how}: 오프라인에서 page ${v}를 내주는데 그 조각이 담겨 있지 않음 — ${miss.join('·')}(모형을 열면 받지 못함, 온전하던 판 A는 열리지 않음)`);
    }
    expect([bad, uncaught], bad.join('\n')).toEqual([[], []]);
  });

  // 301차 리드 검토: 받은 페이지를 아예 담지 않으면, 설치(cache: 'reload' — 브라우저 캐시만 건너뜀)가 배포 직후 CDN(max-age 600)의 옛 페이지를 담았을 때 그 판이 끝날 때까지
  // 고쳐지지 않는다 — 이 판의 빌드 결과만 부르는(또는 부르는 것이 없는) 페이지는 담고, 다른 판 것을 부르는 페이지만 담지 않는다
  it('(마) 받은 페이지는 이 판의 것일 때만 담는다 — (1) 이 판 페이지는 설치 때 CDN이 준 옛 페이지를 고쳐 넣고 (2) 다른 판 페이지는 넣지 않으며 (3) 빌드 결과를 부르지 않는 페이지는 넣는다', async () => {
    const bad: string[] = [];
    const ROOT = new URL('./', SCOPE).href;
    {
      // (1) 판 A 설치 동안 CDN이 옛 판 Z 페이지(옛 빌드 결과 이름)를 준다
      const w = world();
      w.deploy('A');
      w.net.deployed.set(ROOT, pageOf('Z'));
      const A = w.boot('A');
      if (!(await A.install()) || !(await A.activate())) bad.push('(1) 판 A가 서지 않음(시험 잘못)');
      w.net.deployed.set(ROOT, pageOf('A'));
      w.net.offline = true;
      const stale = await A.get('', true);
      if (versionOf(stale) !== 'Z') bad.push(`(1) 시험 차림 — 설치 때 담긴 페이지가 판 Z가 아님: ${stale}`);
      w.net.offline = false;
      if (versionOf(await A.get('', true)) !== 'A') bad.push('(1) 온라인 페이지가 판 A가 아님(시험 잘못)');
      w.net.offline = true;
      const fixed = await A.get('', true);
      if (versionOf(fixed) !== 'A') bad.push(`(1) 이 판 페이지를 받은 뒤에도 오프라인 페이지가 판 ${versionOf(fixed)} — 그 페이지의 첫 화면 조각(assets/index-Z.js)은 어디에도 없어 열리지 않음`);
    }
    {
      // (2) 판 A 워커가 받은 판 B 페이지
      const { w, A } = await withA();
      w.deploy('B');
      await A.get('', true);
      w.net.offline = true;
      const page = await A.get('', true);
      if (versionOf(page) !== 'A') bad.push(`(2) 다른 판 페이지를 담음 — 오프라인 페이지가 판 ${versionOf(page)}`);
    }
    {
      // (3) 빌드 결과를 부르지 않는 페이지(같은 주소)
      const { w, A } = await withA();
      w.net.deployed.set(ROOT, '<!doctype html><title>plain</title>');
      await A.get('', true);
      w.net.offline = true;
      const page = await A.get('', true);
      if (page !== '<!doctype html><title>plain</title>') bad.push(`(3) 빌드 결과를 부르지 않는 페이지를 담지 않음 — 오프라인 ${page}`);
    }
    expect([bad, uncaught], bad.join('\n')).toEqual([[], []]);
  });
});

// ───────────────────────── 2부: 실제 앱 ─────────────────────────

const SAMPLE = new TextEncoder().encode(sampleStepText());
const PARSE = 'opencad-step-parse';
const CHECK = 'opencad-step-check';
const PARSE_GONE = '파일 해석 기능을 받지 못했습니다.';
const CHECK_GONE = '간섭 검사 기능을 받지 못했습니다.';
/** 끝나야 하는 상한(ms) */
const LIMIT_MS = 5_000;

/** 받지 못하는 워커 이름(이 이름으로 만든 워커는 스크립트를 받지 못한다) */
const gone = new Set<string>();

/** 해석·검사 워커 대신(해석은 storagefail289 꼴: 같은 해석 함수) */
class FakeWorker {
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  onmessageerror: ((ev: unknown) => void) | null = null;
  private readonly dead: boolean;
  constructor(_url: unknown, opts?: { name?: string }) {
    this.dead = gone.has(opts?.name ?? '');
    // 브라우저: 워커 스크립트(모듈 그래프)를 받지 못하면 ErrorEvent가 아닌 Event('error')를 워커 객체에 쏜다(까닭 글 없음)
    if (this.dead) setTimeout(() => this.onerror?.(new Event('error', { cancelable: true })), 0);
  }
  postMessage(m: { id: number; type: string; name?: string; bytes?: ArrayBuffer; options?: ParseOptions }): void {
    if (this.dead) return;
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

/** 가짜 서비스 워커(판 하나) */
class FakeSw implements SwWorker {
  state = 'installing';
  readonly posted: unknown[] = [];
  private readonly fns: (() => void)[] = [];
  constructor(readonly v: string) {}
  postMessage(m: unknown): void {
    this.posted.push(m);
  }
  addEventListener(_t: 'statechange', fn: () => void): void {
    this.fns.push(fn);
  }
  become(s: string): void {
    this.state = s;
    for (const f of this.fns) f();
  }
}
const reg = {
  waiting: null as FakeSw | null,
  installing: null as FakeSw | null,
  active: null as FakeSw | null,
  found: [] as (() => void)[],
  addEventListener(_t: 'updatefound', fn: () => void): void {
    reg.found.push(fn);
  },
  update: async (): Promise<undefined> => undefined,
};
const container = {
  controller: null as unknown,
  changed: [] as (() => void)[],
  registered: 0,
  register: async (): Promise<SwRegistration> => (container.registered++, reg as unknown as SwRegistration),
  addEventListener(_t: 'controllerchange', fn: () => void): void {
    container.changed.push(fn);
  },
};
/** 새 판 v가 설치되어 기다린다(앞서 기다리던 판은 버려진다 — 브라우저가 기다리는 워커를 갈아 끼움) */
function installs(v: string): FakeSw {
  const w = new FakeSw(v);
  reg.installing = w;
  for (const f of reg.found) f();
  reg.waiting?.become('redundant');
  reg.installing = null;
  reg.waiting = w;
  w.become('installed');
  return w;
}

/** 새로 고침 부름(dom.ts page.reload — 고치기 전에는 없어 0) */
const page = (dom as unknown as { page?: { reload(): void } }).page;
let reloads = 0;

/** 고르기·끌어 놓기로 받은 파일 */
const fileOf = (name: string): File => new File([SAMPLE], name);

/** 앱 안쪽(시험에서만 읽는다) */
interface Inner {
  client: { dispose(): void };
  busyEl: HTMLElement;
  startOpen: HTMLElement | null;
}

type G = Record<string, unknown>;
const g = globalThis as unknown as G;

describe('301차 2부 실제 앱: 새 판 알림과 받지 못한 워커', () => {
  let root: HTMLElement;
  let app: StepApp;
  let inner: Inner;
  let unlocalize: (() => void) | null = null;
  const saved = {
    worker: g.Worker,
    getContext: HTMLCanvasElement.prototype.getContext,
    rect: Element.prototype.getBoundingClientRect,
    ro: g.ResizeObserver,
    mm: g.matchMedia,
    arrayBuffer: Object.getOwnPropertyDescriptor(Blob.prototype, 'arrayBuffer'),
    sw: Object.getOwnPropertyDescriptor(navigator, 'serviceWorker'),
  };

  beforeAll(async () => {
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(storagefail289와 같은 목록)
    await import('opencad-viewer3d/mergegl');
    await import('opencad-viewer3d/pickpreview');
    await import('../../src/app/viewerkit');
    await import('../../src/app/tangent');
    await import('../../src/app/export');
    await import('../../src/app/selink');
    await import('../../src/app/explodebar');
    await import('../../src/app/sample');
    await import('../../src/facesurf');
    g.ResizeObserver = class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    };
    g.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
    g.Worker = FakeWorker;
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
    if (!saved.arrayBuffer)
      Object.defineProperty(Blob.prototype, 'arrayBuffer', {
        configurable: true,
        writable: true,
        value(this: Blob): Promise<ArrayBuffer> {
          return new Promise((resolve, reject) => {
            const fr = new FileReader();
            fr.onload = () => resolve(fr.result as ArrayBuffer);
            fr.onerror = () => reject(fr.error);
            fr.readAsArrayBuffer(this);
          });
        },
      });
    if (page) vi.spyOn(page, 'reload').mockImplementation(() => void reloads++);
    // 배포 빌드에서만 등록하는 길(app.ts start — !import.meta.env.DEV)과 서비스 워커를 쓸 수 있는 곳(localhost)
    reg.active = new FakeSw('A');
    reg.active.state = 'activated';
    container.controller = reg.active;
    Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: container });
    vi.stubEnv('DEV', false);
    // main.ts와 같은 차례: 앱 → 번역층 → start
    root = document.createElement('div');
    root.id = 'app';
    document.body.append(root);
    app = new StepApp(root);
    inner = app as unknown as Inner;
    unlocalize = await installLocalization(root);
    await app.start();
    vi.unstubAllEnvs();
    await settle();
  });

  afterAll(() => {
    closeMenu();
    closeDialog();
    unlocalize?.();
    root?.remove();
    // 18·19번: 바꾼 가짜·환경 값을 모두 되돌린다(같은 조각의 다른 파일에 새지 않게)
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    if (saved.sw) Object.defineProperty(navigator, 'serviceWorker', saved.sw);
    else Reflect.deleteProperty(navigator, 'serviceWorker');
    (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = saved.getContext;
    Element.prototype.getBoundingClientRect = saved.rect;
    g.ResizeObserver = saved.ro;
    g.matchMedia = saved.mm;
    g.Worker = saved.worker;
    if (!saved.arrayBuffer) Reflect.deleteProperty(Blob.prototype, 'arrayBuffer');
    gone.clear();
  });

  const frame = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
  /** 그림 두 번 뒤 DOM이 40 ms 잇달아 조용할 때까지(마감 15 s — ci-guard 13번, storagefail289와 같음) */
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
  /** 다 끝날 때까지(열기 덮개 닫힘) */
  const idle = async (): Promise<void> => {
    await vi.waitFor(() => expect(app.loading).toBe(null), { timeout: LIMIT_MS, interval: 10 });
    await settle();
  };
  /** 알림 [글, 단추 글(없으면 null)] — 글이 맞는 것만 */
  const toasts = (has: (text: string) => boolean): [string, string | null, HTMLElement][] =>
    [...root.querySelectorAll<HTMLElement>('.toasts > .toast')]
      .map((t): [string, string | null, HTMLElement] => [t.querySelector(':scope > span')?.textContent ?? '', t.querySelector('.toast-act')?.textContent ?? null, t])
      .filter(([text]) => has(text));
  const updates = (): [string, string | null, HTMLElement][] => toasts((s) => s === '새 버전이 있습니다.');
  const press = (t: HTMLElement): void => (t.querySelector('.toast-act') as HTMLButtonElement | null)?.click();

  it('(시험 차림) 배포 빌드 길로 서비스 워커를 한 번 등록했다', () => {
    expect([container.registered, reg.found.length, container.changed.length]).toEqual([1, 1, 1]);
  });

  it('(나) 다른 탭이 새 판을 골라 이 탭도 넘겨받았으면(맡은 워커가 바뀜) 이 탭 새 판 알림의 「새로 고침」은 페이지를 다시 읽는다 — 기다리는 워커가 없어 SKIP_WAITING만 보내면 아무 일도 없었다', async () => {
    const bad: string[] = [];
    const r0 = reloads;
    const wB = installs('B');
    await settle();
    const t = updates();
    if (!same(t.map(([s, a]) => [s, a]), [['새 버전이 있습니다.', '새로 고침']])) bad.push(`새 판 알림: ${JSON.stringify(t.map(([s, a]) => [s, a]))}`);
    // 다른 탭이 고름: B 활성, 이 탭도 claim으로 B가 맡는다(controllerchange — 이 탭은 고르지 않아 다시 읽지 않음, site-kit)
    wB.become('activated');
    reg.waiting = null;
    reg.active = wB;
    container.controller = wB;
    for (const f of container.changed) f();
    if (reloads !== r0) bad.push('다른 탭이 고른 새 판으로 바뀌었다고 이 탭이 다시 읽음(하던 일을 잃음)');
    if (t[0]) press(t[0][2]);
    if (reloads !== r0 + 1) bad.push(`넘겨받은 탭에서 「새로 고침」을 눌러도 다시 읽지 않음(새로 고침 ${reloads - r0}번 — B가 받은 것 ${JSON.stringify(wB.posted)}: 이미 활성이라 아무 일도 없음)`);
    await settle();
    if (updates().length) bad.push(`누른 뒤 남은 새 판 알림 ${updates().length}개`);
    expect([bad, uncaught], bad.join('\n')).toEqual([[], []]);
  });

  it('(다) 판이 거듭 바뀌면(C → D — 기다리던 C는 버려짐) 새 판 알림은 하나(마지막 판)이고 초점을 옮기지 않으며, 그 「새로 고침」은 기다리는 D에 SKIP_WAITING', async () => {
    const bad: string[] = [];
    inner.startOpen?.focus();
    const before = document.activeElement;
    const wC = installs('C');
    await settle();
    const wD = installs('D');
    await settle();
    if (document.activeElement !== before) bad.push(`새 판 알림이 초점을 옮김: ${document.activeElement?.outerHTML.slice(0, 80)}`);
    const t = updates();
    if (t.length !== 1) bad.push(`판이 거듭 바뀐 뒤 새 판 알림 ${t.length}개(쌓임)`);
    // 남은 알림을 앞에서부터 누른다 — 버려진 워커(C)에 보내는 단추면 아무 일도 하지 않는 누름
    for (const [, , el] of t) press(el);
    if (wC.posted.length) bad.push(`버려진 판 C가 받은 것 ${JSON.stringify(wC.posted)} — 그 알림의 「새로 고침」은 아무 일도 하지 않음`);
    if (!same(wD.posted, [{ type: 'SKIP_WAITING' }])) bad.push(`기다리는 판 D가 받은 것 ${JSON.stringify(wD.posted)}`);
    await settle();
    if (updates().length) bad.push(`누른 뒤 남은 새 판 알림 ${updates().length}개`);
    expect([bad, uncaught], bad.join('\n')).toEqual([[], []]);
  });

  it('(가) 해석 워커 파일을 받지 못하면(새 판 배포 뒤 옛 조각 404) 열기 오류는 받지 못한 조각 글과 새로 고침 길 — 고른 파일은 바로 「새로 고침」, 예제는 「다시 시도」 뒤(또 못 받으면 새로 고침), 덮개 닫힘', async () => {
    const bad: string[] = [];
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const r0 = reloads;
    // 미리 띄운 해석 워커를 버린다(취소·다른 열기 뒤처럼 — 다음 열기가 워커를 새로 만든다)
    inner.client.dispose();
    gone.add(PARSE);
    try {
      if (await app.openFile(fileOf('gone.stp'))) bad.push('고른 파일이 열림(시험 잘못)');
      await idle();
      const picked = toasts((s) => s.startsWith(isolateText('gone.stp')));
      const want = `${isolateText('gone.stp')}: 파일을 열지 못했습니다. ${PARSE_GONE}`;
      if (!same(picked.map(([s, a]) => [s, a]), [[want, '새로 고침']])) bad.push(`고른 파일 열기 오류 알림: ${JSON.stringify(picked.map(([s, a]) => [s, a]))}`);
      if (!inner.busyEl.hidden) bad.push('고른 파일: 여는 중 덮개가 남음');
      if (picked[0]) press(picked[0][2]);
      if (reloads !== r0 + 1) bad.push(`고른 파일 알림의 「새로 고침」이 다시 읽지 않음(${reloads - r0}번)`);
      // 예제(다시 열 길이 있음): 다시 시도 → 또 받지 못함 → 같은 알림 하나에 새로 고침
      await app.openSample();
      await idle();
      const sampleText = `${isolateText(SAMPLE_NAME)}: 파일을 열지 못했습니다. ${PARSE_GONE}`;
      const first = toasts((s) => s === sampleText);
      if (!same(first.map(([, a]) => a), ['다시 시도'])) bad.push(`예제 열기 오류 알림: ${JSON.stringify(toasts((s) => s.startsWith(isolateText(SAMPLE_NAME))).map(([s, a]) => [s, a]))}`);
      if (first[0]) press(first[0][2]);
      await idle();
      const again = toasts((s) => s === sampleText);
      if (!same(again.map(([, a]) => a), ['새로 고침'])) bad.push(`예제 다시 시도 뒤 알림: ${JSON.stringify(again.map(([, a]) => a))}`);
      if (again[0]) press(again[0][2]);
      if (reloads !== r0 + 2) bad.push(`예제 알림의 「새로 고침」이 다시 읽지 않음(${reloads - r0}번)`);
      const odd = toasts((s) => /메모리|워커가 멈췄습니다/.test(s)).map(([s]) => s);
      if (odd.length) bad.push(`엉뚱한 까닭 알림: ${odd.join(' / ')}`);
      if (app.doc) bad.push(`받지 못했는데 문서가 열림: ${app.doc.name}`);
    } finally {
      gone.delete(PARSE);
      errors.mockRestore();
    }
    expect([bad, uncaught], bad.join('\n')).toEqual([[], []]);
  }, 30_000);

  it('(가) 간섭 검사 워커 파일을 받지 못하면 「검사 중」에 남지 않고 받지 못한 조각 알림(다시 시도 → 또 못 받으면 새로 고침) — 「검사 워커가 멈췄습니다」(엉뚱한 까닭)·새로 고침 길 없음이 아님', async () => {
    const bad: string[] = [];
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const r0 = reloads;
    if (!(await app.openSample())) bad.push('예제가 열리지 않음(시험 잘못)');
    await idle();
    const d = app.doc;
    const n = d?.scene.meshes.length ?? 0;
    if (n < 2) bad.push(`메시 ${n}개 — 간섭 검사를 시작하지 못함(시험 잘못)`);
    gone.add(CHECK);
    try {
      app.runInterference();
      await settle();
      const first = toasts((s) => s === CHECK_GONE);
      if (!same(first.map(([, a]) => a), ['다시 시도'])) bad.push(`간섭 검사 알림: ${JSON.stringify(toasts((s) => /검사/.test(s)).map(([s, a]) => [s, a]))}`);
      if (d?.interference) bad.push(`간섭 상태가 남음: ${JSON.stringify(d.interference)}`);
      if (first[0]) press(first[0][2]);
      await settle();
      const again = toasts((s) => s === CHECK_GONE);
      if (!same(again.map(([, a]) => a), ['새로 고침'])) bad.push(`다시 시도 뒤 알림: ${JSON.stringify(again.map(([, a]) => a))}`);
      if (d?.interference) bad.push(`다시 시도 뒤 간섭 상태가 남음: ${JSON.stringify(d.interference)}`);
      if (again[0]) press(again[0][2]);
      if (reloads !== r0 + 1) bad.push(`간섭 검사 알림의 「새로 고침」이 다시 읽지 않음(${reloads - r0}번)`);
      const odd = toasts((s) => /검사하지 못했습니다|검사 워커가 멈췄습니다/.test(s)).map(([s]) => s);
      if (odd.length) bad.push(`엉뚱한 까닭 알림: ${odd.join(' / ')}`);
    } finally {
      gone.delete(CHECK);
      errors.mockRestore();
    }
    expect([bad, uncaught], bad.join('\n')).toEqual([[], []]);
  }, 30_000);

  it('새 원문 둘(받지 못한 해석·간섭 검사 기능)은 네 언어 사전에 있다 — 번역층이 옮겨 한글이 남지 않고, 같은 언어의 다른 원문 값과 겹치지 않음(loadfail224 꼴)', () => {
    const bad: string[] = [];
    for (const l of ['en', 'ja', 'zh-CN', 'de']) {
      const cat = JSON.parse(readFileSync(join(__dirname, '../../site/locales', `${l}.json`), 'utf8')) as Record<string, string>;
      for (const m of [PARSE_GONE, CHECK_GONE]) {
        const t = translate(m, l);
        if (t === m || /[가-힣]/.test(t)) bad.push(`${l}: ${m} → ${t}`);
        const twins = Object.keys(cat).filter((k) => k !== m && cat[k] === cat[m]);
        if (twins.length) bad.push(`${l}: ${m}의 값이 다른 원문과 같음 — ${twins.join(' / ')}`);
      }
    }
    expect(bad, bad.join('\n')).toEqual([]);
  });
});
