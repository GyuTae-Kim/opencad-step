/**
 * 500차: README 남은 일 302차 줄의 표시 없는 둘과 497차 「남음」 여덟째(307차 줄)를 근거로 푼 것을 지킨다.
 * ① 대소문자가 다른 시작 인자(`?OPEN=`·`?Sample`) — WHATWG URL 「get(name) … the first tuple whose name is name」(이름은 적힌 그대로 견줌,
 *    application/x-www-form-urlencoded 풀기는 대소문자를 바꾸지 않음): 지금처럼 이름이 다른 남의 인자로 건너뜀(풀림 — 같음, 가드).
 * ② 칸 일부만 버린 보기 링크 — NN/g 오류 메시지 지침 「Concisely and precisely describe the issue」: 전에는 꼴이 아닌 칸(카메라·단면·고른 것·
 *    분해·손질, 잘린 끝 조각)을 말없이 빼고 남은 칸만 걸어 「적용했습니다」만 떴다 — 이제 302차 깨진 링크 경고 자리(app.ts hashView)가
 *    「일부를 읽지 못했습니다 … 읽은 칸만 적용합니다」를 띄운다(알림 자리 수 그대로). 앞 판이 모르는 열쇠·빈 조각은 전처럼 조용히.
 * ③ NFD로 쓴 이름의 모델 트리 찾기 — W3C Character Model(String Matching) § 2.2.1 정준 같은 꼴은 「should be treated and processed as if they
 *    were identical」, § 3.2.2.3 「any Unicode case fold needs to be followed by Unicode normalization」: 전에는 NFD 이름(macOS 등)이 NFC 찾기
 *    글(한글 입력기)에 걸리지 않았다 — 견줌 글만 대소문자 접은 뒤 NFC(이름 글자는 그대로).
 * app.ts 원문의 hashView 몸통을 잘라 가짜 this로 돌린다(hashnotice462 꼴 — 앱 전체는 띄우지 않음). 가짜 시계·기다림·저장소 0.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { ProductNode } from '../../src/app/doc';
import { parseStartQuery } from '../../src/app/files';
import { filterRows, nodeMatches } from '../../src/app/tree';
import type { ViewLink } from '../../src/app/viewlink';
import { decodeViewLink } from '../../src/app/viewlink';

const ROOT = join(__dirname, '../..');
const APP = readFileSync(join(ROOT, 'src/app/app.ts'), 'utf8');
const PAGE = 'https://example.test/step/';

/** 302차 깨진 링크 경고(읽을 칸이 하나도 없음)와 500차 일부만 읽은 링크 경고 */
const VIEW_BAD = '주소의 보기 링크를 읽지 못했습니다(잘렸거나 바뀐 링크).';
const VIEW_SOME = '주소의 보기 링크 일부를 읽지 못했습니다(잘렸거나 바뀐 링크) — 읽은 칸만 적용합니다.';
const CAM = 'cam:1,2,3,50,0.5,-0.25,p';

/** ① [주소 인자, 열기 주소가 있는지, 열기 오류가 있는지, 예제] */
const START: [string, boolean, boolean, boolean][] = [
  ['?OPEN=a.step', false, false, false],
  ['?Open=a.step', false, false, false],
  ['?OPEN=', false, false, false],
  ['?SAMPLE', false, false, false],
  ['?Sample=1', false, false, false],
  // 대조 — 적힌 이름 그대로면 전과 같음
  ['?open=a.step', true, false, false],
  ['?open=', false, true, false],
  ['?sample', false, false, true],
];

describe('500차 ① 대소문자가 다른 시작 인자는 남의 인자(WHATWG URL — 이름 그대로 견줌)', () => {
  it.each(START)('%s → 열기 %s · 오류 %s · 예제 %s', (search, open, error, sample) => {
    const q = parseStartQuery(search, PAGE);
    expect([q.open !== null, q.openError !== null, q.sample]).toEqual([open, error, sample]);
  });
});

/** app.ts start 안 hashView 몸통(처음 여는 길·hashchange가 함께 부름) */
const HASH_VIEW_RE = /\n {4}const hashView = \(\): ViewLink \| null => \{\n([\s\S]*?)\n {4}\};\n/;

/** hashView를 가짜 this·주소로 돌림 — [푼 링크, 띄운 알림 [글, 갈래]] */
function hashView(hash: string): { link: ViewLink | null; shown: [string, string][] } {
  const body = HASH_VIEW_RE.exec(APP)?.[1];
  if (!body) throw new Error('app.ts에서 hashView를 찾지 못함');
  const shown: [string, string][] = [];
  const self = { toast: (msg: string, kind = 'info') => void shown.push([msg, kind]) };
  // 몸통의 TypeScript 타입 표시(`: string[]` — 500차 버린 칸 목록)는 지우고 돌린다
  const js = body.replace(/: string\[\]/g, '');
  const link = new Function('decodeViewLink', 'location', js).call(self, decodeViewLink, { hash }) as ViewLink | null;
  return { link, shown };
}

