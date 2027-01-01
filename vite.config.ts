import { siteLocalization } from 'opencad-site-kit/i18n/localization-plugin';
import { siteInputs, siteMetadata } from 'opencad-site-kit/seo/site-plugin';
import { serviceWorker } from 'opencad-site-kit/pwa/sw-plugin';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import { localWorkers } from './tests/local-workers';
import { WeightedSequencer } from './tests/weighted-sequencer';
import { offline, site } from './tools/site.mjs';
import { partsPage } from './tools/parts-page.mjs';
import { partsData } from './site/parts.mjs';

/**
 * 앱(index.html → src/app/main.ts, 해석 워커 src/worker/parse.worker.ts)과 앱 안 도구 쪽(step-stl-converter/index.html → src/convert/main.ts,
 * standard-parts/index.html → src/parts/main.ts) 빌드와 vitest 설정.
 * GitHub Pages 프로젝트 사이트(https://gyutae-kim.github.io/opencad-step/)에서 돌도록 상대 경로로 낸다.
 * 언어 페이지·검색 정보·언어별 앱 정보와 빌드 끝의 오프라인 서비스 워커(dist/sw.js)는 공용 도구(opencad-site-kit)가 tools/site.mjs 설정으로 만든다.
 * 규격 부품 CAD 쪽의 치수 표(standard-parts/index.html의 자리 — site/parts/*.json)는 번역기·검색 정보보다 먼저 채운다(tools/parts-page.mjs).
 */
/** 시작 페이지 안내(site/start-guide.html)를 index.html의 <!-- start-guide --> 자리에 넣는다 — 번역(post)보다 먼저라 언어 쪽도 사전으로 옮긴다 */
const startGuide = (): Plugin => {
  let root = '.';
  return {
    name: 'opencad-step-start-guide',
    configResolved: (config) => {
      root = config.root;
    },
    transformIndexHtml: {
      order: 'pre',
      handler: (html) => html.replace('<!-- start-guide -->', () => readFileSync(join(root, 'site/start-guide.html'), 'utf8').trim()),
    },
  };
};

export default defineConfig({
  base: './',
  plugins: [startGuide(), partsPage(partsData), siteLocalization(site), siteMetadata(site), serviceWorker(offline)],
  build: {
    target: 'es2022',
    sourcemap: true,
    // 입구: 앱 뿌리(index)와 도구 쪽(tools/site.mjs의 pages — STEP STL 변환 step-stl-converter/index.html, 규격 부품 CAD standard-parts/index.html).
    // 검색 정보·언어 쪽은 공용 사이트 도구가 쪽마다 만든다
    rollupOptions: { input: siteInputs(site) },
  },
  worker: {
    format: 'es',
  },
  server: {
    port: 4402,
  },
  test: {
    include: ['tests/**/*.test.ts'],
    testTimeout: 120_000,
    // 624차: 준비 단계(beforeAll)도 시험과 같은 한도로. 기본 10초는 느린 CI에서 워커 조각을 처음 불러오는 것만으로 넘었다
    hookTimeout: 120_000,
    // 562차: CI가 아니면 일꾼 하나만(tests/local-workers.ts)
    ...localWorkers,
    // CI 8차: --shard 조각을 파일 무게(tests/shard-weights.json)로 고르게 나눈다(tests/weighted-sequencer.ts)
    sequence: { sequencer: WeightedSequencer },
    // 281차(공용 규칙 19번): jsdom 시험 파일이 건 setTimeout·setInterval을 파일 끝에 비우고 그 뒤 울림은 부르지 않는다(tests/file-end-timers.ts) —
    // 앱을 세우고 파일 끝 시계 정리가 없는 시험(280차 셈 18)이 조각을 옮기거나 main 배포에서 환경이 닫힌 뒤 시계가 울리지 않게
    // 564차: 아무 일 없이 오래 기다리는 시험을 알리고 막는다(tests/idle-wait.ts)
    setupFiles: ['./tests/compile-cache.ts', './tests/file-end-timers.ts', './tests/idle-wait.ts', './tests/fast-dom.ts'],
  },
});
