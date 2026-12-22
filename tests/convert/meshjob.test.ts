/**
 * STEP STL 변환 쪽의 진짜 처리기: 워커 안 일(src/convert/meshjob.ts stepToMeshFile — 앱 열기와 같은 해석 parseStepFile, 앱 내보내기와 같은 meshesToStl·meshesToObj),
 * 해석 워커의 'mesh' 요청(src/worker/parse.worker.ts — 가짜 self로 들여와 ParseClient와 잇는다, propsflow 꼴), 변환기(src/convert/make.ts MeshMaker).
 * - STL: 80바이트 머리(앱 내보내기와 같은 「OpenCAD STEP viewer - 이름 - units 단위」)·삼각형 수·길이 84 + 50n, 바이트가 앱 내보내기 길과 같다
 * - OBJ: 머리 주석·o 묶음·v·f 수, 곡면 품질 「세밀」은 삼각형이 늘어난다, 압축 STEP·예제 STEP(tools/mobile-sample.stp)도 삼각형 > 0
 * - 워커는 'mesh' 뒤 앞 문서의 적분 거리·곡면 정의를 버리고 문서를 남기지 않는다(파일마다 한 벌만)
 * - 515차: 원점에서 1 km보다 먼 모형의 STL은 그 축만 원점 가까이로 옮겨 담아 모양이 그대로(뺀 거리는 결과 shift), OBJ는 원래 자리를 소수 4자리로 — SKP 509차와 같은 판단
 * - 523차: STEP 여럿 든 ZIP은 앱 열기가 정보 탭 경고로 알리는 글(가장 큰 것을 열었고 나머지 이름 모두)을 결과(source.notes)에 담고 변환기가 결과 줄 몫(notes)으로 넘긴다
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Scene3d } from 'opencad-viewer3d/types';
import { ParseClient } from '../../src/app/client';
import { QUALITY_OPTIONS } from '../../src/app/display';
import { farNote, meshesToStl } from '../../src/app/export';
import { parseStepFile } from '../../src/app/job';
import type { MeshResult, ParseResponse } from '../../src/app/protocol';
import { MeshMaker } from '../../src/convert/make';
import { shownMeshes, stepToMeshFile } from '../../src/convert/meshjob';
import { MeshEmpty, movedText } from '../../src/convert/rules';
import { cube, cylinder, StepText } from '../stepText';
import { makeZip } from '../zipText';

const ROOT = join(__dirname, '../..');

function stepOf(name: string, make: (w: StepText) => number, unit: 'mm' | 'inch' = 'mm'): Uint8Array {
  const w = new StepText();
  w.product(name, [make(w)], w.context(unit));
  return w.bytes(`${name}.stp`);
}
const CUBE = stepOf('cube', (w) => cube(w, 10).solid);
const CYL = stepOf('cyl', (w) => cylinder(w, 10, 20));
const text = (b: ArrayBuffer) => new TextDecoder().decode(b);
const lines = (obj: string, head: string) => obj.split('\n').filter((l) => l.startsWith(head)).length;

describe('워커 안 일: STEP → STL·OBJ', () => {
  it('STL: 머리·삼각형 수·길이, 바이트가 앱 열기 + 앱 내보내기(meshesToStl) 길과 같다', async () => {
    const r = await stepToMeshFile('cube.stp', CUBE.slice(), 'stl');
    expect([r.triangles, r.meshes, r.units, r.empty]).toEqual([12, 1, 'mm', undefined]);
    expect(r.data.byteLength).toBe(84 + 50 * 12);
    const dv = new DataView(r.data);
    expect(dv.getUint32(80, true)).toBe(12);
    expect(text(r.data.slice(0, 80)).replace(/\0+$/, '')).toBe('OpenCAD STEP viewer - cube.stp - units mm');
    // 앱이 같은 파일을 열어 「STL — 보이는 것」으로 내보낸 바이트와 같다(같은 해석·같은 함수·같은 머리)
    const app = await parseStepFile('cube.stp', CUBE.slice(), () => {}, {}, () => {}, () => {});
    expect(Buffer.from(meshesToStl(shownMeshes(app.scene), 'OpenCAD STEP viewer - cube.stp - units mm')).equals(Buffer.from(r.data))).toBe(true);
  });

  it('OBJ: 머리 주석·부품 이름 묶음(o)·정점·면 수, 단위는 STEP 파일의 것(인치 파일은 inch)', async () => {
    const r = await stepToMeshFile('cube.stp', CUBE.slice(), 'obj');
    const obj = text(r.data);
    expect(obj.split('\n')[0]).toBe('# OpenCAD STEP viewer - cube.stp - units mm');
    expect(obj).toContain('\no cube\n');
    expect(lines(obj, 'f ')).toBe(12);
    expect(lines(obj, 'v ')).toBeGreaterThanOrEqual(8);
    const inch = await stepToMeshFile('in.stp', stepOf('in', (w) => cube(w, 1).solid, 'inch'), 'obj');
    expect(inch.units).toBe('inch');
    expect(text(inch.data).split('\n')[0]).toBe('# OpenCAD STEP viewer - in.stp - units inch');
  });

  it('곡면 품질 「세밀」(앱 표시 설정과 같은 값)은 둥근 면을 더 촘촘히 — 삼각형이 늘고, 진행은 0~1 안에서 쓰기 단계로 끝난다', async () => {
    const seen: number[] = [];
    const normal = await stepToMeshFile('cyl.stp', CYL.slice(), 'stl', QUALITY_OPTIONS.normal, (f) => seen.push(f));
    const fine = await stepToMeshFile('cyl.stp', CYL.slice(), 'stl', QUALITY_OPTIONS.fine);
    expect(normal.triangles).toBeGreaterThan(0);
    expect(fine.triangles).toBeGreaterThan(normal.triangles);
    // 해석 몫(0~0.95) 뒤 쓰기 단계(0.95) — 모두 0~1
    expect(seen.length).toBeGreaterThan(1);
    expect(seen.every((f) => f >= 0 && f <= 1)).toBe(true);
    expect(seen.at(-1)).toBeCloseTo(0.95, 6);
  });

  it('압축 STEP(gzip)과 예제 STEP(tools/mobile-sample.stp)도 삼각형 > 0', async () => {
    const gz = await stepToMeshFile('cube.stp.gz', new Uint8Array(gzipSync(CUBE)), 'stl');
    expect([gz.triangles, gz.source?.containers]).toEqual([12, ['gzip']]);
    const sample = readFileSync(join(ROOT, 'tools/mobile-sample.stp'));
    for (const format of ['stl', 'obj'] as const) expect((await stepToMeshFile('mobile-sample.stp', new Uint8Array(sample), format)).triangles, format).toBeGreaterThan(0);
  });

  it('STEP이 아니면 앱 열기와 같은 오류, 형상이 없으면 던지지 않고 빈 결과(까닭과 함께)', async () => {
    await expect(stepToMeshFile('a.stp', new TextEncoder().encode('hello'), 'stl')).rejects.toThrow('STEP 파일이 아닙니다');
    const empty = new TextEncoder().encode("ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION((''),'2;1');\nFILE_NAME('e.stp','',(''),(''),'','','');\nFILE_SCHEMA(('AUTOMOTIVE_DESIGN'));\nENDSEC;\nDATA;\nENDSEC;\nEND-ISO-10303-21;\n");
    const r = await stepToMeshFile('e.stp', empty, 'stl');
    expect([r.triangles, r.data.byteLength, r.empty?.geometry]).toEqual([0, 0, false]);
  });

  it('보이는 그물: 파일이 숨긴 레이어(그 그물이 처음 든 레이어)의 그물은 뺀다 — 뷰어가 처음 여는 꼴', () => {
    const mesh = (id: string) => ({ id, positions: new Float32Array(9), color: [1, 1, 1, 1] as [number, number, number, number] });
    const scene = { meshes: [mesh('a'), mesh('b'), mesh('c')], lines: [], units: 'mm', meta: { layers: [{ name: 'hidden', visible: false, meshIds: ['a'] }, { name: 'shown', visible: true, meshIds: ['a', 'b'] }] } } as unknown as Scene3d;
    expect(shownMeshes(scene).map((m) => m.id)).toEqual(['b', 'c']);
  });

  it('551차 파일이 숨긴 형상 · 레이어를 빼면 결과에 그렇다고, 모두 숨긴 파일은 숨긴 형상을 그대로 바꾸고 그렇다고 알린다', async () => {
    /** 상자 10 · 상자 5를 놓고 뒤의 hide개를 숨긴 파일. layer면 표현 대신 그 입체가 든 레이어를 숨긴다 */
    const file = (hide: number, layer = false): Uint8Array => {
      const w = new StepText();
      const ctx = w.context();
      const solids = [cube(w, 10).solid, cube(w, 5, [50, 0, 0]).solid];
      const reps = solids.map((s, i) => w.product(`p${i}`, [s], ctx).rep);
      const off = (layer ? solids.map((s) => w.add('PRESENTATION_LAYER_ASSIGNMENT', `'L${s}','',(#${s})`)) : reps).slice(2 - hide);
      if (off.length) w.add('INVISIBILITY', `(${off.map((x) => `#${x}`).join(',')})`);
      return w.bytes();
    };
    const run = async (b: Uint8Array) => {
      const r = await stepToMeshFile('h.stp', b, 'stl');
      return [r.triangles, r.meshes, r.warnings];
    };
    const LEFT = '파일이 숨긴 형상 · 레이어(INVISIBILITY)는 넣지 않았습니다';
    expect(await run(file(0))).toEqual([24, 2, undefined]);
    expect(await run(file(1))).toEqual([12, 1, [LEFT]]);
    expect(await run(file(1, true))).toEqual([12, 1, [LEFT]]);
    expect(await run(file(2))).toEqual([24, 2, ['파일이 형상을 모두 숨겨 두어(INVISIBILITY) 숨긴 형상까지 읽었습니다']]);
    // 552차 「숨긴 형상도 넣기」: 숨긴 표현 · 레이어의 그물까지 — 뺀 것이 없으니 그 알림도 없다. 모두 숨긴 파일은 같은 결과
    const every = async (b: Uint8Array) => {
      const r = await stepToMeshFile('h.stp', b, 'stl', { hidden: true });
      return [r.triangles, r.meshes, r.warnings];
    };
    expect(await every(file(1))).toEqual([24, 2, undefined]);
    expect(await every(file(1, true))).toEqual([24, 2, undefined]);
    expect((await every(file(2))).slice(0, 2)).toEqual([24, 2]);
    // 앱 열기(적분을 미루는 길)도 같은 해석 — 장면에 그렸다는 표시가 남고 적분할 입체도 온다
    const app = await parseStepFile('h.stp', file(2), () => {}, {}, () => {}, () => {});
    expect([app.scene.meshes.map((m) => m.id), (app.scene.meta as { hiddenShown?: string }).hiddenShown, app.props?.solids]).toEqual([['step-h1', 'step-h2'], 'all', 2]);
    // 일부만 숨긴 파일은 앱이 켤 때만(ParseOptions.hidden)
    const some = await parseStepFile('h.stp', file(1), () => {}, { hidden: true });
    expect([some.scene.meshes.map((m) => m.id), some.scene.warnings ?? []]).toEqual([['step-1', 'step-h1'], []]);
    expect((await parseStepFile('h.stp', file(1))).scene.meshes.map((m) => m.id)).toEqual(['step-1']);
  });

  it('515차 원점에서 먼 모형: STL은 1 km보다 먼 축만 원점 가까이로 옮겨 담아 모양이 그대로(옮긴 거리는 결과에), OBJ는 원래 자리 — SKP 509차와 같은 판단', async () => {
    /** 이진 STL·OBJ → [범위 아래, 범위 크기, 넓이, 부피](부피는 첫 점 기준 — 견주는 셈이 자릿수를 잃지 않게) */
    const measure = (tris: number[][][]): [number[], number[], number, number] => {
      const all = tris.flat();
      const lo = [0, 1, 2].map((k) => Math.min(...all.map((p) => p[k]!)));
      const hi = [0, 1, 2].map((k) => Math.max(...all.map((p) => p[k]!)));
      const c = all[0]!;
      let area = 0;
      let vol = 0;
      for (const t of tris) {
        const [a, b, d] = t.map((p) => p.map((v, k) => v - c[k]!)) as [number[], number[], number[]];
        const u = [0, 1, 2].map((k) => b[k]! - a[k]!);
        const w = [0, 1, 2].map((k) => d[k]! - a[k]!);
        area += Math.hypot(u[1]! * w[2]! - u[2]! * w[1]!, u[2]! * w[0]! - u[0]! * w[2]!, u[0]! * w[1]! - u[1]! * w[0]!) / 2;
        vol += (a[0]! * (b[1]! * d[2]! - b[2]! * d[1]!) - a[1]! * (b[0]! * d[2]! - b[2]! * d[0]!) + a[2]! * (b[0]! * d[1]! - b[1]! * d[0]!)) / 6;
      }
      return [lo, hi.map((v, k) => v - lo[k]!), area, vol];
    };
    const stl = (buf: ArrayBuffer): number[][][] => {
      const dv = new DataView(buf);
      return Array.from({ length: dv.getUint32(80, true) }, (_, t) => [0, 1, 2].map((p) => [0, 1, 2].map((k) => dv.getFloat32(84 + t * 50 + 12 + p * 12 + k * 4, true))));
    };
    const obj = (buf: ArrayBuffer): number[][][] => {
      const ls = text(buf).split('\n');
      const v = ls.filter((l) => l.startsWith('v ')).map((l) => l.slice(2).split(' ').map(Number));
      return ls.filter((l) => l.startsWith('f ')).map((l) => l.slice(2).split(' ').map((i) => v[Number(i) - 1]!));
    };
    const A = 2.3;
    const bad: string[] = [];
    // [단위, 놓은 자리(장면 단위), STL에서 빼야 할 거리(장면 단위 — 1 km 넘게 먼 축만 1 m(인치 파일은 1,000 in) 배수, 0이면 그대로)]
    const cases: ['mm' | 'inch' | 'm', [number, number, number], [number, number, number]][] = [
      ['mm', [0.3, 0.7, 0.1], [0, 0, 0]],
      ['mm', [1e5 + 0.3, 0.7, 0.1], [0, 0, 0]],
      ['mm', [1e6 - 10.3, -1e6 + 10.7, 0.1], [0, 0, 0]],
      ['mm', [1e7 + 0.3, -5e6 + 0.7, 0.1], [1e7, -5e6, 0]],
      ['mm', [2.5e7 + 0.3, 0.7, 0.1], [2.5e7, 0, 0]],
      ['mm', [2e8 + 0.3, 5.5e8 + 0.7, -3e5 + 0.1], [2e8, 5.5e8, 0]],
      ['mm', [-5e8 + 0.3, 0.7, 0.1], [-5e8, 0, 0]],
      ['inch', [4e6 + 0.3, 0.7, 0.1], [4e6, 0, 0]],
      ['m', [1e4 + 0.3, 0.7, 0.1], [1e4, 0, 0]],
    ];
    for (const [unit, at, want] of cases) {
      const w = new StepText();
      w.product('far', [cube(w, A, at).solid], w.context(unit === 'inch' ? 'inch' : 'mm'));
      const bytes = unit === 'm' ? new TextEncoder().encode(text(w.bytes('far.stp').slice().buffer as ArrayBuffer).replace('SI_UNIT(.MILLI.,.METRE.)', 'SI_UNIT($,.METRE.)')) : w.bytes('far.stp');
      const name = `${unit} ${at.join(',')}`;
      const mm = unit === 'inch' ? 25.4 : unit === 'm' ? 1000 : 1;
      // 담긴 좌표가 1e4 mm 안이면 크기 0.01 mm · 넓이 · 부피 상대 1e-5 안, 더 멀면(옮기지 않는 1 km 안) 크기만 1 km의 32비트 눈금(1/16 mm) 안 — SKP 509차 판단(전에는 1e7 mm면 1 mm 눈금)
      const shape = (m: ReturnType<typeof measure>, what: string, strict: boolean): void => {
        const off = m[1].some((s) => Math.abs(s - A) * mm > (strict ? 0.01 : 1 / 16)) || (strict && (Math.abs(m[2] / (6 * A * A) - 1) > 1e-5 || Math.abs(m[3] / A ** 3 - 1) > 1e-5));
        if (off) bad.push(`${name} ${what}: 크기 ${m[1].map((s) => s.toFixed(4))} 넓이 ${m[2].toFixed(4)} 부피 ${m[3].toFixed(4)}`);
      };
      const s = await stepToMeshFile('far.stp', bytes.slice(), 'stl');
      const ms = measure(stl(s.data));
      const strict = Math.max(...ms[0].map((v, k) => Math.abs(v) + ms[1][k]!)) * mm < 1e4;
      shape(ms, 'STL', strict);
      const shift = s.shift ?? [0, 0, 0];
      if (shift.join() !== want.join()) bad.push(`${name} STL 뺀 거리 ${shift.join()} (기대 ${want.join()})`);
      // 뺀 거리를 다시 더하면 원래 자리(0.01 mm 안)
      if (ms[0].some((v, k) => Math.abs(v + shift[k]! - at[k]!) * mm > (strict ? 0.01 : 1 / 16))) bad.push(`${name} STL 자리 ${ms[0].map((v, k) => v + shift[k]!).join()}`);
      const o = await stepToMeshFile('far.stp', bytes.slice(), 'obj');
      const mo = measure(obj(o.data));
      shape(mo, 'OBJ', true);
      if (o.shift || mo[0].some((v, k) => Math.abs(v - at[k]!) * mm > 0.01)) bad.push(`${name} OBJ 자리 ${mo[0].join()}${o.shift ? ' 옮김' : ''}`);
    }
    expect(bad).toEqual([]);
    // 가까운 모형의 STL은 바이트까지 앱 내보내기 길 그대로(옮김 없음)
    const near = await stepToMeshFile('cube.stp', CUBE.slice(), 'stl');
    expect(near.shift).toBeUndefined();
    // 변환 쪽 결과 줄 조각(옮긴 거리 = 뺀 거리의 반대)과 앱 알림 덧글
    expect([movedText([1e7, -5e6, 0]), farNote([0, 0, 0]), farNote([1e7, -5e6, 0])]).toEqual([
      '원점 가까이로 옮김(X -10,000,000, Y 5,000,000, Z 0)',
      null,
      '원점에서 먼 모형이라 STL은 원점 가까이로 옮겨 담았습니다(X -10,000,000 · Y 5,000,000 · Z 0만큼). 원래 자리가 필요하면 OBJ로 내보내십시오.',
    ]);
  });
});

