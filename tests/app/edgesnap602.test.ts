/**
 * 602차: 당겨 볼 때 두 부품의 테두리 원이 만나는 점을 붙잡는 비율. 붙잡기는 모서리의 꺾은선에서 시작해 참 곡선으로 옮기므로, 꺾은선이 성기면 커서 곁에 토막이 없어 놓친다.
 * 작은 원기둥 둘을 한 점에서 만나게 무작위로 놓고, 실제 코어 뷰어(가짜 DOM · WebGL2)에 사람처럼 3 ~ 5화소 비껴 커서를 놓는다
 */
import { Viewer3d } from 'opencad-viewer3d';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { stepEdgeIndex } from '../../src/app/doc';
import { curveSnap } from '../../src/app/curvesnap';
import { circleCenters, measureSnapOptions } from '../../src/app/snap';
import { stepToScene } from '../../src/index';
import { rng } from '../projectcheck';
import { StepText } from '../stepText';
import { cylinderRim, type V3 } from './curvescene';
import { type FakeElement, installDom } from './fakeview';

let dom: ReturnType<typeof installDom>;
beforeAll(() => {
  dom = installDom();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
});
afterAll(() => {
  vi.useRealTimers();
  dom.restore();
});

const dist = (a: readonly number[], b: readonly number[]): number => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => a.map((v) => v / Math.hypot(a[0], a[1], a[2])) as V3;

it('602차: 창에 부품의 1/20 ~ 1/100만 들게 당겨도 두 부품의 테두리가 만나는 점을 열에 아홉은 붙잡는다', () => {
  const g = rng(77);
  const u = (a: number, b: number): number => a + (b - a) * g();
  let [seen, hit] = [0, 0];
  for (let i = 0; i < 24; i++) {
    const [r1, h1] = [u(5, 30), u(5, 40)];
    const a = -Math.PI * u(0.05, 0.45);
    /** 첫 원기둥의 윗 테두리 위의 점 — 둘째의 윗 테두리도 여기를 지난다 */
    const X: V3 = [r1 * Math.cos(a), r1 * Math.sin(a), h1];
    const [r2, h2] = [r1 * u(0.3, 1.2), u(3, 20)];
    const n = unit([u(-1, 1), u(-1, 1), u(-0.6, 0.6)]);
    const e = unit(cross(n, unit([u(-1, 1), u(-1, 1), u(-1, 1)])));
    const w = new StepText();
    const mm = w.context('mm');
    const parts = ([[r1, h1], [r2, h2]] as const).map(([r, h], k) => {
      const seam = u(0, 2 * Math.PI);
      return w.product('ab'[k]!, [cylinderRim(w, r, h, [Math.cos(seam), Math.sin(seam), 0])], mm);
    });
    const root = w.product('root', [w.ax2([0, 0, 0])], mm, 'SHAPE_REPRESENTATION');
    w.place(root, parts[0]!, w.ax2([0, 0, 0]), 'a');
    w.place(root, parts[1]!, w.ax2([0, 1, 2].map((k) => X[k]! + r2 * e[k]! - n[k]! * h2) as V3, n, e), 'b');
    const scene = stepToScene(w.bytes('pair.stp'));
    const ex = stepEdgeIndex(scene)!;
    const v = new Viewer3d(dom.host() as unknown as HTMLElement, { animate: false, keyboard: false, renderMode: 'shaded' });
    v.setScene(scene);
    v.setView('seIso', false);
    v.setMeasureMode(true);
    v.setMeasureSnap(measureSnapOptions(scene.meshes, ex, circleCenters(scene.meshes, ex), curveSnap(scene.meshes, ex)));
    const canvas = v.canvas as unknown as FakeElement;
    const move = (x: number, y: number): void => canvas.fire('pointermove', { clientX: x, clientY: y, pointerId: 1, pointerType: 'mouse', button: -1, buttons: 0, shiftKey: false, altKey: false, ctrlKey: false, metaKey: false });
    const [dx, dy] = [u(3, 5) * (g() < 0.5 ? -1 : 1), u(0, 3)];
    const size = Math.hypot(2 * r1, 2 * r1, h1);
    for (const part of [0.05, 0.02, 0.01]) {
      v.fit(false);
      v.renderNow();
      const c = v.project(X)!;
      const [p, q] = [-1, 1].map((s) => v.project([X[0] + (s * part * size) / 2, X[1] + (s * part * size) / 2, X[2]])!);
      const half = Math.max(4, Math.hypot(p!.x - q!.x, p!.y - q!.y) / 2);
      v.zoomToRect(c.x - half, c.y - half, c.x + half, c.y + half, false);
      v.renderNow();
      const at = v.project(X, { occlusion: true })!;
      if (!at.visible || !at.onScreen) continue;
      seen++;
      move(at.x + dx * 2, at.y + dy * 2);
      move(at.x + dx, at.y + dy);
      v.renderNow();
      const h = v.measureHoverSnap;
      if (h && dist(h.point, X) < 1e-6 * size) hit++;
    }
    v.dispose();
  }
  expect(seen).toBeGreaterThan(40);
  // 모서리를 면과 같은 거리로 나누면 열에 넷이다
  expect(hit / seen, `${hit}/${seen}`).toBeGreaterThan(0.9);
});
