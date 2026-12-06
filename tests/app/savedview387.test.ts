/**
 * 387차: 저장된 보기(AP242 카메라)의 카메라 자리·목표·위·보기 높이·눈 거리가 코어가 쓸 수 있는 값이 아니면
 * (유한하지 않음·|값| > 코어 COORD_LIMIT 1e15) 그 보기만 빼고 이미 있는 경고 「읽지 못해 뺀 부분」으로 센다. 다른 보기·그물은 그대로.
 * 전(.runtime/r387/fuzz.mjs — 앱 예제 평행·중심 투영 × 칸 다섯 × 1E16·1E20·1E29·NaN 등 30개): 1e15 < |값| ≤ 1e30인 20개는
 * 보기 목록에 남아 고르면 앱 카메라(대상·거리)가 1e15 밖 — 먼 곳을 봄(386차가 남긴 것), 카메라 기준계를 못 읽는 NaN 3개는 경고 없이 빠짐.
 * 창 자리·높이·투영점을 못 읽을 때의 기본값 채움(대상 원점·지금 카메라 거리·투영점 (0,0,1))은 먼 곳이 아니라 그대로 둔다.
 */
import { COORD_LIMIT } from 'opencad-viewer3d';
import { describe, expect, it } from 'vitest';
import { sampleStepText } from '../../src/app/sample';
import { stepToScene } from '../../src/scene';

const DROP = '읽지 못해 뺀 부분 1곳(형상·선·PMI·색·레이어·속성 — 읽다가 오류가 났거나 좌표가 잘못됨)';
const SAMPLE = sampleStepText();
const open = (t: string) => stepToScene(new TextEncoder().encode(t));
const views = (s: ReturnType<typeof stepToScene>) => (s.meta as unknown as { pmi?: { views?: { name: string; target: number[]; pmiIds?: string[] }[] } }).pmi?.views ?? [];

const line = (t: string, id: number): string => {
  const m = new RegExp(`^#${id}=([^;]*);`, 'm').exec(t);
  if (!m) throw new Error(`#${id} 없음`);
  return m[1]!;
};
const replaceLine = (t: string, id: number, body: string): string => t.replace(new RegExp(`^#${id}=[^;]*;`, 'm'), `#${id}=${body};`);
/** CARTESIAN_POINT·DIRECTION 좌표를 바꿈(k번 하나 또는 모두) */
function setCoords(t: string, id: number, put: (c: string[]) => string[]): string {
  const m = /^(CARTESIAN_POINT|DIRECTION)\('([^']*)',\(([^)]*)\)\)$/.exec(line(t, id));
  if (!m) throw new Error(`점·방향 아님 #${id}`);
  return replaceLine(t, id, `${m[1]}('${m[2]}',(${put(m[3]!.split(',')).join(',')}))`);
}

