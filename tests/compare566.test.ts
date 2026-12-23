/**
 * 566차: 두 판의 STEP 견주기(compareparts.ts · shapesame.ts · app/comparejob.ts) — 답을 손으로 아는 조립과 아는 손질을 준 무작위 조립.
 * 모양이 같은지는 그물이 아니라 면의 식에서 구한 값으로 가리므로, 번호 · 차례 · 원기둥을 적는 꼴 · 단위 · 소수 자리만 다른 파일은 모두 같아야 한다.
 */
import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { compareFiles, type CompareRequest, type LayerKey, LAYERS, ReadFailed } from '../src/app/comparejob';
import { SAME_MM } from '../src/shapesame';
import { BakedText, bolt, compare, cover, KINDS, type Node, NONE, plain, plate, plateMirror, ring4, scenario, shift, told, write, wrong, type Form } from './comparecheck';
import { rng } from './projectcheck';
import { mulMM, rot, type M } from './sameForms';
import { bottle } from './solids';
import { cube } from './stepText';

const kit = (...kids: Node[]): Node => ({ name: '조립', kids });
/** 부품 하나와 그대로인 볼트 둘(둘레) */
const one = (solid: Node['solid'], at: M = NONE, name = '판'): Node => kit({ name, solid, at }, ...[200, 230].map((x) => ({ name: '볼트', solid: bolt(), at: shift(x, 0, 0) })));
const rows = (a: Node, b: Node, fa?: Form, fb?: Form): string[] => told(compare(write(a, fa), write(b, fb)));

