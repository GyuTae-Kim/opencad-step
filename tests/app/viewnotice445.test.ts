/**
 * 445차: 받은 보기 링크의 고른 것이 이 문서에서 풀리지 않을 때(다른 파일의 링크 등)의 주소의 보기 안내
 * (README 남은 일 225차 줄 — 「이 문서에 없는 자리 낱말의 보기 링크(다른 파일의 링크)는 고른 것을 걸지 못해도 주소의 보기 안내가 뜹니다」, 258차 「225차 그대로」).
 * 전에는 고른 것을 걸지 못해도 「주소의 보기(카메라·단면·고른 것·분해)를 적용했습니다.」가 떴다 —
 * 이제 고른 것을 뺀 안내 「주소의 보기(카메라·단면·분해)를 적용했습니다. 링크의 고른 것은 이 문서에 없습니다.」.
 * app.ts 원문의 applyViewLink 몸통과 문서를 연 뒤의 안내 줄을 잘라 가짜 this로 돌린다(loadfail225·viewlink 꼴 — 앱 전체는 띄우지 않음).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { ProductNode } from '../../src/app/doc';
import { multiLabel } from '../../src/app/doc';
import { fileSkip, resolveTokens } from '../../src/app/selink';
import { revealKey } from '../../src/app/tree';
import type { ViewLink } from '../../src/app/viewlink';
import { decodeViewLink } from '../../src/app/viewlink';

type Fn = (...args: unknown[]) => unknown;

const ROOT = join(__dirname, '../..');
const APP = readFileSync(join(ROOT, 'src/app/app.ts'), 'utf8');

/** app.ts 원문 자르기(시험 안에서 — 찾지 못하면 그 시험만 실패) */
const cut = (re: RegExp): string => {
  const m = re.exec(APP)?.[1];
  if (!m) throw new Error(`app.ts에서 찾지 못함: ${re}`);
  return m;
};
const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor as new (...args: string[]) => Fn;

const ALL = '주소의 보기(카메라·단면·고른 것·분해)를 적용했습니다.';
const MISSING = '주소의 보기(카메라·단면·분해)를 적용했습니다. 링크의 고른 것은 이 문서에 없습니다.';

const N = (name: string, meshIds: string[] = [], children: ProductNode[] = []): ProductNode => ({ name, productId: name, meshIds, children });
/** 작은 나무: 조립 하나(0) 밑에 부품 둘(0/0·0/1) */
const TREE: ProductNode[] = [N('asm', [], [N('p0', ['m0']), N('p1', ['m1'])])];
const CAM = 'cam:1,2,3,50,0.5,-0.25,p';

