// @vitest-environment jsdom
/**
 * 555차: 조립 파일과 부품 파일 여럿을 이어 연다(src/join.ts) — ZIP 안의 것과 함께 고른 것. 자리 · 부피 · 단위는 손셈과 견준다.
 * 외부 참조 꼴은 outside554.test.ts와 같은 합성 파일이다(실제 CAD 파일 아님).
 */
import { Blob as NodeBlob, File as NodeFile } from 'node:buffer';
import { gzipSync } from 'node:zlib';
import { afterAll, describe, expect, it, vi } from 'vitest';
import type { Mesh3d } from 'opencad-viewer3d/types';
import { StepApp } from '../../src/app/app';
import { bundleStep } from '../../src/app/bundle';
import { ParseCancelled } from '../../src/app/client';
import { stepFaceIndex, stepPmi } from '../../src/app/doc';
import { entityOf, idText } from '../../src/app/entityid';
import { stepEntries } from '../../src/archive';
import { parseStepFile } from '../../src/app/job';
import { stepToMeshFile } from '../../src/convert/meshjob';
import { openNotice } from '../../src/app/opennotice';
import type { StepMeta, StepProductNode } from '../../src/scene';
import { translate } from '../../site/i18n.mjs';
import { asm, assembly, away, part } from '../asmText';
import { cube, StepText } from '../stepText';
import { makeZip } from '../zipText';

// jsdom의 File · Blob에는 arrayBuffer가 없다
vi.stubGlobal('Blob', NodeBlob);
vi.stubGlobal('File', NodeFile);
afterAll(() => vi.unstubAllGlobals());

const SR = 'SHAPE_REPRESENTATION';
const F = (s: string): string => `\u2068${s}\u2069`;

/** 그물들의 세계 좌표 상자 → [최소 x y z, 크기 x y z](소수 셋째 자리까지) */
function boundsOf(meshes: readonly Mesh3d[]): number[] {
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (const { positions: p, matrix: m, origin: o } of meshes)
    for (let i = 0; i < p.length; i += 3) {
      const v = [0, 1, 2].map((k) => p[i + k]! + (o?.[k] ?? 0));
      for (let k = 0; k < 3; k++) {
        const x = m ? m[k]! * v[0]! + m[k + 4]! * v[1]! + m[k + 8]! * v[2]! + m[k + 12]! : v[k]!;
        lo[k] = Math.min(lo[k]!, x);
        hi[k] = Math.max(hi[k]!, x);
      }
    }
  const r = (x: number) => Math.round(x * 1000) / 1000 + 0;
  return [...lo.map(r), ...hi.map((x, k) => r(x - lo[k]!))];
}
type Entry = [name: string, step: StepText | string | Uint8Array];
const bytes = (x: Entry[1]): Uint8Array => (x instanceof Uint8Array ? x : new TextEncoder().encode(typeof x === 'string' ? x : x.toString()));
const zip = (list: readonly Entry[]): Uint8Array => makeZip(list.map(([name, x]) => ({ name, data: bytes(x) })));
/** 나무 → 「이름[→모자란 파일][상자](아래)」. 상자는 최소와 크기 */
const open = async (list: readonly Entry[]) => {
  const { scene, source } = await parseStepFile('묶음.zip', zip(list));
  const box = (n: StepProductNode): string => (n.meshIds.length ? `[${boundsOf(scene.meshes.filter((m) => n.meshIds.includes(m.id))).join(' ')}]` : '');
  const tree = (n: StepProductNode): string => `${n.name}${n.files ? `→${n.files.map((x) => x.name).join('·')}` : ''}${box(n)}${n.children.length ? `(${n.children.map(tree).join(' ')})` : ''}`;
  const meta = scene.meta as unknown as StepMeta;
  return { scene, source, meta, tree: meta.products.map(tree).join(' | '), warnings: scene.warnings ?? [] };
};