describe('566차: 같은 모양인지', () => {
  it('거울상 부품과 구멍 자리만 옮긴 판을 바뀐 것으로 본다(부피 · 구멍 수 · 지름 · 상자는 모두 같다)', () => {
    const c = compare(write(one(plate())), write(one(plateMirror)));
    expect(told(c)).toEqual(['changed 판 거울']);
    const [was, now] = c.rows[0]!.volume!;
    expect(Math.abs(was - now)).toBeLessThan(1e-6 * was);
    const d = compare(write(one(plate())), write(one(plate(2))));
    expect(told(d)).toEqual(['changed 판']);
    expect(Math.abs(d.rows[0]!.volume![0] - d.rows[0]!.volume![1])).toBeLessThan(1e-6 * was);
    // 가운데서 같은 거리의 볼트 구멍 넷을 45° 돌린 정사각 판: 부피와 관성까지 같다
    expect(rows(one(ring4(0)), one(ring4(45)))).toEqual(['changed 판']);
    // 90°는 제자리다
    expect(rows(one(ring4(0)), one(ring4(90)))).toEqual([]);
  });

  it('허용 오차 0.003 mm의 바로 안쪽은 같고 바깥쪽은 다르다(구멍 자리 · 지름 · 부품 자리)', () => {
    expect(SAME_MM).toBe(0.003);
    const got = {
      '구멍 0.002': rows(one(plate()), one(plate(0.002))),
      '구멍 0.01': rows(one(plate()), one(plate(0.01))),
      '반지름 0.005': rows(one(plate()), one(plate(0, 0.005))),
      '자리 0.002': rows(one(plate()), one(plate(), shift(0, 0.002, 0))),
      '자리 0.01': rows(one(plate()), one(plate(), shift(0, 0.01, 0))),
      // 소수 셋째 자리로 반올림한 파일
      '반올림': rows(one(plate(), mulMM(shift(1, 2, 3), rot(2, 30))), one(plate(), mulMM(shift(1, 2, 3), rot(2, 30))), {}, { digits: [3, 6], flat: true }),
    };
    expect(got).toEqual({ '구멍 0.002': [], '구멍 0.01': ['changed 판'], '반지름 0.005': ['changed 판'], '자리 0.002': [], '자리 0.01': ['moved 판 0.01/0'], '반올림': [] });
  });

  it('번호 · 차례 · 원기둥을 적는 꼴 · 단위 · 소수 자리 · 자리를 적는 꼴만 바꾼 파일은 모두 같다', () => {
    const R = rng(566);
    const all = kit(...Object.keys(KINDS).filter((k) => !KINDS[k]!.why).map((k, i): Node => ({ name: k, solid: KINDS[k]!.make(0), at: { ...rot((i % 3) as 0 | 1 | 2, 30 * (i % 4)), t: [150 * i, 40, 0] } })), ...[0, 40, 80].map((x) => ({ name: '볼트', solid: bolt(), at: shift(x, 300, 0) })));
    const base = write(all);
    const forms: Form[] = [{ mix: R }, { mix: R, form: '돌출' }, { mix: R, form: '회전', unit: 'inch' }, { mix: R, form: 'B-스플라인', digits: [6, 9] }, { mix: R, flat: true, digits: [3, 9] }];
    const bad = forms.flatMap((f, i) => {
      const c = compare(base, write(all, f));
      return c.rows.length || c.same !== c.total[1] || c.total[0] !== c.total[1] || c.shift ? [`${i}: ${told(c).join(' | ')}`] : [];
    });
    expect(bad).toEqual([]);
  });

  it('큰 자유 곡면의 조절점 하나만 올린 자리도 바뀐 것으로 본다', () => {
    const lid = (...a: Parameters<typeof cover>): Node => one(cover(...a), NONE, '덮개');
    const was = write(lid());
    const got = ([[8, 8, 0.1], [4, 5, 0.3], [13, 2, 1], [7, 11, 3]] as [number, number, number][]).map((q) => told(compare(was, write(lid([q])))).join());
    // 긴 모선을 돌린 면: 점 41개 가운데 하나만 0.05
    const side = (d: number): [number, number][] => Array.from({ length: 41 }, (_, i) => [20 + 4 * Math.sin(i / 4) + (i === 17 ? d : 0), i * 5]);
    got.push(...[0, 0.05].map((d) => rows(one((w) => bottle(w, side(0)), NONE, '병'), one((w) => bottle(w, side(d)), NONE, '병')).join()));
    expect(got).toEqual([...Array<string>(4).fill('changed 덮개'), '', 'changed 병']);
  });

  it('같은 자유 곡면을 다른 꼴로 적거나, 면 밖(구멍 자리)의 조절점만 다르면 같다', () => {
    const lid = (...a: Parameters<typeof cover>): Node => one(cover(...a), { ...rot(1, 17.3), t: [300, -40, 9] }, '덮개');
    const [was, flat] = [write(lid()), { wave: 0, side: 100, n: 20, hole: 22 }];
    const holed = write(lid([[2, 3, 0.4]], flat));
    expect({
      매듭: told(compare(was, write(lid([], { knot: 0.31 })))),
      반올림: told(compare(was, write(lid([], { knot: 0.31 }), { flat: true, unit: 'inch', digits: [6, 9] }))),
      '구멍 자리': told(compare(holed, write(lid([[2, 3, 0.4], [10, 10, 3]], flat)))),
      '구멍 곁': told(compare(holed, write(lid([[2, 3, 0.4], [16, 10, 0.1]], flat)))),
    }).toEqual({ 매듭: [], 반올림: [], '구멍 자리': [], '구멍 곁': ['changed 덮개'] });
  });

  it('견주지 못하는 형상은 같다고도 바뀌었다고도 하지 않는다', () => {
    const odd = kit(...['열린면', '그물', '선'].map((k, i): Node => ({ name: k, solid: KINDS[k]!.make(0), at: shift(100 * i, 0, 0) })), { name: '볼트', solid: bolt() });
    const c = compare(write(odd), write(odd, { mix: rng(1) }));
    expect(plain(c)).toEqual(['unknown 선 lines', 'unknown 열린면 open']);
    // 볼트와 삼각형으로만 적은 부품(569차)
    expect(c.same).toBe(2);
  });
});

