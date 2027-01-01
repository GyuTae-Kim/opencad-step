/**
 * 제품 탭의 「찾아서 표로 보이는」 묶음의 틀(593차 — 끼움 표 fitsview.ts의 것을 떼어 내 체결 부품 표 fastview.ts와 나눠 쓴다. 뷰어 조각 viewerkit.ts에 든다): 누른 때 보이던 부품을 검사 워커에 묻고,
 * 부품표의 번호를 기다려 표로 바꾸고, 찾는 중 · 실패 · 표를 제자리에서 갈아 끼운다.
 *
 * - 간섭 검사와 같이 누른 때의 것을 지울 때까지 둔다: 줄을 누르면 그 부품들만 보이므로, 보이는 것을 따라 다시 세면 표가 그 부품들로 줄어든다
 * - 한 번에 한 문서의 한 표만 찾는다(다른 표를 누르면 찾던 것을 그만둔다)
 */
import type { Viewer3d } from 'opencad-viewer3d';
import { type PartAsk, partsFor } from './bom';
import { spread, type StepDoc } from './doc';
import { h, once } from './dom';
import type { FileNote } from './facedxf';
import type { FitSeat } from './fits';
import { fmtCount } from './format';
import type { HoleShape } from './holes';
import { composing } from './keys';
import { markPair, type PanelHost } from './panel';
import { pairKeys } from './panelview';
import { errorText, failReason } from './protocol';
import { cameraBack, cameraLooking } from './viewhelp';
import { warningNodes } from './warnparts';

/** 앱이 넘기는 것 가운데 이 표들만 쓰는 것 */
export interface FindHost {
  readonly viewer: Viewer3d | null;
  readonly isolated: boolean;
  unisolate(): void;
  isolateSelection(mode: 'hide'): boolean;
  /** 부피 적분이 끝나기를 기다린다: 부품의 번호가 부품표 CSV와 같게. 그사이 다른 문서를 열었으면 거짓 */
  measured(d: StepDoc, why: string): Promise<boolean>;
  applyLooks(): void;
  saveDxf(x: Omit<FileNote, 'text'> & { text?: string | Blob }): Promise<void>;
  fail(msg: string, retry: () => unknown): (e: unknown) => undefined;
}
export type Host = PanelHost & Partial<FindHost>;

export interface State<T, M> {
  running: boolean;
  done: number;
  total: number;
  error?: string;
  table?: T;
  worker?: Worker;
  /** 사용자가 넣은 것과 지금 보는 자리(표마다의 것) */
  more: M;
}
/** 워커에 묻는 것 */
interface Ask {
  ask: { type: string; shapes: HoleShape[]; seats?: FitSeat[] };
  ids: string[];
  /** 닫힌 입체가 아니거나 면 표가 없어 보내지 않은 그물의 수 */
  skipped: number;
  /** 그물마다 몇째 형상인지(자리를 보내지 않는 물음) */
  seatOf?: number[];
}
/** 표 하나의 말과 셈 */
interface Kind<T, M, R> {
  title: string;
  /** 바디 하나에서도 찾는다(602차 벤딩 표). 없으면 둘 이상이어야 한다 */
  alone?: true;
  /** 도구 단추의 설명 */
  about: string;
  finding: string;
  failed: string;
  /** 워커 조각을 받지 못했을 때 */
  missing: string;
  /** 부피를 기다릴 때 */
  waiting: string;
  worker: string;
  /** 검사 워커가 아닌 워커를 쓰면 그것을 띄우는 것(604차 깎기 표) */
  spawn?(name: string): Worker;
  ask(d: StepDoc, shown: (id: string) => boolean): Ask;
  /** 워커가 돌려주는 답의 이름 */
  answer: string;
  table(d: StepDoc, result: R, q: Omit<Ask, 'ask'>, parts: PartAsk): T;
  /** 처음 값. was는 앞에 찾은 때의 것 */
  more(was: M | undefined): M;
  /** 표를 새로 찾았다(「더 보기」로 늘린 줄 수를 되돌린다) */
  reset(d: StepDoc): void;
  /** 찾은 것을 지웠다(3D에 단 것을 거둔다) */
  gone?(d: StepDoc, host: Host | undefined): void;
  /** open은 그 문서가 아직 열려 있는지(조각을 받는 사이 다른 문서를 열 수 있다), again은 지금 보이는 부품에서 다시 찾기(603차) */
  body(d: StepDoc, host: Host, st: State<T, M>, t: T, fresh: boolean, open: () => boolean, again: () => void): { kids: HTMLElement[]; tools: [label: string, run: () => void][] };
}

