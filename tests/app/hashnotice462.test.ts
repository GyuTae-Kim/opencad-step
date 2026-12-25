/**
 * 462차: 열린 문서에서 해시만 바뀐 보기 링크(hashchange)의 주소의 보기 안내
 * (README 남은 일 445·446차 줄 — 「열린 문서에서 해시만 바뀐 링크는 안내가 없어 고른 것이 없는 것도 알리지 않습니다(전과 같음)」).
 * 전에는 hashchange 길이 applyViewLink를 부르고 돌려준 값을 보지 않아, 링크의 고른 것이 이 문서에 없거나('missing') 일부만 있어도('partial')
 * 사용자는 알 수 없었다(WCAG 4.1.3·3.3.1) — 이제 문서를 연 뒤(처음 여는 길)와 같은 안내 줄을 같은 메서드로 부른다(같은 원문 — 새 원문 0).
 * 다 건 링크(true)도 처음 여는 길처럼 안내한다(화면 읽기 사용자는 카메라 바뀜을 듣지 못함 — 앱은 주소를 replaceState로만 바꿔 hashchange는 늘 사용자 몫).
 * 받지 못함(false — 받지 못함 알림과 다시 시도가 대신)·그새 다른 링크(undefined — 259차)는 안내 0, 문서가 없거나 여는 중이면 다음 문서로 미룸(그대로).
 * app.ts 원문의 applyViewLink 몸통·안내 줄·hashchange 듣개 몸통·안내 메서드를 잘라 가짜 this로 돌린다(viewnotice445·viewpartial446 꼴 — 앱 전체는 띄우지 않음).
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
const PARTIAL = '주소의 보기(카메라·단면·고른 것 일부·분해)를 적용했습니다. 링크의 고른 것 가운데 일부는 이 문서에 없습니다.';
/** 안내 줄(225·445·446차)과 그 줄을 품는 안내 메서드(462차 — 문서를 연 뒤의 길과 hashchange 길이 함께 부름) */
const NOTICE = 'void this.applyViewLink(link).then(';
const METHOD = 'applyAddressView';

