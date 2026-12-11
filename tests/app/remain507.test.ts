// @vitest-environment jsdom
// 507차(497차 「남음」 스물일곱째 — README 341차 줄 「분해 끄는 동안 Alt 붙잡기 바꿈을 AltGr 글쇠(`AltGraph`)에도 둘지」):
// 끄는 동안 붙잡기를 푸는 Alt는 두 길로 정한다 — 포인터 길(움직일 때 이벤트의 Alt 수식 상태 `altKey`)과 글쇠 길(멈춘 채 누르고 뗄 때).
// 근거: W3C UI Events KeyboardEvent key Values § 3.2(AltGraph = Alt와 다른 수정 키 — ISO 3단 Shift; 498차 인용) ·
// 341차 감사(윈도 브라우저는 AltGr를 Ctrl+Alt — ctrlKey·altKey 참으로 보냄 — README 341차 문단).
// 결정(12-11 — 원칙: Alt 판정은 이벤트의 Alt 수식 상태 하나): 윈도 AltGr는 포인터 길에서 이미 Alt였는데 글쇠 길은 이름 'Alt'만 봐
// 멈춘 채 누르면 안 풀리고, 누른 채 움직인 뒤 멈춘 채 떼면 다음 움직임까지 풀린 채 남았다 → 글쇠 길도 'AltGraph'는 그 사건의 altKey로.
// 리눅스 AltGr(altKey 거짓)는 두 길 모두 Alt가 아님(그대로) · 왼쪽 Alt·Mac Option(key 'Alt')은 전과 같음(기본 동작 막기도 'Alt'만 — 메뉴 막대 몫).
// 틀: tests/app/explodesnaptool.test.ts(jsdom에 실제 코어 Viewer3d로 끌기 — X로만 끄는 b가 a 면에 닿는 자리 −4.25에 붙음).
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { computeFrame, projectToScreen, type CameraState } from 'opencad-viewer3d/camera';
import type { Pick3d, Viewer3d } from 'opencad-viewer3d';
import { touchPointerEvent } from '../../src/app/aim';
import { jsdomViewer } from './jsdomview';
import { Fmt } from '../../src/app/display';
import type { ProductNode, StepDoc } from '../../src/app/doc';
import { EXPLODE_SCALE, explodeMoves, explodePlan, type ExplodeAxis, type ExplodePlan } from '../../src/app/explode';
import { ExplodeTweakTool, type TweakHost } from '../../src/app/explodetool';
import { boxMesh, faceIndexOf } from './snapscene';

const W = 800;
const H = 600;
const cam: CameraState = { target: [0, 0, 0], distance: 40, yaw: 0, pitch: 0, projection: 'perspective', fovY: (40 * Math.PI) / 180 };
const frame = computeFrame(cam, W, H, { center: cam.target, radius: cam.distance });
const N = (name: string, meshIds: string[] = [], children: ProductNode[] = []): ProductNode => ({ name, productId: name, meshIds, children });
const A = boxMesh('a', [-4, -1, -1], [-2, 1, 1]);
const B = boxMesh('b', [2, -1, -1], [4, 1, 1]);

/** 창에 보낼 키 사건(이름·수식 상태) */
type Key = { key: string; ctrlKey?: boolean; altKey?: boolean };
/** 윈도 AltGr: Ctrl+Alt로 옴 — Control 다음 AltGraph(둘 다 ctrl·alt 참), 뗄 때 Alt 수식이 풀림 */
const WIN_DOWN: Key[] = [{ key: 'Control', ctrlKey: true }, { key: 'AltGraph', ctrlKey: true, altKey: true }];
const WIN_UP: Key[] = [{ key: 'Control', altKey: true }, { key: 'AltGraph' }];
/** 리눅스 AltGr: AltGraph 하나 — Alt 수식 없음(ISO 3단 Shift) */
const LINUX: Key[] = [{ key: 'AltGraph' }];
/** 왼쪽 Alt·Mac Option(⌥): key 'Alt' */
const ALT_DOWN: Key[] = [{ key: 'Alt', altKey: true }];
const ALT_UP: Key[] = [{ key: 'Alt' }];

/** [꼴, 누른 채 움직였나(포인터 altKey), 누름 사건, 누른 뒤 붙었나, 뗌 사건, 뗀 뒤 붙었나, 누름 기본 동작을 막았나] */
const ROWS: [what: string, moveAlt: boolean, down: Key[], downSnap: boolean, up: Key[], upSnap: boolean, prevented: boolean][] = [
  ['윈도 AltGr를 멈춘 채 누르면 그 자리에서 풀리고, 떼면 다시 붙는다(Alt와 같게)', false, WIN_DOWN, false, WIN_UP, true, false],
  ['윈도 AltGr를 누른 채 움직여 풀린 뒤 멈춘 채 떼면 그 자리에서 다시 붙는다', true, WIN_DOWN, false, WIN_UP, true, false],
  ['리눅스 AltGr(Alt 수식 없음)는 누르고 떼도 붙은 채(포인터 길과 같게 — Alt 아님)', false, LINUX, true, LINUX, true, false],
  ['왼쪽 Alt·Mac Option(대조) — 누르면 풀리고 기본 동작을 막으며, 떼면 붙는다(전과 같음)', false, ALT_DOWN, false, ALT_UP, true, true],
];