// ───────────────────────── 해석 워커 'mesh' 요청 ─────────────────────────

/** 워커 본문이 쓰는 self */
const ctx: { onmessage: ((ev: { data: unknown }) => unknown) | null; postMessage: (m: unknown) => void } = { onmessage: null, postMessage: () => {} };
let sent: ParseResponse[] = [];
let live: FakeWorker | null = null;

class FakeWorker {
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  terminated = false;
  constructor() {
    live = this;
  }
  postMessage(m: unknown): void {
    const data = structuredClone(m);
    setTimeout(() => void ctx.onmessage?.({ data }), 0);
  }
  terminate(): void {
    this.terminated = true;
  }
}

const until = async (ok: () => boolean, what: string) => {
  const end = Date.now() + 20_000;
  while (!ok() && Date.now() < end) await new Promise((r) => setTimeout(r, 2));
  if (!ok()) throw new Error(`기다림 끝: ${what}`);
};

const g = globalThis as unknown as { self?: unknown; Worker?: unknown };
const saved = { self: g.self, Worker: g.Worker };

beforeAll(async () => {
  ctx.postMessage = (m) => {
    const msg = structuredClone(m) as ParseResponse;
    sent.push(msg);
    if (live && !live.terminated) setTimeout(() => live?.onmessage?.({ data: msg }), 0);
  };
  g.self = ctx;
  g.Worker = FakeWorker;
  await import('../../src/worker/parse.worker');
});

