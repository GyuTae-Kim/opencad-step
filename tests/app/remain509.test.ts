// @vitest-environment jsdom
/**
 * 509차(497차 「남음」 서른째~서른두째 — README 남은 일 344 · 345 · 346차 줄을 근거로 풀기).
 * 344차 줄 거리 넷(근거 CLDR 「Language Plural Rules」 — en · de cardinal one(i = 1 and v = 0) · other, ko · ja · zh other 하나):
 * ⓐ 정보 탭 「(경고 N)」: 탭 글은 통째 열쇠 「정보 (경고 {0})」(en 「Info (warnings: {0})」 · de 「Info (Warnungen: {0})」)라 수가 셈으로 읽힘 → 풀림 — 같음(가드).
 * ⓑ 레이어 탭 「레이어 N」: 이름 자리(아래 띠의 고른 레이어 「레이어 {이름}」)와 같은 열쇠 「레이어 {0}」(en · de 「Layer {0}」)라 영어 · 독일어 화면이
 *    「Layer 3」(단수 꼴 + 3 — CLDR other인데 단수)으로 레이어 이름처럼 읽혔다 → 고침: 탭 글을 본문 머리와 같은 셈 열쇠 「레이어 {0}개」로
 *    (「3 layers」 · 「1 layer」 · 「3 Layer」 · 「レイヤー 3個」 — 이미 있는 열쇠, 새 원문 0). 이름 자리는 그대로 이름 열쇠.
 * ⓒ 독일어 화면 수 꼴 「1,234」 → 풀림(232 · 353차 — fmtCount가 화면 언어 꼴 「1.008」, 가드) · ⓓ `Intl.PluralRules` 열쇠 나누기 → 풀림 — 같음
 *    (지금 세 갈래 — 1은 통째 열쇠 · 그 밖은 수 끝 꼴 — 가 CLDR 갈래와 같은 결과, plural344가 사전을 지킴; 여기서는 런타임 CLDR 갈래를 가드).
 * 345차 줄(파일 차례 목록을 이름 차례로)과 346차 줄(취소 뒤 앞 문서 적분 다시 돌리기 · 그림 저장 · 내보내기 취소 단추)은 결정(README) —
 * 지금 동작은 sort345 · cancel346이 지킨다(시험 0).
 * 화면은 jsdom 앱 패널(Panel — numfmt353 꼴), 다른 언어 글은 번역층과 같은 translate(site/i18n.mjs — 탭 글은 단추 안 글 마디 하나라 통째로 옮김).
 */
import { afterEach, describe, expect, it } from 'vitest';
import { createDoc, createVisibility, type DocLayer, type DocPmi, type StepDoc } from '../../src/app/doc';
import { DEFAULT_DISPLAY, Fmt, setScreenLanguage } from '../../src/app/display';
import { Panel, type PanelHost } from '../../src/app/panel';
import type { ParseResult } from '../../src/app/protocol';
import * as INFO from '../../src/app/infoview';
import * as PMI from '../../src/app/pmiview';
import * as PROPS from '../../src/app/propsview';
import * as PV from '../../src/app/panelview';
import * as TV from '../../src/app/treeview';
import { translate } from '../../site/i18n.mjs';

/** 레이어 n개 · 경고 w개 든 작은 문서(numfmt353 bigDoc 꼴) */
function doc(layers: number, warnings: number): StepDoc {
  const d = createDoc('t509.stp', 100, {
    scene: {
      units: 'mm',
      meshes: [],
      lines: [],
      warnings: Array.from({ length: warnings }, (_, i) => `지원하지 않는 개체 X_${i} 1개`),
      meta: { products: [{ name: 'asm', productId: 'asm', meshIds: [], children: [] }], productCounts: [], entityCount: 1 },
    },
    ms: 1,
  } as unknown as ParseResult);
  const w = d as unknown as { layers: DocLayer[]; pmi: DocPmi; vis: StepDoc['vis'] };
  w.layers = Array.from({ length: layers }, (_, i) => ({ name: `L${i}`, description: '', visible: true, itemIds: [] }));
  w.vis = createVisibility(w.layers, w.pmi);
  return d;
}

function host(fmt: Fmt): PanelHost {
  return new Proxy({ measuring: false, measureKind: 'points', touch: false, multiPick: false, fmt, isVisible: () => true, groups: () => [] } as Record<string, unknown>, {
    get: (t, k) => (k in t ? t[k as string] : () => undefined),
  }) as unknown as PanelHost;
}

