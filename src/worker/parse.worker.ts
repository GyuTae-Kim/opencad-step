/**
 * STEP 해석 워커: 파일 바이트를 화면 밖에서 해석해 Scene3d로 돌려준다(일은 src/app/job.ts — 압축 STEP 풀기 포함).
 * 진행률(onProgress)은 60ms에 한 번 이하로 알리고, 결과의 형식 배열은 이전 가능한 버퍼로 넘긴다(protocol.ts collectTransfers —
 * 버퍼가 TRANSFER_MAX개를 넘는 큰 조립은 큰 것부터 그만큼만 옮기고 나머지는 복사한다: 이전 목록이 길면 postMessage가 개수의 제곱으로 느려진다).
 * 그물 법선은 넘기기 전에 Int8 정점 4값으로 줄인다(normals.ts — 해석기 stepToScene은 Float32 그대로).
 *
 * 닫힌 입체의 질량 속성(곡면 적분)은 해석 결과에 넣지 않고 적분 거리만 남긴다. 화면이 문서를 보인 뒤 'props'를 보내면
 * 면 단위로 나눠(PROPS_SLICE_MS마다 쉬며) 적분해 끝낸 입체의 값을 'props'로 보낸다. 새 해석 요청이 오면 앞 문서의 적분은 그만둔다.
 * 면 표에 식이 없는 곡면(B-스플라인 등)은 다음 해석까지 들고 있다가 화면이 측정을 켜며 'surfaces'를 보내면 복사해 보낸다(facesurf.ts).
 * 들고 있는 동안은 되짚기 캐시(B-스플라인 첫 짐작 격자)를 버린 꼴로 둔다 — 질량 속성 적분이 끝난 뒤(적분 거리가 없으면 해석 뒤 바로).
 *
 * 'mesh'(STEP STL 변환 쪽 — src/convert): 파일을 해석해 이 워커 안에서 STL·OBJ 바이트로 바꿔 그것만 보낸다(convert/meshjob.ts). 장면은 보내지 않고
 * 앞 문서의 적분 거리·곡면 정의도 버린다 — 끝나면 워커에 남는 문서가 없다(큰 조립 여럿을 차례로 넣어도 한 벌만).
 *
 * 'bundle'(555차): 함께 고른 파일들에서 조립과 부품 파일을 찾아 ZIP 하나로 묶어 돌려준다(app/bundle.ts) — 화면은 그 ZIP을 연다.
 */
/// <reference lib="webworker" />
import { bundleStep } from '../app/bundle';
import { parseStepFile } from '../app/job';
import { packSceneNormals } from '../app/normals';
import { type BundleRequest, collectTransfers, errorText, type MeshRequest, type ParseRequest, type ParseResponse, type ParseResult, type PropsRequest, type PropsValue, type SurfacesRequest, TRANSFER_MAX } from '../app/protocol';
import { stepToMeshFile } from '../convert/meshjob';
import { dropFaceSurfaceCaches, type FaceSurfacePayload, packFaceSurfaces } from '../facesurf';
import type { FaceSurfaceSet, MassPropsJob } from '../scene';

const ctx = self as unknown as DedicatedWorkerGlobalScope;

/** 질량 속성 적분을 한 번에 이만큼(ms)만 하고 메시지를 받을 틈을 준다 */
const PROPS_SLICE_MS = 40;

/** 마지막으로 해석한 문서의 질량 속성 적분 거리(새 해석 요청이 오면 버린다) */
let props: { id: number; job: MassPropsJob; running: boolean } | null = null;

/** 마지막으로 해석한 문서의 면 표에 식이 없는 곡면(측정 refineFace — 화면이 'surfaces'로 받는다, 새 해석 요청이 오면 버린다) */
let surfaces: { id: number; set: FaceSurfaceSet } | null = null;

function post(msg: ParseResponse, transfer: Transferable[] = []): void {
  ctx.postMessage(msg, transfer);
}

/** 요청 id의 진행 알림: 단계가 바뀌면 바로, 아니면 60ms에 한 번 */
function progressFor(id: number): (fraction: number, stage: string) => void {
  let last = 0;
  let lastStage = '';
  return (fraction, stage) => {
    const now = performance.now();
    if (fraction < 1 && stage === lastStage && now - last < 60) return;
    last = now;
    lastStage = stage;
    post({ id, type: 'progress', fraction: Math.max(0, Math.min(1, fraction)), stage });
  };
}

function parse(req: ParseRequest): Promise<ParseResult> {
  const id = req.id;
  const progress = progressFor(id);
  return parseStepFile(
    req.name,
    req.bytes,
    progress,
    req.options,
    (job) => {
      props = { id, job, running: false };
    },
    (set) => {
      surfaces = { id, set };
    },
  );
}

const pause = () => new Promise<void>((r) => setTimeout(r, 0));