const cam = /^#(\d+)=CAMERA_MODEL_D3\('[^']*',#(\d+),#(\d+)\);/m.exec(SAMPLE)!;
const camAx = /^AXIS2_PLACEMENT_3D\('[^']*',#(\d+),#(\d+),#(\d+)\)$/.exec(line(SAMPLE, Number(cam[2])))!.slice(1).map(Number) as [number, number, number];
const volId = Number(cam[3]);
const vol = /^VIEW_VOLUME\(\.PARALLEL\.,#(\d+),.*,#(\d+)\)$/.exec(line(SAMPLE, volId))!;
const boxId = Number(vol[2]);
const box = /^PLANAR_BOX\('([^']*)',([^,]*),([^,]*),#(\d+)\)$/.exec(line(SAMPLE, boxId))!;
const winPt = Number(/^AXIS2_PLACEMENT_2D\('[^']*',#(\d+),#(\d+)\)$/.exec(line(SAMPLE, Number(box[4])))![1]);
const CENTRAL = replaceLine(SAMPLE, volId, line(SAMPLE, volId).replace('.PARALLEL.', '.CENTRAL.'));

const variants: Record<string, (v: string) => string> = {
  '카메라 자리 x': (v) => setCoords(SAMPLE, camAx[0], (c) => [v, c[1]!, c[2]!]),
  '목표(보기 창 자리) x': (v) => setCoords(SAMPLE, winPt, (c) => [v, c[1]!]),
  '보기 높이': (v) => replaceLine(SAMPLE, boxId, `PLANAR_BOX('${box[1]}',${box[2]},${v},#${box[4]})`),
  '중심 투영 눈 거리': (v) => setCoords(CENTRAL, Number(vol[1]), (c) => [c[0]!, c[1]!, v]),
  '중심 투영 목표 x': (v) => setCoords(CENTRAL, winPt, (c) => [v, c[1]!]),
};

const base = open(SAMPLE);

describe('저장된 보기 카메라 값이 코어 한도 밖이면 그 보기만 뺀다(387차)', () => {
  it('셈이 가정한 값 그대로 — 코어 한도 1e15, 앱 예제 보기 하나·경고 없음', () => {
    expect(COORD_LIMIT).toBe(1e15);
    expect(views(base).map((v) => v.name)).toEqual(['윗면 보기']);
    expect(base.warnings ?? []).toEqual([]);
    expect(views(open(CENTRAL)).map((v) => v.name)).toEqual(['윗면 보기']);
  });

  it.each([
    ['카메라 자리 x', '1.E16'],
    ['카메라 자리 x', '1.E29'],
    ['목표(보기 창 자리) x', '1.E20'],
    ['보기 높이', '1.E16'],
    ['중심 투영 눈 거리', '1.E20'],
    ['중심 투영 목표 x', '1.E16'],
  ])('%s = %s: 보기를 빼고 경고 한 줄, 그물·선은 그대로', (slot, v) => {
    const s = open(variants[slot]!(v));
    expect(views(s)).toEqual([]);
    expect(s.warnings).toEqual([DROP]);
    expect(s.meshes.length).toBe(base.meshes.length);
    expect(s.lines.length).toBe(base.lines.length);
  });

  it('카메라 기준계를 못 읽는 NaN(자리·위)도 조용히 빠지지 않고 경고로 센다', () => {
    for (const t of [setCoords(SAMPLE, camAx[0], (c) => ['NaN', c[1]!, c[2]!]), setCoords(SAMPLE, camAx[2], () => ['NaN', '0.', '0.'])]) {
      const s = open(t);
      expect(views(s)).toEqual([]);
      expect(s.warnings).toEqual([DROP]);
    }
  });

  it('반례: 한도 안 큰 값(1E14)·0 길이 위·못 읽는 높이는 보기를 남기고 경고 없음', () => {
    const near = open(variants['카메라 자리 x']!('1.E14'));
    expect(views(near)[0]!.target[0]).toBe(1e14);
    expect(near.warnings ?? []).toEqual([]);
    for (const t of [setCoords(SAMPLE, camAx[2], () => ['0.', '0.', '0.']), variants['보기 높이']!('NaN')]) {
      const s = open(t);
      expect(views(s).map((v) => v.name)).toEqual(['윗면 보기']);
      expect(s.warnings ?? []).toEqual([]);
    }
  });

  it('보기가 둘이면 먼 보기만 빠지고 멀쩡한 보기(표현 PMI 포함)는 그대로', () => {
    const dm = Number(/^#\d+=CAMERA_USAGE\(#\d+,#(\d+)\);/m.exec(SAMPLE)![1]);
    const n = 1 + Math.max(...[...SAMPLE.matchAll(/^#(\d+)=/gm)].map((m) => Number(m[1])));
    const extra = [
      `#${n}=CARTESIAN_POINT('',(1.E20,5.,2.));`,
      `#${n + 1}=AXIS2_PLACEMENT_3D('',#${n},#${camAx[1]},#${camAx[2]});`,
      `#${n + 2}=CAMERA_MODEL_D3('far',#${n + 1},#${volId});`,
      `#${n + 3}=CAMERA_USAGE(#${n + 2},#${dm});`,
    ].join('\n');
    const at = SAMPLE.lastIndexOf('ENDSEC;');
    const s = open(`${SAMPLE.slice(0, at)}${extra}\n${SAMPLE.slice(at)}`);
    expect(views(s).map((v) => v.name)).toEqual(['윗면 보기']);
    expect(views(s)[0]!.pmiIds).toEqual(views(base)[0]!.pmiIds);
    expect(s.warnings).toEqual([DROP]);
    expect(s.meshes.length).toBe(base.meshes.length);
  });
});
