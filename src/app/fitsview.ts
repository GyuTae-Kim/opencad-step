/**
 * 끼움 표(591차 — 뷰어 조각 viewerkit.ts에 든다): 제품 탭의 묶음. 누른 때 보이던 부품에서 축과 구멍, 맞댄 구멍끼리의 짝을 검사 워커(fits.ts)가 찾고, 부품표의 번호로 묶은 줄(fittable.ts)을 보인다.
 * CSV와 PDF는 저장할 때 받는 조각(fitspaper.ts)이 만든다.
 *
 * - 간섭 검사와 같이 누른 때의 것을 지울 때까지 둔다: 줄을 누르면 두 부품만 보이므로, 구멍 표처럼 보이는 것을 따라 다시 세면 표가 그 두 부품으로 줄어든다
 * - 줄을 누르면 그 자리로 가서 두 부품만 보이고, 같은 줄을 다시 누르면 그 줄의 다음 자리로 간다
 * - 한계는 사용자가 넣은 것만 쓴다. 넣지 않으면 아무것도 가리지 않는다
 */
import type { Viewer3d } from 'opencad-viewer3d';
import { partsFor } from './bom';
import { type Fmt, fieldNum } from './display';
import { meshById, type StepDoc } from './doc';
import { h, once } from './dom';
import type { FileNote } from './facedxf';
import type { FitRequest, FitResponse } from './fits';
import { bites, FAULT, faults, fitAsk, type FitLimits, type FitRow, fitRows, type FitSide, leans } from './fittable';
import { fmtCount } from './format';
import { fileSpan, isolateText } from './ftext';
import { composing } from './keys';
import { markPair, type PanelHost } from './panel';
import { growList, pairKeys } from './panelview';
import { errorText, failReason } from './protocol';
import { cameraBack, cameraLooking } from './viewhelp';
import { warningNodes } from './warnparts';

/** 앱이 넘기는 것 가운데 이 표만 쓰는 것 */
export interface FitsHost {
  readonly viewer: Viewer3d | null;
  readonly isolated: boolean;
  unisolate(): void;
  isolateSelection(mode: 'hide'): boolean;
  /** 부피 적분이 끝나기를 기다린다: 부품의 번호가 부품표 CSV와 같게. 그사이 다른 문서를 열었으면 거짓 */
  measured(d: StepDoc, why: string): Promise<boolean>;
  saveDxf(x: Omit<FileNote, 'text'> & { text?: string | Blob }): Promise<void>;
  fail(msg: string, retry: () => unknown): (e: unknown) => undefined;
}
type Host = PanelHost & Partial<FitsHost>;

/** 찾은 것 */
export interface FitTable {
  rows: FitRow[];
  /** 자리 번호 → 그물 */
  ids: string[];
  shown: number;
  /** 읽지 못한 바디와, 구멍 지름의 반보다 가늘어 뺀 자리 */
  unread: number;
  loose: number;
}
interface State {
  running: boolean;
  done: number;
  total: number;
  error?: string;
  table?: FitTable;
  worker?: Worker;
  limits: FitLimits;
  only: boolean;
  /** 줄마다 지금 보는 자리 */
  at: Map<FitRow, number>;
}
const states = new WeakMap<StepDoc, State>();
/** 문서마다 「더 보기」로 늘린 줄 수: 축과 구멍 · 맞댄 구멍 */
const shown = { pin: new WeakMap<StepDoc, number>(), holes: new WeakMap<StepDoc, number>() };
/** 지금 그린 묶음과 도구 줄 */
let drawn: { d: StepDoc; host: Host; tools: HTMLElement; button: HTMLElement; el: HTMLElement | null } | null = null;
/** 찾는 중인 문서 */
let busy: StepDoc | null = null;
let seq = 0;

function stop(): void {
  const st = busy && states.get(busy);
  if (st) {
    st.worker?.terminate();
    if (st.running) states.delete(busy!);
  }
  busy = null;
}