afterAll(() => {
  g.self = saved.self;
  g.Worker = saved.Worker;
});

describe("해석 워커 'mesh' 요청과 변환기", () => {
  it("ParseClient.mesh: 워커가 STL 바이트만 보낸다(장면 없음) — 직접 부른 워커 안 일과 같은 바이트", async () => {
    sent = [];
    const client = new ParseClient();
    const r = await client.mesh('cube.stp', CUBE.slice().buffer, 'stl');
    const done = sent.find((m) => m.type === 'mesh') as { result: MeshResult } | undefined;
    expect(Object.keys(done!.result).sort()).toEqual(['data', 'meshes', 'triangles', 'units']);
    expect(r.triangles).toBe(12);
    const direct = await stepToMeshFile('cube.stp', CUBE.slice(), 'stl');
    expect(Buffer.from(r.data).equals(Buffer.from(direct.data))).toBe(true);
    client.dispose();
  });

  it("'mesh'는 앞 해석의 적분 거리·곡면 정의를 버리고 아무것도 남기지 않는다(그 번호로 적분을 맡겨도 소식이 없다)", async () => {
    sent = [];
    const client = new ParseClient();
    const parsed = await client.parse('cyl.stp', CYL.slice().buffer);
    expect(parsed.props?.solids).toBe(1);
    const oldId = Math.max(...sent.map((m) => m.id));
    await client.mesh('cyl.stp', CYL.slice().buffer, 'obj');
    // 손님도 맡길 것이 없다고 안다
    expect(client.integrateProps(() => {})).toBe(false);
    // 워커에 옛 번호로 직접 맡겨도 소식이 없다(적분 거리를 버렸다)
    const before = sent.length;
    await ctx.onmessage?.({ data: { id: oldId, type: 'props' } });
    await ctx.onmessage?.({ data: { id: oldId, type: 'surfaces' } });
    await until(() => sent.length > before, '곡면 정의 대답');
    expect(sent.slice(before).map((m) => [m.type, (m as { data?: unknown }).data])).toEqual([['surfaces', null]]);
    client.dispose();
  });

  it('523차 STEP 여럿 든 ZIP: 결과(source.notes)와 변환기 결과(notes)에 앱 열기의 정보 탭 경고와 같은 글(가장 큰 것 · 나머지 이름 모두), STEP 하나뿐인 ZIP · gzip은 없음', async () => {
    const zip = makeZip([{ name: 'cube.stp', data: CUBE }, { name: 'sub/cyl.step', data: CYL }, { name: 'readme.txt', data: new TextEncoder().encode('hi') }, { name: 'more/cube2.p21', data: CUBE }]);
    // 앱 열기(해석 워커 'parse'와 같은 해석) — 정보 탭 경고 맨 앞
    const app = await parseStepFile('parts.zip', zip.slice(), () => {}, {}, () => {}, () => {});
    const want = (app.scene.warnings ?? []).filter((w) => w.startsWith('ZIP 안 STEP 파일'));
    expect(want).toHaveLength(1);
    expect(['cube.stp', 'sub/cyl.step', 'more/cube2.p21'].every((n) => want[0]!.includes(n))).toBe(true);
    expect((await stepToMeshFile('parts.zip', zip.slice(), 'stl')).source?.notes).toEqual(want);
    const maker = new MeshMaker();
    const out = await maker.make(new File([zip.slice() as BlobPart], 'parts.zip'), zip.slice().buffer, { format: 'stl', quality: 'normal' }, () => {});
    const single = makeZip([{ name: 'cube.stp', data: CUBE }]);
    const one = await maker.make(new File([single.slice() as BlobPart], 'one.zip'), single.slice().buffer, { format: 'obj', quality: 'normal' }, () => {});
    const gz = await maker.make(new File([], 'cube.stp.gz'), new Uint8Array(gzipSync(CUBE)).buffer, { format: 'stl', quality: 'normal' }, () => {});
    expect([out.notes, one.notes, gz.notes, out.name, one.name, gz.name]).toEqual([want, undefined, undefined, 'parts.stl', 'one.obj', 'cube.stl']);
    maker.release();
  });

  it('MeshMaker: 결과는 Blob(앱 내보내기와 같은 MIME)·저장 이름·삼각형 수, 삼각형이 없으면 MeshEmpty, release는 워커를 놓는다', async () => {
    const maker = new MeshMaker();
    const progress: number[] = [];
    const file = new File([CUBE.slice() as BlobPart], 'cube.STEP');
    const out = await maker.make(file, CUBE.slice().buffer, { format: 'obj', quality: 'fine' }, (f) => progress.push(f));
    expect([out.name, out.blob.type, out.triangles, out.meshes, out.units]).toEqual(['cube.obj', 'model/obj', 12, 1, 'mm']);
    expect((await out.blob.text()).startsWith('# OpenCAD STEP viewer - cube.STEP - units mm')).toBe(true);
    expect(progress.length).toBeGreaterThan(0);
    const empty = new TextEncoder().encode("ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION((''),'2;1');\nFILE_NAME('e.stp','',(''),(''),'','','');\nFILE_SCHEMA(('AUTOMOTIVE_DESIGN'));\nENDSEC;\nDATA;\nENDSEC;\nEND-ISO-10303-21;\n");
    await expect(maker.make(new File([empty as BlobPart], 'e.stp'), empty.slice().buffer, { format: 'stl', quality: 'normal' }, () => {})).rejects.toBeInstanceOf(MeshEmpty);
    const w = live!;
    maker.release();
    expect(w.terminated).toBe(true);
  });
});
