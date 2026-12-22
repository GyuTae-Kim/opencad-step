import { describe, expect, it } from 'vitest';
import { defaultPrecacheable as precacheable, serviceWorkerValues } from 'opencad-site-kit/pwa/sw-plugin';
import { serviceWorkerSource } from '../tools/sw-source.mjs';

/** 미리 담을 주소(공용 도구 — 이 앱은 기본 규칙) */
const precacheUrls = (files: string[]) => serviceWorkerValues(files, () => '').precache;

/** 서비스 워커 원본을 가짜 self·caches·fetch·indexedDB로 돌린다 */
function runSw(network: (url: string) => Response | Promise<Response>) {
  const listeners = new Map<string, (e: unknown) => void>();
  const stores = new Map<string, Map<string, Response>>();
  const key = (r: unknown) => (typeof r === 'string' ? r : (r as { url: string }).url);
  const cacheOf = (name: string) => {
    let m = stores.get(name);
    if (!m) stores.set(name, (m = new Map()));
    return {
      put: async (r: unknown, res: Response) => void m!.set(key(r), res),
      match: async (r: unknown) => m!.get(key(r))?.clone(),
      addAll: async (rs: unknown[]) => {
        for (const r of rs) m!.set(key(r), new Response(`cached ${key(r)}`));
      },
    };
  };
  const caches = {
    open: async (n: string) => cacheOf(n),
    match: async (r: unknown) => {
      for (const m of stores.values()) {
        const hit = m.get(key(r));
        if (hit) return hit.clone();
      }
      return undefined;
    },
    keys: async () => [...stores.keys()],
    delete: async (n: string) => stores.delete(n),
  };
  // 아주 작은 IndexedDB: open → 판 올리기 → put
  const db: Record<string, Map<unknown, unknown>> = {};
  const indexedDB = {
    open() {
      const req: Record<string, unknown> & { result?: unknown } = {};
      setTimeout(() => {
        const names = new Set(Object.keys(db));
        const dbo = {
          objectStoreNames: { contains: (n: string) => names.has(n) },
          createObjectStore: (n: string) => {
            names.add(n);
            db[n] = new Map();
          },
          deleteObjectStore: (n: string) => names.delete(n) && delete db[n],
          transaction() {
            let full = false;
            const t: Record<string, unknown> = {
              objectStore: (n: string) => ({
                // 이름이 full…이면 저장 공간이 모자란 것으로(넣기를 되돌린다)
                put: (v: unknown, k?: unknown) => (/^full/.test((v as { name: string }).name) ? (full = true) : db[n]!.set(k ?? (v as { id: string }).id, v)),
                get: (k: unknown) => {
                  const r: { onsuccess?: (e: unknown) => void } = {};
                  queueMicrotask(() => r.onsuccess?.({ target: { result: db[n]!.get(k) } }));
                  return r;
                },
              }),
            };
            setTimeout(() => (t[full ? 'onabort' : 'oncomplete'] as () => void)?.(), 0);
            return t;
          },
          close() {},
        };
        req.result = dbo;
        (req.onupgradeneeded as (e: unknown) => void)?.({ oldVersion: Object.keys(db).length ? 2 : 0 });
        (req.onsuccess as () => void)?.();
      }, 0);
      return req;
    },
  };
  const self = {
    location: { origin: 'https://x.test' },
    registration: { scope: 'https://x.test/app/' },
    clients: { claim: async () => {} },
    skipWaiting: () => {},
    addEventListener: (t: string, f: (e: unknown) => void) => listeners.set(t, f),
  };
  const fetch = async (r: unknown) => network(key(r));
  new Function('self', 'caches', 'fetch', 'indexedDB', serviceWorkerSource({ version: 'v1', urls: ['./', 'assets/a.js'] }))(self, caches, fetch, indexedDB);
  const fire = async (request: Record<string, unknown>) => {
    let p: Promise<Response> | undefined;
    listeners.get('fetch')!({ request, respondWith: (x: Promise<Response>) => (p = x) });
    return p ? await p : undefined;
  };
  return { listeners, stores, db, fire, caches };
}

const req = (url: string, extra: Record<string, unknown> = {}) => ({ url, method: 'GET', mode: 'no-cors', headers: new Headers(), ...extra });

