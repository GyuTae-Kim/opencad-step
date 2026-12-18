/* OpenCAD STEP 뷰어 서비스 워커 — 빌드가 만든다(tools/sw-plugin.mjs). 판 20d92111b36a */
'use strict';
const CACHE = 'opencad-step-20d92111b36a';
const PRECACHE = ["apple-touch-icon.png","assets/analytics-ZVgFxTPD.js","assets/camera-DOurmpbd.js","assets/check.worker-BT77Hu6C.js","assets/client-BHMEMMSk.js","assets/convert-usQHBcaV.css","assets/convert-v9Z-oyU2.js","assets/de-BshKgpQn.js","assets/en-DQpsSIKj.js","assets/explodebar-2hwVB2ls.js","assets/export-S-MTWqQx.js","assets/facesurf-DIHsaIrZ.js","assets/filename-RJK3j4XZ.js","assets/index-BcRcx3Cj.js","assets/index-D3NM0a-x.css","assets/ja-GJsLu2Ck.js","assets/make-BBkbUmjC.js","assets/mergegl-CEAkwP_v.js","assets/parse.worker-CDNO1CXs.js","assets/pickpreview-DrVSIY6X.js","assets/recent-BRH01VwQ.js","assets/sample-6Cu7TzI6.js","assets/selink-aOg6pGV9.js","assets/share-html-lB6zye-p.js","assets/standard-parts-BD1KZojF.css","assets/standard-parts-BRgcUYph.js","assets/step-stl-converter-BTXi0B-j.js","assets/stepText-CqoNRdSq.js","assets/tangent-2B2hGEpE.js","assets/viewerkit-BrIPRIck.js","assets/warnparts-BYLyTblT.js","assets/wechat-wYAD_Im2.js","assets/zh-CN-Csj2MGPx.js","de/","de/manifest.webmanifest","en/","en/manifest.webmanifest","favicon.svg","guide-sample-assembly-720.webp","icon-192.png","icon-512.png","icon-maskable-512.png","./","ja/","ja/manifest.webmanifest","manifest.webmanifest","standard-parts/de/","standard-parts/en/","standard-parts/","standard-parts/ja/","standard-parts/zh-CN/","step-stl-converter/de/","step-stl-converter/en/","step-stl-converter/","step-stl-converter/ja/","step-stl-converter/zh-CN/","zh-CN/","zh-CN/manifest.webmanifest"];
const SCOPE = self.registration.scope;
/** 담아 둔 것 먼저 쓸 경로(미리 담을 목록) */
const PRECACHE_PATHS = new Set(PRECACHE.map((u) => new URL(u, SCOPE).pathname));
/** 페이지 글이 부르는 빌드 결과(assets/…js·css — 언어 페이지는 <base href="../">라 같은 앱 뿌리 assets/) */
const ASSET_REF = /assets\/[\w./-]+?\.(?:js|css)(?!\w)/g;
/** 301차: 받은 페이지가 이 판의 것인지 — 부르는 빌드 결과가 모두 이 판 목록에 있으면(부르는 것이 없으면) 참 */
function thisVersion(html) {
  return (html.match(ASSET_REF) || []).every((a) => PRECACHE_PATHS.has(new URL(a, SCOPE).pathname));
}
const RECENT_DB = 'opencad-step';
const RECENT_MAX_SIZE = 60 * 1024 * 1024;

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

/** 최근 문서 저장소(판 2: 목록 recent keyPath id, 바이트 recent-data)에 파일 넣기 — 앱 recent.ts와 같은 꼴 */
function putRecent(file) {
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
      t.objectStore('recent').put({ id, name: file.name, size: file.size, time: Date.now() });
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
    const file = form.getAll('file').find((f) => f && typeof f === 'object' && 'size' in f);
    if (!file) page.searchParams.set('share-error', 'no-file');
    else if (file.size > RECENT_MAX_SIZE) page.searchParams.set('share-error', 'too-big');
    else page.searchParams.set('recent', await putRecent(file));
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
