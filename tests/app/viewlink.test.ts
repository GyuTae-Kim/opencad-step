import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { ProductNode } from '../../src/app/doc';
import { multiLabel, subtreeItemIds } from '../../src/app/doc';
import { revealKey } from '../../src/app/tree';
import { decodeViewLink, encodeViewLink, type ViewLink } from '../../src/app/viewlink';
import { fileSkip, fitTokens, resolveTokens, SEL_MAX_CHARS, selectionTokens } from '../../src/app/selink';

const N = (name: string, meshIds: string[] = [], children: ProductNode[] = [], lineIds?: string[]): ProductNode => ({ name, productId: name, meshIds, children, ...(lineIds ? { lineIds } : {}) });

// 조립 asm(0): 부품 p0~p5(0/0~0/5, 몸체 하나씩), 몸체 셋인 부품 multi(0/6), 하위 조립 sub(0/7: 자식 셋, 선 형상 있는 부품 하나)
const tree: ProductNode[] = [
  N('asm', [], [
    ...[0, 1, 2, 3, 4, 5].map((i) => N(`p${i}`, [`m${i}`])),
    N('multi', ['b1', 'b2', 'b3']),
    N('sub', [], [N('s0', ['s0']), N('s1', ['s1'], [], ['l1']), N('s2', ['s2'])]),
  ]),
  N('loose', ['x1']),
];