describe('555차 조립과 부품 파일 잇기: 자리와 단위(손셈)', () => {
  it('mm 조립에 인치 부품 둘과 이 파일에 든 판: 자리 · 크기가 손셈과 같고, 같은 부품은 그물을 함께 쓴다', async () => {
    const got = await open([
      ['조립.stp', asm('기계', (w, c) => {
        const bolt = away(w, c, '볼트', 'bolt.stp');
        return [[w.product('판', [cube(w, 10).solid], c), [0, 0, 0]], [bolt, [20, 0, 0]], [bolt, [100, 5, 0], [0, 1, 0]]];
      })],
      ['bolt.stp', part('M6', 1, 'inch')],
    ]);
    // 1 in = 25.4 mm. 둘째 자리는 z축으로 90° 돌아 x가 −y 쪽: x 100−25.4 ~ 100, y 5 ~ 30.4
    expect(got.tree).toBe('기계(판[0 0 0 10 10 10] 볼트[20 0 0 25.4 25.4 25.4] 볼트[74.6 5 0 25.4 25.4 25.4])');
    expect(got.warnings).toEqual([]);
    const [, a, b] = got.scene.meshes;
    expect(a!.positions).toBe(b!.positions);
    expect([got.source!.entry, got.scene.name, got.scene.units]).toEqual(['조립.stp', '조립.stp', 'mm']);
    expect(got.meta.joined!.map((x) => [x.name, x.base > 0])).toEqual([['조립.stp', false], ['bolt.stp', true]]);
    const note = openNotice(got.warnings, got.meta.joined)!;
    expect(note).toEqual({ text: `조립 ${F('조립.stp')}에 부품 파일 1개를 이어 열었습니다`, ms: 5000, kind: 'info' });
    for (const lang of ['en', 'de', 'ja', 'zh-CN'] as const) expect(translate(note.text, lang)).not.toMatch(/부품|이어/);
  });

  it('세 겹: 인치 하위 조립이 또 다른 파일의 mm 부품을 두 자리에 — 하위 조립에 적힌 빈 구조 대신 그 파일의 것', async () => {
    const got = await open([
      ['p/축.stp', part('축', 2)],
      ['p/sub.stp', asm('기어 상자', (w, c) => {
        const axle = away(w, c, '축', '축.stp');
        return [[axle, [1, 0, 0]], [axle, [0, 2, 0]]];
      }, 'inch')],
      ['top.stp', asm('기계', (w, c) => {
        // 조립 파일에도 하위 조립의 구조가 적혔지만 형상은 없다
        const sub = away(w, c, '기어 상자', 'sub.stp', 'p/sub.stp');
        const inner = w.product('축(자리만)', [], c, SR);
        w.place(sub, inner, w.ax2([0, 0, 0]), 'x');
        return [[sub, [100, 0, 0]]];
      })],
    ]);
    expect(got.tree).toBe('기계(기어 상자(축[125.4 0 0 2 2 2] 축[100 50.8 0 2 2 2]))');
    expect([got.warnings, got.meta.joined!.map((x) => x.name)]).toEqual([[], ['top.stp', 'sub.stp', '축.stp']]);
  });

  it('파일을 따로 하나로 적은 조립과 같은 그림: 삼각형 · 상자 · 면 수', async () => {
    const one = new StepText();
    const c = one.context();
    const inch = one.context('inch');
    const bolt = one.product('볼트', [cube(one, 1).solid], inch);
    assembly(one, c, '기계', [[bolt, [20, 0, 0]], [bolt, [60, 0, 0]]]);
    const whole = await parseStepFile('a.stp', bytes(one));
    const got = await open([
      ['a.stp', asm('기계', (w, x) => {
        const b = away(w, x, '볼트', 'bolt.stp');
        return [[b, [20, 0, 0]], [b, [60, 0, 0]]];
      })],
      ['bolt.stp', part('볼트', 1, 'inch')],
    ]);
    const stats = (m: StepMeta) => [m.stats.solids, m.stats.faces, m.stats.triangles, m.stats.instances];
    expect(stats(got.meta)).toEqual(stats(whole.scene.meta as unknown as StepMeta));
    expect(got.scene.bounds).toEqual(whole.scene.bounds);
  });
});