describe('566차: 부품 짝짓기', () => {
  it('볼트 40개가 42개가 되면 더해진 것은 둘이고, 옮긴 부품은 거리와 각을 말한다', () => {
    const bolts = (n: number): Node[] => Array.from({ length: n }, (_, i) => ({ name: '볼트', solid: stock, at: shift(12 * i, 100, 0) }));
    const stock = bolt();
    const c = compare(write(kit(...bolts(40), { name: '판', solid: plate() })), write(kit({ name: '판', solid: plate(), at: mulMM(shift(0, 0, 30), rot(2, 20)) }, ...bolts(42))));
    expect(c.rows.map((x) => [x.kind, x.name, x.count])).toEqual([['moved', '판', 1], ['added', '볼트', 2]]);
    expect(c.rows[0]!.move!.angle).toBeCloseTo(20, 6);
    expect(c.same).toBe(40);
    expect(c.total).toEqual([41, 43]);
  });

  it('이름이 바뀐 부품, 모두 같거나 빈 이름, 층만 바뀐 조립', () => {
    const [p, b, g] = [plate(), bolt(), ring4(0)];
    const at = shift(200, 0, 0);
    const got = {
      이름: rows(kit({ name: '판', solid: p }, { name: '볼트', solid: b, at }), kit({ name: '받침', solid: p }, { name: '볼트', solid: b, at })),
      // 모두 이름이 비었으면 모양과 자리로만
      빈: rows(kit({ name: '', solid: p }, { name: '', solid: b, at }), kit({ name: '', solid: b, at }, { name: '', solid: p })).length,
      // Open CASCADE가 이름 없는 제품에 저절로 붙이는 이름은 쓸 때마다 번호가 달라진다
      저절로: rows(kit({ name: 'Open CASCADE STEP translator 7.5 76', solid: p }, { name: 'Open CASCADE STEP translator 7.5 77', solid: b, at }), kit({ name: 'Open CASCADE STEP translator 7.9 1', solid: plate(3) }, { name: 'Open CASCADE STEP translator 7.9 2', solid: b, at })),
      // 이름이 모두 같으면 자리가 같은 것끼리: 판이 바뀌고 볼트는 그대로
      같은: rows(kit({ name: 'Part', solid: p }, { name: 'Part', solid: b, at }), kit({ name: 'Part', solid: b, at }, { name: 'Part', solid: plate(3) })),
      층: rows(
        kit({ name: '판', solid: p, at: shift(5, 0, 0) }, { name: '볼트', solid: b, at }, { name: '고리', solid: g, at: shift(0, 300, 0) }),
        kit({ name: '묶음', at: shift(5, 0, 0), kids: [{ name: '판', solid: p }, { name: '볼트', solid: b, at: shift(195, 0, 0) }] }, { name: '고리', solid: g, at: shift(0, 300, 0) }),
      ),
    };
    expect(got).toEqual({ 이름: ['renamed 받침←판'], 빈: 0, 저절로: ['changed '], 같은: ['changed Part'], 층: [] });
  });

  it('하위 조립째 더하거나 빼면 줄 하나이고 그 안의 부품 수를 말한다', () => {
    const [p, b, g] = [plate(), bolt(), ring4(0)];
    const rest: Node[] = [{ name: '판', solid: p }, { name: '고리', solid: g, at: shift(0, 300, 0) }];
    const pack: Node = { name: '묶음', at: shift(400, 0, 0), kids: [0, 30, 60].map((x) => ({ name: '볼트', solid: b, at: shift(x, 0, 0) })) };
    expect(rows(kit(...rest), kit(...rest, pack))).toEqual(['added 묶음 (3)']);
    expect(rows(kit(...rest, pack), kit(...rest))).toEqual(['removed 묶음 (3)']);
  });

  it('파일 전체가 옮겨지고 돌아가 있으면 한 줄로 말하고, 그것을 뺀 나머지를 견준다', () => {
    const [p, b, g] = [plate(), bolt(), ring4(0)];
    const parts = (dz: number): Node[] => [{ name: '판', solid: p }, { name: '볼트', solid: b, at: shift(200, 0, dz) }, { name: '고리', solid: g, at: shift(0, 300, 0) }, { name: '상자', solid: (w) => cube(w, 10).solid, at: shift(-90, 0, 0) }];
    const c = compare(write(kit(...parts(0))), write(kit({ name: '바깥', at: mulMM(shift(1000, 20, 0), rot(2, 90)), kids: parts(6) })));
    expect(plain(c)).toEqual(['moved 볼트 6/0']);
    // 앞 판 부품 가운데들의 평균 (46.25, 90)이 (910, 66.25)로 갔다(판의 무게중심은 구멍만큼 가운데서 비껴 있다)
    expect(c.shift!.dist).toBeCloseTo(Math.hypot(863.75, 23.75), 1);
    expect(c.shift!.angle).toBeCloseTo(90, 6);
  });
});