describe('보기 링크 고른 것: 나무 자리 낱말', () => {
  it('통째로 고른 마디는 위로 묶고, 이웃한 형제·몸체는 범위로 줄인다', () => {
    expect(selectionTokens(tree, subtreeItemIds(tree[0]!))).toEqual(['0']);
    expect(selectionTokens(tree, ['m1', 'm2', 'm3', 'm5'])).toEqual(['0/1-3', '0/5']);
    expect(selectionTokens(tree, ['b2'])).toEqual(['0/6.2']);
    expect(selectionTokens(tree, ['b1', 'b2', 'm0'])).toEqual(['0/0', '0/6.1-2']);
    expect(selectionTokens(tree, ['b1', 'b2', 'b3'])).toEqual(['0/6']);
    // 하위 조립의 자식을 모두(선 형상까지) 고르면 그 조립 하나, 선 형상을 빼면 몸체 낱말, 선 형상만이면 입체 다음 차례
    expect(selectionTokens(tree, ['s0', 's1', 'l1', 's2'])).toEqual(['0/7']);
    expect(selectionTokens(tree, ['s0', 's1', 's2'])).toEqual(['0/7/0', '0/7/1.1', '0/7/2']);
    expect(selectionTokens(tree, ['s0', 'l1'])).toEqual(['0/7/0', '0/7/1.2']);
    // 뿌리끼리도 범위, 나무에 없는 항목(표현 PMI 선)은 담지 않는다
    expect(selectionTokens(tree, [...subtreeItemIds(tree[0]!), 'x1', 'pmi-1'])).toEqual(['0-1']);
    expect(selectionTokens(tree, ['pmi-1'])).toEqual([]);
    // 541차: 여러 개로 고른 것은 이름표가 센 단위까지만 — 부품이면 조립으로 묶지 않고(형제는 범위로 줄임), 바디면 부품으로도 묶지 않는다
    expect(selectionTokens(tree, ['s0', 's1', 'l1', 's2'], 'part')).toEqual(['0/7/0-2']);
    expect(selectionTokens(tree, subtreeItemIds(tree[0]!), 'part')).toEqual(['0/0-6', '0/7/0-2']);
    expect(selectionTokens(tree, ['b1', 'b2', 'm0'], 'part')).toEqual(['0/0', '0/6.1-2']);
    expect(selectionTokens(tree, ['b1', 'b2', 'b3', 'm0'], 'body')).toEqual(['0/0.1', '0/6.1-3']);
  });

  it('낱말 → 고를 것: 마디 하나는 마디 고르기, 몸체 하나는 몸체 고르기, 그 밖은 여러 개(없는 자리는 건너뜀)', () => {
    expect(resolveTokens(tree, ['0/7'])).toEqual({ ids: ['s0', 's1', 'l1', 's2'], open: [], key: '0/7' });
    // 몸체 낱말은 그 부품 마디를 펼칠 것(open)으로도 준다
    expect(resolveTokens(tree, ['0/6.2'])).toEqual({ ids: ['b2'], open: ['0/6'], body: 'b2' });
    expect(resolveTokens(tree, ['0/1-3', '0/6.1-2'])).toEqual({ ids: ['m1', 'm2', 'm3', 'b1', 'b2'], open: ['0/6'] });
    // 범위가 자식·몸체 수를 넘으면 있는 데까지, 없는 마디·몸체 0번은 버린다
    // 446차: 없는 자리가 든 낱말 수(missing — 범위 일부만 없어도; 0이면 뺀다 — viewpartial446)
    expect(resolveTokens(tree, ['0/7/1-99', '0/6.3-9', '9/1', '0/6.0', '3'])).toEqual({ ids: ['s1', 'l1', 's2', 'b3'], open: ['0/6'], missing: 5 });
    expect(resolveTokens(tree, ['5'])).toEqual({ ids: [], open: [], missing: 1 });
    expect(resolveTokens(tree, ['1'])).toEqual({ ids: ['x1'], open: [], key: '1' });
  });

  it('여러 고르기를 낱말로 바꿨다가 풀면 같은 항목(무작위 200번)', () => {
    const all = [...subtreeItemIds(tree[0]!), 'x1'];
    let seed = 7;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
    for (let k = 0; k < 200; k++) {
      const ids = all.filter(() => rnd() < 0.4);
      // 선 형상만 따로 고른 것도 낱말("0/7/1.2")로 담긴다
      const got = resolveTokens(tree, selectionTokens(tree, ids)).ids;
      expect(new Set(got), JSON.stringify(ids)).toEqual(new Set(ids));
      for (const unit of ['part', 'body'] as const) expect(new Set(resolveTokens(tree, selectionTokens(tree, ids, unit)).ids), `${unit} ${JSON.stringify(ids)}`).toEqual(new Set(ids));
    }
  });

  it('글 한도: 앞에서부터 들어가는 만큼(뺀 낱말 수), 수백 개 흩어진 고르기도 한도 안', () => {
    expect(fitTokens(['0/1', '0/3', '0/5'], 7)).toEqual({ tokens: ['0/1', '0/3'], dropped: 1 });
    expect(fitTokens(['0/1'], 2)).toEqual({ tokens: [], dropped: 1 });
    // 부품 1,000개 조립에서 짝수 자리 500개 → 범위로 줄지 않아 한도에서 자른다
    const big = [N('big', [], Array.from({ length: 1000 }, (_, i) => N(`q${i}`, [`q${i}`])))];
    const tokens = selectionTokens(big, Array.from({ length: 500 }, (_, i) => `q${i * 2}`));
    expect(tokens).toHaveLength(500);
    const fit = fitTokens(tokens);
    expect(fit.tokens.join(',').length).toBeLessThanOrEqual(SEL_MAX_CHARS);
    expect(fit.tokens.length + fit.dropped).toBe(500);
    expect(fit.dropped).toBeGreaterThan(0);
    // 이웃한 400개는 낱말 하나
    expect(selectionTokens(big, Array.from({ length: 400 }, (_, i) => `q${i + 100}`))).toEqual(['0/100-499']);
  });
});

