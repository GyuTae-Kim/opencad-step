/**
 * 446차: 받은 보기 링크의 고른 것 낱말 가운데 일부만 이 문서에서 풀릴 때의 주소의 보기 안내
 * (README 남은 일 445차 줄 — 「일부만 풀리는 낱말(예: 셋 중 둘)은 풀린 것만 고르고 전체 안내 그대로」).
 * 전에는 풀린 것만 고르고 「주소의 보기(카메라·단면·고른 것·분해)를 적용했습니다.」가 떠, 빠진 고른 것이 있다는 것을 알리지 않았다 —
 * 이제 「주소의 보기(카메라·단면·고른 것 일부·분해)를 적용했습니다. 링크의 고른 것 가운데 일부는 이 문서에 없습니다.」.
 * 고른 것을 거는 동작(풀린 것만 고름)은 그대로다. 낱말을 하나도 못 풀면 445차 안내 그대로.
 * app.ts 원문의 applyViewLink 몸통과 문서를 연 뒤의 안내 줄을 잘라 가짜 this로 돌린다(viewnotice445 꼴 — 앱 전체는 띄우지 않음).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { ProductNode } from '../../src/app/doc';
import { multiLabel } from '../../src/app/doc';
import * as selink from '../../src/app/selink';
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
/** 446차: 고른 것 일부만 — 전체 안내 원문을 품지 않게(전체 안내가 app.ts에 한 곳인지 세는 시험 — loadfail225·viewnotice445) */
const PARTIAL = '주소의 보기(카메라·단면·고른 것 일부·분해)를 적용했습니다. 링크의 고른 것 가운데 일부는 이 문서에 없습니다.';

const N = (name: string, meshIds: string[] = [], children: ProductNode[] = []): ProductNode => ({ name, productId: name, meshIds, children });
/** 작은 나무: 조립 하나(0) 밑에 부품 둘(0/0 — 입체 m0 · 0/1 — 입체 m1·m2) */
const TREE: ProductNode[] = [N('asm', [], [N('p0', ['m0']), N('p1', ['m1', 'm2'])])];
const CAM = 'cam:1,2,3,50,0.5,-0.25,p';

/** 문서를 연 뒤 주소의 보기 링크를 걸고 안내를 띄우는 길(app.ts의 두 원문) — 띄운 안내 글 목록과 고른 것 */
async function notices(hash: string): Promise<{ shown: string[]; picked: string[] }> {
  const body = cut(/\n {2}async applyViewLink\(link: ViewLink\): Promise<[^\n{]*> \{\n([\s\S]*?)\n {2}\}\n/);
  const line = cut(/\n\s*void (this\.applyViewLink\(link\)\.then\([^\n]*\));\n/);
  const run = new AsyncFunction('link', 'screenAxis', 'revealKey', 'multiLabel', body);
  const show = new Function('link', `return ${line};`) as (this: object, link: ViewLink) => Promise<unknown>;
  const shown: string[] = [];
  const picked: string[] = [];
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
    selectKey: (k: string) => void picked.push(`key:${k}`),
    selectBody: (b: string) => void picked.push(`body:${b}`),
    selectItems: (ids: string[]) => void picked.push(...ids),
    // 앱 linker 꼴: 받으면 낱말 모듈(통째)
    linker: () => Promise.resolve(selink),
    toast: (msg: string) => void shown.push(msg),
  };
  self.applyViewLink = (l: ViewLink) => run.call(self, l, () => false, revealKey, multiLabel);
  const link = decodeViewLink(hash);
  if (!link) throw new Error(`링크를 풀지 못함: ${hash}`);
  await show.call(self, link);
  return { shown, picked };
}

/** [경우, 주소 해시, 뜰 안내, 고른 것(풀린 것만 — 지금 길 그대로)] */
const CASES: [string, string, string, string[]][] = [
  ['낱말 둘 중 하나(뿌리 자식 수 밖)', '#view=sel:0/0,5', PARTIAL, ['m0']],
  ['낱말 셋 중 둘', '#view=sel:0/0,0/1,0/9', PARTIAL, ['m0', 'm1', 'm2']],
  ['몸체 낱말 둘 중 하나', '#view=sel:0/0.1,0/1.5', PARTIAL, ['m0']],
  ['마디 범위 일부가 자식 수 밖', '#view=sel:0/0-5', PARTIAL, ['m0', 'm1', 'm2']],
  ['몸체 범위 일부가 항목 수 밖', '#view=sel:0/1.1-3', PARTIAL, ['m1', 'm2']],
  ['부모 자리가 없는 낱말 하나', '#view=sel:0/1,3/1', PARTIAL, ['m1', 'm2']],
  ['일부만 + 격리', '#view=sel:0/1,7;iso:1', PARTIAL, ['m1', 'm2']],
  ['카메라 + 일부만', `#view=${CAM};sel:0/0,0/7/2`, PARTIAL, ['m0']],
  ['모두 풀림 둘', '#view=sel:0/0,0/1', ALL, ['m0', 'm1', 'm2']],
  ['겹친 낱말(조립과 그 부품 — 둘 다 이 문서의 자리)', '#view=sel:0,0/0', ALL, ['m0', 'm1', 'm2']],
  ['범위 모두 안', '#view=sel:0/0-1', ALL, ['m0', 'm1', 'm2']],
  ['마디 하나', '#view=sel:0/1', ALL, ['key:0/1']],
  ['몸체 하나', '#view=sel:0/1.2', ALL, ['body:m2']],
  ['하나도 못 풂(445차 그대로)', '#view=sel:5,0/9', MISSING, []],
];

/** [낱말 목록, 이 문서에 없는 자리가 든 낱말 수] */
const MISSING_COUNT: [string[], number][] = [
  [['0/0', '5'], 1],
  [['0/0', '0/1', '0/9'], 1],
  [['0/0.1', '0/1.5'], 1],
  [['0/0-5'], 1],
  [['0/1.1-3'], 1],
  [['0/1', '3/1'], 1],
  [['0/0.0'], 1],
  [['5', '0/9'], 2],
  [['0', '0/0'], 0],
  [['0/0-1', '0/1.1-2'], 0],
];

const LANGS = ['en', 'ja', 'zh-CN', 'de'];

describe('446차: 고른 것 낱말 가운데 일부만 이 문서에서 풀리는 보기 링크의 주소의 보기 안내', () => {
  it.each(CASES)('%s — 안내 하나, 고른 것은 풀린 것만', async (_name, hash, want, pick) => {
    const got = await notices(hash);
    expect(got.shown).toEqual([want]);
    expect(got.picked).toEqual(pick);
  });

  it.each(MISSING_COUNT)('resolveTokens %j — 이 문서에 없는 자리가 든 낱말 %i개', (tokens, n) => {
    expect(selink.resolveTokens(TREE, tokens).missing ?? 0).toBe(n);
  });

  it('app.ts에 세 안내 원문이 한 곳씩', () => {
    expect([APP.split(ALL).length - 1, APP.split(MISSING).length - 1, APP.split(PARTIAL).length - 1]).toEqual([1, 1, 1]);
  });

  it.each(LANGS)('사전 %s에 일부가 없다는 안내가 있다', (lang) => {
    const cat = JSON.parse(readFileSync(join(ROOT, `site/locales/${lang}.json`), 'utf8')) as Record<string, string>;
    expect(typeof cat[PARTIAL]).toBe('string');
    expect(cat[PARTIAL]!.length).toBeGreaterThan(0);
  });
});
