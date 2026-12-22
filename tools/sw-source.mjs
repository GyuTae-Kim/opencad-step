/**
 * 오프라인용 서비스 워커(sw.js)의 본문. 빌드 끝에 공용 도구(opencad-site-kit/pwa/sw-plugin)가 미리 담을 목록과 판 이름(내용 지문)을 정해
 * 이 함수로 dist/sw.js를 쓴다(설정은 tools/site.mjs의 offline).
 * - HTML(이동 요청)은 네트워크 먼저(배포가 늘 보이게, 안 되면 담아 둔 것 — 담는 것은 미리 담을 목록의 페이지 가운데 이 판의 빌드 결과만 부르는 것, 301차).
 * - 담아 둔 것 먼저는 미리 담을 목록과 빌드 결과(assets/)뿐이다. 그 밖(?open=으로 받는 STEP 파일 등)과 앱 범위 밖 주소는
 *   손대지 않고 네트워크로 보낸다(바뀐 파일이 옛것으로 열리거나 큰 파일이 캐시에 쌓이지 않게).
 * - 새 판은 기다리다가(skipWaiting 없음) 페이지가 "새로 고침"을 고르면(SKIP_WAITING) 바뀐다.
 * - Android 공유 받기(share_target, POST …/share-target): 파일을 최근 문서 IndexedDB(opencad-step, 판 2)에 넣고 ?recent=<id>로 연다.
 *   530차: 크기로 거절하지 않는다(2026-11-02 원칙 — 고르기·끌어 놓기처럼 연다. 60 MB가 넘으면 앱이 연 뒤 최근 문서에서 뺀다 — 넘기려고 잠깐 넣어 둘 뿐).
 *   여럿이면 앱 끌어 놓기와 같이 이름으로 열 만한 것(없으면 첫 파일)을 넣고 수를 붙인다(&files=n — 앱이 「한 번에 파일 하나만」 알림).
 *   556차: 열 만한 것이 둘 이상이면 모두 넣고 ?recent=을 그 수만큼 — 앱이 조립과 부품 파일을 함께 고른 것처럼 잇는다(전에는 첫 파일만 넣어 부품이 빠졌다).
 * 돌려주는 글(첫 줄 주석 포함)은 sw.js에 그대로 들어간다 — 바꾸면 판 이름도 바뀐다.
 */