describe('보기 링크 글(#view=…;sel:…)', () => {
  it('여러 개·몸체·범위를 담고 되읽는다, 예전 링크(마디 하나)도 그대로 열린다', () => {
    const v = { sel: ['0/1-3', '0/6.2', '1'], iso: true };
    const enc = encodeViewLink(v);
    expect(enc).toBe('view=sel:0/1-3,0/6.2,1;iso:1');
    expect(decodeViewLink(`#${enc}`)).toEqual(v);
    expect(decodeViewLink('#view=cam:1,2,3,50,0.5,-0.25,p;sel:0/2/1;iso:1')).toMatchObject({ sel: ['0/2/1'], iso: true });
    // 한 낱말이라도 꼴이 틀리면 고른 것은 버린다(격리도)
    expect(decodeViewLink('#view=sel:0/2,../x;iso:1')).toBeNull();
    expect(decodeViewLink('#view=sel:0/2,;iso:1')).toBeNull();
    expect(decodeViewLink('#view=sel:0/2.3.4')).toBeNull();
    expect(encodeViewLink({ sel: [], iso: true })).toBe('');
  });

  it('분해 정도(1~100%)와 방식(step·all)을 담고 되읽는다, 방식이 없으면 단계별, 0%·틀린 값은 담지 않는다', () => {
    expect(encodeViewLink({ sel: ['0/2'], exp: { t: 0.6, mode: 'step' } })).toBe('view=sel:0/2;exp:60,step');
    expect(decodeViewLink('#view=sel:0/2;exp:60,step')).toEqual({ sel: ['0/2'], exp: { t: 0.6, mode: 'step' } });
    expect(decodeViewLink(`#${encodeViewLink({ exp: { t: 0.35, mode: 'all' } })}`)).toEqual({ exp: { t: 0.35, mode: 'all' } });
    // 분해만 담은 링크도 보기다, 방식이 없거나 모르면 단계별, 100%를 넘으면 100%
    expect(decodeViewLink('#view=exp:40')).toEqual({ exp: { t: 0.4, mode: 'step' } });
    expect(decodeViewLink('#view=exp:250,zz')).toEqual({ exp: { t: 1, mode: 'step' } });
    for (const bad of ['exp:0', 'exp:-5', 'exp:', 'exp:x,all']) expect(decodeViewLink(`#view=${bad}`), bad).toBeNull();
    expect(encodeViewLink({ exp: { t: 0, mode: 'all' } })).toBe('');
    // 아주 작은 분해도 1%로 남긴다(링크를 열면 분해 막대가 열린 채)
    expect(encodeViewLink({ exp: { t: 0.001, mode: 'step' } })).toBe('view=exp:1,step');
    // 카메라와 함께(예전 앱은 모르는 열쇠 exp를 건너뛰고 카메라만 쓴다)
    expect(decodeViewLink('#view=cam:1,2,3,50,0.5,-0.25,o;exp:60,all')).toMatchObject({ cam: { projection: 'orthographic' }, exp: { t: 0.6, mode: 'all' } });
  });

  it('분해 방향: 축 하나(x·y·z)면 셋째 값으로 담고 되읽는다, 사방·없는 값·모르는 값은 담지 않고 사방으로 읽는다', () => {
    expect(encodeViewLink({ exp: { t: 0.6, mode: 'step', axis: 'z' } })).toBe('view=exp:60,step,z');
    expect(encodeViewLink({ exp: { t: 0.25, mode: 'all', axis: 'x' } })).toBe('view=exp:25,all,x');
    for (const axis of ['x', 'y', 'z'] as const) expect(decodeViewLink(`#${encodeViewLink({ exp: { t: 0.5, mode: 'step', axis } })}`)).toEqual({ exp: { t: 0.5, mode: 'step', axis } });
    // 사방(축 없음)은 예전 링크와 같은 꼴
    expect(encodeViewLink({ exp: { t: 0.6, mode: 'step' } })).toBe('view=exp:60,step');
    expect(decodeViewLink('#view=exp:60,step')).toEqual({ exp: { t: 0.6, mode: 'step' } });
    expect('axis' in decodeViewLink('#view=exp:60,step')!.exp!).toBe(false);
    // 모르는 축·대문자·빈 값은 건너뛴다(사방)
    for (const odd of ['exp:60,step,w', 'exp:60,step,X', 'exp:60,step,', 'exp:60,all,free']) expect(decodeViewLink(`#view=${odd}`)!.exp!.axis, odd).toBeUndefined();
    // 방식 없이 축만은 셋째 자리가 아니라 방식 자리라 단계별·사방
    expect(decodeViewLink('#view=exp:60,z')).toEqual({ exp: { t: 0.6, mode: 'step' } });
    // 다른 열쇠와 함께
    expect(decodeViewLink('#view=cam:1,2,3,50,0.5,-0.25,p;sel:0/2;exp:80,all,y')).toMatchObject({ sel: ['0/2'], exp: { t: 0.8, mode: 'all', axis: 'y' } });
  });

  it('화면 방향(sx·sy·sp): 셋째 값 뒤에 방향을 정한 카메라 각(yaw·pitch, 유효 숫자 7자리)을 담고 되읽는다, 각이 없거나 틀리면 방향만', () => {
    const view = { yaw: Math.PI / 4, pitch: Math.PI / 6 };
    expect(encodeViewLink({ exp: { t: 0.6, mode: 'step', axis: 'sx', view } })).toBe('view=exp:60,step,sx,0.7853982,0.5235988');
    for (const axis of ['sx', 'sy', 'sp'] as const) {
      const back = decodeViewLink(`#${encodeViewLink({ exp: { t: 0.5, mode: 'all', axis, view } })}`)!;
      expect(back.exp!.axis).toBe(axis);
      expect(back.exp!.view!.yaw).toBeCloseTo(view.yaw, 6);
      expect(back.exp!.view!.pitch).toBeCloseTo(view.pitch, 6);
    }
    // 장면 축에는 각을 담지 않고(받아도 버린다), 화면 방향이라도 각을 모르면 방향만(받는 쪽이 링크의 카메라로 정한다)
    expect(encodeViewLink({ exp: { t: 0.6, mode: 'step', axis: 'z', view } })).toBe('view=exp:60,step,z');
    expect(decodeViewLink('#view=exp:60,step,z,0.1,0.2')).toEqual({ exp: { t: 0.6, mode: 'step', axis: 'z' } });
    expect(encodeViewLink({ exp: { t: 0.6, mode: 'step', axis: 'sy' } })).toBe('view=exp:60,step,sy');
    for (const odd of ['exp:60,step,sy', 'exp:60,step,sy,0.5', 'exp:60,step,sy,a,0.5', 'exp:60,step,sy,,0.5']) {
      const r = decodeViewLink(`#view=${odd}`)!;
      expect(r.exp, odd).toEqual({ t: 0.6, mode: 'step', axis: 'sy' });
    }
    // 카메라와 함께(카메라를 돌린 뒤 복사한 링크도 분해 방향은 담긴 각 그대로)
    expect(decodeViewLink('#view=cam:1,2,3,50,1,0.2,p;exp:70,step,sp,-0.5,0.25')).toMatchObject({ cam: { yaw: 1, pitch: 0.2 }, exp: { t: 0.7, mode: 'step', axis: 'sp', view: { yaw: -0.5, pitch: 0.25 } } });
  });

  it('516차: 끈 표현 PMI(pmi:) — 맨 앞 off와 PMI 탭 차례 번호 · 범위를 담고 되읽는다, 빈 값은 모두 켬, 꼴이 틀리면 그 칸만 버린다', () => {
    const v: ViewLink = { pmi: { off: true, hid: [[0, 0], [2, 5]] } };
    expect(encodeViewLink(v)).toBe('view=pmi:off,0,2-5');
    expect(decodeViewLink('#view=pmi:off,0,2-5')).toEqual(v);
    expect(decodeViewLink('#view=pmi:3')).toEqual({ pmi: { off: false, hid: [[3, 3]] } });
    expect(decodeViewLink('#view=pmi:off')).toEqual({ pmi: { off: true, hid: [] } });
    expect(decodeViewLink('#view=pmi:')).toEqual({ pmi: { off: false, hid: [] } });
    // 모두 켜져 있으면 담지 않는다(받는 쪽은 pmi가 없으면 모두 켬)
    expect(encodeViewLink({ pmi: { off: false, hid: [] } })).toBe('');
    // off는 맨 앞만, 음수 · 글자 · 빈 조각 · 틀린 범위는 꼴이 틀림 — 버린 칸 pmi(앱이 「일부를 읽지 못했습니다」), 다른 칸은 그대로
    for (const bad of ['pmi:1,off', 'pmi:-1', 'pmi:a', 'pmi:1,', 'pmi:1--2', 'pmi:off,off']) {
      const dropped: string[] = [];
      const r = decodeViewLink(`#view=cam:1,2,3,50,0.5,-0.25,p;${bad}`, dropped);
      expect([r?.pmi, !!r?.cam, dropped], bad).toEqual([undefined, true, ['pmi']]);
    }
  });
  it('517차: 고른 · 격리한 표현 PMI(psel · piso · pdim) — PMI 탭 차례 번호 · 범위를 담고 되읽는다, iso:1 · dim:1은 고른 PMI만으로도, 꼴이 틀리면 그 칸만 버린다', () => {
    const v: ViewLink = { iso: true, psel: [[0, 0], [2, 5]] };
    expect(encodeViewLink(v)).toBe('view=iso:1;psel:0,2-5');
    expect(decodeViewLink('#view=iso:1;psel:0,2-5')).toEqual(v);
    // 고른 것과 다른 격리: 나무 낱말과 PMI 번호를 함께, PMI만이면 PMI 칸만
    expect(encodeViewLink({ sel: ['0/1'], iso: ['0/0'], piso: [[1, 1]] })).toBe('view=sel:0/1;iso:0/0;piso:1');
    expect(decodeViewLink('#view=pdim:3-4')).toEqual({ pdim: [[3, 4]] });
    expect(decodeViewLink('#view=sel:0/0;dim:1;psel:0')).toEqual({ sel: ['0/0'], dim: true, psel: [[0, 0]] });
    // 고른 것이 없는 iso:1은 예전처럼 버린다
    expect(decodeViewLink('#view=cam:1,2,3,50,0.5,-0.25,p;iso:1')?.iso).toBeUndefined();
    // 빈 범위는 담지 않는다
    expect(encodeViewLink({ psel: [], piso: [] })).toBe('');
    for (const bad of ['psel:', 'psel:off', 'piso:-1', 'pdim:a', 'psel:1,', 'piso:1--2']) {
      const dropped: string[] = [];
      const r = decodeViewLink(`#view=cam:1,2,3,50,0.5,-0.25,p;${bad}`, dropped);
      const key = bad.slice(0, bad.indexOf(':')) as 'psel' | 'piso' | 'pdim';
      expect([r?.[key], !!r?.cam, dropped], bad).toEqual([undefined, true, [key]]);
    }
  });

  it('520차: 값을 적은 장면 단위(unit:mm · inch · m)를 다른 칸 뒤에 담고 되읽는다, 다른 칸 없이는 담지 않고 그 칸만으로는 링크가 아니며, 모르는 값은 그 칸만 버린다', () => {
    const v: ViewLink = { cam: { target: [1, 2, 3], distance: 50, yaw: 0.5, pitch: -0.25, projection: 'perspective' }, unit: 'mm' };
    expect(encodeViewLink(v)).toBe('view=cam:1,2,3,50,0.5,-0.25,p;unit:mm');
    expect(decodeViewLink('#view=cam:1,2,3,50,0.5,-0.25,p;unit:mm')).toEqual(v);
    expect([encodeViewLink({ unit: 'inch' }), decodeViewLink('#view=unit:m')]).toEqual(['', null]);
    const dropped: string[] = [];
    expect([decodeViewLink('#view=sec:0,0,1,5;unit:ft', dropped), dropped]).toEqual([{ sec: { normal: [0, 0, 1], offset: 5 } }, ['unit']]);
  });
});