function run(d: StepDoc, host: Host): void {
  const { ask, ids, skipped } = fitAsk(d, (id) => host.isVisible(id));
  const limits = states.get(d)?.limits ?? { min: null, max: null, off: null };
  stop();
  const st: State = { running: true, done: 0, total: 0, limits, only: false, at: new Map() };
  states.set(d, st);
  if (ids.length + skipped < 2) {
    Object.assign(st, { running: false, error: '보이는 바디가 둘 이상이어야 합니다.' });
    return;
  }
  for (const m of Object.values(shown)) m.delete(d);
  busy = d;
  const id = ++seq;
  const finish = (x: Partial<State>): void => {
    st.worker?.terminate();
    if (states.get(d) !== st) return;
    Object.assign(st, { running: false, worker: undefined }, x);
    if (busy === d) busy = null;
    refresh(d, true);
  };
  const gone = '검사 워커가 멈췄습니다(메모리가 모자랄 수 있습니다)';
  try {
    const w = new Worker(new URL('../worker/check.worker.ts', import.meta.url), { type: 'module', name: 'opencad-step-fits' });
    st.worker = w;
    w.onmessage = (ev: MessageEvent<FitResponse | { id: number; type: 'progress'; done: number; total: number } | { id: number; type: 'error'; message: string }>) => {
      const m = ev.data;
      if (st.worker !== w || (m.id && m.id !== id)) return;
      if (m.type === 'progress') {
        Object.assign(st, { done: m.done, total: m.total });
        refresh(d);
      } else if (m.type === 'fits') {
        const { result } = m;
        w.terminate();
        // 번호는 부품표의 것이다: 이름이 같은 부품이 여럿이면 부피까지 보아야 정해진다
        void partsFor(d, ids.map((x) => ({ id: x })), async (why) => (await host.measured?.(d, why)) ?? true, '부피를 구하는 중입니다 — 끝나면 끼움 표를 보입니다.').then(
          (parts) => (parts ? finish({ table: { rows: fitRows(result, ids, parts, (x) => meshById(d.scene, x)?.name ?? x), ids, shown: ids.length + skipped, unread: skipped + result.unread, loose: result.loose } }) : clear(d)),
          (e: unknown) => finish({ error: failReason(errorText(e)) }),
        );
      } else finish({ error: m.message ? failReason(m.message) : gone });
    };
    w.onerror = (ev) => {
      ev.preventDefault();
      if (st.worker === w) finish({ error: 'message' in ev ? (ev.message ? failReason(ev.message) : gone) : '끼움 표 기능을 받지 못했습니다. 새로 고친 뒤 다시 누르십시오.' });
    };
    w.onmessageerror = () => finish({ error: gone });
    w.postMessage({ id, ...ask } satisfies FitRequest);
  } catch (e) {
    finish({ error: failReason(errorText(e)) });
  }
}