export function serviceWorkerSource({ version, urls }) {
  return `/* OpenCAD STEP 뷰어 서비스 워커 — 빌드가 만든다(tools/sw-plugin.mjs). 판 ${version} */
'use strict';
const CACHE = 'opencad-step-${version}';
const PRECACHE = ${JSON.stringify(urls)};
const SCOPE = self.registration.scope;
/** 담아 둔 것 먼저 쓸 경로(미리 담을 목록) */
const PRECACHE_PATHS = new Set(PRECACHE.map((u) => new URL(u, SCOPE).pathname));
/** 페이지 글이 부르는 빌드 결과(assets/…js·css — 언어 페이지는 <base href="../">라 같은 앱 뿌리 assets/) */
const ASSET_REF = /assets\\/[\\w./-]+?\\.(?:js|css)(?!\\w)/g;
/** 301차: 받은 페이지가 이 판의 것인지 — 부르는 빌드 결과가 모두 이 판 목록에 있으면(부르는 것이 없으면) 참 */
function thisVersion(html) {
  return (html.match(ASSET_REF) || []).every((a) => PRECACHE_PATHS.has(new URL(a, SCOPE).pathname));
}
const RECENT_DB = 'opencad-step';
/** 530차: 이름으로 열 만한 파일(앱 files.ts isOpenableName — STEP·압축 STEP 확장자, 판정 이름은 archive.ts kindName처럼 보이지 않는 글자·끝 빈칸을 뺌) */
const OPENABLE = /\\.(?:stp|step|p21|stpz|gz|zip)$/i;
const INVISIBLE = /[\\u00ad\\u061c\\u180e\\u200b-\\u200f\\u202a-\\u202e\\u2060-\\u2064\\u2066-\\u2069\\ufeff]/g;

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(PRECACHE.map((u) => new Request(new URL(u, self.registration.scope), { cache: 'reload' })))));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('opencad-step-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

/** 최근 문서 저장소(판 2: 목록 recent keyPath id, 바이트 recent-data)에 파일 넣기 — 앱 recent.ts와 같은 꼴. pass: 여럿을 앱에 넘기려고만 — 이미 있는 항목은 그대로, 없으면 연 적 없는 것(time 0)으로(앱이 연 뒤 뺀다) */
function putRecent(file, pass) {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(RECENT_DB, 2);
    req.onupgradeneeded = (ev) => {
      const db = req.result;
      if (ev.oldVersion < 2 && db.objectStoreNames.contains('recent')) db.deleteObjectStore('recent');
      if (!db.objectStoreNames.contains('recent')) db.createObjectStore('recent', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('recent-data')) db.createObjectStore('recent-data');
    };
    req.onerror = () => reject(req.error || new Error('IndexedDB'));
    req.onsuccess = () => {
      const db = req.result;
      const id = file.name + ':' + file.size;
      const t = db.transaction(['recent', 'recent-data'], 'readwrite');
      t.objectStore('recent-data').put(file, id);
      const list = t.objectStore('recent');
      const put = () => list.put({ id, name: file.name, size: file.size, time: pass ? 0 : Date.now() });
      if (pass) list.get(id).onsuccess = (ev) => ev.target.result || put();
      else put();
      t.oncomplete = () => {
        db.close();
        resolve(id);
      };
      t.onerror = t.onabort = () => {
        db.close();
        reject(t.error || new Error('IndexedDB'));
      };
    };
  });
}

/** 공유 받기: 파일을 최근 문서에 넣고 그 페이지에서 연다(실패하면 까닭을 붙여 페이지로) */
async function shareTarget(request) {
  const page = new URL('./', request.url);
  try {
    const form = await request.formData();
    const files = form.getAll('file').filter((f) => f && typeof f === 'object' && 'size' in f);
    const opens = files.filter((f) => OPENABLE.test(String(f.name).replace(INVISIBLE, '').trimEnd()));
    const list = opens.length ? opens : files.slice(0, 1);
    if (!list.length) page.searchParams.set('share-error', 'no-file');
    else {
      // 자리가 모자라 넣지 못한 것이 있어도 넣은 것은 연다(모자란 부품은 앱이 이름으로 알린다)
      let error = null;
      for (const f of list) {
        try {
          page.searchParams.append('recent', await putRecent(f, list.length > 1));
        } catch (e) {
          error = e;
        }
      }
      if (!page.searchParams.has('recent')) throw error;
      if (files.length > 1) page.searchParams.set('files', String(files.length));
    }
  } catch (e) {
    page.searchParams.set('share-error', 'store');
  }
  return Response.redirect(page.href, 303);
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // 앱 범위 밖(같은 출처의 다른 앱·파일)은 손대지 않는다
  if (!url.href.startsWith(SCOPE)) return;
  if (req.method === 'POST' && url.pathname.endsWith('/share-target')) {
    event.respondWith(shareTarget(req));
    return;
  }
  if (req.method !== 'GET') return;
  // HTML: 네트워크 먼저(새 배포가 바로 보이게), 안 되면 담아 둔 것.
  // 301차: 받은 페이지는 이 판의 것일 때만 담는다(thisVersion — 부르는 빌드 결과가 모두 이 판 목록에 있거나 부르는 것이 없음). 전에는 옛 판 워커가 새 판 페이지를
  // 옛 판 캐시에 덮어써, 새 판 설치가 끊긴 뒤(용량·흔들리는 네트워크) 오프라인이면 새 판 페이지가 담기지 않은 새 조각(3D 보기·해석 워커)을 찾다 막히고 온전하던 옛 판도 열리지 않았다.
  // 이 판의 페이지는 그대로 덮는다 — 설치(cache: 'reload'는 브라우저 캐시만 건너뜀)가 배포 직후 CDN(max-age 600)의 옛 페이지를 담았어도 다음 온라인 이동에서 고쳐진다(289차 꼴)
  if (req.mode === 'navigate' || (req.headers.get('accept') || '').includes('text/html')) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok && PRECACHE_PATHS.has(url.pathname)) {
            const copy = res.clone();
            // 289차: 저장 공간이 가득하면(QuotaExceededError) 담지 못해도 응답은 그대로 — 거절을 받아 둔다. 301차: 사본의 사본으로 글을 읽고, 읽지 못하면 담지 않는다
            Promise.resolve(copy).then((c) => c.clone().text()).then((html) => thisVersion(html) && caches.open(CACHE).then((c) => c.put(new Request(url.origin + url.pathname), copy))).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match(new Request(url.origin + url.pathname)).then((hit) => hit || caches.match(new URL('./', self.registration.scope).href)).then((hit) => hit || Response.error())),
    );
    return;
  }
  // 미리 담을 목록(아이콘·앱 정보 등)과 내용 지문 이름의 빌드 결과(assets/)만: 담아 둔 것 먼저, 없으면 받아서 담는다.
  // 그 밖(?open=으로 받는 STEP 파일 등)은 손대지 않는다 — 네트워크 그대로, 담지 않는다
  const rel = url.pathname.slice(new URL(SCOPE).pathname.length);
  if (!PRECACHE_PATHS.has(url.pathname) && !rel.startsWith('assets/')) return;
  event.respondWith(
    caches.match(req, { ignoreSearch: url.pathname.endsWith('.webmanifest') }).then(
      (hit) =>
        hit ||
        fetch(req).then((res) => {
          if (res.ok && res.type === 'basic') {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
          }
          return res;
        }),
    ),
  );
});
`;
}