describe('149차: 열린 문서에 받은 보기 링크의 격리(README 「보기 링크」 — 링크에 격리가 없으면 앞서 한 격리를 풉니다)', () => {
  it('고른 것이 없거나 이 문서에서 자리 낱말이 풀리지 않는 링크도 격리가 없으면 앞서 한 이것만 보기·나머지 흐리게를 풀고, 고른 것이 풀린 링크는 그대로(고른 뒤 풀고 iso:1이면 다시 격리)', async () => {
    // app.ts 원문 applyViewLink 몸통을 잘라 실제 링크 풀기·자리 낱말 풀기로 돌린다(앱 전체는 시험에서 띄우지 않는다 — 낱말 모듈 받기만 받은 모듈로 바꿈).
    // 224차: 낱말 모듈은 linker(받지 못하면 알림과 「다시 시도」를 띄우고 undefined — loadfail224)로 받는다 — 가짜 this의 linker가 받은 모듈(또는 받지 못함)을 준다
    const app = readFileSync(join(__dirname, '../../src/app/app.ts'), 'utf8');
    // 225차: 다 걸었으면 true를 돌려준다(주소의 보기 안내는 그때만 — loadfail225). 445차: 고른 것이 풀리지 않으면 'missing'(viewnotice445)
    // 446차: 고른 것 낱말 일부만 풀리면 'partial'(viewpartial446)
    const body = /\n {2}async applyViewLink\(link: ViewLink\): Promise<boolean \| 'missing' \| 'partial' \| undefined> \{\n([\s\S]*?)\n {2}\}\n/.exec(app)?.[1];
    expect(body).toContain('const sel = await this.linker(() => this.applyViewLink(link));');
    expect(body).toContain('if (!sel || this.doc !== d) return;');
    expect(body).toContain('const r = link.sel ? sel.resolveTokens(d.products, link.sel, skip) : null;');
    type Run = (this: object, link: ViewLink | null, screenAxis: () => boolean, reveal: typeof revealKey, label: typeof multiLabel) => Promise<void>;
    const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor as new (...args: string[]) => Run;
    const run = new AsyncFunction('link', 'screenAxis', 'revealKey', 'multiLabel', body!);
    const apply = async (hash: string, start: 'hide' | 'dim' | null, fails = false): Promise<[string, string]> => {
      const log: string[] = [];
      const d = { products: tree, vis: { isolated: start === 'hide' ? new Set(['m0']) : null as Set<string> | null }, dim: start === 'dim' ? new Set(['m0']) : null as Set<string> | null, explode: 0, expanded: new Set<string>() };
      const self = {
        doc: d,
        explodeOpen: false,
        viewer: { setProjection: () => {}, setCamera: () => {}, getCamera: () => ({}), setSection: () => log.push('단면') },
        toolbar: { refresh: () => {} },
        panel: { onSelection: () => {} },
        selectKey: (k: string) => log.push(`마디 ${k}`),
        selectBody: (b: string) => log.push(`몸체 ${b}`),
        selectItems: (ids: string[]) => log.push(`여러 개 ${ids.join(',')}`),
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
        linkInUnits: (_d: unknown, l: ViewLink) => ({ at: l, k: 1 }),
        // 앱 unisolate처럼 격리가 없으면 아무것도 하지 않는다
        unisolate: () => {
          if (!d.vis.isolated && !d.dim) return;
          d.vis.isolated = null;
          d.dim = null;
          log.push('격리 풀기');
        },
        isolateSelection: () => {
          d.vis.isolated = new Set(['고른 것']);
          log.push('격리');
          return true;
        },
        // 앱 linker 꼴: 받으면 낱말 모듈, 받지 못하면 알림(다시 시도는 링크를 처음부터 다시 적용)을 띄우고 undefined
        linker: (retry: () => unknown) => {
          if (!fails) return Promise.resolve({ fileSkip, resolveTokens });
          log.push(`알림(다시 시도 ${typeof retry})`);
          return Promise.resolve(undefined);
        },
      };
      await run.call(self, decodeViewLink(hash), () => false, revealKey, multiLabel);
      return [log.join(' · '), d.vis.isolated ? [...d.vis.isolated].join(',') : d.dim ? '흐리게' : '없음'];
    };
    const cam = 'cam:1,2,3,50,0.5,-0.25,p';
    expect([
      await apply(`#view=${cam}`, 'hide'),
      await apply('#view=sec:0,0,1,5', 'hide'),
      await apply(`#view=${cam}`, 'dim'),
      // 이 문서에 없는 자리 낱말(다른 파일의 링크 등)
      await apply('#view=sel:5', 'hide'),
      // 격리를 담았지만 격리할 것이 풀리지 않으면 앞 격리 그대로(바꾸지 않음)
      await apply('#view=sel:5;iso:1', 'hide'),
      await apply('#view=sel:0/7', 'hide'),
      await apply('#view=sel:0/6.2;iso:1', 'hide'),
      await apply(`#view=${cam}`, null),
    ]).toEqual([
      ['격리 풀기', '없음'],
      ['단면 · 격리 풀기', '없음'],
      ['격리 풀기', '없음'],
      ['격리 풀기', '없음'],
      ['', 'm0'],
      ['마디 0/7 · 격리 풀기', '없음'],
      ['몸체 b2 · 격리 풀기 · 격리', '고른 것'],
      ['', '없음'],
    ]);
    // 224차: 낱말 모듈을 받지 못하면 알림만 — 고른 것·격리는 그대로(앞 격리를 풀지도 다시 걸지도 않음), 단면·카메라는 이미 걸렸다
    expect([await apply('#view=sel:0/7', 'hide', true), await apply('#view=sec:0,0,1,5;sel:0/6.2;iso:1', 'dim', true)]).toEqual([
      ['알림(다시 시도 function)', 'm0'],
      ['단면 · 알림(다시 시도 function)', '흐리게'],
    ]);
  });
});