/** 부품 하나를 사상 항목(배율 · 거울)으로 놓은 파일 */
function mapped(solid: NonNullable<Node['solid']>, o: { scale?: number; mirror?: true; hide?: true; metre?: true }): string {
  const w = new BakedText(o.metre ? 1000 : 1);
  const ctx = w.context();
  const origin = w.ax2([0, 0, 0]);
  const inner = w.add('ADVANCED_BREP_SHAPE_REPRESENTATION', `'판',(#${solid(w) as number},#${origin}),#${ctx}`);
  const to = w.add('CARTESIAN_TRANSFORMATION_OPERATOR_3D', `'','',#${w.dir([o.mirror ? -1 : 1, 0, 0])},#${w.dir([0, 1, 0])},#${w.pt([o.mirror ? 80 : 0, 0, 0])},${o.scale ?? 1}.,#${w.dir([0, 0, 1])}`);
  const item = w.add('MAPPED_ITEM', `'',#${w.add('REPRESENTATION_MAP', `#${origin},#${inner}`)},#${to}`);
  const p = w.product('판', [item], ctx, 'SHAPE_REPRESENTATION');
  const far = w.product('볼트', [(bolt()(w) as number)], ctx);
  const root = w.product('조립', [], ctx, 'SHAPE_REPRESENTATION');
  w.place(root, p, w.ax2([0, 0, 0]), '판-0');
  w.place(root, far, w.ax2([200, 0, 0]), '볼트-1');
  if (o.hide) w.add('INVISIBILITY', `(#${far.rep})`);
  return o.metre ? w.toString().replace(/SI_UNIT\(\.MILLI\.,\.METRE\.\)/, 'SI_UNIT($,.METRE.)') : w.toString();
}

describe('566차: 배치 행렬 · 단위 · 숨긴 형상', () => {
  it('배율과 거울이 든 배치로 놓은 부품도 놓인 모양으로 견준다', () => {
    const seat = (solid: Node['solid']): string => write(kit({ name: '판', solid }, { name: '볼트', solid: bolt(), at: shift(200, 0, 0) }));
    const got = {
      그대로: told(compare(seat(plate()), mapped(plate(), {}))),
      거울: told(compare(seat(plate()), mapped(plate(), { mirror: true }))),
      '거울상을 바로 적은 것': told(compare(seat(plateMirror), mapped(plate(), { mirror: true }))),
      배율: told(compare(seat(plate()), mapped(plate(), { scale: 2 }))),
      '같은 배율': told(compare(mapped(plate(), { scale: 2 }), mapped(plate(), { scale: 2 }))),
      m: told(compare(seat(plate()), mapped(plate(), { metre: true }))),
    };
    expect(got).toEqual({ 그대로: [], 거울: ['changed 판 거울'], '거울상을 바로 적은 것': [], 배율: ['changed 판'], '같은 배율': [], m: [] });
  });

  it('다른 쪽 파일이 숨겨 둔 부품은 그렇게 말한다', () => {
    const [on, off] = [mapped(plate(), {}), mapped(plate(), { hide: true })];
    const [gone, back] = [compare(on, off), compare(off, on)];
    expect([told(gone), gone.rows[0]!.hidden, told(back), back.rows[0]!.hidden]).toEqual([['removed 볼트'], true, ['added 볼트'], true]);
  });
});

describe('566차: 아는 손질을 준 무작위 조립', () => {
  it('답과 견준다', () => {
    const seen = new Set<string>();
    const kinds = { moved: 0, removed: 0, renamed: 0, unknown: 0, added: 0, changed: 0, spec: 0 };
    const bad: string[] = [];
    let n = 0;
    // 앞의 다섯이 꼴을 모두 덮고, 나머지는 읽기가 빠른 것(1,420개를 견준 것은 저장소 밖에서 한 번)
    for (const s of [17, 22, 48, 101, 34, 70, 57, 112, 45, 50, 42, 62, 59, 51, 60, 54, 119, 100, 63, 72, 19, 120, 86, 43, 24]) {
      const x = scenario(rng(s));
      const c = compare(x.a, x.b);
      n++;
      x.tags.forEach((t) => seen.add(t));
      c.rows.forEach((r) => kinds[r.kind]++);
      const w = wrong(c, x);
      if (w.length) bad.push(`씨앗 ${s} ${x.tags.join(' ')}: ${w.join(' / ')}`);
    }
    expect(bad).toEqual([]);
    expect(n).toBe(25);
    // 치수 · 색 · 속성은 손질하지 않았으니 그런 줄은 하나도 없다(568차)
    expect(Object.entries(kinds).filter(([k, v]) => (k === 'spec' ? v > 0 : v < 5))).toEqual([]);
    const need = [...Object.keys(KINDS), ...[0.05, 1, 10, 400].map((v) => `크기 ${v}`), '빈 이름', '전체 옮김', '옮김', '돌림', '모양', '이름', '뺌', '더함', '볼트 더함', '볼트 뺌', '볼트 모두 바뀜', '앞 inch', '지금 inch', '앞 반올림', '지금 반올림', '앞 층', '지금 층', '앞 좌표에 바로', '지금 좌표에 바로'];
    expect(need.filter((t) => !seen.has(t))).toEqual([]);
  });
});

describe('566차: 견주기 일(워커가 돌리는 것)', () => {
  const blob = (x: string | Uint8Array): Blob => new Blob([x as BlobPart]);
  const req = (old: Blob, now: Blob, oldName = 'v1.stp'): Pick<CompareRequest, 'old' | 'now' | 'hidden'> => ({ old: { name: oldName, data: old }, now: { name: 'v2.stp', data: now }, hidden: false });
  const [b, g] = [bolt(), ring4(0)];
  const was = write(kit({ name: '판', solid: plate() }, { name: '볼트', solid: b, at: shift(200, 0, 0) }, { name: '볼트', solid: b, at: shift(230, 0, 0) }, { name: '고리', solid: g, at: shift(0, 300, 0) }));
  const now = write(kit({ name: '판', solid: plate(4) }, { name: '볼트', solid: b, at: shift(200, 0, 25) }, { name: '고리', solid: g, at: shift(0, 300, 0) }), { unit: 'inch' });

  it('압축한 앞 판(mm)을 inch 문서와 견주고, 겹쳐 그릴 앞 자리를 문서 좌표로 준다', async () => {
    const steps: string[] = [];
    const r = await compareFiles(req(blob(gzipSync(was)), blob(now), 'v1.stpz'), (f, s) => steps.push(`${f <= 1 && f >= 0} ${s}`));
    expect(r.rows.map((x) => `${x.kind} ${x.name} ${x.count}`)).toEqual(['changed 판 1', 'moved 볼트 1', 'removed 볼트 1']);
    expect([r.units, r.same, r.partial]).toEqual([['mm', 'inch'], 1, undefined]);
    expect([...new Set(steps)]).toEqual(['true 앞 판을 읽는 중', 'true 지금 문서를 읽는 중', 'true 달라진 것을 찾는 중']);
    const boxOf = (l: LayerKey): string => {
      const e = r.layers![l].edges;
      const at = [0, 1, 2].map((a) => {
        let [lo, hi] = [Infinity, -Infinity];
        for (let i = a; i < e.length; i += 3) [lo, hi] = [Math.min(lo, e[i]!), Math.max(hi, e[i]!)];
        return [lo, hi].map((v) => Math.round((v + r.origin[a]!) * 25.4 * 1000) / 1000).join('~');
      });
      return `${at.join(' ')} · 면 ${r.layers![l].indices.length > 0} · 줄 ${[...new Set(r.layers![l].segs.filter((_, i) => i % 2))].join()}`;
    };
    expect(LAYERS.map((l) => `${l} ${boxOf(l)}`).sort()).toEqual([
      'changed 0~80 0~50 0~8 · 면 false · 줄 0',
      expect.stringMatching(/^moved 195\S*~205 -4\.9\S*~4\.9\S* 0~25 · 면 false · 줄 1$/),
      expect.stringMatching(/^removed 225\S*~235 -4\.9\S*~4\.9\S* 0~25 · 면 true · 줄 2$/),
    ]);
  });

  it('읽지 못한 쪽과 까닭을 말한다', async () => {
    const err = async (old: Blob, name?: string): Promise<string> =>
      compareFiles(req(old, blob(now), name), () => {}).then(
        () => '',
        (e: unknown) => (e instanceof ReadFailed ? `${e.side}: ${e.message}` : `모르는 오류 ${String(e)}`),
      );
    const w = new BakedText();
    w.product('빈', [], w.context());
    const got = [await err(blob('ISO-10303-21;\nHEADER;\nFILE_SCHEMA((\'IFC4\'));\nENDSEC;\nDATA;\n#1=IFCPROJECT($);\nENDSEC;\nEND-ISO-10303-21;\n'), 'a.ifc'), await err(blob('이것은 STEP이 아니다'), 'a.txt'), await err(blob(w.toString()), 'b.stp')];
    expect(got.map((x) => x.slice(0, 4))).toEqual(['old:', 'old:', 'old:']);
    expect(got).toMatchInlineSnapshot(`
      [
        "old: IFC(건축 BIM) 파일입니다. 이 앱은 기계 CAD STEP(AP203·AP214·AP242)만 엽니다 — OpenCAD IFC 뷰어로 여십시오.",
        "old: STEP 파일이 아닙니다(ISO-10303-21 머리가 없습니다).",
        "old: 그릴 형상(B-rep·삼각형)을 찾지 못했습니다.",
      ]
    `);
  });
});