/** 찾은 것을 버린다(찾는 중이면 멈춘다) */
function clear(d: StepDoc): void {
  if (busy === d) stop();
  states.delete(d);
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

/**
 * 두 부품만 보이면서 패널이 다시 그려진 뒤: 고른 줄이 새로 뜬 아래 띠에 가리지 않게 본문만 굴리고, 누른 단추에 초점이 있었으면(held) 새로 그린 그 줄로 돌려준다.
 * 패널은 몇째 단추인지로 돌려주는데, 손가락 화면에서는 위의 나무 줄 수가 달라져 다른 줄로 갔다
 */
function keep(held: boolean): void {
  const body = drawn?.tools.closest('.panel-body');
  const button = drawn?.el?.querySelector<HTMLElement>('.link-btn.sel');
  const row = button?.closest('[role=listitem]');
  if (!body || !row) return;
  if (held) button!.focus({ preventScroll: true });
  const [r, b] = [row.getBoundingClientRect(), body.getBoundingClientRect()];
  if (r.bottom > b.bottom) body.scrollTop += r.bottom - b.bottom;
  else if (r.top < b.top) body.scrollTop += r.top - b.top;
}

const sideText = (s: FitSide): string => (s.no === null ? isolateText(s.name) : String(s.no));
/** 고른 것의 이름(아래 띠 · 「이것만 보기」 띠) */
export const fitLabel = (x: FitRow, f: Fmt): string => `${x.kind === 'pin' ? '끼움' : '맞댄 구멍'} ${sideText(x.a)}${x.a.body ? `-${x.a.body}` : ''} ↔ ${sideText(x.b)}${x.b.body ? `-${x.b.body}` : ''} · Ø${f.lenNum(x.da)} / Ø${f.lenNum(x.db)} · 어긋남 ${f.lenNum(x.off)}`;

const sideNodes = (s: FitSide): (Node | string)[] => [...(s.no === null ? [] : [h('b', { class: 'num' }, String(s.no)), ' ']), s.name ? fileSpan(s.name) : h('span', {}, '(이름 없음)'), ...(s.body ? [' ', h('span', {}, `바디 ${fmtCount(s.body)}`)] : [])];

/** 줄 밑의 치수 조각들 */
export function fitBits(x: FitRow, f: Fmt): string[] {
  const n = (v: number): string => f.len(v);
  const zero = (v: number): boolean => f.lenNum(v) === '0';
  return [
    `Ø${f.lenNum(x.da)} / Ø${n(x.db)}`,
    ...(x.gap === null ? [] : [x.gap < 0 && !zero(x.gap) ? `지름이 겹침 ${n(-x.gap)}` : `틈 ${n(Math.max(0, x.gap))}`]),
    `어긋남 ${n(x.off)}`,
    ...(leans(x) ? [`기울기 ${f.num(x.tilt, 3)}°`] : []),
    ...(x.pass === null || zero(x.off) ? [] : [`곧게 지나는 지름 ${n(x.pass)}`]),
    ...(bites(x) ? ['어긋나서 벽과 겹침'] : []),
    ...(x.slot & 1 ? ['앞 구멍은 장공의 폭'] : []),
    ...(x.slot & 2 ? [x.kind === 'pin' ? '구멍은 장공의 폭' : '뒤 구멍은 장공의 폭'] : []),
    ...(x.half ? ['반쪽 벽'] : []),
  ];
}

/** 그 자리로 간다: 두 부품만 보이고, 닿은 면을 강조하고, 구멍이 비스듬히 보이게 다가간다 */
function go(d: StepDoc, host: Host, t: FitTable, x: FitRow, i: number): void {
  const p = x.places[i]!;
  const v = host.viewer;
  host.showFaces(new Map([[t.ids[p.a]!, p.fa], [t.ids[p.b]!, p.fb]]), fitLabel(x, host.fmt));
  if (host.isolated) host.unisolate?.();
  host.isolateSelection?.('hide');
  // 분해로 벌린 부품은 이 자리에 없다: 두 부품이 다 보이게 맞춘 것에서 그친다
  if (!v || d.explode > 0) return;
  const cam = v.getCamera();
  const eye = cameraBack(cam);
  const s = eye[0] * p.dir[0] + eye[1] * p.dir[1] + eye[2] * p.dir[2];
  const axis = p.dir.map((c) => (s < 0 ? -c : c));
  let look: readonly number[] = eye;
  // 옆에서 보면 구멍이 살에 가리고, 축을 따라 보면 축이 구멍을 가린다: 축에서 35° 비킨 데로 돌아가 본다
  if (Math.abs(s) < 0.5 || Math.abs(s) > 0.98) {
    let side = eye.map((c, k) => c - axis[k]! * Math.abs(s));
    if (Math.hypot(...(side as [number, number, number])) < 0.05) side = Math.abs(axis[2]!) < 0.9 ? [-axis[0]! * axis[2]!, -axis[1]! * axis[2]!, 1 - axis[2]! ** 2] : [0.5, -0.8, 0];
    const l = Math.hypot(...(side as [number, number, number]));
    look = axis.map((c, k) => c * 0.82 + (side[k]! / l) * 0.57);
  }
  const half = Math.max(2.5 * Math.max(p.da, p.db), 1.2 * Math.abs(p.len)) / Math.SQRT2;
  const box = { min: p.at.map((c) => c - half) as [number, number, number], max: p.at.map((c) => c + half) as [number, number, number] };
  void v.flyTo(cameraLooking(cam, look, box, v.canvas.clientWidth / Math.max(1, v.canvas.clientHeight)));
}

function draw(d: StepDoc, host: Host, fresh: boolean): HTMLElement | null {
  const st = states.get(d);
  if (!st) return null;
  const f = host.fmt;
  const kids: HTMLElement[] = [];
  const hint = (...x: (Node | string)[]): HTMLElement => h('p', { class: 'hint' }, ...x);
  const tools = h('div', { class: 'tree-tools' });
  const button = (text: string, act: () => void): void => {
    const b = h('button', { type: 'button', class: 'btn small' }, text);
    b.addEventListener('click', once(act));
    tools.append(b);
  };
  const t = st.table;
  if (st.running) kids.push(hint(h('span', {}, '끼움을 찾는 중…'), st.total ? ` ${fmtCount(st.done)} / ${fmtCount(st.total)}` : ''));
  else if (st.error) kids.push(h('p', { class: 'hint', role: fresh && 'alert' }, h('span', {}, '끼움을 찾지 못했습니다:'), ' ', ...warningNodes(st.error, true)));
  else if (t) {
    const count = (kind: FitRow['kind']): number => t.rows.reduce((n, x) => n + (x.kind === kind ? x.places.length : 0), 0);
    const say = t.rows.length ? `축과 구멍 ${fmtCount(count('pin'))}곳 · 맞댄 구멍 ${fmtCount(count('holes'))}곳` : '한 축에 놓인 축과 구멍을 찾지 못했습니다.';
    kids.push(hint(say), hint(`누른 때 보이던 바디 ${fmtCount(t.shown)}개에서 찾았습니다.`));
    if (fresh) host.say?.(say);
    if (t.rows.length) kids.push(...body(d, host, st, t));
    if (t.unread) kids.push(hint(`닫힌 입체가 아니거나 삼각형 면뿐인 바디 ${fmtCount(t.unread)}개는 보지 못했습니다.`));
    if (t.loose) kids.push(hint(`구멍 지름의 반보다 가는 축 ${fmtCount(t.loose)}곳은 끼운 것으로 보지 않았습니다.`));
    if (t.rows.length) {
      kids.push(hint('틈은 구멍 지름에서 축 지름을 뺀 값, 어긋남은 두 축 사이의 거리입니다. 알맞은지는 앱이 정하지 않으니 한계를 넣어 가리십시오.'));
      if (t.rows.some((x) => x.gap !== null && x.gap < -x.da * 1e-7)) kids.push(hint('지름이 겹친 것은 억지로 끼우는 자리일 수도, 나사를 골지름과 바깥지름으로 그린 것일 수도 있습니다. 앱은 둘을 가르지 못합니다.'));
      const save = (what: 'csv' | 'pdf') => (): void => {
        const again = host.fail?.('끼움 표 저장 기능을 받지 못했습니다.', save(what));
        void import('./fitspaper')
          .catch(again)
          .then((m) => {
            if (m && drawn?.d === d) void host.saveDxf?.(what === 'csv' ? m.fitCsvFile(d, t, st.limits, f) : m.fitPdf(d, t, st.limits, f));
          });
      };
      button('끼움 표 CSV로 저장', save('csv'));
      button('끼움 표 PDF로 저장', save('pdf'));
    }
  }
  button(st.running ? '멈추기' : '결과 지우기', () => clear(d));
  const el = h('section', { class: 'prop-group' }, h('h2', {}, '끼움 표'), ...kids, tools);
  el.addEventListener('keydown', pairKeys);
  return el;
}

/** 한계 칸들과 줄들. 한계를 바꾸면 칸은 그대로 두고 줄만 다시 그린다 */
function body(d: StepDoc, host: Host, st: State, t: FitTable): HTMLElement[] {
  const f = host.fmt;
  const list = h('div', {});
  const found = h('p', { class: 'hint', role: 'status' });
  const wrong = h('p', { class: 'dlg-error', role: 'alert', hidden: true });
  const only = h('input', { type: 'checkbox' });
  only.checked = st.only;
  const onlyRow = h('label', { class: 'check' }, only, h('span', {}, '한계를 벗어난 것만 보기'));
  const item = (x: FitRow): HTMLElement => {
    const label = fitLabel(x, f);
    const b = h('button', { type: 'button', class: 'link-btn', 'data-pair': label, title: x.places.length > 1 ? '누르면 그 자리로 가서 두 부품만 보입니다. 다시 누르면 다음 자리로 갑니다.' : '누르면 그 자리로 가서 두 부품만 보입니다.' }, ...sideNodes(x.a), x.kind === 'pin' ? ' → ' : ' ↔ ', ...sideNodes(x.b));
    markPair(b, d.items);
    const many = x.places.length;
    const chip = h('span', { class: 'chip dim-chip' });
    const tell = (): void => void (chip.textContent = many > 1 && st.at.has(x) ? `${fmtCount(st.at.get(x)! + 1)} / ${fmtCount(many)}` : `×${fmtCount(many)}`);
    tell();
    b.addEventListener('click', () => {
      const was = st.at.get(x);
      const i = was === undefined ? 0 : d.items?.label === label ? (was + 1) % many : was;
      st.at.set(x, i);
      const held = document.activeElement === b;
      go(d, host, t, x, i);
      tell();
      keep(held);
    });
    const off = faults(x, st.limits);
    const bits = fitBits(x, f).map((s) => h('span', {}, s));
    return h('div', { role: 'listitem', class: off.length > 0 && 'fit-off' }, h('div', { class: 'prop-row has-vol' }, b, chip), h('div', { class: 'vol-line' }, ...bits.flatMap((q, i) => (i ? [' · ', q] : [q])), ...off.flatMap((q) => [' · ', h('b', { class: 'fit-why' }, FAULT[q])])));
  };
  /** 마지막으로 알린 글(같으면 다시 읽히지 않게) */
  let told = '';
  const fill = (): void => {
    const l = st.limits;
    const set = l.min !== null || l.max !== null || l.off !== null;
    const out = t.rows.filter((x) => faults(x, l).length);
    found.hidden = !set;
    const text = out.length ? `한계를 벗어난 자리 ${fmtCount(out.reduce((n, x) => n + x.places.length, 0))}곳` : '넣은 한계를 벗어난 자리가 없습니다.';
    if (set && told !== text) found.replaceChildren(h('span', {}, (told = text)));
    onlyRow.hidden = !set;
    const rows = set && st.only ? out : t.rows;
    list.replaceChildren(
      ...(['pin', 'holes'] as const).flatMap((kind) => {
        const some = rows.filter((x) => x.kind === kind);
        if (!some.length) return [];
        const title = kind === 'pin' ? '축과 구멍' : '맞댄 구멍';
        return [h('h3', { class: 'fit-kind' }, title), ...growList(d, shown[kind], 200, some, h('div', { role: 'list', 'aria-label': title }), item, (n) => `그 밖 ${fmtCount(some.length - n)}줄은 목록에 넣지 않았습니다.`)];
      }),
    );
  };
  const field = (label: string, key: keyof FitLimits): HTMLElement => {
    const value = (): string => (st.limits[key] === null ? '' : fieldNum(st.limits[key]! * f.factor, Math.max(6, f.places)));
    const num = h('input', { type: 'number', class: 'dlg-input', step: 'any', value: value(), autocomplete: 'off' });
    num.addEventListener('change', () => {
      const v = Number(num.value.replace(',', '.'));
      const bad = num.validity.badInput || !Number.isFinite(v) || (key === 'off' && v < 0);
      wrong.hidden = !bad;
      if (bad) wrong.textContent = key === 'off' ? '어긋남의 한계는 0이거나 그보다 큰 수입니다.' : '한계는 수로 넣으십시오. 비우면 가리지 않습니다.';
      else {
        st.limits = { ...st.limits, [key]: num.value === '' ? null : v / f.factor };
        const { min, max } = st.limits;
        if (min !== null && max !== null && min > max) {
          wrong.hidden = false;
          wrong.textContent = '틈의 최소가 최대보다 큽니다.';
        }
        fill();
      }
    });
    num.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !composing(e) && !e.repeat) num.dispatchEvent(new Event('change'));
    });
    return h('label', { class: 'fit-field' }, h('span', {}, h('span', {}, label), f.unit ? ` (${f.unit})` : ''), num);
  };
  only.addEventListener('change', () => {
    st.only = only.checked;
    fill();
  });
  fill();
  return [h('div', { class: 'fit-limits', role: 'group', 'aria-label': '한계' }, field('틈 최소', 'min'), field('틈 최대', 'max'), field('어긋남 최대', 'off')), wrong, found, onlyRow, list];
}

/** 제품 탭을 그릴 때(panel.ts): 나무 도구 줄에 「끼움 표」 단추를 더하고, 찾은 것이 있으면 묶음을 돌려준다 */
export function fitsView(d: StepDoc, host: Host, tools: HTMLElement): HTMLElement | null {
  if (busy && busy !== d) stop();
  drawn = null;
  if (!d.faces || !d.edges || d.scene.meshes.length < 2) return null;
  const button = h('button', { type: 'button', class: 'btn small', title: '보이는 부품에서 구멍에 끼운 축과 맞댄 구멍을 찾아 지름의 틈과 두 축이 어긋난 만큼을 표로 보입니다' }, '끼움 표');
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
}
