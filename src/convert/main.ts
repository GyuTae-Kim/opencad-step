/**
 * STEP STL 변환 쪽(step-stl-converter/index.html)의 입구: 3D 보기 없이 해석 워커로 STEP을 읽어 STL·OBJ로 바꾼다
 * (뷰어 코어·화면 그리기를 받지 않는다 — 해석 워커 손님과 STL·OBJ 쓰기는 첫 파일을 넣을 때 받는다, page.ts lazyWork).
 * 방문 통계는 앱(step)으로 세고 쪽 주소·제목은 공용 설정의 도구 쪽(OPENCAD_ANALYTICS.apps.step.pages)을 따른다.
 * 광고 자리는 파일을 넣기 전까지(opencad-site-kit/ads — DWG 변환 쪽과 같은 자리), 테마·화면 언어는 앱과 같은 저장 값·사전.
 */
import { initAnalytics } from 'opencad-site-kit/analytics';
import { adSlot } from 'opencad-site-kit/ads';
import { OPENCAD_ANALYTICS } from 'opencad-site-kit/presets/opencad';
import { resolvePages } from 'opencad-site-kit/seo/pages';
import metadata from '../../site/metadata.json';
import { pages } from '../../site/pages.mjs';
import { installLocalization } from '../app/i18n';
import { readStoredTheme, resolveTheme, safeLocalStorage } from '../app/theme';
import { lazyWork, mountStlConverter } from './page';
import './convert.css';

const PATH = 'step-stl-converter/';
const root = document.getElementById('app');
if (root) {
  // 테마: 앱과 같은 저장 값(opencad-step.theme), 없으면 시스템 설정. 첫 그림 전 값은 쪽 HTML의 작은 스크립트가 같은 규칙으로 정한다
  const dark = typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches;
  const theme = resolveTheme(readStoredTheme(safeLocalStorage()), dark);
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#232830' : '#ffffff');
  initAnalytics(OPENCAD_ANALYTICS, 'step');
  mountStlConverter(root, lazyWork(async () => new (await import('./make')).MeshMaker()));
  // 광고 자리: 끌어 놓기 칸 아래 안내 줄 뒤. 파일을 넣으면(beginOpen) 새로 요청하지 않고 접는다
  root.querySelector('#cv-ad')?.append(adSlot());
  // 언어를 바꾸면 머리 정보는 이 도구 쪽의 것(site/pages.mjs — 빌드의 tools/site.mjs와 같은 목록). 사전을 받지 못하면 상태 칸에 알린다
  const page = resolvePages(metadata, null, pages).find((p) => p.path === PATH);
  const status = root.querySelector('#cv-status');
  void installLocalization(
    root,
    () => {
      if (status) status.textContent = '고른 언어를 받지 못했습니다.';
    },
    { page },
  );
}
