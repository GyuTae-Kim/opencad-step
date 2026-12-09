// 앱 안 도구 쪽 목록(opencad-site-kit 「도구 쪽」 — README "도구 쪽"). 빌드의 tools/site.mjs와 도구 쪽 화면(src/convert·src/parts)이 같이 쓰도록 node 모듈을 가져오지 않는다.
// 쪽의 사이트 정보는 준 열쇠만 앱의 site/metadata.json을 바꾼다(공유 그림·작성자·사이트 이름은 앱 것). 다른 언어 쪽은 앱 사전(site/locales)으로 옮긴다
import stl from './pages/step-stl-converter.json' with { type: 'json' };
import parts from './pages/standard-parts.json' with { type: 'json' };

export const pages = [
  { path: 'step-stl-converter/', name: 'STEP STL 변환', metadata: stl },
  { path: 'standard-parts/', name: '규격 부품 CAD', metadata: parts },
];