const APPLY_RE = /\n {2}async applyViewLink\(link: ViewLink\): Promise<[^\n{]*> \{\n([\s\S]*?)\n {2}\}\n/;
const LINE_RE = /\n\s*void (this\.applyViewLink\(link\)\.then\([^\n]*\));\n/;
const HASH_RE = /\n {4}window\.addEventListener\('hashchange', \(\) => \{\n([\s\S]*?)\n {4}\}\);\n/;
const METHOD_RE = new RegExp(`\\n {2}private ${METHOD}\\(link: ViewLink\\): void \\{\\n([\\s\\S]*?)\\n {2}\\}\\n`);

const N = (name: string, meshIds: string[] = [], children: ProductNode[] = []): ProductNode => ({ name, productId: name, meshIds, children });
/** 작은 나무: 조립 하나(0) 밑에 부품 둘(0/0 — 입체 m0 · 0/1 — 입체 m1·m2) */
const TREE: ProductNode[] = [N('asm', [], [N('p0', ['m0']), N('p1', ['m1', 'm2'])])];
const CAM = 'cam:1,2,3,50,0.5,-0.25,p';

type Opts = { doc?: boolean; loading?: boolean; linker?: () => Promise<unknown>; explode?: boolean };
type Fake = { self: Record<string, unknown>; shown: string[]; picked: string[]; runs: Promise<unknown>[] };

/** 가짜 앱 this(viewpartial446 꼴) — 띄운 안내·고른 것·건 링크의 약속 */
function fake(o: Opts = {}): Fake {
  const run = new AsyncFunction('link', 'screenAxis', 'revealKey', 'multiLabel', cut(APPLY_RE));
  const shown: string[] = [];
  const picked: string[] = [];
  const runs: Promise<unknown>[] = [];
  const d = { products: TREE, vis: { isolated: null as Set<string> | null }, dim: null, explode: 0, expanded: new Set<string>() };
  const self: Record<string, unknown> = {
    doc: o.doc === false ? null : d,
    loading: o.loading ? { name: 'a.stp' } : null,
    pendingView: null,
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
    // 분해 조각 받기(explode: false면 받지 못함 — 손질 없는 링크는 분해 알림이 대신하고 false)
    loadExplode: () => (o.explode === false ? Promise.reject(new Error('받지 못함')) : Promise.resolve()),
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
    // 앱 linker 꼴: 받으면 낱말 모듈(통째), 받지 못하면(알림은 linker가 띄움) undefined
    linker: o.linker ?? (() => Promise.resolve(selink)),
    toast: (msg: string) => void shown.push(msg),
  };
  self.applyViewLink = (l: ViewLink) => {
    const p = run.call(self, l, () => false, revealKey, multiLabel) as Promise<unknown>;
    runs.push(p);
    return p;
  };
  // 462차 안내 메서드(고치기 전에는 없음 — 그때 hashchange 길은 부르지 않는다)
  const m = METHOD_RE.exec(APP)?.[1];
  if (m) self[METHOD] = new Function('link', m);
  return { self, shown, picked, runs };
}

/** 열린 문서에서 해시만 바뀜 — app.ts hashchange 듣개 몸통(hashView는 그 해시를 푼 값) */
function hashchange(f: Fake, hash: string): void {
  new Function('hashView', cut(HASH_RE)).call(f.self, () => decodeViewLink(hash));
}

/** 건 링크가 모두 끝날 때까지(안내 줄의 then은 그보다 먼저 걸려 먼저 돈다) */
const settled = async (f: Fake): Promise<void> => void (await Promise.allSettled(f.runs));

/** 문서를 연 뒤의 길(처음 여는 길 — app.ts 안내 줄) */
async function opened(f: Fake, hash: string): Promise<void> {
  const link = decodeViewLink(hash);
  if (!link) throw new Error(`링크를 풀지 못함: ${hash}`);
  await (new Function('link', `return ${cut(LINE_RE)};`) as Fn).call(f.self, link);
}

/** [경우, 주소 해시, 뜰 안내] — 열린 문서에서 해시만 바뀐 링크(처음 여는 길과 같은 원문) */
const CASES: [string, string, string][] = [
  ['이 문서에 없는 자리 낱말뿐(missing)', '#view=sel:5', MISSING],
  ['없는 자리 낱말 + 격리(missing)', '#view=sel:5;iso:1', MISSING],
  ['카메라 + 없는 마디 낱말(missing)', `#view=${CAM};sel:0/9`, MISSING],
  ['낱말 둘 중 하나(partial)', '#view=sel:0/0,5', PARTIAL],
  ['낱말 셋 중 둘(partial)', '#view=sel:0/0,0/1,0/9', PARTIAL],
  ['카메라 + 일부만(partial)', `#view=${CAM};sel:0/0,0/7/2`, PARTIAL],
  ['풀리는 마디 낱말(다 걸림)', '#view=sel:0/1', ALL],
  ['카메라만(다 걸림)', `#view=${CAM}`, ALL],
  ['단면만(다 걸림)', '#view=sec:0,0,1,5', ALL],
];

/** [경우, 주소 해시, 가짜 앱 꼴] — 안내 0(그대로): 받지 못함은 받지 못함 알림과 다시 시도가 대신 */
const QUIET: [string, string, Opts][] = [
  ['낱말 조각을 받지 못함 — 없는 낱말', '#view=sel:5', { linker: () => Promise.resolve(undefined) }],
  ['낱말 조각을 받지 못함 — 풀리는 낱말', '#view=sel:0/0', { linker: () => Promise.resolve(undefined) }],
  ['분해 조각을 받지 못함(손질 없음)', '#view=exp:60,step', { explode: false }],
];

/** [경우, 주소 해시, 가짜 앱 꼴, 미룬 링크가 있는지] — 걸지 않음(그대로): 문서가 없거나 여는 중이면 다음 문서로, 읽을 칸이 없으면 아무것도 */
const DEFER: [string, string, Opts, boolean][] = [
  ['문서 없음', '#view=sel:5', { doc: false }, true],
  ['여는 중', '#view=sel:0/0,5', { loading: true }, true],
  ['읽을 칸이 없는 링크', '#view=%E0%A4%A', {}, false],
];

describe('462차: 열린 문서에서 해시만 바뀐 보기 링크의 주소의 보기 안내(처음 여는 길과 같은 원문)', () => {
  it.each(CASES)('%s — hashchange 길도 안내 하나, 처음 여는 길과 같은 글·같은 고른 것', async (_name, hash, want) => {
    const h = fake();
    hashchange(h, hash);
    await settled(h);
    const o = fake();
    await opened(o, hash);
    expect([h.shown, o.shown]).toEqual([[want], [want]]);
    expect(h.picked).toEqual(o.picked);
  });

  it.each(QUIET)('%s — 안내 0(그대로)', async (_name, hash, opts) => {
    const h = fake(opts);
    hashchange(h, hash);
    await settled(h);
    expect([h.runs.length, h.shown]).toEqual([1, []]);
  });

  it.each(DEFER)('%s — 걸지 않고 안내 0(그대로)', async (_name, hash, opts, deferred) => {
    const h = fake(opts);
    hashchange(h, hash);
    await settled(h);
    expect([h.runs.length, h.shown, h.self.pendingView]).toEqual([0, [], deferred ? decodeViewLink(hash) : null]);
  });

  it('잇달아 온 링크 둘 — 앞 링크가 낱말 조각을 기다리는 사이 뒤 링크가 오면 뒤 링크 안내 하나(259차 — 늦게 깬 앞 링크는 안내 0)', async () => {
    let release: (v: unknown) => void = () => {};
    const held = new Promise<unknown>((r) => (release = r));
    let n = 0;
    const h = fake({ linker: () => (n++ === 0 ? held : Promise.resolve(selink)) });
    hashchange(h, '#view=sel:5');
    hashchange(h, '#view=sel:0/1');
    release(selink);
    await settled(h);
    expect([h.runs.length, h.shown, h.picked]).toEqual([2, [ALL], ['key:0/1']]);
  });

  it('새 원문 0 — app.ts에 세 안내 원문이 한 곳씩', () => {
    expect([ALL, MISSING, PARTIAL].map((t) => APP.split(t).length - 1)).toEqual([1, 1, 1]);
  });

  it('안내 줄은 안내 메서드 안 한 곳, 그 메서드를 부르는 자리는 둘(문서를 연 뒤·hashchange)', () => {
    expect([APP.split(NOTICE).length - 1, METHOD_RE.exec(APP)?.[1]?.includes(NOTICE) ?? false, APP.split(`this.${METHOD}(link);`).length - 1]).toEqual([1, true, 2]);
  });
});