/** 찾는 중인 표를 멈추는 함수와 그 문서 */
let busy: { d: StepDoc; stop: () => void } | null = null;
let seq = 0;

export function findGroup<T, M, R>(kind: Kind<T, M, R>): (d: StepDoc, host: Host, tools: HTMLElement) => HTMLElement | null {
  const states = new WeakMap<StepDoc, State<T, M>>();
  /** 지금 그린 묶음과 도구 줄 */
  let drawn: { d: StepDoc; host: Host; tools: HTMLElement; button: HTMLElement; el: HTMLElement | null } | null = null;

  function run(d: StepDoc, host: Host): void {
    const { ask, ...rest } = kind.ask(d, (id) => host.isVisible(id));
    const { ids, skipped } = rest;
    const st: State<T, M> = { running: true, done: 0, total: 0, more: kind.more(states.get(d)?.more) };
    const old = busy;
    busy = null;
    old?.stop();
    states.set(d, st);
    kind.gone?.(d, host);
    if (ids.length + skipped < (kind.alone ? 1 : 2)) {
      Object.assign(st, { running: false, error: kind.alone ? '보이는 바디가 없습니다.' : '보이는 바디가 둘 이상이어야 합니다.' });
      return;
    }
    kind.reset(d);
    const mine = { d, stop: (): void => {
      st.worker?.terminate();
      if (st.running && states.get(d) === st) states.delete(d);
      if (drawn?.d === d) refresh(d);
    } };
    busy = mine;
    const id = ++seq;
    const finish = (x: Partial<State<T, M>>): void => {
      st.worker?.terminate();
      if (states.get(d) !== st) return;
      Object.assign(st, { running: false, worker: undefined }, x);
      if (busy === mine) busy = null;
      refresh(d, true);
    };
    const gone = '검사 워커가 멈췄습니다(메모리가 모자랄 수 있습니다)';
    try {
      const w = kind.spawn?.(kind.worker) ?? new Worker(new URL('../worker/check.worker.ts', import.meta.url), { type: 'module', name: kind.worker });
      st.worker = w;
      w.onmessage = (ev: MessageEvent<{ id: number; type: string; result?: R; done?: number; total?: number; message?: string }>) => {
        const m = ev.data;
        if (st.worker !== w || (m.id && m.id !== id)) return;
        if (m.type === 'progress') {
          Object.assign(st, { done: m.done, total: m.total });
          refresh(d);
        } else if (m.type === kind.answer) {
          const result = m.result!;
          w.terminate();
          // 번호는 부품표의 것이다: 이름이 같은 부품이 여럿이면 부피까지 보아야 정해진다
          void partsFor(d, ids.map((x) => ({ id: x })), async (why) => (await host.measured?.(d, why)) ?? true, kind.waiting).then(
            (parts) => (parts ? finish({ table: kind.table(d, result, rest, parts) }) : clear(d)),
            (e: unknown) => finish({ error: failReason(errorText(e)) }),
          );
        } else finish({ error: m.message ? failReason(m.message) : gone });
      };
      w.onerror = (ev) => {
        ev.preventDefault();
        if (st.worker === w) finish({ error: 'message' in ev ? (ev.message ? failReason(ev.message) : gone) : kind.missing });
      };
      w.onmessageerror = () => finish({ error: gone });
      w.postMessage({ id, ...ask });
    } catch (e) {
      finish({ error: failReason(errorText(e)) });
    }
  }

  /** 찾은 것을 버린다(찾는 중이면 멈춘다) */
  function clear(d: StepDoc): void {
    states.get(d)?.worker?.terminate();
    if (busy?.d === d && states.get(d)?.running) busy = null;
    states.delete(d);
    kind.gone?.(d, drawn?.host);
    // 여기서 고른 강조만 거둔다
    if (drawn?.d === d && drawn.el?.querySelector('.sel')) drawn.host.selectItems(null, '');
    refresh(d);
  }

  /** 그린 묶음을 제자리에서 갈아 끼운다(그 안에 있던 초점은 같은 차례의 단추로) */
  function refresh(d: StepDoc, end = false): void {
    const at = drawn;
    if (at?.d !== d || !at.tools.isConnected) return;
    const old = at.el;
    const body = at.tools.closest('.panel-body');
    const watching = end && !!old && !!body && old.getBoundingClientRect().top < body.getBoundingClientRect().bottom;
    const held = !!old?.contains(document.activeElement);
    const el = draw(d, at.host, end);
    at.el = el;
    if (old && el) old.replaceWith(el);
    else if (el) at.tools.closest('.prop-group')?.after(el);
    else old?.remove();
    if (held) {
      const to = el?.querySelector<HTMLElement>('.tree-tools button') ?? at.button;
      // 손가락 기기의 시트에서는 도구 단추가 「⋯」 메뉴로 접힌다
      (to.checkVisibility?.() === false ? at.tools.querySelector<HTMLElement>('.tree-more-btn') : to)?.focus({ preventScroll: true });
    }
    body?.dispatchEvent(new Event('scroll'));
    if (watching) lead();
  }
  /** 묶음의 첫 줄이 패널 본문 맨 위에 오게(본문만 굴린다) */
  function lead(): void {
    const body = drawn?.tools.closest('.panel-body');
    if (body && drawn?.el) body.scrollTop += drawn.el.getBoundingClientRect().top - body.getBoundingClientRect().top;
  }

  function draw(d: StepDoc, host: Host, fresh: boolean): HTMLElement | null {
    const st = states.get(d);
    if (!st) return null;
    const kids: HTMLElement[] = [];
    const tools = h('div', { class: 'tree-tools' });
    const button = (text: string, act: () => void): void => {
      const b = h('button', { type: 'button', class: 'btn small' }, text);
      b.addEventListener('click', once(act));
      tools.append(b);
    };
    if (st.running) kids.push(hintLine(h('span', {}, kind.finding), st.total ? ` ${fmtCount(st.done)} / ${fmtCount(st.total)}` : ''));
    else if (st.error) kids.push(h('p', { class: 'hint', role: fresh && 'alert' }, h('span', {}, kind.failed), ' ', ...warningNodes(st.error, true)));
    else if (st.table) {
      const x = kind.body(d, host, st, st.table, fresh, () => drawn?.d === d, () => (run(d, host), refresh(d)));
      kids.push(...x.kids);
      for (const [label, act] of x.tools) button(label, act);
    }
    button(st.running ? '멈추기' : '결과 지우기', () => clear(d));
    const el = h('section', { class: 'prop-group' }, h('h2', {}, kind.title), ...kids, tools);
    el.addEventListener('keydown', pairKeys);
    return el;
  }

  /** 제품 탭을 그릴 때(panel.ts): 나무 도구 줄에 단추를 더하고, 찾은 것이 있으면 묶음을 돌려준다 */
  return (d, host, tools) => {
    if (busy && busy.d !== d) {
      const old = busy;
      busy = null;
      old.stop();
    }
    drawn = null;
    if (!d.faces || !d.edges || d.scene.meshes.length < (kind.alone ? 1 : 2)) return null;
    const button = h('button', { type: 'button', class: 'btn small', title: kind.about }, kind.title);
    button.addEventListener('click', () => {
      run(d, host);
      refresh(d, !!states.get(d)?.error);
      // 묶음은 나무 아래라 부품이 많으면 화면 밖이다
      lead();
    });
    tools.append(button);
    const el = draw(d, host, false);
    drawn = { d, host, tools, button, el };
    return el;
  };
}

