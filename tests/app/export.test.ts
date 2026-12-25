import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { csvCell, imageFileName, imageSizeLabel, measureRows, meshesToObj, meshesToStl, toCsv, type MeasureRecord } from '../../src/app/export';
import { bomRows } from '../../src/app/bom';
import { Fmt } from '../../src/app/display';
import { stepFaceIndex, stepProducts } from '../../src/app/doc';
import { faceKindLabel } from '../../src/app/faces';
import { edgeTitle } from '../../src/app/measure';
import { decodeViewLink, encodeViewLink, viewUrl } from '../../src/app/viewlink';
import { stepToScene } from '../../src/index';
import { cube, StepText } from '../stepText';

const tri = (extra: Record<string, unknown> = {}) => ({ id: 't', name: 'part a', positions: Float32Array.from([0, 0, 0, 1, 0, 0, 0, 1, 0]), indices: Uint32Array.from([0, 1, 2]), color: [1, 1, 1, 1] as [number, number, number, number], ...extra });

describe('내보내기: STL·OBJ·CSV', () => {
  it('이진 STL: 머리·삼각형 수·법선·세계 좌표(자리 변환·원점), 거울 변환은 감기를 뒤집는다', () => {
    const m = tri({ matrix: Float64Array.from([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 10, 0, 0, 1]), origin: [0, 0, 5] });
    const buf = meshesToStl([m]);
    expect(buf.byteLength).toBe(84 + 50);
    const dv = new DataView(buf);
    expect(dv.getUint32(80, true)).toBe(1);
    expect([dv.getFloat32(84, true), dv.getFloat32(88, true), dv.getFloat32(92, true)]).toEqual([0, 0, 1]);
    expect([dv.getFloat32(96, true), dv.getFloat32(100, true), dv.getFloat32(104, true)]).toEqual([10, 0, 5]);
    const mir = new DataView(meshesToStl([tri({ matrix: Float64Array.from([-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]) })]));
    // 거울: 법선이 +Z로 남는다
    expect(mir.getFloat32(92, true)).toBeCloseTo(1, 6);
  });

  it('OBJ: 그물마다 o, 정점 번호는 앞 그물 뒤로 이어진다', () => {
    const obj = meshesToObj([tri(), tri({ id: 'u', name: 'b' })]);
    expect(obj).toContain('o part_a');
    expect(obj).toContain('f 1 2 3');
    expect(obj).toContain('f 4 5 6');
    expect(obj.split('\n').filter((l) => l.startsWith('v ')).length).toBe(6);
  });

  it('548차 OBJ 이름: 같은 부품이 여러 자리에 놓이면 둘째부터 _2 · _3을 붙이고, 파일에 이미 있는 이름은 건너뛴다(그 이름은 그대로)', () => {
    const names = (...all: string[]): string[] =>
      meshesToObj(all.map((name, i) => tri({ id: `m${i}`, name })))
        .split('\n')
        .filter((l) => l.startsWith('o '))
        .map((l) => l.slice(2));
    expect(names('볼트', '판', '볼트', '볼트')).toEqual(['볼트', '판', '볼트_2', '볼트_3']);
    expect(names('a', 'a', 'a_2', 'a', 'a_2')).toEqual(['a', 'a_3', 'a_2', 'a_4', 'a_2_2']);
    // 빈칸을 _로 바꾼 뒤 같아지는 이름도 가른다
    expect(names('a b', 'a_b')).toEqual(['a_b', 'a_b_2']);
  });

  it('CSV: 쉼표·따옴표 감싸기, 측정 기록은 표시 단위로', () => {
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(toCsv([['a', 1.5], ['b', 2]])).toBe('a,1.5\r\nb,2\r\n');
    // 수식 주입: = + - @ 탭·CR로 시작하는 글은 '를 앞에(수·점 좌표 글은 그대로)
    expect(csvCell('=HYPERLINK("http://x","y")')).toBe('"\'=HYPERLINK(""http://x"",""y"")"');
    expect(csvCell('+1+cmd|calc')).toBe("'+1+cmd|calc");
    expect(csvCell('-2+3')).toBe("'-2+3");
    expect(csvCell('@SUM(A1)')).toBe("'@SUM(A1)");
    expect(csvCell('\t=1')).toBe("'\t=1");
    expect(csvCell('\r=1')).toBe('"\'\r=1"');
    expect(csvCell('a=b')).toBe('a=b');
    expect(csvCell(-3.5)).toBe('-3.5');
    expect(csvCell('-3.5')).toBe('-3.5');
    expect(csvCell('-12.5 3 -4e-7')).toBe('-12.5 3 -4e-7');
    expect(csvCell('+.5')).toBe('+.5');
    const rows = measureRows(
      [
        { type: 'distance', a: [0, 0, 0], b: [25.4, 0, 0], distance: 25.4, dx: 25.4, dy: 0, dz: 0 },
        { type: 'face', kind: 'cylinder', stepId: 7, radius: 2, area: 10, perimeter: 4, exact: false },
        { type: 'edge', kind: 'circle', stepId: 9, length: 50.8, radius: 25.4 },
        { type: 'edge', kind: 'line', stepId: 11, length: 12.7 },
        { type: 'entity', label: '축 사이 거리', unit: 'length', value: 50.8, a: '원기둥 면', b: '원기둥 면' },
        { type: 'entity', label: '면 사이 각', unit: 'angle', value: 45, a: '평면', b: '평면' },
        { type: 'entity', label: '최소 거리', unit: 'length', value: 25.4, approx: true, a: '곡면', b: '평면' },
      ],
      { factor: 1 / 25.4, unit: 'in' },
    );
    expect(rows[1]!.slice(0, 5)).toEqual([1, '거리', 1, 'in', 1]);
    expect(rows[2]![2]).toBeCloseTo(4 / 25.4, 9);
    expect(String(rows[2]![9]).startsWith('≈')).toBe(true);
    // 모서리: 값은 길이, 원은 종류 칸에 반지름(표시 단위). 529차: 종류 이름은 측정 띠와 같은 이름(호 각이 없는 원 기록은 한 바퀴 — 「원 모서리」)
    expect(rows[3]!.slice(0, 4)).toEqual([3, '원 모서리 #9 R1', 2, 'in']);
    expect(rows[4]!.slice(0, 4)).toEqual([4, '직선 모서리 #11', 0.5, 'in']);
    // 개체 측정: 이름표(두 개체), 길이는 표시 단위·각은 도, 근삿값은 ≈
    expect(rows[5]!.slice(0, 4)).toEqual([5, '축 사이 거리 (원기둥 면 ↔ 원기둥 면)', 2, 'in']);
    expect(rows[6]!.slice(0, 4)).toEqual([6, '면 사이 각 (평면 ↔ 평면)', 45, '°']);
    expect(rows[7]!.slice(0, 4)).toEqual([7, '최소 거리 (곡면 ↔ 평면) ≈', 1, 'in']);
  });

  it('524차 고른 면 줄: 값 · 단위 칸은 측정 띠의 주요 치수(원기둥 · 구 Ø, 원환 R과 종류 칸 「r」, 원뿔 반각 °), 넓이 · 둘레 머리에 단위(단위 모름은 그대로)', () => {
    const face = { area: 10, perimeter: 4, exact: true } as const;
    const rows = measureRows(
      [
        { type: 'face', kind: 'sphere', stepId: 1, radius: 5, ...face },
        { type: 'face', kind: 'torus', stepId: 2, radius: 20, minorRadius: 3, ...face },
        { type: 'face', kind: 'cone', stepId: 3, radius: 4, halfAngleDeg: 30.000000000000004, ...face },
        { type: 'face', kind: 'plane', stepId: 4, ...face },
      ],
      { factor: 1, unit: 'mm' },
    );
    // 559차: 원뿔 줄의 종류 칸에 전체 각(양 끝이 원이면 그 지름도 — 아래 시험)
    expect(rows.map((r) => r.slice(1, 4))).toEqual([
      ['종류', '값', '단위'],
      ['구 면 #1', 10, 'mm (Ø)'],
      ['원환 면 #2 r3', 20, 'mm (R)'],
      ['원뿔 면 #3 전체 각 60°', 30, '°'],
      ['평면 #4', '', ''],
    ]);
    expect(rows[0]!.slice(9)).toEqual(['넓이 (mm²)', '둘레 (mm)']);
    expect(measureRows([], { factor: 1, unit: '' })[0]!.slice(9)).toEqual(['넓이', '둘레']);
  });

  it('559차 원뿔 면 줄에 양 끝 지름, 고른 두 면 사이 값(두께 · 벽 두께 · 반지름 차이 · 평행 면 거리) 줄 — 표시 단위 · 근삿값 표시 · 이은 파일 이름 · 화면 언어', () => {
    const face = { area: 645.16, perimeter: 25.4, exact: true } as const;
    const records: MeasureRecord[] = [
      { type: 'face', kind: 'cone', stepId: 3, radius: 4, halfAngleDeg: 41.00000000000001, endRadii: [3.175, 6.35], ...face },
      { type: 'face', kind: 'cone', stepId: 4, radius: 4, halfAngleDeg: 59, endRadii: [0, 6.35], ...face },
      { type: 'pair', label: '두께', value: 25.4, faces: [{ kind: 'plane', stepId: 12 }, { kind: 'plane', stepId: 15 }] },
      { type: 'pair', label: '반지름 차이', value: 12.7, approx: true, faces: [{ kind: 'cylinder', stepId: 12, file: 'bolt.stp' }, { kind: 'cylinder', stepId: 15, file: 'nut.stp' }] },
    ];
    const f = { factor: 1 / 25.4, unit: 'in' };
    const rows = measureRows(records, f);
    expect(rows.slice(1).map((r) => r.slice(0, 5))).toEqual([
      [1, '원뿔 면 #3 전체 각 82° Ø0.25 – Ø0.5', 41, '°', ''],
      [2, '원뿔 면 #4 전체 각 118° Ø0 – Ø0.5', 59, '°', ''],
      [3, '두께 (평면 #12 ↔ 평면 #15)', 1, 'in', ''],
      [4, '반지름 차이 (원기둥 면 #12 (bolt.stp) ↔ 원기둥 면 #15 (nut.stp)) ≈', 0.5, 'in', ''],
    ]);
    // 칸 수는 머리와 같다
    expect(new Set(rows.map((r) => r.length))).toEqual(new Set([11]));
    for (const lang of ['en', 'de', 'ja', 'zh-CN']) {
      const dict = JSON.parse(readFileSync(join(__dirname, `../../site/locales/${lang}.json`), 'utf8')) as Record<string, string>;
      const text = measureRows([...records, ...['벽 두께', '평행 면 거리'].map((label): MeasureRecord => ({ ...(records[2] as Extract<MeasureRecord, { type: 'pair' }>), label }))], f, (k) => dict[k] ?? k);
      expect(JSON.stringify(text), lang).not.toMatch(/[가-힣]/);
    }
  });

  it('525차 모서리 줄: 종류 칸에 측정 띠의 타원 짧은 반지름(「r…」)과 원호의 호 각(「…°」)도, 값 칸은 그대로 길이(표시 단위)', () => {
    const rows = measureRows(
      [
        { type: 'edge', kind: 'ellipse', stepId: 1, length: 25.4, radius: 25.4, minorRadius: 12.7 },
        { type: 'edge', kind: 'circle', stepId: 2, length: 50.8, radius: 25.4, sweepDeg: 99.99999999999999 },
        { type: 'edge', kind: 'circle', stepId: 3, length: 50.8, radius: 25.4 },
      ],
      { factor: 1 / 25.4, unit: 'in' },
    );
    expect(rows.slice(1).map((r) => r.slice(1, 4))).toEqual([
      ['타원 모서리 #1 R1 r0.5', 1, 'in'],
      ['원호 모서리 #2 R1 100°', 2, 'in'],
      ['원 모서리 #3 R1', 2, 'in'],
    ]);
  });

  it('529차 종류 칸 이름은 측정 띠 · 고르기 목록과 같은 이름(faceKindLabel · edgeTitle)이고 화면 언어 사전으로 옮겨진다 — 해석기 낱말(cylinder · circle)이 남지 않는다', () => {
    const face = { area: 1, perimeter: 1, exact: true } as const;
    const faceKinds = ['plane', 'cylinder', 'cone', 'sphere', 'torus', 'revolution', 'extrusion', 'bspline', 'offset', 'polygon', 'triangulated', 'unknown'];
    const records: MeasureRecord[] = [
      ...faceKinds.map((kind, i): MeasureRecord => ({ type: 'face', kind, stepId: i + 1, ...face })),
      { type: 'edge', kind: 'line', stepId: 21, length: 1 },
      { type: 'edge', kind: 'circle', stepId: 22, length: 1, radius: 1 },
      { type: 'edge', kind: 'circle', stepId: 23, length: 1, radius: 1, sweepDeg: 90 },
      { type: 'edge', kind: 'ellipse', stepId: 24, length: 1, radius: 2, minorRadius: 1 },
      { type: 'edge', kind: 'bspline', stepId: 25, length: 1 },
      { type: 'edge', kind: 'other', stepId: 26, length: 1 },
    ];
    const names = measureRows(records, { factor: 1, unit: 'mm' })
      .slice(1)
      .map((r) => String(r[1]));
    // 띠 · 고르기 목록이 쓰는 이름 그대로(앱의 모서리 기록은 한 바퀴 원에 호 각을 남기지 않는다 — 띠의 「원 모서리」)
    const band = [...faceKinds.map((k) => faceKindLabel(k)), ...['line', 'circle', 'circle', 'ellipse', 'bspline', 'other'].map((kind, i) => edgeTitle({ kind, sweepDeg: kind === 'circle' ? (i === 1 ? 360 : 90) : undefined }))];
    expect(names.map((n) => n.replace(/ #\d+.*$/, ''))).toEqual(band);
    expect(names.slice(12)).toEqual(['직선 모서리 #21', '원 모서리 #22 R1', '원호 모서리 #23 R1 90°', '타원 모서리 #24 R2 r1', 'B-스플라인 모서리 #25', '곡선 모서리 #26']);
    // 사전 넷(en · de · ja · zh-CN)에 이름이 모두 있고, 옮긴 종류 칸은 띠 이름의 번역 그대로(해석기 낱말 · 한국어가 남지 않는다)
    for (const lang of ['en', 'de', 'ja', 'zh-CN']) {
      const dict = JSON.parse(readFileSync(join(__dirname, `../../site/locales/${lang}.json`), 'utf8')) as Record<string, string>;
      const missing = [...new Set(band)].filter((k) => !dict[k]);
      expect(missing, lang).toEqual([]);
      const shown = measureRows(records, { factor: 1, unit: 'mm' }, (k) => dict[k] ?? k)
        .slice(1)
        .map((r) => String(r[1]));
      expect(shown.map((n) => n.replace(/ #\d+.*$/, '')), lang).toEqual(band.map((k) => dict[k]));
      if (lang === 'en') expect(shown.slice(0, 2)).toEqual(['Plane #1', 'Cylindrical surface #2']);
    }
  });

  it('532차 CSV 수 칸은 화면이 보이는 자리를 잃지 않는다: 1,000 안은 유효 숫자 9자리(전과 같음), 1,000부터는 소수 6자리(화면 소수 자리 상한) — 큰 면 넓이 · 긴 거리', () => {
    // 전: 1524157.88 · 2086563030(정수 끝자리가 바뀜) · 1234.56789 · 98765.4322
    expect([1524157.877488, 2086563033.022193, 1234.567891, 98765.4321987, -12345.678901234].map(csvCell)).toEqual(['1524157.877488', '2086563033.022193', '1234.567891', '98765.432199', '-12345.678901']);
    // 1,000 안 · 정수 · 아주 작은 값은 전과 같다
    expect([12.3456789012, 999.1234567, 0.000123456789012, 1234, 1e21, 25.4 / 25.4].map(csvCell)).toEqual(['12.3456789', '999.123457', '0.000123456789', '1234', '1e+21', '1']);
    // 측정 기록: 면 넓이(1 m² 넘음) · 둘레, 10억 mm 넘는 점 좌표(단위 배율 끝자리 오차는 지운다)
    const rows = measureRows(
      [
        { type: 'face', kind: 'plane', stepId: 1, area: 2086563033.022193, perimeter: 182715.64938, exact: true },
        { type: 'distance', a: [4123456789.123, 0, 0], b: [4123456789.123, 1234.567891, 0], distance: 1234.567891, dx: 0, dy: 1234.567891, dz: 0 },
      ],
      { factor: 1, unit: 'mm' },
    );
    expect(toCsv(rows).split('\r\n').slice(1, 3)).toEqual(['1,평면 #1,,,,,,,,2086563033.022193,182715.64938', '2,거리,1234.567891,mm,0,1234.567891,0,4123456789.123 0 0,4123456789.123 1234.567891 0,,']);
    expect(measureRows([{ type: 'edge', kind: 'line', stepId: 3, length: 25.4 * 1000.5 }], { factor: 1 / 25.4, unit: 'in' })[1]!.slice(2, 4)).toEqual([1000.5, 'in']);
  });
});

describe('큰·투명 그림 저장', () => {
  it('크기 글은 실제 화소, 코어가 한도에 맞춰 줄이면 알린다 · 파일 이름에 배율·투명', () => {
    expect(imageSizeLabel(2, { width: 2560, height: 1600, scale: 2 })).toBe('2배 — 2560 × 1600 화소');
    expect(imageSizeLabel(4, { width: 4096, height: 2560, scale: 3.2 })).toBe('4배 — 4096 × 2560 화소(최대 크기로 줄임)');
    expect(imageFileName('part', { scale: 1, transparent: false })).toBe('part.png');
    expect(imageFileName('part', { scale: 3, transparent: true })).toBe('part@3x-transparent.png');
  });
});

describe('보기 링크(카메라·단면·고른 것만)', () => {
  it('되돌려 읽기, 다른 해시 인자는 남긴다, 틀린 값은 버린다', () => {
    const v = { cam: { target: [1, 2, 3] as [number, number, number], distance: 50, yaw: 0.5, pitch: -0.25, projection: 'orthographic' as const }, sec: { normal: [0, 0, 1] as [number, number, number], offset: 2.5 }, sel: ['0/2'], iso: true };
    const enc = encodeViewLink(v);
    expect(enc).toBe('view=cam:1,2,3,50,0.5,-0.25,o;sec:0,0,1,2.5;sel:0/2;iso:1');
    expect(decodeViewLink(`#${enc}`)).toEqual(v);
    expect(decodeViewLink('#view=cam:1,2;sec:0,0,0,1')).toBeNull();
    expect(decodeViewLink('#other=1')).toBeNull();
    expect(decodeViewLink('#view=sel:../x')).toBeNull();
    expect(viewUrl('https://x.test/a/?sample#keep=1&view=old', { sel: ['1'] })).toBe('https://x.test/a/?sample#keep=1&view=sel:1');
    // iso는 고른 것이 있어야
    expect(encodeViewLink({ iso: true })).toBe('');
  });
});

describe('553차 부품표(BOM) 줄', () => {
  /** 묶음(볼트 둘 · 판 하나)을 두 번, 볼트 하나를 바로 — 이름이 같고 크기가 다른 「판」, 형상 없는 부품, 열린 껍질 */
  const bom = (unit: 'mm' | 'inch' = 'mm', density: number | null = null, touch: (w: StepText, p: Record<string, number>) => void = () => {}) => {
    const w = new StepText();
    const ctx = w.context(unit);
    const bolt = w.product('볼트, "M3"', [cube(w, 1).solid], ctx, undefined, '=1+2');
    const plate = w.product('판', [cube(w, 10).solid, cube(w, 10, [20, 0, 0]).solid], ctx);
    const plate2 = w.product('판', [cube(w, 5).solid], ctx);
    const none = w.product('빈 부품', [], ctx, 'SHAPE_REPRESENTATION');
    const c = cube(w, 4);
    const sheet = w.product('판금', [w.add('SHELL_BASED_SURFACE_MODEL', `'',(#${w.add('OPEN_SHELL', `'',(${c.faces.slice(0, 3).map((x) => `#${x}`).join()})`)})`)], ctx, 'MANIFOLD_SURFACE_SHAPE_REPRESENTATION');
    w.density(bolt.pd, 7850, ctx);
    w.textProperty(bolt.pd, 'material property', 'material name', 'Steel', ctx);
    const a = [0, 5, 10].map((x) => w.ax2([x, 0, 0]));
    const sub = w.product('묶음', a, ctx, 'SHAPE_REPRESENTATION');
    const u = [bolt, bolt, plate].map((p, i) => w.place(sub, p, a[i]!, `s${i}`));
    const b = [0, 1, 2, 3, 4, 5].map((x) => w.ax2([x * 100, 0, 0]));
    const root = w.product('조립', b, ctx, 'SHAPE_REPRESENTATION');
    const v = [sub, sub, bolt, plate2, none, sheet].map((p, i) => w.place(root, p, b[i]!, `r${i}`));
    touch(w, { ctx, boltInSub: u[1]!, sub2: v[1]!, bolt3: v[2]!, bolt: bolt.pd, plateRep: plate.rep });
    const s = stepToScene(w.bytes());
    const d = { products: stepProducts(s), scene: s, faces: stepFaceIndex(s), density };
    return bomRows(d as unknown as Parameters<typeof bomRows>[0], new Fmt(s.units));
  };

  it('하위 조립에 든 부품은 쓰인 만큼 곱해지고, 이름이 같아도 형상이 다르면 다른 줄 — 부피 · 질량은 손셈과 같고 모르는 값은 빈칸', () => {
    const { rows, kinds, pieces, hidden } = bom();
    expect([kinds, pieces, hidden]).toEqual([5, 10, false]);
    expect(rows[0]).toEqual(['번호', '이름', '제품 번호', '버전', '설명', '개수', '재질', '밀도 (g/cm³)', '개당 부피 (mm³)', '개당 겉넓이 (mm²)', '개당 질량 (kg)', '질량 합 (kg)', '비고']);
    // [이름, 개수, 재질, 밀도, 부피, 겉넓이(554차), 질량, 합, 비고] — 볼트는 묶음 둘에 둘씩 + 하나 = 5
    const num = (x: string | number | undefined): unknown => (typeof x === 'number' ? Number(x.toPrecision(9)) : x);
    expect(rows.slice(1).map((r) => [1, 5, 6, 7, 8, 9, 10, 11, 12].map((i) => num(r[i])))).toEqual([
      ['볼트, "M3"', 5, 'Steel', 7.85, 1, 6, 7.85e-6, 3.925e-5, ''],
      ['판', 2, '', '', 2000, 1200, '', '', ''],
      ['판', 1, '', '', 125, 150, '', '', ''],
      ['빈 부품', 1, '', '', '', '', '', '', '형상 없음'],
      // 열린 껍질도 겉넓이는 안다(4 × 4 면 셋)
      ['판금', 1, '', '', '', 48, '', '', '닫힌 입체 없음'],
    ]);
    // 579차: 투영도의 부품 번호와 같은 번호
    expect(rows.slice(1).map((r) => r[0])).toEqual([1, 2, 3, 4, 5]);
    // 표 프로그램: 쉼표 · 따옴표 · 수식 글
    expect(toCsv(rows).split('\r\n')[1]).toBe('1,"볼트, ""M3""","볼트, ""M3""",,\'=1+2,5,Steel,7.85,1,6,0.00000785,0.00003925,');
  });

  it('고른 재질의 밀도로 센 줄은 그렇게 적고, 자리마다 재질이 다르면 줄을 나누며, 인치 파일은 표시 단위의 부피와 kg', () => {
    const { rows } = bom('inch', 1000, (w, p) => w.density(p.bolt3!, 2700, p.ctx!));
    expect(rows[0]!.slice(8, 10)).toEqual(['개당 부피 (in³)', '개당 겉넓이 (in²)']);
    const cm3 = 2.54 ** 3;
    const got = rows.slice(1, 5).map((r) => [r[5], r[7], r[8], r[10], r[12]]);
    const want = [
      [4, 7.85, 1, (7.85 * cm3) / 1000, ''],
      [2, 1, 2000, (2000 * cm3) / 1000, '고른 재질의 밀도'],
      [1, 2.7, 1, (2.7 * cm3) / 1000, ''],
      [1, 1, 125, (125 * cm3) / 1000, '고른 재질의 밀도'],
    ];
    got.forEach((r, i) => r.forEach((x, k) => (typeof x === 'number' ? expect(x).toBeCloseTo(want[i]![k] as number, 8) : expect(x).toBe(want[i]![k]))));
  });

  it('파일이 숨긴 자리도 그려진 같은 부품의 줄에 세고 비고에 적는다 — 모든 자리를 숨긴 부품은 부피 빈칸', () => {
    const hide = (w: StepText, rep: number): number => w.add('INVISIBILITY', `(#${rep})`);
    const all = bom('mm', null, (w, p) => hide(w, p.plateRep!));
    expect([all.hidden, all.pieces, all.rows[2]!.slice(1, 2), all.rows[2]!.slice(5)]).toEqual([true, 10, ['판'], [2, '', '', '', '', '', '', '파일이 숨긴 형상(INVISIBILITY)']]);
    // 둘째 묶음 자리의 판만 숨김(CONTEXT_DEPENDENT_OVER_RIDING_STYLED_ITEM)
    // (이름이 같은 다른 「판」의 줄에 더하지 않는 것까지 — 위)
    const one = bom('mm', null, (w, p) => {
      const psa = w.add('PRESENTATION_STYLE_ASSIGNMENT', '($)');
      const item = w.add('CONTEXT_DEPENDENT_OVER_RIDING_STYLED_ITEM', `'',(#${psa}),#${p.plateRep},$,(#${p.sub2})`);
      hide(w, item);
    });
    expect([one.pieces, one.rows[2]!.slice(1, 2), one.rows[2]!.slice(5)]).toEqual([10, ['판'], [2, '', '', 2000, 1200, '', '', '파일이 숨긴 형상(INVISIBILITY)']]);
  });

  it('554차 사용자 속성: 이름마다 열 하나(비고 뒤, 나온 차례) — 합친 줄에서 자리마다 다른 값은 모두, 없는 부품은 빈칸, 수식 글은 글로', () => {
    const { rows, kinds } = bom('mm', null, (w, p) => {
      w.textProperty(p.bolt!, '도장', '', '흑색', p.ctx!);
      w.textProperty(p.bolt!, '=공급처', '', '+82-A', p.ctx!);
      // 바로 놓인 볼트 자리에만(NEXT_ASSEMBLY_USAGE_OCCURRENCE — 줄은 나누지 않는다)
      w.textProperty(p.bolt3!, '도장', '', '백색', p.ctx!);
    });
    expect([kinds, rows[0]!.slice(13)]).toEqual([5, ['도장', '=공급처']]);
    expect(rows.slice(1).map((r) => r.slice(13))).toEqual([['흑색; 백색', '+82-A'], ['', ''], ['', ''], ['', ''], ['', '']]);
    expect(toCsv(rows).split('\r\n')[0]).toMatch(/,비고,도장,'=공급처$/);
    expect(toCsv(rows).split('\r\n')[1]).toMatch(/,흑색; 백색,'\+82-A$/);
  });
});
