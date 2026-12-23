/**
 * 앞 판과 견주기의 화면(566차 — 정보 탭 「앞 판과 견주기…」에서 파일을 고른 뒤 받는 조각): 견주기 탭과 3D 색, CSV 줄.
 *
 * - 두 파일은 견주기 워커(compare.worker.ts)가 읽어 견준다. 끝나거나 멈추면 그 워커를 끝낸다
 * - 색 · 낱말은 OpenCAD SKP 뷰어의 견주기와 같다: 더해짐 파랑 · 빠짐 주황 점선 · 모양 바뀜 보라. 옮김은 이 앱에만 따로 있어 청록이다(부품 하나가 한 줄이라 한 색으로 갈린다)
 * - 지금 문서의 달라진 부품은 그 색으로, 나머지는 「나머지 흐리게」와 같은 흐림으로 둔다(looks.ts). 앞 판의 형상은 그물 셋으로 겹친다: 빠진 부품은 옅은 면과 점선, 바뀐 것과 옮긴 것은 앞 자리의 점선만
 * - 「끄면 켜기 전과 같다」: 켤 때 보이기 · 격리 · 불투명도 · 분해 · 고른 것 · 그리기 방식 · 탭을 갈무리해 두고 끌 때 되돌린다. 카메라는 견주기가 옮긴 자리 그대로일 때만
 */
import type { CameraState, IndexRange, Mesh3d, RenderMode, Rgba, Viewer3d } from 'opencad-viewer3d';
import { fitCamera } from 'opencad-viewer3d/camera';
import { type CompareRow, type RowKind, unitMm, type Why } from '../compareparts';
import { type CompareDone, type CompareRequest, type CompareResponse, type Layer, type LayerKey, LAYERS } from './comparejob';
import type { Fmt } from './display';
import { lonePick, resetSelection, type StepDoc } from './doc';
import { h, icon } from './dom';
import { fmtCount } from './format';
import { fileSpan, isolateText } from './ftext';
import type { Hi } from './hipaint';
import type { LookInput } from './looks';
import type { Panel } from './panel';
import { failReason, friendlyError } from './protocol';
import { growList, pickFile } from './viewerkit';
import { errorNodes } from './warnparts';

/** 앱이 넘기는 몫(StepApp) */
export interface CompareHost {
  readonly viewer: Viewer3d | null;
  readonly doc: StepDoc | null;
  readonly fmt: Fmt;
  readonly touch: boolean;
  /** 측정 · 면 고르기 중(누른 것은 그쪽 몫이다) */
  readonly measuring: boolean;
  readonly faceMode: boolean;
  /** 지금 3D 강조(paint가 넣은 것) */
  readonly hi: Hi;
  readonly renderMode: RenderMode;
  /** 지금 문서를 다시 읽는 길 */
  readonly source: { read(signal: AbortSignal, progress: (f: number, stage: string) => void, rename: (n: string) => void): Promise<ArrayBuffer> } | null;
  setRenderMode(m: RenderMode): void;
  setExplode(t: number): void;
  paint(h: Hi): void;
  selectionChanged(): void;
  applyVisibility(): void;
  applyLooks(): void;
  syncIsolate(): void;
  togglePanel(on: boolean): void;
  toast(msg: string | string[], kind: 'info' | 'error', ms: number): unknown;
  say(text: string): void;
  fail(msg: string, retry: () => unknown): (e: unknown) => void;
  saveHoles(rows: (label: (ko: string) => string) => (string | number)[][], what: 'compare'): unknown;
  compare(file: File): unknown;
}

/** 갈래: 이름 · 색(없으면 3D에 칠하지 않는다) · 점선인지 · 지금 문서 부품의 불투명도 */
const KINDS: readonly { kind: RowKind; label: string; color?: Rgba; dash?: true; alpha?: number }[] = [
  { kind: 'added', label: '더해짐', color: [0.08, 0.45, 0.95, 1], alpha: 0.75 },
  { kind: 'removed', label: '빠짐', color: [0.92, 0.4, 0.02, 1], dash: true },
  { kind: 'changed', label: '모양 바뀜', color: [0.56, 0.22, 0.82, 1], alpha: 0.6 },
  { kind: 'moved', label: '옮김', color: [0.02, 0.52, 0.44, 1], alpha: 0.75 },
  { kind: 'renamed', label: '이름 바뀜' },
  { kind: 'unknown', label: '견주지 못함' },
];
const kindOf = (k: RowKind): (typeof KINDS)[number] => KINDS.find((x) => x.kind === k)!;
const idOf = (l: LayerKey): string => `cmp-${l}`;
const css = (c: Rgba): string => `rgb(${c.slice(0, 3).map((v) => Math.round(v * 255)).join(' ')})`;
/** 빠진 부품의 면(옅게) */
const GHOST = 0.2;
/** 지금 차이의 앞 자리 선 */
const HERE = { color: [1, 0.72, 0.05, 0.75], width: 7, hidden: 0.45 } as const;
/** 목록을 한 번에 그리는 줄 수 */
const ROWS = 100;
const WHY: Record<Why, string> = {
  open: '닫힌 입체가 아니라 견주지 못했습니다.',
  mesh: '삼각형으로만 적은 형상이라 견주지 못했습니다.',
  lines: '선이나 점뿐인 형상이라 견주지 못했습니다.',
  calc: '부피를 구하지 못해 견주지 못했습니다.',
};