/** 걸릴 시간을 사람이 읽는 꼴로 */
export function lasting(seconds: number): string {
  if (seconds < 10) return '10초 안쪽';
  if (seconds <= 50) return `약 ${fmtCount(Math.ceil(seconds / 10) * 10)}초`;
  return `약 ${fmtCount(Math.max(1, Math.round(seconds / 60)))}분`;
}
export const hintLine = (...x: (Node | string)[]): HTMLElement => h('p', { class: 'hint' }, ...x);

/**
 * 부품들만 보이면서 패널이 다시 그려진 뒤: 고른 줄이 새로 뜬 아래 띠에 가리지 않게 본문만 굴리고, 누른 단추에 초점이 있었으면(held) 새로 그린 그 줄로 돌려준다.
 * 패널은 몇째 단추인지로 돌려주는데, 손가락 화면에서는 위의 나무 줄 수가 달라져 다른 줄로 갔다
 */
function keepRow(label: string, held: boolean): void {
  const button = [...document.querySelectorAll<HTMLElement>('.panel-body .link-btn.sel')].find((b) => b.dataset.pair === label);
  const body = button?.closest('.panel-body');
  const row = button?.closest('[role=listitem]');
  if (!body || !row) return;
  if (held) button!.focus({ preventScroll: true });
  const [r, b] = [row.getBoundingClientRect(), body.getBoundingClientRect()];
  if (r.bottom > b.bottom) body.scrollTop += r.bottom - b.bottom;
  else if (r.top < b.top) body.scrollTop += r.top - b.top;
}

