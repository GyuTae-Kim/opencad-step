// 규격 부품 CAD 생성기 쪽(standard-parts/index.html)의 정적 HTML: 빌드(vite.config.ts partsPage)와 시험이 같이 쓴다. node 모듈을 가져오지 않는다.
// 자료는 site/parts/*.json(파일마다 출처·대조 결과 — tests/parts/data.test.ts가 꼴을 지킨다). 쪽 HTML의 자리 셋을 정적 HTML로 바꾼다 —
// 검색에 잡히게(「M10 볼트 치수」·「6205 베어링 치수」) 스크립트 없이 보이고, 다른 언어 쪽은 공용 빌드 번역기(localizeHtml)가 글·aria-label을 사전으로,
// 링크를 그 언어 주소로 옮긴다(치수 칸은 수라 그대로).
//  - <!-- standard-parts:count -->: 실린 크기 수(부품 여섯 갈래의 표 줄 합)
//  - <!-- standard-parts:pick -->: 고르기 칸의 크기·길이 select 첫 항목(기본 고르기 ISO 4762 M10×30 — 스크립트가 붙으면 다시 채운다)
//  - <!-- standard-parts:tables -->: 부품 목록(쪽 안 링크)과 부품마다 치수 표(줄 id — #iso4762-m10·#bearing-6205·#key-8x7), 표준 길이, 출처
// 쪽 안 링크는 ./#id 꼴: 공용 번역기는 #만 쓴 링크를 앱 뿌리 언어 주소로 풀므로 그 쪽 주소에서 풀리는 상대 꼴로 둔다(언어 쪽은 그 쪽 언어 주소 + #id).

const PLACE = /<!-- standard-parts:(count|pick|tables) -->/g;

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** 수 글(소수 둘째 자리까지 — src/parts/catalog.ts num과 같다) */
const num = (x) => String(Math.round(x * 100) / 100);
const range = (a, b) => `${num(a)}~${num(b)}`;

/** 표 줄 id(src/parts/catalog.ts rowId와 같은 꼴) */
export const rowId = (kind, size) => `${kind}-${String(size).toLowerCase()}`;

/**
 * 부품 갈래마다: 절 id(= 고르기 값), 제목·소개·열 이름(한국어 원문 — 사전 열쇠), 줄 칸, 출처 글.
 * 열 이름의 기호(dk·s·P 등)는 규격 표의 기호 그대로 둔다
 */
export function partSections(data) {
  const { iso4762, iso4017, iso4032, iso7089, bearings, keys } = data;
  return [
    {
      id: 'iso4762',
      title: '육각 구멍붙이 볼트 ISO 4762(KS B 1003)',
      lead: '원통 머리에 육각 구멍이 있는 볼트로, 육각 렌치로 조입니다. 길이 l은 머리 아랫면에서 나사 끝까지입니다.',
      head: ['호칭', '피치 P', '머리 지름 dk', '머리 높이 k', '육각 구멍 맞변 s', '구멍 깊이 t', '나사 길이 b(참고)', '길이 l'],
      rows: iso4762.rows.map((r) => [r.size, num(r.P), num(r.dk), num(r.k), num(r.s), num(r.t), num(r.b), range(r.lMin, r.lMax)]),
      lengths: iso4762.lengths,
      source: '출처: ISO 4762:2004 표 1. 공개 미리보기와 유통사 기술 자료 네 곳에서 값을 대조했습니다.',
      data: iso4762,
    },
    {
      id: 'iso4017',
      title: '육각 볼트 ISO 4017(전나사)',
      lead: '육각 머리 볼트로, 머리 밑까지 나사를 깎은 전나사입니다. 맞변 s는 스패너 크기입니다.',
      head: ['호칭', '피치 P', '맞변 s', '머리 높이 k', '맞모서리 e(최소)', '길이 l'],
      rows: iso4017.rows.map((r) => [r.size, num(r.P), num(r.s), num(r.k), num(r.e), range(r.lMin, r.lMax)]),
      lengths: iso4017.lengths,
      source: '출처: ISO 4017:2022 표 1과 2011판. 길이 l은 제품 등급 A 범위이고, 유통사 기술 자료 세 곳에서 값을 대조했습니다.',
      data: iso4017,
    },
    {
      id: 'iso4032',
      title: '육각 너트 ISO 4032(1형)',
      lead: '보통 높이의 육각 너트입니다. 맞변 s는 같은 호칭의 ISO 4017 육각 볼트와 같습니다.',
      head: ['호칭', '피치 P', '맞변 s', '높이 m(최대)', '맞모서리 e(최소)'],
      rows: iso4032.rows.map((r) => [r.size, num(r.P), num(r.s), num(r.m), num(r.e)]),
      source: '출처: ISO 4032:2023 표 1과 1999판. 유통사 기술 자료 네 곳에서 값을 대조했습니다.',
      data: iso4032,
    },
    {
      id: 'iso7089',
      title: '평와셔 ISO 7089',
      lead: '보통 계열의 평와셔입니다. 호칭은 함께 쓰는 나사의 지름입니다.',
      head: ['호칭(나사 지름)', '안지름 d1', '바깥지름 d2', '두께 h'],
      rows: iso7089.rows.map((r) => [r.size, num(r.d1), num(r.d2), num(r.h)]),
      source: '출처: ISO 7089:2000. 유통사 기술 자료 다섯 곳에서 값을 대조했습니다.',
      data: iso7089,
    },
    {
      id: 'bearing',
      title: '깊은 홈 볼 베어링 6000, 6200, 6300 계열',
      lead: '단열 깊은 홈 볼 베어링의 경계 치수(ISO 15)입니다. 호칭 번호 끝 두 자리가 04 이상이면 그 수의 5배가 안지름 d입니다(6205는 25 mm).',
      head: ['호칭 번호', '안지름 d', '바깥지름 D', '폭 B', '모따기 r(최소)'],
      groups: ['60', '62', '63'].map((series) => ({
        id: `bearing-${series}`,
        title: `${series}00 계열`,
        rows: bearings.rows.filter((r) => r.series === series).map((r) => [r.size, num(r.d), num(r.D), num(r.B), num(r.r)]),
      })),
      source: '출처: SKF, NSK, JTEKT(Koyo) 제품 자료. 세 곳의 값이 모두 같았습니다.',
      data: bearings,
    },
    {
      id: 'key',
      title: '평행 키 A형(KS B 1311, DIN 6885-1, ISO/R 773)',
      lead: '양끝이 둥근 묻힘 평행 키입니다. 축 지름에 맞는 키를 고르고 축에는 깊이 t1, 보스(허브)에는 깊이 t2로 키 홈을 냅니다.',
      head: ['키 b×h', '축 지름(초과~이하)', '축 키 홈 깊이 t1', '보스 키 홈 깊이 t2', '길이 l'],
      rows: keys.rows.map((r) => [r.size.replace('x', '×'), range(r.over, r.upTo), num(r.t1), num(r.t2), range(r.lMin, r.lMax)]),
      lengths: keys.lengths,
      source: '출처: ISO/R 773과 DIN 6885-1 표. 제조사와 유통사 자료 다섯 곳에서 값을 대조했고, KS B 1311은 공개 발췌표로 b 2~10 mm 범위를 대조했습니다.',
      data: keys,
    },
  ];
}

