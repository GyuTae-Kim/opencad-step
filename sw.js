/* OpenCAD STEP 뷰어 서비스 워커 — 빌드가 만든다(tools/sw-plugin.mjs). 판 7d5244677541 */
'use strict';
const CACHE = 'opencad-step-7d5244677541';
const PRECACHE = ["apple-touch-icon.png","assets/analytics-DacNaSo9.js","assets/askwork-ELbHLJSe.js","assets/balloon-AnfQJ-Y1.js","assets/bendpaper-DbEQ3i7-.js","assets/bendwas-Cq3ZcbNt.js","assets/boltlenpaper-CNx3yBT4.js","assets/boltlenview-DIALZSG3.js","assets/boltswap-BnJ82bmH.js","assets/camera-BO_EMelM.js","assets/check.worker-oOTS5p15.js","assets/client-BenPNHwo.js","assets/coat.worker-a6GABCz-.js","assets/coatpaper-D7ZErRZl.js","assets/coatview-Doi08Kgb.js","assets/compare.worker-Dv9kHjC2.js","assets/comparedraw-BT3ZSNxM.js","assets/comparepaper-DOE7OpHk.js","assets/compareview-C8-B4Rzh.js","assets/convert-CD-8fEeN.js","assets/convert-CaJRV62Z.css","assets/de-DHttBZMd.js","assets/drain.worker-DE5H-ELz.js","assets/drainpaper-BXYcnX9w.js","assets/drainview-7zKJb35a.js","assets/drawset-B4_SXSFZ.js","assets/drillask-CYmeY0VU.js","assets/drillview-Ne4eCOhn.js","assets/edgecurve-BvC6c-yf.js","assets/edges-BRNZF_6N.js","assets/en-PuQusKsE.js","assets/explode-Bmyk6jb-.js","assets/explodebar-D2i6czab.js","assets/export-CpsOQtMa.js","assets/facekind-BAi9nAsk.js","assets/faces-BkPUhgG0.js","assets/facesurf-Dskr_YZ2.js","assets/fastpaper-DdFQIzzg.js","assets/filename-RJK3j4XZ.js","assets/fits-BGqlmpLO.js","assets/fitspaper-CssDKkNa.js","assets/flatjob-BH-BufrM.js","assets/flatpaper-BzqEqYig.js","assets/flatview-ByiSK9eg.js","assets/fold.worker-Bg2aOvJz.js","assets/foldview-CrdX-OIV.js","assets/gearpane-DiQi-gBA.js","assets/gearpaper-CoWZJuI1.js","assets/gearread-D0wDkAR_.js","assets/hitcsv-C0V9oZej.js","assets/hitmesh-DCtVX9LB.js","assets/hose.worker-CQukiNkN.js","assets/hoseask-Cfyh_lhR.js","assets/hosepaper-DQo3cEoB.js","assets/hoseview-D2o1_bS_.js","assets/index-GpDYSWtG.js","assets/index-es45Drme.css","assets/inspect-DQROdEnc.js","assets/inspectpaper-E5PXLXSR.js","assets/inspectstore-C18kynQq.js","assets/inspectview-CA0sTWe5.js","assets/itgrade-xwNONbBq.js","assets/ja-BW8fYrxZ.js","assets/liftask-CCVk1qbJ.js","assets/liftpaper-CDBeVvwL.js","assets/liftview-DBPYnmln.js","assets/linkask-D13wV8Ed.js","assets/linkpaper-Cg236zhx.js","assets/linkview-TG0tKPsr.js","assets/made.worker-CWHnl1Zw.js","assets/madepaper-Dftt7PMI.js","assets/madeview-DywpMvIx.js","assets/make-CclaU8oD.js","assets/math-mvSMzNtK.js","assets/mergegl-CoFv9aiL.js","assets/mill.worker-H_yhDFxo.js","assets/millpaper-ztTiQeYE.js","assets/millwas-OM11tVIp.js","assets/mold.worker-DNV0K1la.js","assets/moldpaper-mshWnS3o.js","assets/moldshape-C5VroLnV.js","assets/moldview-83NkrKXb.js","assets/move.worker-BqOEHri9.js","assets/moveask-B3QinVu0.js","assets/moveview-BSr6heMJ.js","assets/nameink-CIW7H0-L.js","assets/nest.worker-BFmJmS6d.js","assets/nestask-BaTvJdft.js","assets/nestview-DJMluuUs.js","assets/oringask-KE7DDx0r.js","assets/oringpane-BL7po5pf.js","assets/oringpaper-C6SmHe1s.js","assets/pack.worker-Co-870bQ.js","assets/packpaper-BcIa3t5g.js","assets/packview-CZtheMQF.js","assets/paper-DJOJb7Be.js","assets/parse.worker-CRA3J3v-.js","assets/pdf-RapgNbF7.js","assets/pdfdlg-WqCYI01r.js","assets/pdftext-U3ETGPhc.js","assets/pickpreview-DrVSIY6X.js","assets/picsvg-nByH2noB.js","assets/pinch.worker-k1FLAijz.js","assets/pinchask-CpErunZV.js","assets/pinchpaper-CDfkPHpA.js","assets/pinchview-LGEYGwBi.js","assets/print.worker-Df1KxvUS.js","assets/printpaper-B6qy_4Ep.js","assets/project.worker-TO1NbmNv.js","assets/projectpdf-DCcIXx2_.js","assets/pull.worker-DEFqFhYs.js","assets/pullpaper-D__Z5dSf.js","assets/pullview-GqWdLKiP.js","assets/quote-ClLKu5tn.js","assets/quoteview-CVkCk9Uu.js","assets/recent-Dp1pQMFP.js","assets/revise-DxmM7sY6.js","assets/revisefield-Ci8TxMUf.js","assets/sample-BQiUNcv4.js","assets/scrubview-2l0cqiGU.js","assets/selink-BB1FswtB.js","assets/setjob-Dl6feZp4.js","assets/setpaper-Ci3UPs0a.js","assets/share-html-lB6zye-p.js","assets/shot-BTn-1rH0.js","assets/stackkeep-BDJPRhEr.js","assets/stackpaper--qGxeAl1.js","assets/stacksay-b-iW4cf3.js","assets/stackview-33mb4BKz.js","assets/standard-parts-BAlwm5jY.js","assets/standard-parts-BD1KZojF.css","assets/step-stl-converter-DHFsBWvD.js","assets/stepText-CqoNRdSq.js","assets/stepedit-Cy2aGnLY.js","assets/stepsave-BkwH6LN3.js","assets/stepview-C2p9zg-F.js","assets/stepwords-DDSe5bZa.js","assets/stock-BAnb2Qpn.js","assets/tangent-mowsjBAV.js","assets/torch.worker-BUXbiuT8.js","assets/torchpaper-DscliL7K.js","assets/torchview-BrdQvuWh.js","assets/viewerkit-LEClJRhT.js","assets/warnparts-jyJHX9S4.js","assets/wechat-wYAD_Im2.js","assets/weldpaper-BlrY_Mua.js","assets/weldwas-DUmn6Krf.js","assets/wrench.worker-YE_e2qct.js","assets/wrenchask-jvfCoG4F.js","assets/wrenchkinds-BmvZQChn.js","assets/wrenchview-Cr5UBiGW.js","assets/xlsx-BU3daV-H.js","assets/zh-CN-hvdYapJN.js","assets/zip-f_FP3ObV.js","de/","de/manifest.webmanifest","en/","en/manifest.webmanifest","favicon.svg","guide-sample-assembly-720.webp","icon-192.png","icon-512.png","icon-maskable-512.png","./","ja/","ja/manifest.webmanifest","manifest.webmanifest","standard-parts/de/","standard-parts/en/","standard-parts/","standard-parts/ja/","standard-parts/zh-CN/","step-stl-converter/de/","step-stl-converter/en/","step-stl-converter/","step-stl-converter/ja/","step-stl-converter/zh-CN/","zh-CN/","zh-CN/manifest.webmanifest"];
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
/** 530차: 이름으로 열 만한 파일(앱 files.ts isOpenableName — STEP·압축 STEP 확장자, 판정 이름은 archive.ts kindName처럼 보이지 않는 글자·끝 빈칸을 뺌) */
const OPENABLE = /\.(?:stp|step|p21|stpz|gz|zip)$/i;
const INVISIBLE = /[\u00ad\u061c\u180e\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff]/g;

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