/** [처음, 줄] 쌍에서 그 줄의 구간들 */
function rowRanges(list: Uint32Array, total: number, row: number): IndexRange[] {
  const out: IndexRange[] = [];
  for (let i = 0; i < list.length; i += 2) if (list[i + 1] === row) out.push({ start: list[i]!, count: (list[i + 2] ?? total) - list[i]! });
  return out;
}

/** 달라진 것(앱 글들). 모양이 바뀐 부품은 옮김 · 이름 바뀜도 함께 */
export const rowKinds = (r: CompareRow): string[] => [
  kindOf(r.kind).label,
  ...(r.kind !== 'moved' && r.move ? ['옮김'] : []),
  ...(r.kind !== 'renamed' && r.was !== undefined ? ['이름 바뀜'] : []),
];

const named = (s: string): string => isolateText(s) || '(이름 없음)';

/** 세부 줄(앞의 것일수록 중요하다 — 목록에는 앞의 둘). mm: 장면 단위 1의 mm */
export function rowDetails(r: CompareRow, f: Fmt, mm: number): string[] {
  const out: string[] = [];
  const unit = f.unit ? ` ${f.unit}` : '';
  if (r.mirror) out.push('앞 판의 거울상입니다.');
  if (r.volume) {
    const [a, b] = r.volume.map((v) => f.vol(v / mm ** 3));
    if (a !== b) out.push(`부피 ${a} → ${b}`);
    else if (!r.mirror) out.push('부피는 같고 면의 모양이나 자리가 다릅니다.');
  }
  if (r.move) {
    // 돌리기만 했으면 거리 0은 적지 않는다
    if (r.move.dist > 0 || !(r.move.angle > 0)) out.push(`${f.posNum((r.move.dist / mm) * f.factor, f.places)}${unit} 옮겨졌습니다.`);
    if (r.move.angle > 0) out.push(`${f.posNum(r.move.angle)}° 돌아갔습니다.`);
  }
  if (r.was !== undefined) out.push(`이름 ${named(r.was)} → ${named(r.name)}`);
  if (r.why) out.push(WHY[r.why]);
  if (r.hidden) out.push(r.kind === 'added' ? '앞 판에서는 파일이 숨겨 둔 형상입니다.' : '지금 문서에서는 파일이 숨겨 둔 형상입니다.');
  if (r.parts) out.push(`하위 조립의 부품 ${fmtCount(r.parts)}개`);
  if (r.body) out.push('부품에 든 바디 하나의 차이입니다.');
  if (r.count > 1) out.push(`놓인 것 ${fmtCount(r.count)}`);
  return out;
}

/** CSV 줄(머리 줄 포함). label은 화면 언어로 옮기는 함수 */
export function compareRows(r: Pick<CompareDone, 'rows'>, f: Fmt, mm: number, label: (ko: string) => string): (string | number)[][] {
  const num = (v: number | undefined, pow = 1): number | string => (v === undefined ? '' : Number((v * (f.factor / mm) ** pow).toPrecision(12)));
  const u = (pow: string): string => (f.unit ? ` (${f.unit}${pow})` : '');
  const [was, now] = ['(앞 판)', '(지금)'].map(label);
  return [
    [label('달라진 것'), `${label('이름')} ${now}`, `${label('이름')} ${was}`, label('개수'), `${label('옮긴 거리')}${u('')}`, `${label('돌린 각')} (°)`, `${label('부피')} ${was}${u('³')}`, `${label('부피')} ${now}${u('³')}`, label('비고')],
    ...r.rows.map((x) => [
      rowKinds(x).map(label).join(' · '),
      x.kind === 'removed' ? '' : x.name || label('(이름 없음)'),
      x.kind === 'added' ? '' : (x.was ?? x.name) || label('(이름 없음)'),
      x.count,
      num(x.move?.dist),
      x.move ? Number(x.move.angle.toPrecision(12)) : '',
      num(x.volume?.[0], 3),
      num(x.volume?.[1], 3),
      rowDetails({ kind: x.kind, name: '', count: 1, ids: [], old: [], box: x.box, ...(x.mirror ? { mirror: x.mirror } : {}), ...(x.why ? { why: x.why } : {}), ...(x.hidden ? { hidden: x.hidden } : {}), ...(x.parts ? { parts: x.parts } : {}), ...(x.body ? { body: x.body } : {}) }, f, mm)
        .map(label)
        .join(' '),
    ]),
  ];
}