/** 문서를 연 뒤 주소의 보기 링크를 걸고 안내를 띄우는 길(app.ts의 두 원문) — 띄운 안내 글 목록 */
async function notices(hash: string, linkerOk = true): Promise<string[]> {
  const body = cut(/\n {2}async applyViewLink\(link: ViewLink\): Promise<[^\n{]*> \{\n([\s\S]*?)\n {2}\}\n/);
  const line = cut(/\n\s*void (this\.applyViewLink\(link\)\.then\([^\n]*\));\n/);
  const run = new AsyncFunction('link', 'screenAxis', 'revealKey', 'multiLabel', body);
  const show = new Function('link', `return ${line};`) as (this: object, link: ViewLink) => Promise<unknown>;
  const shown: string[] = [];
  const d = { products: TREE, vis: { isolated: null as Set<string> | null }, dim: null, explode: 0, expanded: new Set<string>() };
  const self: Record<string, unknown> = {
    doc: d,
    explodeOpen: false,
    explodeMode: 'step',
    explodeAxis: 'free',
    // 582차: 링크의 분해 방식과 방향을 함께 정한다(app.ts putExplode 꼴)
    putExplode(this: { explodeMode: string; explodeAxis: string }, mode: string, axis: string) {
      this.explodeMode = mode;
      this.explodeAxis = axis;
    },
    explodeView: null,
    viewer: { setProjection: () => {}, setCamera: () => {}, getCamera: () => ({}), setSection: () => {} },
    toolbar: { refresh: () => {} },
    panel: { onSelection: () => {} },
    tweakTool: { cancel: () => {}, applyLink: () => {} },
    aimExplode: () => {},
    setExplode: (t: number) => void (d.explode = t),
    loadExplode: () => Promise.resolve(),
    redrawExplode: () => {},
    toggleExplode: () => {},
    unisolate: () => {},
    isolateSelection: () => true,
    // 515차: 받은 링크의 숨김 · 끈 레이어 걸기(이 시험 밖 — twoways511 ⑧)
    putVis: () => {},
    layersFirst: () => [],
    // 516차: 받은 링크의 표현 PMI 켜고 끄기 걸기(이 시험 밖 — twoways511 ⑨)
    putPmi: () => {},
    // 517차: 받은 링크의 고른 · 격리한 표현 PMI(이 시험 밖 — twoways511 ⑩)
    pmiAt: () => [],
    pickLabel: () => '',
    // 518차: 고른 것이 없거나 하나도 풀리지 않은 링크는 앞서 고른 것을 푼다(이 시험 밖 — twoways511 ⑪)
    clearSelection: () => false,
    // 520차: 받은 링크를 이 문서 단위로(이 시험 밖 — extremes265 (7) 520차)
    linkInUnits: (_d: unknown, l: unknown) => ({ at: l, k: 1 }),
    selectKey: () => {},
    selectBody: () => {},
    selectItems: () => {},
    // 앱 linker 꼴: 받으면 낱말 모듈, 받지 못하면(알림은 linker가 띄움) undefined
    linker: () => Promise.resolve(linkerOk ? { fileSkip, resolveTokens } : undefined),
    toast: (msg: string) => void shown.push(msg),
  };
  self.applyViewLink = (l: ViewLink) => run.call(self, l, () => false, revealKey, multiLabel);
  const link = decodeViewLink(hash);
  if (!link) throw new Error(`링크를 풀지 못함: ${hash}`);
  await show.call(self, link);
  return shown;
}

/** [경우, 주소 해시, 뜰 안내] */
const CASES: [string, string, string][] = [
  ['이 문서에 없는 자리 낱말뿐', '#view=sel:5', MISSING],
  ['없는 자리 낱말 + 격리', '#view=sel:5;iso:1', MISSING],
  ['카메라 + 없는 마디 낱말', `#view=${CAM};sel:0/9`, MISSING],
  ['단면 + 분해 + 없는 낱말', '#view=sec:0,0,1,5;exp:60,step;sel:7/1', MISSING],
  ['풀리는 마디 낱말', '#view=sel:0/0', ALL],
  ['풀리는 낱말 + 격리', '#view=sel:0/1;iso:1', ALL],
  // 446차: 일부만 풀리는 낱말은 풀린 것만 고르고 일부가 없다는 안내(viewpartial446 — 전에는 전체 안내)
  ['일부만 풀리는 낱말(풀린 것만 고름)', '#view=sel:0/0,5', '주소의 보기(카메라·단면·고른 것 일부·분해)를 적용했습니다. 링크의 고른 것 가운데 일부는 이 문서에 없습니다.'],
  ['카메라만', `#view=${CAM}`, ALL],
  ['단면만', '#view=sec:0,0,1,5', ALL],
];

const LANGS = ['en', 'ja', 'zh-CN', 'de'];

describe('445차: 고른 것이 이 문서에서 풀리지 않는 보기 링크의 주소의 보기 안내', () => {
  it.each(CASES)('%s — 안내 하나', async (_name, hash, want) => {
    expect(await notices(hash)).toEqual([want]);
  });

  it('낱말 조각을 받지 못하면 주소의 보기 안내는 없다(받지 못함 알림과 다시 시도가 대신 — 225차 그대로)', async () => {
    expect([await notices('#view=sel:5', false), await notices('#view=sel:0/0', false)]).toEqual([[], []]);
  });

  it('app.ts에 두 안내 원문이 한 곳씩', () => {
    expect([APP.split(ALL).length - 1, APP.split(MISSING).length - 1]).toEqual([1, 1]);
  });

  it.each(LANGS)('사전 %s에 고른 것을 뺀 안내가 있다', (lang) => {
    const cat = JSON.parse(readFileSync(join(ROOT, `site/locales/${lang}.json`), 'utf8')) as Record<string, string>;
    expect(typeof cat[MISSING]).toBe('string');
    expect(cat[MISSING]!.length).toBeGreaterThan(0);
  });
});