/** 크기 수(표 줄 합) */
export function sizeCount(data) {
  return partSections(data).reduce((n, s) => n + (s.groups ? s.groups.reduce((m, g) => m + g.rows.length, 0) : s.rows.length), 0);
}

function table(kind, labelledBy, head, rows) {
  return [
    `<div class="sp-scroll"><table class="sp-table" aria-labelledby="${labelledBy}">`,
    `<thead><tr>${head.map((h) => `<th scope="col">${esc(h)}</th>`).join('')}</tr></thead>`,
    `<tbody>\n${rows.map(([size, ...cells]) => `<tr id="${esc(rowId(kind, size.replace('×', 'x')))}"><th scope="row">${esc(size)}</th>${cells.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('\n')}\n</tbody>`,
    '</table></div>',
  ].join('\n');
}

function section(s) {
  const title = `${s.id}-title`;
  const body = s.groups
    ? s.groups.map((g) => [`<h3 id="${g.id}-title">${esc(g.title)}</h3>`, table(s.id, `${g.id}-title`, s.head, g.rows)].join('\n'))
    : [table(s.id, title, s.head, s.rows)];
  return [
    `<section class="sp-part" id="${s.id}" aria-labelledby="${title}">`,
    `<h2 id="${title}">${esc(s.title)}</h2>`,
    `<p>${esc(s.lead)}</p>`,
    ...body,
    // 표준 길이: 글 마디(사전 열쇠)와 수 마디를 나눈다
    ...(s.lengths ? [`<p class="sp-lengths"><span>표준 길이 l(mm):</span> ${s.lengths.map(num).join(', ')}</p>`] : []),
    `<p class="sp-source">${esc(s.source)}</p>`,
    '</section>',
  ].join('\n');
}

function tables(data) {
  const list = partSections(data);
  return [
    '<nav class="sp-nav" aria-labelledby="sp-nav-title">',
    '<h2 id="sp-nav-title">치수 표</h2>',
    `<ul>${list.map((s) => `<li><a href="./#${s.id}">${esc(s.title)}</a></li>`).join('')}</ul>`,
    '</nav>',
    ...list.map(section),
  ].join('\n');
}

/** 기본 고르기(ISO 4762 M10×30)의 크기·길이 select 항목 — src/parts/catalog.ts defaultChoice('iso4762')와 같다 */
function pick(data) {
  const row = data.iso4762.rows.find((r) => r.size === 'M10');
  const lengths = data.iso4762.lengths.filter((l) => l >= row.lMin && l <= row.lMax);
  const opt = (v, label, on) => `<option value="${esc(v)}"${on ? ' selected' : ''}>${esc(label)}</option>`;
  return [
    '<div class="sp-field"><label for="sp-size">호칭 크기</label>',
    `<select id="sp-size" disabled>${data.iso4762.rows.map((r) => opt(r.size, r.size, r.size === 'M10')).join('')}</select></div>`,
    '<div class="sp-field" id="sp-length-field"><label for="sp-length">길이 l(mm)</label>',
    `<select id="sp-length" disabled>${lengths.map((l) => opt(String(l), num(l), l === 30)).join('')}</select></div>`,
  ].join('\n');
}

/** 쪽 HTML의 자리를 자료로 채운다(자리가 없는 HTML은 그대로) */
export function renderPartsPage(html, data) {
  return html.replace(PLACE, (_, place) => (place === 'count' ? String(sizeCount(data)) : place === 'pick' ? pick(data) : tables(data)));
}

/** Vite 플러그인: 개발 서버·빌드 모두 쪽 HTML을 번역기·검색 정보보다 먼저 채운다(order pre — 언어 쪽은 채운 쪽을 옮긴다) */
export function partsPage(data) {
  return {
    name: 'opencad-standard-parts',
    transformIndexHtml: { order: 'pre', handler: (html) => renderPartsPage(html, data) },
  };
}