/** 켜기 전 상태 */
type Kept = Pick<StepDoc, 'dim' | 'opacity' | 'explode' | 'isoLabel' | 'isoAs' | 'selKey' | 'pick' | 'body' | 'items' | 'face' | 'faceSel' | 'edge'> & {
  user: string[];
  layer: number[];
  isolated: Set<string> | null;
  hi: Hi;
  /** 켜며 바꾼 그리기 방식 */
  mode: RenderMode | null;
};

let seq = 0;

export class CompareView {
  private worker: Worker | null = null;
  private readonly abort = new AbortController();
  private busy: { fraction: number; stage: string } | null = { fraction: 0, stage: '앞 판을 읽는 중' };
  private failed: string[] | null = null;
  /** 방금 실패했다(탭을 다시 볼 때는 오류 줄을 다시 읽지 않는다) */
  private fresh = false;
  private result: CompareDone | null = null;
  private readonly tab: StepDoc['panelTab'];
  private kept: Kept | null = null;
  /** 끈 갈래 */
  private readonly off = new Set<RowKind>();
  /** 지금 차이(줄 차례, −1 = 아직)와 그것을 그린 강조 — 앱의 강조가 이것이 아니면 다른 것을 고른 것이다 */
  private at = -1;
  private lit: Hi | null = null;
  /** 오가기 전 카메라와 마지막으로 옮겨 놓은 카메라 */
  private before: CameraState | null = null;
  private gone: CameraState | null = null;
  /** 색을 칠한 지금 문서의 부품 → 줄 */
  private readonly rowOf = new Map<string, number>();
  private readonly shown = new WeakMap<StepDoc, number>();
  private body: HTMLElement | null = null;
  private readonly mm: number;

  constructor(
    private readonly host: CompareHost,
    private readonly panel: Pick<Panel, 'show' | 'open' | 'setTab'>,
    private readonly d: StepDoc,
    private readonly file: File,
  ) {
    this.tab = d.panelTab === 'cmp' ? 'info' : d.panelTab;
    this.mm = unitMm(d.scene.units);
  }

  // ───────────────────────── 읽고 견주기 ─────────────────────────

  async start(): Promise<void> {
    const { d, host } = this;
    d.panelTab = 'cmp';
    if (!this.panel.open) host.togglePanel(true);
    this.redraw(true);
    try {
      const data = d.original ?? new Blob([await host.source!.read(this.abort.signal, () => {}, () => {})]);
      const r = await this.run({ id: ++seq, old: { name: this.file.name, data: this.file }, now: { name: d.name, data }, hidden: !!d.hiddenShown });
      if (!r) return;
      this.busy = null;
      this.apply(r);
    } catch (e) {
      if (this.abort.signal.aborted) return;
      this.busy = null;
      // 워커 파일을 받지 못했으면(새 판 배포 뒤 · 인터넷 끊김) 견주기를 닫고 받지 못한 조각의 알림과 「다시 시도」
      if (e instanceof Event) {
        this.stop();
        return host.fail('견주기 기능을 받지 못했습니다.', () => host.doc === d && host.compare(this.file))(e);
      }
      this.failed = e instanceof Failed ? e.parts : [failReason(e)];
      this.fresh = true;
    }
    const seen = this.panel.open && d.panelTab === 'cmp';
    this.redraw();
    this.fresh = false;
    if (this.failed) {
      if (!seen) host.toast(['견주지 못했습니다:', ...this.failed], 'error', 9000);
    } else if (seen) host.say(this.summary().join(' '));
    else host.toast(['앞 판과 견주기:', ...this.summary()], 'info', 9000);
  }

