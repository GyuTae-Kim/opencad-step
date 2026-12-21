import { describe, expect, it } from 'vitest';
import { decodeStepString, DERIVED, StepEnum, StepFile, StepRef, StepTyped } from '../src/index';
import { ID_LIMIT, refList } from '../src/part21';

const enc = (s: string) => new TextEncoder().encode(s);

const SAMPLE = `ISO-10303-21;
HEADER;
/* 머리 주석 */
FILE_DESCRIPTION(('desc one','desc two'),'2;1');
FILE_NAME('part.stp','2026-01-01T00:00:00',('kim'),('org'),'pre 1.0','CAD X','');
FILE_SCHEMA(('AP242_MANAGED_MODEL_BASED_3D_ENGINEERING_MIM_LF { 1 0 10303 442 1 1 4 }'));
ENDSEC;
DATA;
#10=CARTESIAN_POINT('p',(1.,-2.5,3.E-3));
#11 = DIRECTION ( 'd' , ( 0. , 0. , 1. ) ) ;
#12=PRODUCT('id;1','it''s \\\\ a\\X\\E9 \\S\\i \\X2\\C81CD488\\X0\\ end','',(#13));
/* 데이터 주석; 세미콜론 포함 */
#13=PRODUCT_CONTEXT('',$,'mechanical');
#14=(LENGTH_UNIT() NAMED_UNIT(*) SI_UNIT(.MILLI.,.METRE.));
#15=MEASURE_REPRESENTATION_ITEM('m',LENGTH_MEASURE(25.4),#14);
#16=B_SPLINE_CURVE_WITH_KNOTS('',1,(#10,#10),.UNSPECIFIED.,.F.,.U.,(2,2),(0.,1.),.UNSPECIFIED.);
#17=LIST_TEST(((1,2),(3,(4,5))),*,"0FF",-22.593750000000004,1.5E+2);
#1000000=CARTESIAN_POINT('far',(0.,0.,0.));
ENDSEC;
END-ISO-10303-21;
`;

