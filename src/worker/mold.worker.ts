/**
 * 두께와 빼기 구배 워커(596차): 고른 부품의 바디들을 화면 밖에서 잰다(src/app/wall.ts · draft.ts). 화면이 형상을 보낼 때마다 한 번 재고 끝낸다 — 한계나 방향을 바꾸면 화면이 새 워커에 다시 묻는다.
 * 자리는 조립 좌표(장면 단위)로, 칠할 것은 받은 그물의 삼각형 번호로 돌려준다. 진행은 100 ms에 한 번 이하로 알린다
 */
/// <reference lib="webworker" />
import { draftOf } from '../app/draft';
import type { MoldBody, MoldRequest, MoldResponse } from '../app/moldask';
import { measureWall, type Spot } from '../app/wall';
import { bodyOf } from '../app/wallbody';
import type { V3 } from '../math';

const ctx = self as unknown as DedicatedWorkerGlobalScope;
const say = (m: MoldResponse, transfer: Transferable[] = []): void => ctx.postMessage(m, transfer);

ctx.onmessage = (ev: MessageEvent<MoldRequest>) => {
  const req = ev.data;
  if (!req) return;
  let last = performance.now();
  try {
    const { mm } = req;
    const bodies = req.shapes.map((x, i): MoldBody | null => {
      const b = bodyOf(x, mm);
      if (!b) return null;
      const step = (done: number, total: number): void => {
        const now = performance.now();
        if (now - last < 100) return;
        last = now;
        say({ id: req.id, type: 'progress', done: (i + done / Math.max(1, total)) / req.shapes.length });
      };
      const out = (p: V3): V3 => [(p[0] + b.o[0]) / mm, (p[1] + b.o[1]) / mm, (p[2] + b.o[2]) / mm];
      const box: [V3, V3] = [out(b.half.map((v) => -v) as V3), out(b.half)];
      if (req.what === 'wall') {
        const { by, thin, thick } = req;
        const r = measureWall(b, { by, thin: thin === null ? null : thin * mm, thick: thick === null ? null : thick * mm }, step);
        const spot = (s: Spot): Spot => ({ ...s, d: s.d / mm, p: out(s.p), q: out(s.q), ...(s.area === undefined ? {} : { area: s.area / mm / mm }) });
        return { box, wall: { ...r, thinnest: r.thinnest && spot(r.thinnest), thickest: r.thickest && spot(r.thickest), thin: r.thin.map(spot), thick: r.thick.map(spot) } };
      }
      const r = draftOf(b, req.dir, req.limit, step);
      return { box, draft: { ...r, blind: r.blind / mm, faces: r.faces.map((f) => ({ ...f, p: out(f.p), area: f.area / mm / mm, lack: f.lack / mm / mm, hook: f.hook / mm / mm })) } };
    });
    // 칠할 칸의 배열은 옮긴다(여기서 다시 쓰지 않는다)
    const paints = bodies.flatMap((x) => (x ? [(x.wall ?? x.draft).paint] : []));
    say({ id: req.id, type: 'mold', bodies }, paints.flatMap((p) => [p.kind.buffer, p.tri.buffer, p.corner.buffer, p.part.buffer]));
  } catch (e) {
    say({ id: req.id, type: 'error', message: e instanceof Error ? e.message : String(e) });
  }
};
ctx.onmessageerror = () => say({ id: 0, type: 'error', message: '' });