  /** 워커에서 돈다. 멈췄으면 null */
  private run(req: CompareRequest): Promise<CompareDone | null> {
    return new Promise((resolve, reject) => {
      if (this.abort.signal.aborted) return resolve(null);
      const w = (this.worker = new Worker(new URL('../worker/compare.worker.ts', import.meta.url), { type: 'module', name: 'opencad-step-compare' }));
      const end = (go: () => void): void => {
        w.terminate();
        if (this.worker === w) this.worker = null;
        go();
      };
      this.abort.signal.addEventListener('abort', () => end(() => resolve(null)));
      const dead = (message?: string): void => end(() => reject(new Error(message || '견주기 워커가 멈췄습니다(메모리가 모자랄 수 있습니다)')));
      w.onmessage = ({ data: m }: MessageEvent<CompareResponse>) => {
        if (this.worker !== w || (m.id && m.id !== req.id)) return;
        if (m.type === 'progress') this.progress(m.fraction, m.stage);
        else if (m.type === 'done') end(() => resolve(m.result));
        else if (!m.id || !m.side) dead(m.message);
        else end(() => reject(new Failed([`${isolateText(m.side === 'old' ? req.old.name : req.now.name)}: 파일을 열지 못했습니다.`, friendlyError(m.message), ...(m.detail ? [m.detail] : [])])));
      };
      w.onerror = (ev) => {
        ev.preventDefault();
        if ('message' in ev) dead(ev.message);
        else end(() => reject(ev));
      };
      w.onmessageerror = () => dead();
      w.postMessage(req);
    });
  }

  private progress(fraction: number, stage: string): void {
    this.busy = { fraction, stage };
    const bar = this.body?.querySelector('progress');
    if (bar) bar.value = fraction;
    const p = this.body?.querySelector<HTMLElement>('.cmp-status');
    // 단계가 바뀔 때만 글을 바꾼다(알림 칸이라 바꿀 때마다 읽는다)
    if (p && p.dataset.stage !== stage) {
      p.dataset.stage = stage;
      p.textContent = stage;
    }
  }

  /** 끄고 켜기 전으로 되돌린다(도는 일도 멈춘다). 문서를 바꿀 때도 부른다 */
  stop(): void {
    const { d, host, kept } = this;
    const v = host.viewer;
    this.abort.abort();
    delete d.compare;
    if (kept) {
      for (const l of LAYERS) v?.removeMesh(idOf(l));
      Object.assign(d, { dim: kept.dim, opacity: kept.opacity, isoLabel: kept.isoLabel, isoAs: kept.isoAs, selKey: kept.selKey, pick: kept.pick, body: kept.body, items: kept.items, face: kept.face, faceSel: kept.faceSel, edge: kept.edge });
      refill(d.vis.userHidden, kept.user);
      refill(d.vis.layerHidden, kept.layer);
      d.vis.isolated = kept.isolated;
      host.applyVisibility();
      host.syncIsolate();
      host.setExplode(kept.explode);
      if (kept.mode && host.renderMode === 'shadedEdges') host.setRenderMode(kept.mode);
      host.paint(kept.hi);
      if (v && this.before && this.gone && near(v.getCamera(), this.gone)) void v.flyTo(this.before);
    }
    if (d.panelTab === 'cmp') d.panelTab = this.tab;
    this.redraw(true);
    if (kept) host.selectionChanged();
  }

  // ───────────────────────── 3D 보기 ─────────────────────────

  /** 갈래를 끄지 않았고 3D에 색이 있는 줄인지 */
  private colored(r: CompareRow): boolean {
    return !this.off.has(r.kind) && !!kindOf(r.kind).color;
  }

  private apply(r: CompareDone): void {
    const { d, host } = this;
    const v = host.viewer;
    this.result = r;
    // 달라진 것이 없으면 문서의 보기를 그대로 둔다
    if (!v || !r.rows.length) return;
    const mode = host.renderMode;
    const lines = mode === 'shadedEdges';
    this.kept = {
      dim: d.dim, opacity: d.opacity, explode: d.explode, isoLabel: d.isoLabel, isoAs: d.isoAs,
      selKey: d.selKey, pick: d.pick, body: d.body, items: d.items, face: d.face, faceSel: d.faceSel, edge: d.edge,
      user: [...d.vis.userHidden], layer: [...d.vis.layerHidden], isolated: d.vis.isolated, hi: host.hi, mode: lines ? null : mode,
    } as Kept;
    r.rows.forEach((x, k) => kindOf(x.kind).color && x.ids.forEach((id) => this.rowOf.set(id, k)));
    // 숨긴 부품의 차이도 보이게 모두 켠다. 흐리게 · 불투명도 · 분해도 켜기 전 것은 거둔다
    d.vis.userHidden.clear();
    d.vis.layerHidden.clear();
    d.vis.isolated = null;
    Object.assign(d, { dim: null, opacity: new Map(), isoLabel: undefined, isoAs: undefined });
    resetSelection(d);
    host.paint({});
    if (!lines) host.setRenderMode('shadedEdges');
    for (const l of LAYERS) {
      const m = r.layers && overlay(l, r.layers[l], r.origin);
      if (!m) continue;
      v.setMesh(m);
      const color = kindOf(l).color!;
      v.setItemLooks([[idOf(l), { edgeColor: color, ...(l === 'removed' ? {} : { pickable: false }) }]]);
    }
    host.applyVisibility();
    host.syncIsolate();
    host.setExplode(0);
    host.selectionChanged();
  }