/** ② [경우, 주소 해시, 뜰 경고(없으면 null)] */
const VIEWS: [string, string, string | null][] = [
  ['단면 칸이 수가 아님', `#view=${CAM};sec:1,0,0,NaN`, VIEW_SOME],
  ['고른 것 칸이 꼴이 아님', `#view=${CAM};sel:abc`, VIEW_SOME],
  ['분해 정도 0', `#view=${CAM};exp:0`, VIEW_SOME],
  ['손질 칸이 꼴이 아님', `#view=${CAM};exp:60,step;exm:abc`, VIEW_SOME],
  ['카메라가 깨지고 단면만 읽힘', '#view=cam:1,2,3,-5,0,0,p;sec:0,0,1,2', VIEW_SOME],
  ['잘린 끝 조각(쌍점 없음)', `#view=${CAM};se`, VIEW_SOME],
  // 대조 — 전과 같음
  ['모두 읽힘', `#view=${CAM};sec:0,0,1,2;exp:60,step`, null],
  ['끝 쌍반점(빈 조각)', `#view=${CAM};`, null],
  ['앞 판이 모르는 열쇠', `#view=${CAM};foo:1`, null],
  ['격리 끔(iso:0)', `#view=${CAM};sel:0/1;iso:0`, null],
  ['읽을 칸이 하나도 없음(302차)', '#view=sec:1,0,0,NaN', VIEW_BAD],
  ['보기 링크가 아닌 해시', '#top', null],
];

describe('500차 ② 칸 일부만 버린 보기 링크는 경고 한 줄(NN/g — 무엇을 못 읽었는지 알림)', () => {
  it.each(VIEWS)('%s', (_what, hash, warn) => {
    const { link, shown } = hashView(hash);
    expect(link).toEqual(decodeViewLink(hash));
    expect(shown).toEqual(warn ? [[warn, 'warn']] : []);
  });

  it('둘째 인자를 주어도 푼 링크 꼴은 그대로(버린 열쇠는 그 목록에만)', () => {
    const hash = `#view=${CAM};sec:1,0,0,NaN;sel:abc`;
    const drop: string[] = [];
    const link = (decodeViewLink as (h: string, d?: string[]) => ViewLink | null)(hash, drop);
    expect([link, drop]).toEqual([decodeViewLink(hash), ['sec', 'sel']]);
  });

  it.each(['en', 'de', 'ja', 'zh-CN'])('사전 %s에 새 경고 글이 있음', (l) => {
    const cat = JSON.parse(readFileSync(join(ROOT, 'site/locales', `${l}.json`), 'utf8')) as Record<string, string>;
    expect(typeof cat[VIEW_SOME] === 'string' && cat[VIEW_SOME]!.length > 0).toBe(true);
  });
});

const N = (name: string, instance?: string, productId = name, meshIds: string[] = []): ProductNode => ({ name, productId, meshIds, children: [], ...(instance ? { instance } : {}) });
const nfd = (s: string): string => s.normalize('NFD');

/** ③ [경우, 마디, 찾기 글, 맞음] */
const FIND: [string, ProductNode, string, boolean][] = [
  ['NFD 이름 · NFC 찾기 글', N(nfd('가공 부품')), '가공', true],
  ['NFC 이름 · NFD 찾기 글', N('가공 부품'), nfd('부품'), true],
  ['NFD 자리 이름', N('part', nfd('볼트 1')), '볼트', true],
  ['NFD 제품 번호', N('part', undefined, nfd('한글-01')), '한글', true],
  ['NFD 라틴 · 대문자 찾기 글', N(nfd('Écrou M6')), 'ÉCROU', true],
  // 대조 — 전과 같음
  ['다른 글', N(nfd('가공 부품')), '볼트', false],
  ['ASCII 대소문자', N('Bracket-A'), 'bracket', true],
  ['빈 찾기 글', N(nfd('가공')), '  ', true],
];

describe('500차 ③ NFD로 쓴 이름도 NFC 찾기 글로 찾음(W3C 문자 모델 — 정준 같음)', () => {
  it.each(FIND)('%s', (_what, node, query, hit) => {
    expect(nodeMatches(node, query)).toBe(hit);
  });

  it.each(FIND)('나무 거르기 셈: %s', (_what, node, query, hit) => {
    const { matches } = filterRows([node], query, new Set(), 3000);
    expect(matches > 0).toBe(hit);
  });

  it('몸체 이름(NFD)도 NFC 찾기 글로 걸림', () => {
    const part = N('part', undefined, 'part', ['m0', 'm1']);
    const { matches } = filterRows([part], '덮개', new Set(), 3000, (_n, i) => nfd(`덮개 ${i + 1}`));
    expect(matches).toBe(2);
  });
});