afterEach(() => {
  document.body.innerHTML = '';
  setScreenLanguage('');
});

/** 화면 언어 lang에서 레이어 탭 · 정보 탭 글(한국어는 원문, 그 밖은 번역층이 옮긴 글) */
function tabs(lang: string, layers: number, warnings: number): { layers: string; info: string } {
  setScreenLanguage(lang);
  const panel = new Panel(host(new Fmt('mm', DEFAULT_DISPLAY, lang === 'ko' ? 'ko-KR' : lang)));
  panel.kit = { ...TV, ...PV, ...PMI, ...INFO } as unknown as Panel['kit'];
  panel.phys = PROPS;
  document.body.append(panel.el);
  panel.show(doc(layers, warnings));
  // 레이어 0개면 레이어 탭이 없다(빈 글)
  const text = (id: string): string => panel.el.querySelector(`#${id}`)?.textContent ?? '';
  const ko = { layers: text('tab-layers'), info: text('tab-info') };
  return lang === 'ko' ? ko : { layers: translate(ko.layers, lang), info: translate(ko.info, lang) };
}

/** ⓑ 레이어 탭 글(509차 고침 — 고치기 전 ko 「레이어 3」 · en · de 「Layer 3」 · ja 「レイヤー 3」, zh 「图层 3」은 두 열쇠 값이 같아 전과 같음) */
const LAYER_TAB: [lang: string, n: number, want: string][] = [
  ['ko', 3, '레이어 3개'],
  ['ko', 1, '레이어 1개'],
  ['en', 3, '3 layers'],
  ['en', 1, '1 layer'],
  ['de', 3, '3 Layer'],
  ['de', 1, '1 Layer'],
  ['ja', 3, 'レイヤー 3個'],
  ['zh-CN', 3, '图层 3'],
  ['en', 1008, '1,008 layers'],
  ['de', 1008, '1.008 Layer'],
];

/** ⓐ · ⓒ 정보 탭 글(가드 — 통째 열쇠의 셈 꼴, 독일어 천 단위 「1.008」) */
const INFO_TAB: [lang: string, n: number, want: string][] = [
  ['ko', 3, '정보 (경고 3)'],
  ['en', 3, 'Info (warnings: 3)'],
  ['en', 1, 'Info (warnings: 1)'],
  ['de', 3, 'Info (Warnungen: 3)'],
  ['ja', 3, '情報（警告 3）'],
  ['zh-CN', 3, '信息（警告 3）'],
  ['en', 1008, 'Info (warnings: 1,008)'],
  ['de', 1008, 'Info (Warnungen: 1.008)'],
];

/** ⓓ CLDR cardinal 갈래(런타임 Intl — 사전의 세 갈래가 기대는 것) */
const CLDR: [lang: string, categories: string[]][] = [
  ['en', ['one', 'other']],
  ['de', ['one', 'other']],
  ['ko', ['other']],
  ['ja', ['other']],
  ['zh-CN', ['other']],
];

describe('509차 344차 줄 — 패널 탭 글의 수(실제 패널 · 번역층 translate)', () => {
  it.each(LAYER_TAB)('ⓑ %s: 레이어 %i개 탭 글 = 「%s」(셈 열쇠 — 이름처럼 읽히는 「Layer N」 0)', (lang, n, want) => {
    expect(tabs(lang, n, 0).layers).toBe(want);
  });

  it.each(INFO_TAB)('ⓐⓒ %s: 경고 %i개 정보 탭 글 = 「%s」(통째 열쇠의 셈 꼴 · 화면 언어 천 단위)', (lang, n, want) => {
    expect(tabs(lang, 0, n).info).toBe(want);
  });

  it('ⓑ 대조: 아래 띠의 고른 레이어 이름 자리(「레이어 {이름}」)는 그대로 이름 열쇠', () => {
    expect(['en', 'de', 'ja', 'zh-CN'].map((l) => translate('레이어 L1', l))).toEqual(['Layer L1', 'Layer L1', 'レイヤー L1', '图层 L1']);
  });

  it.each(CLDR)('ⓓ %s: CLDR cardinal 갈래 %j', (lang, categories) => {
    expect([...new Intl.PluralRules(lang).resolvedOptions().pluralCategories].sort()).toEqual(categories);
  });
});