  /** 부품 겉모습(app.ts applyLooks): 달라진 것은 갈래 색, 나머지는 흐리게. 지금 차이는 색이 없는 갈래여도 흐리지 않는다 */
  looks(inp: LookInput): LookInput {
    const r = this.result;
    if (!this.kept || !r) return inp;
    const [dim, opacity, colors] = [new Set<string>(), new Map(inp.opacity), new Map<string, Rgba>()];
    r.rows.forEach((x, k) => {
      const { color, alpha } = kindOf(x.kind);
      const on = this.colored(x);
      if (!on && k !== this.at) return;
      for (const id of x.ids) {
        dim.add(id);
        if (!on) continue;
        colors.set(id, color!);
        if (!opacity.has(id)) opacity.set(id, alpha!);
      }
    });
    // 색 든 것이 없으면(이름만 바뀐 파일 · 갈래를 모두 끔) 흐리게 하지 않는다
    return colors.size ? { ...inp, dim, opacity, partColors: true, colors } : inp;
  }

  /** 3D에서 누른 것이 달라진 부품이면 그 줄로(앱의 고르기 대신). 겹쳐 그린 앞 판의 형상은 측정 · 면 고르기 중에도 앱에 넘기지 않는다 */
  hit(p: { id: string; index: number } | null, clicks: number, plain: boolean): boolean {
    const r = this.result;
    if (!p || !r) return false;
    const l = LAYERS.find((x) => idOf(x) === p.id);
    let k = this.rowOf.get(p.id) ?? -1;
    if (l) for (let i = 0, { tris } = r.layers![l]; i < tris.length && tris[i]! <= p.index; i += 2) k = tris[i + 1]!;
    const skip = this.host.measuring || this.host.faceMode || !plain;
    if (k < 0 || skip || !this.colored(r.rows[k]!)) return !!l;
    if (this.panel.open) this.panel.setTab('cmp');
    this.go(k, clicks === 2);
    this.reveal();
    return true;
  }

  /** 줄 k로: 지금 문서의 부품을 고르고 앞 자리를 굵은 선으로, 카메라를 옮긴다 */
  private go(k: number, fly = true): void {
    const { d, host, mm } = this;
    const r = this.result!;
    const x = r.rows[k]!;
    const v = host.viewer;
    this.at = k;
    resetSelection(d);
    const one = x.ids.length ? lonePick(d.products, x.ids, 'part') : null;
    if (one) Object.assign(d, one);
    else if (x.ids.length) d.items = { ids: [...x.ids], label: named(x.name) };
    const segs: number[] = [];
    for (const l of LAYERS) {
      const m = r.layers?.[l];
      if (m) for (const { start, count } of rowRanges(m.segs, m.edges.length / 6, k)) for (let i = 6 * start; i < 6 * (start + count); i++) segs.push(m.edges[i]!);
    }
    this.lit = { ids: x.ids, ...(segs.length ? { old: { segs: Float32Array.from(segs), origin: r.origin, ...HERE } } : {}) };
    if (this.kept) host.applyLooks();
    host.paint(this.lit);
    host.selectionChanged();
    if (v && fly && x.box[1][0] >= x.box[0][0]) {
      // 작은 부품도 둘레가 보이게(전체의 1/8 밑으로 당기지 않는다)
      const all = v.fitBounds;
      const pad = Math.max(...all.max.map((m, i) => m - all.min[i]!)) / 16;
      const at = (side: 0 | 1): [number, number, number] =>
        [0, 1, 2].map((i) => {
          const c = (x.box[0][i]! + x.box[1][i]!) / 2 / mm;
          return side ? Math.max(x.box[1][i]! / mm, c + pad) : Math.min(x.box[0][i]! / mm, c - pad);
        }) as [number, number, number];
      const { width, height } = v.canvas.getBoundingClientRect();
      const cam = v.getCamera();
      this.before ??= cam;
      this.gone = fitCamera(cam, { min: at(0), max: at(1) }, width > 0 && height > 0 ? width / height : 1);
      void v.flyTo(this.gone);
    }
    this.mark();
  }

  // ───────────────────────── 견주기 탭 ─────────────────────────

  private redraw(focus = false): void {
    const { d, host } = this;
    if (host.doc !== d) return;
    const held = !!document.activeElement?.closest('.panel-body') || (focus && document.activeElement === document.body);
    this.panel.show(d);
    // 누른 단추가 탭과 함께 사라졌다 — 새 탭으로
    if (held) document.getElementById(`tab-${d.panelTab}`)?.focus({ preventScroll: true });
  }

  private rows(): number[] {
    return this.result!.rows.flatMap((x, i) => (this.off.has(x.kind) ? [] : [i]));
  }

