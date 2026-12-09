/**
 * STEP STL 변환 쪽의 진짜 처리기: 워커 안 일(src/convert/meshjob.ts stepToMeshFile — 앱 열기와 같은 해석 parseStepFile, 앱 내보내기와 같은 meshesToStl·meshesToObj),
 * 해석 워커의 'mesh' 요청(src/worker/parse.worker.ts — 가짜 self로 들여와 ParseClient와 잇는다, propsflow 꼴), 변환기(src/convert/make.ts MeshMaker).
 * - STL: 80바이트 머리(앱 내보내기와 같은 「OpenCAD STEP viewer - 이름 - units 단위」)·삼각형 수·길이 84 + 50n, 바이트가 앱 내보내기 길과 같다
 * - OBJ: 머리 주석·o 묶음·v·f 수, 곡면 품질 「세밀」은 삼각형이 늘어난다, 압축 STEP·예제 STEP(tools/mobile-sample.stp)도 삼각형 > 0
 * - 워커는 'mesh' 뒤 앞 문서의 적분 거리·곡면 정의를 버리고 문서를 남기지 않는다(파일마다 한 벌만)
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Scene3d } from 'opencad-viewer3d/types';
import { ParseClient } from '../../src/app/client';
import { QUALITY_OPTIONS } from '../../src/app/display';
import { meshesToStl } from '../../src/app/export';
import { parseStepFile } from '../../src/app/job';
import type { MeshResult, ParseResponse } from '../../src/app/protocol';
import { MeshMaker } from '../../src/convert/make';
import { shownMeshes, stepToMeshFile } from '../../src/convert/meshjob';
import { MeshEmpty } from '../../src/convert/rules';
import { cube, cylinder, StepText } from '../stepText';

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
