/**
 * 506차: README 남은 일 497차 「남음」 스물넷째~스물여섯째(340 · 340 · 341차 줄)를 근거로 푼 것을 지킨다.
 * ① 340차 줄 판단 거리 둘 — 풀림 — 같음(가드):
 *    문서 제목의 FSI·PDI — W3C i18n 「Unicode controls vs. markup for bidi support」: 마크업을 못 쓰는 자리는 제어 글자뿐이고
 *    (「An example is the title element in HTML.」) 격리(RLI·LRI·PDI 갈래)를 쓴다 → 제목은 isolateText(파일 이름) 그대로.
 *    해석 장면 이름의 .gz 떼기 — GNU gzip 설명서: gunzip은 이름이 '.gz'로 끝날 때(ignoring case)만 그 확장자를 뗀다 →
 *    끝에 빈칸·보이지 않는 글자가 붙은 이름은 원문 그대로.
 * ② 340차 줄 결정 거리 셋 — W3C Character Model(String Matching) § 2.6 Invisible Unicode Characters(「matches that ought to succeed
 *    to mysteriously fail」)·§ 3.2.1(같은지 견줌은 정규화 뒤 code point 같음 — 글자를 빼지 않음):
 *    최근 문서 열쇠는 원문 이름(보이지 않는 글자만 달라도 다른 파일 — 풀림 — 같음), 모델 트리 거르기는 보이는 글자로 찾는다
 *    (결정 12-11 — 고침: 견줌 글에서 archive.ts kindName의 340차 보이지 않는 글자를 뺀 뒤 대소문자 접기·NFC; 전에는 걸리지 않았다),
 *    보이지 않는 글자뿐인 이름은 적힌 그대로(결정 12-11 — 495차 「파일이 적은 값은 적힌 그대로」; 대체 글은 글자 0일 때만).
 * ③ 341차 줄 — 리눅스 AltGr 글자(수식 없이 옴)는 앱 글쇠(H·I·Esc·F7·Home)도 코어 보기 키(F·1~7·Esc)도 아니다 → 하는 일 없음
 *    (풀림 — 같음, 가드; 근거 W3C UI Events key values § 3.2 AltGraph 수정 키 — 498차 인용).
 * 가짜 시계·기다림·저장소 0. 보이지 않는 글자는 날 글자 대신 String.fromCharCode로 만든다(공용 규칙 15).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { VIEW_KEYS } from 'opencad-viewer3d/viewkeys';
import { describe, expect, it } from 'vitest';
import type { ProductNode } from '../../src/app/doc';
import { isolateText } from '../../src/app/ftext';
import { parseStepFile } from '../../src/app/job';
import { routeKey, shortcutKey } from '../../src/app/keys';
import { recentId } from '../../src/app/recent';
import { filterRows, nodeLabel, nodeMatches } from '../../src/app/tree';
import { cube, StepText } from '../stepText';

const ROOT = join(__dirname, '../..');
const APP = readFileSync(join(ROOT, 'src/app/app.ts'), 'utf8');

const ch = (code: number): string => String.fromCharCode(code);
const ZWSP = ch(0x200b);
const ZWNJ = ch(0x200c);
const RLM = ch(0x200f);
const SHY = ch(0x00ad);
const WJ = ch(0x2060);
const BOM = ch(0xfeff);
const FSI = ch(0x2068);
const PDI = ch(0x2069);

/** app.ts 문서 제목 줄(1298줄 근처 — 그 글자 그대로) */
const TITLE_LINE = 'document.title = `${isolateText(doc.name)} - OpenCAD STEP 뷰어`;';

function cubeStep(): Uint8Array {
  const w = new StepText();
  const ctx = w.context('mm');
  w.product('cube', [cube(w, 10).solid], ctx);
  return w.bytes('cube.stp');
}
const GZ = new Uint8Array(gzipSync(cubeStep()));

/** ① [경우, 넣은 파일 이름(gzip 내용), 해석 장면 이름] */
const SCENE: [string, string, string][] = [
  ['끝 .gz — 뗌', 'cube.stp.gz', 'cube.stp'],
  ['끝 .GZ(대소문자 무시) — 뗌', 'CUBE.STP.GZ', 'CUBE.STP'],
  ['경로 앞머리를 떼고 끝 .gz도 뗌', 'dir/cube.stp.gz', 'cube.stp'],
  ['.stpz — .stp로', 'cube.stpz', 'cube.stp'],
  ['끝 빈칸 — .gz로 끝나지 않아 원문 그대로', 'cube.stp.gz ', 'cube.stp.gz '],
  ['끝 너비 없는 빈칸 — 원문 그대로', `cube.stp.gz${ZWSP}`, `cube.stp.gz${ZWSP}`],
  ['끝 PDI — 원문 그대로', `cube.stp.gz${PDI}`, `cube.stp.gz${PDI}`],
];

describe('506차 ① 340차 줄 판단 거리 둘(풀림 — 같음)', () => {
  it('문서 제목은 파일 이름을 FSI…PDI로 가둔 꼴 — W3C: title은 제어 글자, 격리', () => {
    expect(APP.split(TITLE_LINE).length - 1).toBe(1);
    expect(`${isolateText('bracket.stp')} - OpenCAD STEP 뷰어`).toBe(`${FSI}bracket.stp${PDI} - OpenCAD STEP 뷰어`);
  });

  it.each(SCENE)('해석 장면 이름: %s', async (_what, name, scene) => {
    const r = await parseStepFile(name, GZ.slice());
    expect(r.scene.name).toBe(scene);
  });
});