  private summary(): string[] {
    const { rows, same } = this.result!;
    const lost = rows.filter((x) => x.kind === 'unknown').length;
    const n = rows.length - lost;
    return [
      n ? `차이 ${fmtCount(n)}건을 찾았습니다.` : lost ? '견줄 수 있는 부품에서는 달라진 것이 없습니다.' : '달라진 것이 없습니다.',
      ...(same ? [`그대로인 부품은 ${fmtCount(same)}개입니다.`] : []),
      ...(lost ? [`견주지 못한 것이 ${fmtCount(lost)}건 있습니다.`] : []),
    ];
  }

  render(body: HTMLElement): void {
    const { host, d, busy, failed, result: r } = this;
    this.body = body;
    const f = host.fmt;
    const button = (label: string, run: () => void): HTMLButtonElement => {
      const b = h('button', { type: 'button', class: 'btn small' }, label);
      b.addEventListener('click', run);
      return b;
    };
    const status = h('p', { class: 'cmp-status', role: failed ? this.fresh && 'alert' : 'status', 'data-stage': busy?.stage ?? null });
    if (failed) status.append(...errorNodes(failed));
    else if (r) this.summary().forEach((t, i) => status.append(i ? ' ' : '', h('span', {}, t)));
    else status.append(busy!.stage);
    const notes: string[] = [];
    if (r) {
      const [a, b] = r.units;
      const name = (u: string): string => (u === 'inch' ? 'in' : u === 'unknown' ? '모름' : u);
      if (r.shift) {
        const at = `${f.posNum((r.shift.dist / this.mm) * f.factor, f.places)}${f.unit ? ` ${f.unit}` : ''}`;
        notes.push(r.shift.angle > 0 ? `파일 전체가 ${at} 옮겨지고 ${f.posNum(r.shift.angle)}° 돌아가 있습니다. 그만큼 되돌려 놓고 견줬습니다.` : `파일 전체가 ${at} 옮겨져 있습니다. 그만큼 되돌려 놓고 견줬습니다.`);
      }
      if (a !== b) notes.push(`길이 단위가 다릅니다(앞 판 ${name(a)}, 지금 문서 ${name(b)}). 실제 크기로 바꿔 견줬습니다.`);
      if (a === 'unknown' || b === 'unknown') notes.push('단위를 모르는 파일은 1을 1 mm로 보고 견줬습니다.');
      if (r.partial) notes.push('한쪽 파일은 일부만 읽어, 읽지 못한 부품이 빠진 것이나 더해진 것으로 나올 수 있습니다.');
      if (!r.layers) notes.push('메모리가 모자라 앞 판의 형상을 3D에 겹쳐 그리지 못했습니다. 목록은 그대로 볼 수 있습니다.');
    }
    const line = (k: string, v: string): HTMLElement => h('div', { class: 'prop-row' }, h('dt', { class: 'k' }, k), fileSpan(v, 'v', v, 'dd'));
    body.append(
      section(
        '앞 판과 견주기',
        h('dl', {}, line('앞 판', this.file.name), line('지금 문서', d.name)),
        status,
        busy ? h('progress', { class: 'cmp-bar', max: 1, value: busy.fraction, 'aria-label': '앞 판과 견주기' }) : null,
        ...notes.map((t) => h('p', { class: 'hint', 'data-i18n-ui': '' }, t)),
        h(
          'div',
          { class: 'tree-tools' },
          busy ? null : button('다른 파일 고르기…', () => pickFile(body, host.touch, (x) => void host.compare(x))),
          r?.rows.length ? button('차이 목록 CSV로 저장', () => void host.saveHoles((label) => compareRows(r, f, this.mm, label), 'compare')) : null,
          button(busy ? '취소' : '견주기 끄기', () => this.stop()),
        ),
      ),
    );
    if (r?.rows.length) this.renderRows(body, r);
    if (!busy)
      body.append(
        section(
          '견주는 방법',
          h('p', { class: 'hint' }, '부품을 이름, 모양, 자리로 짝지어 견줍니다. 모양은 삼각형이 아니라 면의 식으로 견주어, 다시 내보내 번호나 차례만 바뀐 부품은 같은 것으로 봅니다.'),
          h('p', { class: 'hint' }, '0.003 mm보다 작은 차이는 같은 것으로 봅니다. 닫힌 입체가 아니거나 삼각형으로만 적은 형상은 견주지 못한 것으로 적습니다.'),
          h('p', { class: 'hint' }, '색, 재질, 레이어, PMI와 면마다의 차이는 견주지 않습니다.'),
        ),
      );
  }