describe('507차: 분해 끄는 동안 Alt 붙잡기 바꿈 — AltGr(AltGraph)', () => {
  let env: ReturnType<typeof jsdomViewer>;
  let canvas: HTMLCanvasElement;
  let doc: StepDoc;
  const axis: ExplodeAxis = 'x';
  let tool: ExplodeTweakTool;
  let plan: ExplodePlan | null = null;
  const planOf = (d: StepDoc): ExplodePlan => (plan ??= explodePlan([A.mesh, B.mesh], d.products, 'all', axis));
  const moveB = () => explodeMoves(planOf(doc), doc.explode, EXPLODE_SCALE, doc.tweaks?.resolve(planOf(doc), axis, undefined)).get('b')?.[0] ?? 0;
  const shownB = () => [2 + moveB(), 0.3, 1];
  const at = (p0: number[], s: number) => projectToScreen(frame, [p0[0]! + s, p0[1]!, p0[2]!])!;
  const fire = (type: string, x: number, y: number, alt = false) => {
    const e = touchPointerEvent(type, 1, x, y, 'mouse');
    if (alt) Object.defineProperty(e, 'altKey', { value: true });
    canvas.dispatchEvent(e);
  };
  /** 키 사건들을 창에 보내고 기본 동작을 막은 것이 있었는지 */
  const keys = (type: 'keydown' | 'keyup', list: Key[]): boolean => {
    let prevented = false;
    for (const k of list) {
      const e = new KeyboardEvent(type, { ...k, cancelable: true, bubbles: true });
      window.dispatchEvent(e);
      prevented ||= e.defaultPrevented;
    }
    return prevented;
  };
  const snapRow = () => [...(canvas.parentElement!.querySelector('.explode-dist .explode-dist-snap')?.children ?? [])].map((c) => c.textContent);
  /** 지금 b 자리가 붙은 자리(−4.25)인지, 커서 그대로(4.25 − 8.3)인지 */
  const state = (): string => {
    const x = 2 + moveB();
    if (Math.abs(x - -4.25) < 1e-9) return snapRow()[0] === '면에 닿음' ? '붙음' : `붙은 자리·줄 ${snapRow().join('/')}`;
    if (Math.abs(x - (4.25 - 8.3)) < 1e-6) return snapRow().length ? `풀린 자리·줄 ${snapRow().join('/')}` : '풀림';
    return `다른 자리 ${x}`;
  };

  beforeEach(() => {
    document.body.innerHTML = '';
    env = jsdomViewer();
    canvas = env.viewer.canvas;
    plan = null;
    doc = {
      id: 1,
      name: 'f.stp',
      size: 10,
      scene: { units: 'mm', meshes: [A.mesh, B.mesh], lines: [] },
      products: [N('R', [], [N('a', ['a']), N('b', ['b'])])],
      faces: faceIndexOf([A, B]),
      vis: { pmiIds: new Set() },
      dim: null,
      face: null,
      edge: null,
      explode: 0.5,
      selKey: null,
      items: null,
      pick: null,
      body: null,
    } as unknown as StepDoc;
    const viewer = { canvas, getCamera: () => ({ ...cam }), setHighlightSegments: () => undefined } as unknown as Viewer3d;
    const host: TweakHost = {
      live: () => ({ doc, viewer }),
      opened: () => doc,
      setup: () => ({ mode: 'all', axis, view: null }),
      pick: (x) => (x < 100 ? null : ({ kind: 'mesh', id: 'b', index: 0, point: shownB() } as Pick3d)),
      select: () => void (doc.selKey = '0/1'),
      plan: planOf,
      redraw: () => undefined,
      looks: () => undefined,
      toast: () => undefined,
      menu: () => undefined,
      recent: { backend: null },
      deliver: async () => 'saved',
      aim: () => undefined,
      fmt: () => new Fmt('mm'),
    };
    tool = new ExplodeTweakTool(host);
    tool.attach(env.viewer);
    tool.move(true);
  });

  afterEach(() => {
    tool.cancel();
    env.restore();
  });

  it.each(ROWS)('%s', (_what, moveAlt, down, downSnap, up, upSnap, prevented) => {
    const p0 = shownB();
    const s = at(p0, 0);
    const c = at(p0, -8.3);
    fire('pointerdown', s[0], s[1]);
    // 누른 채 움직인 꼴은 누름 사건이 먼저(사람 차례) — 움직임의 포인터 altKey가 그 글쇠의 Alt 수식
    const got: string[] = [];
    let blocked = false;
    if (moveAlt) blocked = keys('keydown', down);
    fire('pointermove', c[0], c[1], moveAlt);
    expect(tool.dragging).toBe(true);
    got.push(state());
    if (!moveAlt) blocked = keys('keydown', down);
    got.push(state());
    keys('keyup', up);
    got.push(state());
    expect([got, blocked]).toEqual([[moveAlt ? '풀림' : '붙음', downSnap ? '붙음' : '풀림', upSnap ? '붙음' : '풀림'], prevented]);
    fire('pointerup', c[0], c[1]);
  });

  it('끌기가 끝나면 AltGr 글쇠도 더 듣지 않는다(막음 0 · 자리 그대로)', () => {
    const p0 = shownB();
    const s = at(p0, 0);
    const c = at(p0, -8.3);
    fire('pointerdown', s[0], s[1]);
    fire('pointermove', c[0], c[1]);
    fire('pointerup', c[0], c[1]);
    const done = 2 + moveB();
    expect([keys('keydown', WIN_DOWN), keys('keyup', WIN_UP), 2 + moveB()]).toEqual([false, false, done]);
  });
});
