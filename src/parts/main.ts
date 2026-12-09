/**
 * 규격 부품 CAD 생성기 쪽(standard-parts/index.html)의 입구: 부품·크기·길이를 골라 STEP(3D)·DXF(2D)를 이 브라우저에서 만든다(뷰어 코어·해석 워커를 받지 않는다).
 * 방문 통계는 앱(step)으로 세고 쪽 주소·제목은 공용 설정의 도구 쪽(OPENCAD_ANALYTICS.apps.step.pages — 「OpenCAD | 규격 부품 CAD」)을 따른다.
 * 광고 자리는 고르기 칸 아래 안내 줄 뒤 한 곳(opencad-site-kit/ads — STEP STL 변환 쪽과 같은 자리), 테마(쪽 HTML 머리 스크립트)·화면 언어는 앱과 같은 저장 값·사전.
 */
import { initAnalytics } from 'opencad-site-kit/analytics';
import { adSlot } from 'opencad-site-kit/ads';
import { OPENCAD_ANALYTICS } from 'opencad-site-kit/presets/opencad';
import { resolvePages } from 'opencad-site-kit/seo/pages';
import metadata from '../../site/metadata.json';
import { pages } from '../../site/pages.mjs';
import { installLocalization } from '../app/i18n';
import { mountStandardParts } from './page';
// 색 낱말·머리 줄·카드·단추·안내 꼴은 STEP STL 변환 쪽과 같다
import '../convert/convert.css';
import './parts.css';

const PATH = 'standard-parts/';
const root = document.getElementById('app');
if (root) {
  // 테마는 쪽 HTML 머리의 작은 스크립트가 첫 그림 전에 정한다(앱과 같은 저장 값 opencad-step.theme, 없으면 시스템 설정)
  initAnalytics(OPENCAD_ANALYTICS, 'step');
  mountStandardParts(root);
  root.querySelector('#sp-ad')?.append(adSlot());
  // 언어를 바꾸면 머리 정보는 이 도구 쪽의 것(site/pages.mjs). 사전을 받지 못하면 상태 칸에 알린다
  const page = resolvePages(metadata, null, pages).find((p) => p.path === PATH);
  const status = root.querySelector('#sp-status');
  void installLocalization(
    root,
    () => {
      if (status) status.textContent = '고른 언어를 받지 못했습니다.';
    },
    { page },
  );
}