  private renderRows(body: HTMLElement, r: CompareDone): void {
    const { d, host } = this;
    const key = (k: RowKind): HTMLElement => {
      const { color, dash } = kindOf(k);
      return h('span', { class: 'cmp-key', 'aria-hidden': 'true', ...(color ? { style: `border-top: 4px ${dash ? 'dashed' : 'solid'} ${css(color)}` } : {}) });
    };
    const box = h('div', { class: 'cmp-list' });
    const list = (): void => {
      const row = (k: number): HTMLElement => {
        const x = r.rows[k]!;
        const b = h(
          'button',
          { type: 'button', class: 'cmp-row', 'data-row': k },
          key(x.kind),
          h('span', { class: 'cmp-what' }, rowKinds(x).join(' · ')),
          x.name ? fileSpan(x.name, 'cmp-name') : h('span', { class: 'cmp-name' }, '(이름 없음)'),
          h('small', {}, ...rowDetails(x, host.fmt, this.mm).slice(0, 2).flatMap((t, i) => [i ? ' · ' : null, detail('span', t)])),
        );
        b.addEventListener('click', (e) => {
          this.go(k, !(e.detail > 1));
          // 위의 세부가 길어져 밀려나도 누른 줄이 보이게
          this.bring(b);
        });
        return h('li', {}, b);
      };
      box.replaceChildren(...growList(d, this.shown, ROWS, this.rows(), h('ul', { role: 'list' }), row, (n) => `처음 ${fmtCount(n)}개만 보입니다.`));
      this.mark();
    };
    const legend = KINDS.flatMap(({ kind, label }) => {
      const n = r.rows.filter((x) => x.kind === kind).length;
      if (!n) return [];
      const cb = h('input', { type: 'checkbox' });
      cb.checked = !this.off.has(kind);
      cb.addEventListener('change', () => {
        if (cb.checked) this.off.delete(kind);
        else this.off.add(kind);
        const l = LAYERS.find((x) => x === kind);
        if (l && this.kept) host.viewer?.setItemVisible(idOf(l), cb.checked);
        if (this.at >= 0 && this.off.has(r.rows[this.at]!.kind)) this.drop();
        if (this.kept) host.applyLooks();
        list();
      });
      return [h('label', { class: 'cmp-opt' }, cb, key(kind), h('span', {}, label), h('span', { class: 'cmp-n' }, fmtCount(n)))];
    });
    const step = (label: string, by: 1 | -1): HTMLButtonElement => {
      const b = h('button', { type: 'button', class: `icon-btn ${by < 0 ? 'cmp-prev' : 'cmp-next'}`, title: label, 'aria-label': label });
      b.append(icon('chevronDown', 16));
      b.addEventListener('click', () => {
        const all = this.rows();
        if (!all.length) return;
        const i = this.here() ? all.indexOf(this.at) : -1;
        this.go(all[i < 0 ? (by > 0 ? 0 : all.length - 1) : (i + by + all.length) % all.length]!);
        this.reveal();
      });
      return b;
    };
    body.append(
      section('보일 것', ...legend),
      h('div', { class: 'cmp-nav', role: 'group', 'aria-label': '차이 오가기' }, step('이전 차이', -1), step('다음 차이', 1), h('span', { class: 'cmp-at', role: 'status' }), h('div', { class: 'cmp-here' })),
      section('차이', box),
    );
    list();
  }

  /** 앱이 고른 것을 바꾸지 않았는지(3D의 강조가 이 줄의 것 그대로인지) */
  private here(): boolean {
    return this.at >= 0 && this.host.hi === this.lit;
  }

  /** 지금 차이를 놓는다 */
  private drop(): void {
    const own = this.here();
    this.at = -1;
    if (!own) return;
    resetSelection(this.d);
    this.host.paint({});
    this.host.selectionChanged();
  }

  /** 지금 차이가 보이게 굴린다: 오가는 줄이 붙어 있으면(넓은 창) 목록의 그 줄, 아니면(휴대폰 시트) 세부가 있는 오가는 줄 */
  private reveal(): void {
    const nav = this.body?.querySelector<HTMLElement>('.cmp-nav');
    if (nav && !stuck(nav)) this.bring(nav, true);
    else this.bring(this.body?.querySelector('.cmp-row[aria-current]'));
  }

  /** 패널 본문만 굴려 el을 보이게 한다(top이면 맨 위로). 붙어 있는 오가는 줄에 가리지 않게 */
  private bring(el: Element | null | undefined, top = false): void {
    const body = this.body;
    if (!el || !body) return;
    const nav = body.querySelector<HTMLElement>('.cmp-nav');
    const [r, b] = [el.getBoundingClientRect(), body.getBoundingClientRect()];
    const over = r.top - b.top - (!top && nav && stuck(nav) ? nav.offsetHeight : 0);
    const under = r.bottom - b.bottom;
    if (top || over < 0) body.scrollTop += over;
    else if (under > 0) body.scrollTop += Math.min(over, under);
  }