describe('오프라인 서비스 워커(sw.js)', () => {
  it('미리 담을 목록: 소스 맵·공유 그림·사이트맵 빼고, index.html은 디렉터리 주소', () => {
    expect(precacheable('assets/a.js.map')).toBe(false);
    expect(precacheable('og-opencad.jpg')).toBe(false);
    expect(precacheable('assets/a.js')).toBe(true);
    expect(precacheUrls(['index.html', 'en/index.html', 'en/manifest.webmanifest', 'sitemap.xml'])).toEqual(['./', 'en/', 'en/manifest.webmanifest']);
  });

  // 301차: 받은 페이지는 이 판의 것일 때만 담는다 — 이 판 빌드 결과만 부르거나 부르는 것이 없으면 담고(설치 때 CDN의 옛 페이지가 담겼어도 다음 이동에서 고쳐짐),
  // 다른 판 빌드 결과를 부르면 담지 않는다(옛 워커가 받은 새 판 페이지 — 새 판 설치가 끊긴 뒤 오프라인이면 담기지 않은 새 조각을 찾았다, swupdate301)
  it('HTML은 네트워크 먼저(이 판 페이지면 담고 다른 판 빌드 결과를 부르면 담지 않음), 안 되면 담아 둔 것, 빌드 결과는 담아 둔 것 먼저', async () => {
    let online = true;
    let page = (url: string): string => `net ${url}`;
    const sw = runSw((url) => (online ? new Response(page(url), { headers: { 'content-type': 'text/html' } }) : Promise.reject(new Error('offline'))));
    let installing: Promise<unknown> | undefined;
    sw.listeners.get('install')!({ waitUntil: (p: Promise<unknown>) => (installing = p) });
    await installing;
    const nav = req('https://x.test/app/?sample', { mode: 'navigate' });
    expect(await (await sw.fire(nav))!.text()).toBe('net https://x.test/app/?sample');
    await new Promise((r) => setTimeout(r, 5));
    // 다른 판 빌드 결과(이 판 목록에 없는 assets/b.js)를 부르는 페이지는 응답만 하고 담지 않는다
    const other = '<script type="module" src="./assets/b.js"></script>';
    page = () => other;
    expect(await (await sw.fire(nav))!.text()).toBe(other);
    await new Promise((r) => setTimeout(r, 5));
    online = false;
    expect(await (await sw.fire(nav))!.text()).toBe('net https://x.test/app/?sample');
    // 담아 둔 빌드 결과
    sw.stores.set('opencad-step-v1', new Map([['https://x.test/app/assets/a.js', new Response('cached js')]]));
    expect(await (await sw.fire(req('https://x.test/app/assets/a.js')))!.text()).toBe('cached js');
    // 다른 출처는 손대지 않는다
    expect(await sw.fire(req('https://other.test/x.js'))).toBeUndefined();
  });

  it('담아 둔 것 먼저는 미리 담을 목록·assets/만: ?open= 파일·범위 밖 주소는 손대지 않고 담지도 않는다', async () => {
    let n = 0;
    const sw = runSw((url) => new Response(`net ${url} ${++n}`));
    // ?open=으로 받는 같은 출처 STEP 파일: 가로채지 않는다(브라우저가 네트워크로)
    expect(await sw.fire(req('https://x.test/app/models/part.stp'))).toBeUndefined();
    expect(await sw.fire(req('https://x.test/app/models/part.stp?v=2'))).toBeUndefined();
    // 같은 출처지만 앱 범위 밖
    expect(await sw.fire(req('https://x.test/other/x.js'))).toBeUndefined();
    expect(await sw.fire(req('https://x.test/other/', { mode: 'navigate' }))).toBeUndefined();
    // 빌드 결과·미리 담은 앱 정보는 가로채(담아 둔 것 먼저) 응답한다
    expect(await (await sw.fire(req('https://x.test/app/assets/b.js')))!.text()).toBe('net https://x.test/app/assets/b.js 1');
    sw.stores.set('opencad-step-v1', new Map([['https://x.test/app/assets/a.js', new Response('cached js')]]));
    expect(await (await sw.fire(req('https://x.test/app/assets/a.js')))!.text()).toBe('cached js');
    const cached = [...sw.stores.values()].flatMap((m) => [...m.keys()]);
    expect(cached.some((k) => k.includes('part.stp'))).toBe(false);
    // 목록에 없는 페이지는 네트워크 먼저로 열되 담지 않는다
    await sw.fire(req('https://x.test/app/extra.html', { mode: 'navigate' }));
    await new Promise((r) => setTimeout(r, 5));
    expect([...sw.stores.values()].flatMap((m) => [...m.keys()]).some((k) => k.includes('extra.html'))).toBe(false);
  });

  // 530차: 크기로 거절하지 않는다(2026-11-02 원칙 — 전에는 60MB 넘으면 ?share-error=too-big), 여럿이면 ?files=<수>(앱 동작은 tests/app/share530).
  // 556차: 이름으로 열 만한 것이 여럿이면 모두(조립과 부품 파일 — 전에는 첫 파일만), 없으면 첫 파일
  it('공유 받기: 파일을 최근 문서 저장소에 넣고 ?recent=<id>로 보낸다, 60MB 넘어도 넣고(530차), 여럿이면 열 만한 것 모두와 ?files=<수>', async () => {
    const sw = runSw(() => new Response(''));
    const form = new FormData();
    form.append('file', new File(['ISO-10303-21;'], 'part.stp'));
    const res = (await sw.fire(req('https://x.test/app/en/share-target', { method: 'POST', formData: async () => form })))!;
    expect(res.status).toBe(303);
    expect(res.headers.get('location')).toBe('https://x.test/app/en/?recent=part.stp%3A13');
    expect((sw.db['recent'] as Map<string, { name: string }>).get('part.stp:13')!.name).toBe('part.stp');
    expect(sw.db['recent-data']!.get('part.stp:13')).toBeInstanceOf(File);
    const shareTo = async (files: { size: number; name: string }[]) => {
      const w = runSw(() => new Response(''));
      const res = (await w.fire(req('https://x.test/app/share-target', { method: 'POST', formData: async () => ({ getAll: () => files }) })))!;
      return [res.headers.get('location'), [...((w.db['recent'] as Map<string, unknown> | undefined)?.keys() ?? [])]];
    };
    expect(await shareTo([{ size: 61 * 1024 * 1024, name: 'big.stp' }])).toEqual(['https://x.test/app/?recent=big.stp%3A63963136', ['big.stp:63963136']]);
    // 이름 판정은 앱 kindName처럼 보이지 않는 글자·끝 빈칸을 뺀다(「b.STP」 + U+200B + 빈칸) — 넣는 것은 열 만한 것들
    const b = 'b.STP\u200b ';
    expect(await shareTo([{ size: 3, name: 'a.txt' }, { size: 4, name: b }, { size: 5, name: 'c.stp' }])).toEqual([`https://x.test/app/?${new URLSearchParams([['recent', `${b}:4`], ['recent', 'c.stp:5'], ['files', '3']])}`, [`${b}:4`, 'c.stp:5']]);
    expect(await shareTo([{ size: 3, name: 'a.txt' }, { size: 4, name: 'b.txt' }])).toEqual(['https://x.test/app/?recent=a.txt%3A3&files=2', ['a.txt:3']]);
    expect(await shareTo([])).toEqual(['https://x.test/app/?share-error=no-file', []]);
    // 556차: 자리가 모자라 하나를 넣지 못해도 나머지는(모두 못 넣으면 까닭), 이미 있는 항목은 그대로 · 새로 넣은 것은 연 적 없는 것(time 0)
    expect(await shareTo([{ size: 4, name: 'full.stp' }, { size: 5, name: 'c.stp' }])).toEqual(['https://x.test/app/?recent=c.stp%3A5&files=2', ['c.stp:5']]);
    expect(await shareTo([{ size: 4, name: 'full.stp' }, { size: 5, name: 'full2.stp' }])).toEqual(['https://x.test/app/?share-error=store', []]);
    const both = { formData: async () => ({ getAll: () => [{ size: 13, name: 'part.stp' }, { size: 5, name: 'c.stp' }] }), method: 'POST' };
    const before = sw.db['recent']!.get('part.stp:13');
    await sw.fire(req('https://x.test/app/share-target', both));
    expect([sw.db['recent']!.get('part.stp:13') === before, (before as { time: number }).time > 0, sw.db['recent']!.get('c.stp:5')]).toEqual([true, true, { id: 'c.stp:5', name: 'c.stp', size: 5, time: 0 }]);
  });
});