/** 질량 속성 적분: 조각마다 끝낸 입체의 값을 보내고, 새 해석이 오면(props가 바뀌면) 그만둔다 */
async function integrate(entry: NonNullable<typeof props>): Promise<void> {
  if (entry.running) return;
  entry.running = true;
  const { id, job } = entry;
  while (props === entry) {
    let finished: boolean;
    // 466차: 아래 두 catch로 끝냈는지 — 소식의 failed 칸으로 알린다(속성 탭이 그 까닭을 한 줄로; 전에는 남은 입체가 말없이 삼각형 값)
    let failed = false;
    try {
      finished = job.run(PROPS_SLICE_MS);
    } catch {
      // 적분이 깨지면(드문 경우 — 메모리가 모자라는 등) 남은 입체는 값 없이 끝낸다 — 화면은 삼각형 값을 쓴다
      finished = true;
      failed = true;
    }
    const msg = (results: PropsValue[]): ParseResponse => ({ id, type: 'props', results, done: job.done, total: job.total, finished, timedOut: job.timedOut, ms: Math.round(job.ms), ...(failed ? { failed } : {}) });
    try {
      const results = job.take();
      post(msg(results), collectTransfers(results, TRANSFER_MAX));
    } catch {
      // 254차: 값을 꺼내거나 보내지 못해도(드문 경우 — 복제 실패 등) 위와 같이 남은 입체는 값 없이 끝낸다.
      // 이 함수는 기다리지 않고 부르므로(void) 여기서 던지면 응답 없는 거부가 되어 화면이 「계산 중」에 남았다
      finished = true;
      failed = true;
      post(msg([]));
    }
    if (finished) {
      if (props === entry) props = null;
      // 적분이 끝났으니 들고 있는 곡면 정의의 되짚기 캐시를 버린다(화면에 보낼 때·다시 쓸 때 같은 값으로 다시 만든다)
      if (surfaces?.id === id) dropFaceSurfaceCaches(surfaces.set);
      return;
    }
    await pause();
  }
}

ctx.onmessage = async (ev: MessageEvent<ParseRequest | PropsRequest | SurfacesRequest | MeshRequest | BundleRequest>) => {
  const req = ev.data;
  if (!req) return;
  if (req.type === 'mesh') {
    // 앞 문서의 적분 거리·곡면 정의는 버린다(이 요청은 아무것도 남기지 않는다 — 'parse'와 같은 차례)
    props = null;
    surfaces = null;
    try {
      const result = await stepToMeshFile(req.name, req.bytes, req.format, req.options, progressFor(req.id));
      post({ id: req.id, type: 'mesh', result }, result.data.byteLength ? [result.data] : []);
    } catch (e) {
      post({ id: req.id, type: 'error', message: errorText(e) });
    }
    return;
  }
  if (req.type === 'bundle') {
    try {
      const progress = progressFor(req.id);
      post({ id: req.id, type: 'bundle', result: await bundleStep(req.files, (f) => progress(f, '파일 읽는 중'), req.add) });
    } catch (e) {
      post({ id: req.id, type: 'error', message: errorText(e) });
    }
    return;
  }
  if (req.type === 'props') {
    if (props && props.id === req.id) void integrate(props);
    return;
  }
  if (req.type === 'surfaces') {
    // 곡면 정의는 옮기지 않고 복사로 보낸다(같은 곡면으로 질량 속성을 적분하는 중일 수 있다 — facesurf.ts)
    let data: FaceSurfacePayload | null = null;
    try {
      data = surfaces && surfaces.id === req.id ? packFaceSurfaces(surfaces.set) : null;
      post({ id: req.id, type: 'surfaces', data });
    } catch {
      post({ id: req.id, type: 'surfaces', data: null });
    }
    return;
  }
  if (req.type !== 'parse') return;
  // 앞 문서의 질량 속성 적분은 그만둔다(새 문서를 여는 동안 CPU·메모리를 쓰지 않게)
  props = null;
  surfaces = null;
  // 254차: 해석 뒤 줄(캐시 버리기·법선 줄이기·복사로 보내기)도 같은 try 안 — 처리기가 async라 try 밖에서 던지면 응답 없는 거부가 되고
  // 화면의 onerror로도 가지 않아(브라우저는 잡히지 않은 동기 예외만 넘김) 여는 중 덮개가 남았다(「취소」로만 닫힘)
  try {
    const result: ParseResult = await parse(req);
    // 적분할 입체가 없으면 곡면 정의의 되짚기 캐시를 바로 버린다(있으면 적분이 끝난 뒤). 둘 다 해석 중 되부름이 채운다(위에서 비운 것으로 좁히지 않게)
    const held = surfaces as { id: number; set: FaceSurfaceSet } | null;
    const job = props as { id: number } | null;
    if (held?.id === req.id && job?.id !== req.id) dropFaceSurfaceCaches(held.set);
    // 법선은 Int8 정점 4값으로 줄여 넘긴다(옮기는 버퍼·화면 쪽 메모리·GPU 버퍼 — normals.ts)
    packSceneNormals(result.scene);
    try {
      post({ id: req.id, type: 'done', result }, collectTransfers(result, TRANSFER_MAX));
    } catch {
      // 이전이 막히면(드문 경우) 복사로 보낸다
      post({ id: req.id, type: 'done', result });
    }
  } catch (e) {
    // 267차: 실패한 해석이 되부름으로 남긴 적분 거리·곡면 정의는 버린다(반쯤 만든 것 — 메모리가 모자라 던졌을 때도 쥔 채 다음 해석까지 남았다)
    if ((props as { id: number } | null)?.id === req.id) props = null;
    if ((surfaces as { id: number } | null)?.id === req.id) surfaces = null;
    post({ id: req.id, type: 'error', message: errorText(e) });
  }
};

// 254차: 화면이 보낸 것을 풀지 못하면(messageerror — 어느 요청인지 모른다) id 0 오류로 알린다(화면 요청 번호는 1부터).
// 화면(client.ts)은 이것을 워커가 멈춘 것과 같은 길로 받아 기다리던 요청을 모두 끝낸다
ctx.onmessageerror = () => post({ id: 0, type: 'error', message: '' });