describe('555차 조립과 부품 파일 잇기: 이름 맞추기', () => {
  const one = (file: string, at?: string) => asm('기계', (w, c) => [[away(w, c, '볼트', file, at), [10, 0, 0]]]);
  const hit = '기계(볼트[10 0 0 3 3 3])';
  it.each<[string, string, string | undefined, string]>([
    ['대소문자', 'BOLT.STP', undefined, 'bolt.stp'],
    ['한글 조합(NFD ↔ NFC)', '볼트.stp'.normalize('NFC'), undefined, '볼트.stp'.normalize('NFD')],
    ['다른 STEP 확장자', 'bolt.step', undefined, 'bolt.stp'],
    ['형식을 따로 적은 이름', 'bolt', undefined, 'bolt.stp'],
    ['이름은 문서 번호, 위치에 파일', 'DOC-7', 'file:///C:/cad/bolt%20M6.stp', 'bolt M6.stp'],
    ['Windows 경로', 'C:\\\\cad\\\\parts\\\\bolt.stp', '', 'x/bolt.stp'],
  ])('%s', async (_, file, at, given) => {
    expect((await open([['a.stp', one(file, at)], [given, part('볼트', 3)]])).tree).toBe(hit);
  });

  it('압축된 부품(.stp.gz)도, 같은 이름이 여러 폴더에 있으면 적힌 경로 — 없으면 조립과 같은 폴더', async () => {
    expect((await open([['a.stp', one('bolt.stp')], ['bolt.stp.gz', new Uint8Array(gzipSync(bytes(part('볼트', 3))))]])).tree).toBe(hit);
    const two: Entry[] = [['m6/bolt.stp', part('볼트', 3)], ['m8/bolt.stp', part('볼트', 4)]];
    expect((await open([...two, ['a.stp', one('bolt.stp', 'm6/bolt.stp')]])).tree).toBe(hit);
    expect((await open([...two, ['a.stp', one('bolt.stp', '..\\\\m8\\\\bolt.stp')]])).tree).toBe('기계(볼트[10 0 0 4 4 4])');
    expect((await open([...two, ['m6/a.stp', one('bolt.stp')]])).tree).toBe(hit);
    expect((await open([...two, ['m8/a.stp', one('bolt.stp')]])).tree).toBe('기계(볼트[10 0 0 4 4 4])');
  });

  it('받지 않은 부품은 전처럼 이름으로, 쓰지 않은 파일 · STEP이 아니거나 깨진 파일도 이름으로 알린다', async () => {
    const lost = asm('기계', (w, c) => [[away(w, c, '볼트', 'bolt.stp'), [10, 0, 0]], [away(w, c, '너트', 'nut.stp'), [0, 0, 0]], [away(w, c, '원본', 'part.prt'), [0, 0, 0]], [away(w, c, '벽', 'wall.stp'), [0, 0, 0]]]);
    const ifc = part('벽', 1).toString('w.stp', 'IFC4');
    const got = await open([['a.stp', lost], ['bolt.stp', part('볼트', 3)], ['part.stp', part('딴것', 1)], ['wall.stp', ifc], ['글.stp', 'STEP이 아닌 글']]);
    expect(got.tree).toBe('기계(볼트[10 0 0 3 3 3] 너트→nut.stp 원본→part.prt 벽→wall.stp)');
    expect(got.warnings).toEqual([
      `이 조립이 쓰지 않은 파일 1개: ${F('part.stp')}`,
      `STEP 형상을 읽지 못해 잇지 않은 파일 2개: ${F('글.stp')}, ${F('wall.stp')}`,
      `형상이 다른 파일에 있는 부품 3종은 그리지 못했습니다 — 조립과 부품 파일을 함께 열면(또는 한 ZIP으로) 제자리에 놓습니다. 부품 → 파일: ${F('너트')} → ${F('nut.stp')}, ${F('원본')} → ${F('part.prt')}, ${F('벽')} → ${F('wall.stp')}`,
    ]);
    for (const lang of ['en', 'de', 'ja', 'zh-CN'] as const) for (const w of got.warnings) expect(translate(w, lang)).not.toMatch(/파일|조립|부품/);
  });

  it('조립이 아닌 파일 여럿, 도면 · 자기 자신만 가리키는 단품은 전처럼 가장 큰 것 하나', async () => {
    const drawn = part('판', 5, 'mm', (w, p) => {
      const doc = w.add('DOCUMENT_FILE', `'bolt.stp','','',#${w.add('DOCUMENT_TYPE', `''`)},'',$`);
      w.add('APPLIED_DOCUMENT_REFERENCE', `#${doc},'',(#${p.pd})`);
    });
    for (const a of [part('판', 5), drawn, one('a.stp')]) {
      const got = await open([['a.stp', a], ['bolt.stp', part('볼트', 3)]]);
      expect(got.meta.joined).toBeUndefined();
      expect(got.warnings[0]).toMatch(/^ZIP 안 STEP 파일 2개 가운데 가장 큰 /);
    }
  });
});