const N = (name: string, instance?: string, productId = name, meshIds: string[] = []): ProductNode => ({ name, productId, meshIds, children: [], ...(instance ? { instance } : {}) });

/** ② [경우, 마디, 찾기 글, 맞음] */
const FIND: [string, ProductNode, string, boolean][] = [
  ['너비 없는 빈칸이 든 이름', N(`Bra${ZWSP}cket`), 'bracket', true],
  ['여린 붙임표가 든 이름', N(`Bol${SHY}t M6`), 'bolt', true],
  ['낱말 잇개가 든 자리 이름', N('part', `Nut${WJ}-1`), 'nut-1', true],
  ['방향 표시가 든 제품 번호', N('part', undefined, `P-01${RLM}7`), 'p-017', true],
  ['가둠 글자로 싼 이름', N(`${FSI}Frame${PDI}`), 'frame', true],
  ['앞에 BOM이 붙은 이름', N(`${BOM}Plate`), 'plate', true],
  ['너비 없는 비결합자가 든 이름', N(`ab${ZWNJ}cd`), 'abcd', true],
  ['찾기 글에 든 보이지 않는 글자', N('Bracket'), `bra${ZWSP}cket`, true],
  ['보이지 않는 글자뿐인 찾기 글 = 빈 찾기 글', N('Bracket'), ZWSP, true],
  // 대조 — 전과 같음
  ['다른 글', N(`Bra${ZWSP}cket`), 'bolt', false],
  ['보이는 글자 차례가 다름', N(`ab${ZWSP}c`), 'ac', false],
  ['빈칸은 보이는 글자', N('Bolt M6'), 'boltm6', false],
  ['NFD 이름(500차)', N('가공 부품'.normalize('NFD')), '가공', true],
  ['ASCII 대소문자', N('Bracket-A'), 'BRACKET', true],
];

describe('506차 ② 340차 결정 거리 셋(최근 문서 그대로 · 거르기는 보이는 글자로 · 이름은 적힌 그대로)', () => {
  it('(i) 최근 문서 열쇠는 원문 이름 — 보이지 않는 글자만 달라도 다른 파일(charmod-norm § 3.2.1)', () => {
    expect(recentId(`a${ZWSP}.stp`, 10)).not.toBe(recentId('a.stp', 10));
    expect(recentId(`a.stp${PDI}`, 10)).not.toBe(recentId('a.stp', 10));
    expect(recentId('a.stp', 10)).toBe(recentId('a.stp', 10));
  });

  it.each(FIND)('(ii) 이름 거르기: %s', (_what, node, query, hit) => {
    expect(nodeMatches(node, query)).toBe(hit);
  });

  it.each(FIND)('(ii) 나무 거르기 셈: %s', (_what, node, query, hit) => {
    const { matches } = filterRows([node], query, new Set(), 3000);
    expect(matches > 0).toBe(hit);
  });

  it('(ii) 몸체 이름에 든 보이지 않는 글자도 건너뜀', () => {
    const part = N('part', undefined, 'part', ['m0', 'm1']);
    const { matches } = filterRows([part], 'cover', new Set(), 3000, (_n, i) => `Co${ZWSP}ver ${i + 1}`);
    expect(matches).toBe(2);
  });

  it('(iii) 보이지 않는 글자뿐인 이름은 적힌 그대로 — 대체 글은 글자 0일 때만', () => {
    expect(nodeLabel(N(ZWSP, undefined, 'P-7')).name).toBe(ZWSP);
    expect(nodeLabel(N('', undefined, 'P-7')).name).toBe('P-7');
    expect(nodeLabel(N('', undefined, '')).name).toBe('(이름 없음)');
  });
});

/** ③ 리눅스 AltGr 글자 — [글자, 물리 키(code)]: README 341차 줄의 @ { [ 와 독일어 자판 AltGr 글자 */
const ALTGR: [string, string][] = [
  ['@', 'KeyQ'],
  ['{', 'Digit7'],
  ['[', 'Digit8'],
  [']', 'Digit9'],
  ['}', 'Digit0'],
  ['\\', 'Minus'],
  ['€', 'KeyE'],
  ['²', 'Digit2'],
  ['³', 'Digit3'],
  ['µ', 'KeyM'],
  ['đ', 'KeyF'],
  ['ħ', 'KeyH'],
  ['→', 'KeyI'],
  ['|', 'IntlBackslash'],
];

/** 코어 handleKey가 수식 없이 받는 글자 키(viewer.ts — 'f'·'F'·VIEW_KEYS·Escape) */
const CORE_KEYS = new Set(['f', 'F', 'Escape', ...Object.keys(VIEW_KEYS)]);

describe('506차 ③ 341차 줄 — 리눅스 AltGr 글자는 하는 일 없음(풀림 — 같음)', () => {
  it.each(ALTGR)('AltGr %s(%s) — 앱 글쇠 아님 · 코어 보기 키 아님', (key, code) => {
    const k = shortcutKey({ key, code });
    expect(routeKey({ key: k, hasDoc: true })).toBe('viewer');
    expect(CORE_KEYS.has(k)).toBe(false);
  });

  it('대조 — 수식 없는 F·H는 그대로 단축키, 윈도 AltGr(Ctrl+Alt)는 앱이 받지 않음', () => {
    expect(routeKey({ key: shortcutKey({ key: 'f', code: 'KeyF' }), hasDoc: true })).toBe('viewer');
    expect(CORE_KEYS.has('f')).toBe(true);
    expect(routeKey({ key: shortcutKey({ key: 'h', code: 'KeyH' }), hasDoc: true })).toBe('hide');
    expect(routeKey({ key: '@', ctrl: true, alt: true, hasDoc: true })).toBeNull();
  });
});