/** 누르면 그 자리로 가는 줄: 단추와 자리 수, 밑에 조각들. 같은 줄을 다시 누르면 그 줄의 다음 자리로 간다 */
export function placeRow<X>(d: StepDoc, { at, key, many, label, title, nodes, under, off, go }: { at: Map<X, number>; key: X; many: number; label: string; title: string; nodes: (Node | string)[]; under: HTMLElement[]; off: boolean; go: (i: number) => void }): HTMLElement {
  const b = h('button', { type: 'button', class: 'link-btn', 'data-pair': label, title }, ...nodes);
  markPair(b, d.items);
  const chip = h('span', { class: 'chip dim-chip' });
  const tell = (): void => void (chip.textContent = many > 1 && at.has(key) ? `${fmtCount(at.get(key)! + 1)} / ${fmtCount(many)}` : `×${fmtCount(many)}`);
  tell();
  b.addEventListener('click', () => {
    const was = at.get(key);
    const i = was === undefined ? 0 : d.items?.label === label ? (was + 1) % many : was;
    at.set(key, i);
    const held = document.activeElement === b;
    go(i);
    tell();
    keepRow(label, held);
  });
  return h('div', { role: 'listitem', class: off && 'fit-off' }, h('div', { class: 'prop-row has-vol' }, b, chip), h('div', { class: 'vol-line' }, ...under.flatMap((q, i) => (i ? [' · ', q] : [q]))));
}

/** 한계를 넣는 칸. set은 비우면 null, 수가 아니면 NaN을 받아 틀린 까닭을 돌려준다(wrong에 적는다) */
export function limitField(label: string, tail: string, value: string, wrong: HTMLElement, set: (v: number | null) => string | null): HTMLElement {
  const num = h('input', { type: 'number', class: 'dlg-input', step: 'any', value, autocomplete: 'off' });
  num.addEventListener('change', () => {
    const why = set(num.validity.badInput ? NaN : num.value === '' ? null : Number(num.value.replace(',', '.')));
    wrong.hidden = !why;
    if (why) wrong.textContent = why;
  });
  num.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !composing(e) && !e.repeat) num.dispatchEvent(new Event('change'));
  });
  return h('label', { class: 'fit-field' }, h('span', {}, h('span', {}, label), tail), num);
}

/** 그 자리로 간다: 면을 강조한 부품들만 보이고, 축(dir)이 비스듬히 보이게 at에서 half만큼이 화면에 차게 다가간다 */
export function goTo(d: StepDoc, host: Host, faces: ReadonlyMap<string, readonly number[]>, label: string, { at, dir, half }: { at: readonly number[]; dir: readonly number[]; half: number }): void {
  const v = host.viewer;
  host.showFaces(faces, label);
  if (host.isolated) host.unisolate?.();
  host.isolateSelection?.('hide');
  // 분해로 벌리거나 움직여 본 부품은 이 자리에 없다: 그 부품들이 다 보이게 맞춘 것에서 그친다
  if (!v || spread(d)) return;
  const cam = v.getCamera();
  const eye = cameraBack(cam);
  const s = eye[0] * dir[0]! + eye[1] * dir[1]! + eye[2] * dir[2]!;
  const axis = dir.map((c) => (s < 0 ? -c : c));
  let look: readonly number[] = eye;
  // 옆에서 보면 구멍이 살에 가리고, 축을 따라 보면 축이 구멍을 가린다: 축에서 35° 비킨 데로 돌아가 본다
  if (Math.abs(s) < 0.5 || Math.abs(s) > 0.98) {
    let side = eye.map((c, k) => c - axis[k]! * Math.abs(s));
    if (Math.hypot(...(side as [number, number, number])) < 0.05) side = Math.abs(axis[2]!) < 0.9 ? [-axis[0]! * axis[2]!, -axis[1]! * axis[2]!, 1 - axis[2]! ** 2] : [0.5, -0.8, 0];
    const l = Math.hypot(...(side as [number, number, number]));
    look = axis.map((c, k) => c * 0.82 + (side[k]! / l) * 0.57);
  }
  const box = { min: at.map((c) => c - half) as [number, number, number], max: at.map((c) => c + half) as [number, number, number] };
  void v.flyTo(cameraLooking(cam, look, box, v.canvas.clientWidth / Math.max(1, v.canvas.clientHeight)));
}