describe('555차 조립과 부품 파일 잇기: 부품 파일의 꼴', () => {
  it('제품이 여럿이면 번호 · 이름이 같은 것을, 못 가리면 모두를 그 부품 아래에. 쓰지 않은 제품은 그리지 않고 알린다', async () => {
    const many = new StepText();
    const c = many.context();
    many.product('너트', [cube(many, 2).solid], c);
    many.product('볼트', [cube(many, 3).solid], c);
    const use = (name: string) => asm('기계', (w, x) => [[away(w, x, name, 'set.stp'), [10, 0, 0]]]);
    const named = await open([['a.stp', use('볼트')], ['set.stp', many]]);
    expect(named.tree).toBe('기계(볼트[10 0 0 3 3 3])');
    expect(named.warnings).toEqual([`부품 파일에 함께 들었지만 이 조립이 쓰지 않은 제품 1개: ${F('너트')}`]);
    expect((await open([['a.stp', use('묶음')], ['set.stp', many]])).tree).toBe('기계(묶음(너트[10 0 0 2 2 2] 볼트[10 0 0 3 3 3]))');
  });

  it('제품 구조 없이 표현만 든 부품 파일, 한 파일을 가리키는 서로 다른 부품 둘', async () => {
    const bare = new StepText();
    bare.add('ADVANCED_BREP_SHAPE_REPRESENTATION', `'',(#${cube(bare, 3).solid}),#${bare.context()}`);
    const two = asm('기계', (w, c) => [[away(w, c, '볼트', 'b.stp'), [10, 0, 0]], [away(w, c, '여분 볼트', 'b.stp'), [0, 10, 0]]]);
    const want = '기계(볼트[10 0 0 3 3 3] 여분 볼트[0 10 0 3 3 3])';
    expect((await open([['a.stp', two], ['b.stp', bare]])).tree).toBe(want);
    const got = await open([['a.stp', two], ['b.stp', part('B', 3)]]);
    expect(got.tree).toBe(want);
    expect(got.scene.meshes[0]!.positions).toBe(got.scene.meshes[1]!.positions);
  });

  it('서로 부품으로 가리키는 파일은 한쪽만 잇고 그렇다고 알린다(멈추지 않는다)', async () => {
    const loop = (name: string, other: string) => asm(name, (w, c) => [[w.product(`${name} 판`, [cube(w, 1).solid], c), [0, 0, 0]], [away(w, c, other, `${other}.stp`), [10, 0, 0]]]);
    const got = await open([['A.stp', loop('A', 'B')], ['B.stp', loop('B', 'A')]]);
    expect(got.tree).toBe('A(A 판[0 0 0 1 1 1] B(B 판[10 0 0 1 1 1] A→A.stp))');
    expect(got.warnings.slice(0, 1)).toEqual([`파일들이 서로를 부품으로 가리켜 한쪽만 이었습니다: ${F('B.stp')} → ${F('A.stp')}`]);
  });

  it('셋째 판의 이름(ANCHOR · REFERENCE): 부품과 그 자리 배치까지 다른 파일의 개체로', async () => {
    const w = part('볼트', 3);
    const text = w.toString();
    const id = (re: RegExp): number => Number(re.exec(text)![1]);
    const pd = id(/#(\d+)=PRODUCT_DEFINITION\(/);
    const [, rep, items] = /#(\d+)=ADVANCED_BREP_SHAPE_REPRESENTATION\('볼트',\(([^)]*)\)/.exec(text)!;
    const origin = items!.split(',').at(-1)!;
    const boltFile = text.replace("'2;1'", "'4;1'").replace('DATA;', `ANCHOR;\n<it's;볼트>=#${pd};\n<rep>=#${rep};\n<at>=${origin};\nENDSEC;\nDATA;`);
    const a = new StepText();
    const c = a.context();
    const at = a.ax2([10, 0, 0]);
    const root = a.product('기계', [at], c, SR);
    a.place(root, { pd: 90001, rep: 90002, origin: 90003 }, at, '하나');
    const asmFile = a.toString().replace("'2;1'", "'4;1'").replace('DATA;', `REFERENCE;\n#90001=<bolt.stp#it's;%EB%B3%BC%ED%8A%B8>;\n#90002=<bolt.stp#rep>;\n#90003=<bolt.stp#at>;\nENDSEC;\nDATA;`);
    const got = await open([['a.stp', asmFile], ['bolt.stp', boltFile]]);
    expect([got.tree, got.warnings]).toEqual(['기계(볼트[10 0 0 3 3 3])', []]);
  });

  it('번호가 아주 큰 파일 여럿(더하면 앱의 한도를 넘음)과 깨진 참조: 다른 파일의 개체로 이어지지 않는다', async () => {
    /** 모든 번호를 k만큼 민 글 */
    const shift = (w: StepText, k: number): string => w.toString().replace(/#(\d+)/g, (_, n: string) => `#${Number(n) + k}`);
    const two = asm('기계', (w, c) => [[away(w, c, '볼트', 'b.stp'), [10, 0, 0]], [away(w, c, '너트', 'n.stp'), [0, 0, 0]]]);
    const got = await open([['a.stp', shift(two, 4_000_000_000)], ['b.stp', shift(part('볼트', 3), 4_100_000_000)], ['n.stp', part('너트', 2)]]);
    expect(got.tree).toBe('기계(볼트[10 0 0 3 3 3] 너트[0 0 0 2 2 2])');
    // 조립의 입체 하나가 없는 번호를 가리킨다 — 이은 부품의 개체가 그 자리에 끼지 않는다
    const w = asm('기계', (x, c) => [[away(x, c, '볼트', 'b.stp'), [10, 0, 0]], [x.product('빈 판', [cube(x, 7).solid], c), [0, 0, 0]]]).toString();
    const max = Math.max(...[...w.matchAll(/#(\d+)=/g)].map((m) => Number(m[1])));
    const broken = w.replace(/(=MANIFOLD_SOLID_BREP\('[^']*'),#\d+/, `$1,#${max + 200}`);
    expect((await open([['a.stp', broken], ['b.stp', part('볼트', 3)]])).tree).toBe('기계(볼트[10 0 0 3 3 3] 빈 판)');
  });

  it('끊긴 부품 파일은 이은 만큼 보이고 이름으로 알린다', async () => {
    const cut = part('볼트', 3).toString().replace(/ENDSEC;\nEND-ISO-10303-21;\n$/, '');
    const got = await open([['a.stp', asm('기계', (w, c) => [[away(w, c, '볼트', 'b.stp'), [10, 0, 0]]])], ['b.stp', cut]]);
    expect(got.tree).toBe('기계(볼트[10 0 0 3 3 3])');
    expect(got.warnings).toContain(`중간에 끊긴 파일 1개: ${F('b.stp')}`);
  });
});

describe('555차 조립과 부품 파일 잇기: 색 · 속성', () => {
  it('부품 파일의 색 · 재질 · 밀도가 따라오고, 두 파일에 같은 사용자 속성은 한 줄', async () => {
    const got = await open([
      ['a.stp', asm('기계', (w, c) => {
        const b = away(w, c, '볼트', 'b.stp');
        w.textProperty(b.pd, '도번', '', 'D-1', c);
        w.textProperty(b.pd, '구매처', '', '가나', c);
        return [[b, [10, 0, 0]]];
      })],
      ['b.stp', part('볼트', 3, 'mm', (w, p, c) => {
        w.textProperty(p.pd, '도번', '', 'D-1', c);
        w.density(p.pd, 7850, c);
        const solid = Number(/#(\d+)=MANIFOLD_SOLID_BREP/.exec(w.toString())![1]);
        w.color(solid, [1, 0, 0]);
      })],
    ]);
    const bolt = got.meta.products[0]!.children[0]!;
    expect(bolt.props).toMatchObject({ density: 7850, items: [['도번', 'D-1'], ['구매처', '가나']] });
    const m = got.scene.meshes[0]!;
    expect([...(m.color ?? m.colors!.slice(0, 4))].slice(0, 3)).toEqual([1, 0, 0]);
  });
});

describe('555차 함께 고른 파일들(app/bundle.ts · app.ts openFiles)', () => {
  const file = (name: string, x: Entry[1]) => new File([bytes(x) as BlobPart], name);
  const two = () => asm('기계', (w, c) => [[away(w, c, '볼트', 'bolt.stp'), [10, 0, 0]], [away(w, c, '너트', 'nut.stp'), [0, 0, 0]]]);

  it('이은 파일만 담은 ZIP 하나로 — 다시 열어도 같은 조립, 쓰지 않은 파일은 담지 않고 이름만. 고른 ZIP 안의 부품 · 압축된 부품도', async () => {
    const got = (await bundleStep([
      file('조립.stp', two()),
      file('딴것.stp', part('딴것', 9)),
      file('BOLT.stp.gz', new Uint8Array(gzipSync(bytes(part('볼트', 3))))),
      file('부품.zip', zip([['p/nut.stp', part('너트', 2)], ['p/읽어 보기.txt', '글']])),
    ]))!;
    expect([got.name, got.notes]).toEqual(['조립.zip', [`이 조립이 쓰지 않은 파일 1개: ${F('딴것.stp')}`]]);
    const buf = new Uint8Array(await got.blob.arrayBuffer());
    expect(new TextDecoder('latin1').decode(buf)).not.toContain(Buffer.from('딴것').toString('latin1'));
    // 표준 도구로도 풀리는 ZIP(이름 · CRC)
    const { scene, source } = await parseStepFile(got.name, buf);
    expect([scene.warnings, scene.meshes.length, source!.entry]).toEqual([[], 2, '조립.stp']);
    expect(boundsOf(scene.meshes)).toEqual([0, 0, 0, 13, 3, 3]);
  });

  it('조립이 없으면 null, 이름이 같은 두 파일(다른 폴더에서 끌어 옴)도 담는다', async () => {
    expect(await bundleStep([file('a.stp', part('a', 1)), file('b.stp', part('b', 1))])).toBeNull();
    expect(await bundleStep([file('a.stp', two()), file('b.stp', part('b', 1))])).toBeNull();
    const got = (await bundleStep([file('a.stp', two()), file('bolt.stp', part('볼트', 3)), file('bolt.stp', part('볼트', 4)), file('nut.stp', part('너트', 2))]))!;
    expect(got.notes).toHaveLength(1);
    expect((await parseStepFile(got.name, new Uint8Array(await got.blob.arrayBuffer()))).scene.meshes).toHaveLength(2);
  });

  it('556차 부품 파일 더하기: 연 조립(파일 · 묶은 ZIP)에 모자란 것만 잇고, 더한 것이 더 큰 조립이어도 바꿔 열지 않는다. 이을 것이 없으면 null', async () => {
    const names = async (z: Blob): Promise<string[]> => stepEntries(new Uint8Array(await z.arrayBuffer())).map((e) => e.name);
    const first = (await bundleStep([file('a.stp', two()), file('bolt.stp', part('볼트', 3))], undefined, true))!;
    expect([first.name, await names(first.blob), first.notes]).toEqual(['a.zip', ['a.stp', 'bolt.stp'], []]);
    // 주소로 연 것처럼 이름에 .zip이 없어도 이미 이은 부품은 그대로
    for (const name of ['a.zip', 'download']) {
      const got = (await bundleStep([new File([first.blob], name), file('nut.stp', part('너트', 2))], undefined, true))!;
      expect([got.name, await names(got.blob)]).toEqual(['a.zip', ['a.stp', 'bolt.stp', 'nut.stp']]);
      expect((await parseStepFile(got.name, new Uint8Array(await got.blob.arrayBuffer()))).scene.meshes).toHaveLength(2);
    }
    // 이 조립을 부품으로 놓은 더 큰 조립을 함께 골라도
    const top = file('공장.stp', asm('공장', (w, c) => [[away(w, c, '기계', 'a.stp'), [0, 0, 0]], [away(w, c, '너트', 'nut.stp'), [9, 0, 0]]]));
    const kept = (await bundleStep([file('a.stp', two()), top, file('nut.stp', part('너트', 2))], undefined, true))!;
    expect([kept.name, kept.notes]).toEqual(['a.zip', [`이 조립이 쓰지 않은 파일 1개: ${F('공장.stp')}`]]);
    expect((await bundleStep([file('a.stp', two()), top, file('nut.stp', part('너트', 2))]))!.name).toBe('공장.zip');
    // 이미 이은 것 · 상관없는 것 · STEP이 아닌 것
    expect(await bundleStep([new File([first.blob], 'a.zip'), file('x.stp', part('x', 1)), file('y.txt', '글')], undefined, true)).toBeNull();
  });

  it('557차: 연 ZIP의 깨진 부품 파일은 이름이 같은 더한 파일로 바꾸고, 성한 파일은 바꾸지 않는다', async () => {
    const own = (bolt: Entry[1], nut: Entry[1]) => file('a.zip', zip([['a.stp', two()], ['bolt.stp', bolt], ['p/nut.stp', nut]]));
    const size = async (files: File[]) => {
      const got = await bundleStep(files, undefined, true);
      if (!got) return null;
      const { scene } = await parseStepFile(got.name, new Uint8Array(await got.blob.arrayBuffer()));
      return [boundsOf(scene.meshes), scene.meshes.length, got.notes];
    };
    // 볼트가 STEP이 아니다: 더한 볼트로(너트는 그대로), 바꾼 깨진 파일은 알리지 않는다
    expect(await size([own('글', part('너트', 2)), file('bolt.stp', part('볼트', 3))])).toEqual([[0, 0, 0, 13, 3, 3], 2, []]);
    // 읽히지만 제품도 형상도 없는 파일도 같다
    const none = new StepText();
    none.context();
    expect(await size([own(none, part('너트', 2)), file('bolt.stp', part('볼트', 3))])).toEqual([[0, 0, 0, 13, 3, 3], 2, []]);
    // 성한 볼트가 있으면 이름이 같은 것을 더해도 그대로 — 이을 것이 없다
    expect(await size([own(part('볼트', 1), part('너트', 2)), file('bolt.stp', part('볼트', 3))])).toBeNull();
    // 더한 것도 깨졌으면 전처럼
    expect(await size([own('글', part('너트', 2)), file('bolt.stp', '또 글')])).toBeNull();
    // 더하는 것이 아니면(함께 고른 것 · ZIP) 폴더가 다른 같은 이름으로 바꾸지 않는다
    const both = await open([['a.stp', asm('기계', (w, c) => [[away(w, c, '볼트', 'bolt.stp', 'm6/bolt.stp'), [10, 0, 0]], [away(w, c, '너트', 'nut.stp'), [0, 0, 0]]])], ['m6/bolt.stp', '글'], ['m8/bolt.stp', part('볼트', 4)], ['nut.stp', part('너트', 2)]]);
    expect(both.tree).toBe('기계(볼트→bolt.stp 너트[0 0 0 2 2 2])');
  });

  it('화면: 조립이면 묶은 ZIP을 알림과 함께 열고, 아니면 하나만, 읽지 못하면 까닭을 말하고 다른 것을 열지 않는다', async () => {
    const run = async (files: File[], bundle: (f: readonly File[]) => Promise<unknown>) => {
      const app = Object.assign(Object.create(StepApp.prototype) as object, { openSeq: 0, loadSeq: 0, abort: null, client: { cancel: vi.fn(), bundle }, setLoading: vi.fn(), openFile: vi.fn(async () => true), toast: vi.fn(), showError: vi.fn() });
      const ok = await StepApp.prototype.openFiles.call(app as unknown as StepApp, files);
      return { ok, opened: app.openFile.mock.calls as unknown as [File, boolean, undefined, string[] | undefined][], toast: app.toast.mock.calls, error: app.showError.mock.calls, loading: app.setLoading.mock.lastCall };
    };
    const all = [file('a.stp', two()), file('bolt.stp', part('볼트', 3)), file('x.stp', part('x', 1))];
    const joined = await run(all, (f) => bundleStep(f));
    expect([joined.ok, joined.toast, joined.opened.map(([f, keep, , notes]) => [f.name, keep, notes])]).toEqual([true, [], [['a.zip', true, [`이 조립이 쓰지 않은 파일 1개: ${F('x.stp')}`]]]]);
    const plain = await run(all.slice(1), (f) => bundleStep(f));
    expect([plain.opened.map(([f]) => f.name), plain.toast]).toEqual([['bolt.stp'], [[`한 번에 파일 하나만 엽니다 — ${F('bolt.stp')}을(를) 엽니다.`]]]);
    // 열 만한 것이 하나면 훑지 않는다
    const scan = vi.fn();
    expect([(await run([file('a.txt', 'x'), all[1]!], scan)).opened[0]![0].name, scan.mock.calls]).toEqual(['bolt.stp', []]);
    const failed = await run(all, () => Promise.reject(new RangeError('Array buffer allocation failed')));
    expect([failed.ok, failed.opened, failed.loading]).toEqual([false, [], [null]]);
    expect(failed.error[0]![0][0]).toBe(`${F('a.stp')}: 함께 고른 파일을 읽지 못했습니다.`);
    expect(failed.error[0]![0][1]).toContain('메모리');
    const gone = await run(all, () => Promise.reject(new ParseCancelled()));
    expect([gone.opened, gone.error]).toEqual([[], []]);
  });
});

describe('555차 이은 문서의 개체 번호 · 변환 쪽', () => {
  it('면 번호는 그 파일에 적힌 번호와 파일 이름으로 보이고, 번호를 촘촘히 한 파일도 원래 번호로', async () => {
    const bolt = part('볼트', 3);
    const own = Number(/#(\d+)=ADVANCED_FACE/.exec(bolt.toString())![1]);
    const got = await open([['a.stp', asm('기계', (w, c) => [[away(w, c, '볼트', 'bolt.stp'), [10, 0, 0]]])], ['bolt.stp', bolt]]);
    const faces = stepFaceIndex(got.scene)!;
    expect(idText(entityOf(faces.joined, faces.tables[0]!.stepIds[0]!))).toBe(`#${own} (${F('bolt.stp')})`);
    expect(entityOf([{ name: 'a', base: 0 }, { name: 'b', base: 100, ids: Uint32Array.of(7, 4_000_000_000) }], 101)).toEqual({ stepId: 4_000_000_000, file: 'b' });
    expect(idText(entityOf(undefined, 12))).toBe('#12');
  });

  it('부품 파일의 의미 PMI가 따라오고, 쓰지 않은 제품의 형상 · PMI는 없다', async () => {
    const many = new StepText();
    const c = many.context();
    const parts = ['볼트', '너트'].map((n) => many.product(n, [cube(many, 3).solid], c));
    parts.forEach((p, i) => {
      const pds = many.add('PRODUCT_DEFINITION_SHAPE', `'','',#${p.pd}`);
      many.add('DATUM', `'기준 ${i}','',#${pds},.F.,'${'AB'[i]}'`);
    });
    const got = await open([['a.stp', asm('기계', (w, x) => [[away(w, x, '볼트', 'set.stp'), [10, 0, 0]]])], ['set.stp', many]]);
    expect(got.scene.meshes).toHaveLength(1);
    expect(stepPmi(got.scene).semantic.map((x) => [x.value, x.file])).toEqual([['A', 'set.stp']]);
  });

  it('STL 변환: 조립 ZIP은 이은 조립을 바꾸고 그렇게 알린다', async () => {
    const r = await stepToMeshFile('묶음.zip', zip([['a.stp', asm('기계', (w, c) => [[away(w, c, '볼트', 'b.stp'), [10, 0, 0]], [away(w, c, '볼트 2', 'b.stp'), [0, 0, 0]]])], ['b.stp', part('볼트', 3)]]), 'stl');
    expect([r.triangles, r.warnings]).toEqual([24, [`조립 ${F('a.stp')}에 부품 파일 1개를 이어 열었습니다`]]);
  });
});