  /** 지금 차이의 표시만 다시 그린다(목록과 초점은 그대로). 고른 것이 바뀔 때마다 패널이 부른다 */
  mark(): void {
    const r = this.result;
    const nav = this.body?.querySelector<HTMLElement>('.cmp-nav');
    if (!r || !nav) return;
    const all = this.rows();
    const i = this.here() ? all.indexOf(this.at) : -1;
    // 알림 칸이라 글이 바뀔 때만 다시 쓴다(화면의 글은 브라우저가 옮겼을 수 있어 넣은 글과 견준다)
    const [count, now] = [nav.querySelector<HTMLElement>('.cmp-at')!, `${i < 0 ? '–' : fmtCount(i + 1)} / ${fmtCount(all.length)}`];
    if (count.dataset.at !== now) count.textContent = count.dataset.at = now;
    for (const b of this.body!.querySelectorAll<HTMLElement>('.cmp-row')) {
      if (i >= 0 && Number(b.dataset.row) === this.at) b.setAttribute('aria-current', 'true');
      else b.removeAttribute('aria-current');
    }
    const here = nav.querySelector('.cmp-here')!;
    const x = i < 0 ? null : r.rows[this.at]!;
    here.replaceChildren(
      ...(x
        ? [
            h('p', {}, h('b', {}, rowKinds(x).join(' · ')), ' ', x.name ? fileSpan(x.name) : h('span', {}, '(이름 없음)')),
            h('ul', {}, ...rowDetails(x, this.host.fmt, this.mm).map((t) => detail('li', t))),
          ]
        : [h('p', { class: 'hint' }, r.rows.some((y) => kindOf(y.kind).color) ? '차이를 누르면 그 자리로 갑니다. 3D 보기에서 색이 든 것을 눌러도 됩니다.' : '차이를 누르면 그 자리로 갑니다.')]),
    );
    // 붙은 줄이 목록을 가리는 만큼 목록의 줄이 내려와 멈춘다. 세부가 길어 목록을 거의 다 덮으면 붙이지 않는다
    this.body!.style.setProperty('--cmp-nav', `${nav.offsetHeight}px`);
    nav.classList.toggle('is-tall', nav.offsetHeight * 2 > this.body!.clientHeight);
  }
}

/** 읽지 못한 까닭(조각마다 따로 옮긴다) */
class Failed extends Error {
  constructor(readonly parts: string[]) {
    super(parts.join(' '));
  }
}

/** 오가는 줄이 목록 위에 붙는 화면인지 */
const stuck = (nav: HTMLElement): boolean => getComputedStyle(nav).position === 'sticky';

/** 세부 글: 파일 이름 자리에 앱 글 「(이름 없음)」이 들 수 있다 */
const detail = (tag: 'span' | 'li', t: string): HTMLElement => h(tag, { 'data-i18n-ui': '' }, t);

const section = (title: string, ...children: (HTMLElement | null)[]): HTMLElement =>
  h('section', { class: 'prop-group' }, h('h2', {}, title), ...children.filter((c): c is HTMLElement => !!c));

function refill<T>(set: Set<T>, list: readonly T[]): void {
  set.clear();
  for (const x of list) set.add(x);
}

const near = (a: CameraState, b: CameraState): boolean =>
  Math.abs(a.yaw - b.yaw) + Math.abs(a.pitch - b.pitch) < 1e-6 && Math.hypot(...a.target.map((v, i) => v - b.target[i]!)) + Math.abs(a.distance - b.distance) < 1e-6 * a.distance;

/** 덧그림 갈래 하나 → 뷰어 그물. 면이 없는 갈래는 넓이 0인 삼각형 하나로 범위만 알린다 */
function overlay(l: LayerKey, m: Layer, origin: readonly [number, number, number]): Mesh3d | null {
  if (!m.indices.length && !m.edges.length) return null;
  const c = kindOf(l).color!;
  const mesh: Mesh3d = { id: idOf(l), positions: m.positions, indices: m.indices, color: [c[0], c[1], c[2], l === 'removed' ? GHOST : 1], origin: [...origin], triangleEdges: false };
  if (!m.indices.length) {
    const box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    m.edges.forEach((v, i) => {
      box[i % 3] = Math.min(box[i % 3]!, v);
      box[(i % 3) + 3] = Math.max(box[(i % 3) + 3]!, v);
    });
    mesh.positions = Float32Array.from(box);
    mesh.indices = Uint32Array.of(0, 1, 1);
  }
  if (m.edges.length) mesh.edges = m.edges;
  return mesh;
}