describe('Part 21 읽기', () => {
  const f = new StepFile(enc(SAMPLE));

  it('머리 정보', () => {
    expect(f.header.description).toEqual(['desc one', 'desc two']);
    expect(f.header.implementationLevel).toBe('2;1');
    expect(f.header.name).toBe('part.stp');
    expect(f.header.author).toEqual(['kim']);
    expect(f.header.originatingSystem).toBe('CAD X');
    expect(f.header.schemas[0]).toMatch(/^AP242/);
  });

  it('인스턴스 색인과 지연 해석', () => {
    expect(f.count).toBe(9);
    expect(f.skipped).toBe(0);
    expect(f.typeOf(10)).toBe('CARTESIAN_POINT');
    expect(f.typeOf(14)).toBe('COMPLEX');
    expect(f.has(1000000)).toBe(true);
    const p = f.get(10)!;
    expect(p.args[0]).toBe('p');
    expect(p.args[1]).toEqual([1, -2.5, 0.003]);
    const d = f.get(11)!;
    expect(d.type).toBe('DIRECTION');
    expect(d.args[1]).toEqual([0, 0, 1]);
    expect(f.get(999)).toBeUndefined();
  });

  it('문자열 인코딩(따옴표, 역빗금, \\X\\, \\S\\, \\X2\\)', () => {
    const prod = f.get(12)!;
    expect(prod.args[0]).toBe('id;1');
    expect(prod.args[1]).toBe("it's \\ aé é 제품 end");
    expect(prod.args[3]).toEqual([new StepRef(13)]);
    const x4 = enc('\\X4\\0001F600\\X0\\');
    expect(decodeStepString(x4, 0, x4.length)).toBe('😀');
    // 날 UTF-8 바이트도 읽는다
    const u = enc('한글');
    expect(decodeStepString(u, 0, u.length)).toBe('한글');
  });

  it('$, *, 열거, 형식 있는 값, 2진, 중첩 목록, 긴 유효 숫자', () => {
    const ctx = f.get(13)!;
    expect(ctx.args[1]).toBeNull();
    const m = f.get(15)!;
    expect(m.args[1]).toBeInstanceOf(StepTyped);
    expect((m.args[1] as StepTyped).type).toBe('LENGTH_MEASURE');
    expect((m.args[1] as StepTyped).value).toBe(25.4);
    const b = f.get(16)!;
    expect(b.args[3]).toEqual(new StepEnum('UNSPECIFIED'));
    expect((b.args[5] as StepEnum).value).toBe('U');
    const l = f.get(17)!;
    expect(l.args[0]).toEqual([
      [1, 2],
      [3, [4, 5]],
    ]);
    expect(l.args[1]).toBe(DERIVED);
    expect(l.args[3]).toBe(-22.593750000000004);
    expect(l.args[4]).toBe(150);
  });

  it('복합 인스턴스 부분과 형식별 찾기', () => {
    const u = f.get(14)!;
    expect(u.parts!.map((p) => p.type)).toEqual(['LENGTH_UNIT', 'NAMED_UNIT', 'SI_UNIT']);
    expect(u.parts![1]!.args[0]).toBe(DERIVED);
    expect(f.idsOfType('SI_UNIT')).toEqual([14]);
    expect(f.idsOfType('CARTESIAN_POINT')).toEqual([10, 1000000]);
    expect(f.partNames(14)).toEqual(['LENGTH_UNIT', 'NAMED_UNIT', 'SI_UNIT']);
  });

  it('문자열 속 줄바꿈은 무시한다(긴 문자열을 나눠 쓴 파일)', () => {
    const g = new StepFile(enc("ISO-10303-21;\nHEADER;\nENDSEC;\nDATA;\n#1=PRODUCT('abc\r\ndef','',$,());\nENDSEC;\nEND-ISO-10303-21;\n"));
    expect(g.get(1)!.args[0]).toBe('abcdef');
  });

  it('깨진 문장은 건너뛰고 나머지를 읽는다', () => {
    const bad = new StepFile(enc("ISO-10303-21;\nHEADER;\nENDSEC;\nDATA;\n#1=CARTESIAN_POINT('',(0.,0.,0.));\n#2 GARBAGE;\n#3=DIRECTION('',(1.,0.,0.));\nENDSEC;\nEND-ISO-10303-21;\n"));
    expect(bad.count).toBe(2);
    expect(bad.skipped).toBe(1);
    expect(bad.get(3)!.args[1]).toEqual([1, 0, 0]);
  });

  it('517차: 개체 번호가 이 앱의 한도(ID_LIMIT = 4,294,967,295)를 넘는 문장은 문법 오류와 따로 센다 — 한도 번호까지는 읽는다', () => {
    // ISO 10303-21 셋째 판 5.4: 번호는 자릿수 한도가 없고 부록 D.4가 최댓값을 구현이 밝힐 한도로 둔다 — 넘는 문장은 문법이 맞다
    const f = new StepFile(enc("ISO-10303-21;\nHEADER;\nENDSEC;\nDATA;\n#4294967295=CARTESIAN_POINT('',(0.,0.,0.));\n#4294967296=CARTESIAN_POINT('',(1.,0.,0.));\n#99999999999999999999=DIRECTION('',(1.,0.,0.));\n#2 GARBAGE;\n#=DIRECTION('',(0.,1.,0.));\nENDSEC;\nEND-ISO-10303-21;\n"));
    expect([ID_LIMIT, f.count, f.overLimit, f.skipped, f.get(ID_LIMIT)?.type]).toEqual([4294967295, 1, 2, 2, 'CARTESIAN_POINT']);
  });

  it('533차: 목록은 함께 쓰는 쌓개에서 개체마다 제 배열로 떼어 내고, 같은 꼴의 복합 부분 이름 · 열거 값은 하나를 함께 쓴다', () => {
    const g = new StepFile(
      enc(
        [
          'ISO-10303-21;HEADER;ENDSEC;DATA;',
          "#1=FOO('',(1.,(2.,%)),(3.));",
          "#2=LIST_TEST((1,(2,(3,4)),()),('a',(.T.,.t.)),5.5);",
          "#3=DIRECTION('',(1.,0.,0.));",
          "#4=DIRECTION('',(1.,0.,0.));",
          '#5=(LENGTH_UNIT() NAMED_UNIT(*) SI_UNIT(.MILLI.,.METRE.));',
          '#6=(length_unit() NAMED_UNIT(*) SI_UNIT($,.METRE.));',
          '#7=(NAMED_UNIT(*) PLANE_ANGLE_UNIT() SI_UNIT($,.RADIAN.));',
          "#8=ORIENTED_EDGE('',*,*,#3,.T.);",
          "#9=REPRESENTATION('',(#3,#4,'x',#8),$);",
          'ENDSEC;END-ISO-10303-21;',
        ].join('\n'),
      ),
    );
    // 안쪽 목록에서 던진 개체 뒤에도 쌓개에 남은 값이 다음 개체로 새지 않는다
    expect(g.get(1)).toBeUndefined();
    const l = g.get(2)!;
    expect(l.args).toEqual([[1, [2, [3, 4]], []], ['a', [new StepEnum('T'), new StepEnum('T')]], 5.5]);
    // 개체마다 제 배열 — 한 개체의 목록을 바꿔도 다른 개체는 그대로
    const [d3, d4] = [g.get(3)!, g.get(4)!];
    expect(d3.args[1]).not.toBe(d4.args[1]);
    (d3.args[1] as number[])[0] = 9;
    expect(d4.args[1]).toEqual([1, 0, 0]);
    // 같은 열거 값은 같은 객체(소문자로 적어도)
    const tt = (l.args[1] as [string, StepEnum[]])[1];
    expect(tt[0]).toBe(tt[1]);
    expect(g.get(8)!.args[4]).toBe(tt[0]);
    // 같은 꼴의 복합 인스턴스: 부분 이름 목록 · 이은 형식 이름은 함께, 부분 · 인자는 제 것
    const [u5, u6, u7] = [g.get(5)!, g.get(6)!, g.get(7)!];
    expect(u6.type).toBe('LENGTH_UNIT+NAMED_UNIT+SI_UNIT');
    expect(u5.type).toBe(u6.type);
    expect(u7.type).toBe('NAMED_UNIT+PLANE_ANGLE_UNIT+SI_UNIT');
    expect(u5.parts).not.toBe(u6.parts);
    expect(u5.parts![2]!.args).toEqual([new StepEnum('MILLI'), new StepEnum('METRE')]);
    expect(u6.parts![2]!.args).toEqual([null, new StepEnum('METRE')]);
    expect(g.partNames(5)).toEqual(['LENGTH_UNIT', 'NAMED_UNIT', 'SI_UNIT']);
    expect(g.partNames(6)).toBe(g.partNames(5));
    expect(g.partNames(7)).toEqual(['NAMED_UNIT', 'PLANE_ANGLE_UNIT', 'SI_UNIT']);
    expect(g.idsOfType('SI_UNIT')).toEqual([5, 6, 7]);
    expect(g.idsOfType('LENGTH_UNIT')).toEqual([5, 6]);
    // 캐시를 비우면 함께 쓰던 열거 값도 새로 — 값은 같다
    g.clearCache();
    expect(g.get(8)!.args[4]).not.toBe(tt[0]);
    expect(g.get(8)!.args[4]).toEqual(new StepEnum('T'));
    // 참조 목록: 모두 참조면 그대로, 섞였으면 참조만
    expect(refList(g.get(9)!.args[1])).toEqual([3, 4, 8]);
    expect(refList([new StepRef(3), new StepRef(4)])).toEqual([3, 4]);
    expect(refList([])).toEqual([]);
    expect(refList(undefined)).toEqual([]);
  });

  it('534차: 수만 든 목록은 꼭 맞는 새 수 배열로(값 · 차례 그대로) — 섞인 목록 · 안쪽 목록 · 4,096칸 넘는 목록 · 빈 목록, 개체마다 제 배열', () => {
    const long = (n: number) => Array.from({ length: n }, (_, i) => `${i}.25`).join(',');
    const g = new StepFile(
      enc(
        [
          'ISO-10303-21;HEADER;ENDSEC;DATA;',
          "#1=CARTESIAN_POINT('',(1.5,-0.,2.E-3));",
          "#2=CARTESIAN_POINT('',(1.5,-0.,2.E-3));",
          "#3=MIXED((1,2.5,'a',#1),((0.5,1),(.T.,7)),());",
          `#4=LONG((${long(4096)}),(${long(4097)}));`,
          "#5=INTS('',(1,2,3,-4));",
          'ENDSEC;END-ISO-10303-21;',
        ].join('\n'),
      ),
    );
    const p1 = g.get(1)!.args[1] as number[];
    expect(p1).toEqual([1.5, -0, 0.002]);
    expect(Object.is(p1[1], -0)).toBe(true);
    expect(p1).toHaveLength(3);
    // 개체마다 제 배열 — 한 개체의 목록을 바꿔도 다른 개체는 그대로
    const p2 = g.get(2)!.args[1] as number[];
    expect(p2).not.toBe(p1);
    p1[0] = 9;
    expect(p2).toEqual([1.5, -0, 0.002]);
    // 섞인 목록은 그대로 섞이고, 그 안의 수만 든 목록만 수 배열
    expect(g.get(3)!.args).toEqual([[1, 2.5, 'a', new StepRef(1)], [[0.5, 1], [new StepEnum('T'), 7]], []]);
    // 상한(4,096칸)과 그 너머 목록 모두 값 · 차례 그대로
    const [a, b] = g.get(4)!.args as number[][];
    expect([a!.length, b!.length, a![0], a![4095], b![4096]]).toEqual([4096, 4097, 0.25, 4095.25, 4096.25]);
    expect(b!.every((v, i) => v === i + 0.25)).toBe(true);
    expect(g.get(5)!.args[1]).toEqual([1, 2, 3, -4]);
    // 캐시를 비우고 다시 읽어도 같다
    g.clearCache();
    expect(g.get(1)!.args[1]).toEqual([1.5, -0, 0.002]);
  });

  it('큰 파일 색인(5만 인스턴스)', () => {
    const parts = ['ISO-10303-21;HEADER;ENDSEC;DATA;'];
    for (let i = 1; i <= 50000; i++) parts.push(`#${i}=CARTESIAN_POINT('',(${i}.,${-i}.5,0.));`);
    parts.push('ENDSEC;END-ISO-10303-21;');
    const big = new StepFile(enc(parts.join('\n')));
    expect(big.count).toBe(50000);
    expect(big.get(43210)!.args[1]).toEqual([43210, -43210.5, 0]);
  });
});
