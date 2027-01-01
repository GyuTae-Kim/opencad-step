/**
 * 전에 만든 부품 찾기(617차 — 도구 단추를 처음 누를 때 받는 조각): 제품 탭의 묶음 하나. 고른 부품(이나 조립의 부품 모두)과 고른 STEP 파일들을 견줘 같은 것 · 거울 짝 · 조금 다른 것을 가까운 차례로 적고, 줄을 누르면 지금 부품 위에 겹쳐 놓고 다른 면을 칠한다.
 * 파일은 made.worker.ts가 이 브라우저 안에서 하나씩 읽는다(madejob.ts). 넣는 값과 말은 madeask.ts, 저장은 그때 받는 조각(madepaper.ts), 요약 남기기는 사람이 켰을 때만(madekeep.ts)
 */
import type { Viewer3d } from 'opencad-viewer3d';
import type { Annotation3d } from 'opencad-viewer3d/annotate';
import type { Mesh3d, Rgba } from 'opencad-viewer3d/types';
import { type FaceBit, faceBits } from './compareview';
import { specNodes } from './comparespec';
import { selectRow } from './dialog';
import { fieldNum } from './display';
import { selectionItemIds, spread, type StepDoc } from './doc';
import { h } from './dom';
import { isOpenableName, OPEN_ACCEPT } from './files';
import { type FindHost, hintLine, type Host, limitField } from './findgroup';
import { fmtCount } from './format';
import { fileSpan } from './ftext';
import type { Hi } from './hipaint';
import { pickFile } from './infoview';
import { mmOf } from './liftask';
import { FIRST, gapOk, keepMade, keptMade, kindText, MADE_LIMITS, type MadeMarks, type MadeUse, noteTexts, SHARES, shareText, targetText, unknownText } from './madeask';
import { type MadeFind, type MadeOverlay, type MadeResponse, type MadeRow, type MadeShow, type MadeTarget, rankOf } from './madejob';
import { clearSums, countSums, readSums, saveSum, sumKey } from './madekeep';
import { growList, pairKeys, placeName } from './panelview';
import { nameOrder } from './recent';
import type { ReviseHost } from './revisefield';
import { errorText, failReason, friendlyError } from './protocol';
import { cameraBack, cameraLooking } from './viewhelp';

export type MadeHost = Host & Partial<FindHost> & Partial<Pick<ReviseHost, 'source'>> & { applyLooks?(): void; paint?(h: Hi): void };
const span = (s: string): HTMLElement => h('span', {}, s);
const num = (s: string): HTMLElement => h('span', { class: 'num' }, s);
/** 지금 부품에서 다른 면 · 전에 만든 것에서 다른 면과 그 모서리(견본은 styles.css .mold-key.now · .was가 같은 값으로) */
export const NOW: Rgba = [0.56, 0.22, 0.82, 1];
export const WAS: Rgba = [0.92, 0.4, 0.02, 1];
const LAYERS = ['made-now', 'made-was', 'made-edges'] as const;
/** 겹쳐 보는 동안 지금 부품의 불투명도 */
const FAINT = 0.35;
/** 고른 파일 하나와 그것을 본 결과 */
export interface Picked {
  name: string;
  file: File;
  state?: { parts: number; skipped?: true; self?: true; fail?: string; lost?: number };
}
/** 저장하는 조각에 넘기는 것 */
export interface MadeSource {
  d: StepDoc;
  targets: MadeTarget[];
  files: Picked[];
  rows: MadeRow[];
  use: MadeUse;
  /** 다 보기 전에 멈췄다 */
  part: boolean;
  /** 지금 겹쳐 보고 있는 줄 */
  shown: MadeRow | null;
}
const GONE = '파일을 읽던 워커가 멈췄습니다(메모리가 모자랄 수 있습니다)';
let seq = 0;

export class MadeView implements MadeMarks {
  readonly el = h('section', { class: 'prop-group lift made' });
  private readonly mm: number;
  private readonly use: MadeUse = keptMade();
  /** 찾을 부품의 그물들. null이면 조립의 부품 모두 */
  private picks: string[] | null = null;
  private files: Picked[] = [];
  /** 고른 폴더에서 STEP이 아니라 뺀 파일의 수 */
  private left = 0;
  private targets: MadeTarget[] = [];
  private rows: MadeRow[] = [];
  /** 찾는 중 · 다 봄 · 멈춤 */
  private phase: 'none' | 'busy' | 'done' | 'cut' = 'none';
  private step = { fraction: 0, stage: '', file: -1 };
  private worker: Worker | null = null;
  private turn = 0;
  private asked = 0;
  private sums = 0;
  private over: { row: MadeRow; at: MadeOverlay | null; why?: string } | null = null;
  private drawn: Viewer3d | null = null;
  /** 겹쳐 보려고 그 부품만 보이게 했다(치우면 되돌린다) */
  private alone = false;
  private faded: { ids: string[]; was: (number | undefined)[] } | null = null;
  private readonly grown = new WeakMap<object, number>();
  private readonly wrong = h('p', { class: 'dlg-error', role: 'alert', hidden: true });
  private readonly asks = h('div', {});
  private readonly told = h('div', {});

  constructor(private readonly d: StepDoc, private host: MadeHost, private readonly gone: () => void) {
    this.mm = mmOf(d);
    this.el.addEventListener('keydown', pairKeys);
  }
  /** 제품 탭을 다시 그렸다 */
  follow(host: MadeHost): void {
    this.host = host;
  }
  /** 단추를 누를 때마다. 처음에는 지금 고른 부품으로 */
  start(): void {
    if (this.el.childElementCount) return this.ask();
    const sel = this.selected();
    this.picks = sel.length ? sel : null;
    this.draw();
    void countSums().then((n) => {
      this.sums = n;
      this.ask();
    });
  }
  drop(): void {
    this.end();
    this.erase();
  }
  private end(): void {
    this.worker?.terminate();
    this.worker = null;
  }
  private selected(): string[] {
    const solid = new Set(this.d.scene.meshes.map((m) => m.id));
    return selectionItemIds(this.d).filter((id) => solid.has(id));
  }

  // ───────────────────────── 넣는 것 ─────────────────────────

  private button(label: string, run: () => void, title?: string, own?: string): HTMLButtonElement {
    const b = h('button', { type: 'button', class: 'btn small', ...(title ? { title } : {}), ...(own ? { 'data-made': own } : {}) }, label) as HTMLButtonElement;
    b.addEventListener('click', run);
    return b;
  }
  private choose(many: 'files' | 'folder'): void {
    pickFile(this.el, this.host.touch, (_, all) => this.take(all), OPEN_ACCEPT, many);
  }
  /** 고른 파일들(시험이 바로 부른다) */
  take(all: readonly File[]): void {
    const list = all.filter((f) => isOpenableName(f.name));
    this.left = all.length - list.length;
    this.files = list.map((file) => ({ name: file.webkitRelativePath || file.name, file })).sort((a, b) => nameOrder(a.name, b.name));
    this.clear();
    this.draw();
  }
  private clear(): void {
    this.end();
    this.erase();
    Object.assign(this, { targets: [], rows: [], phase: 'none' });
    for (const f of this.files) delete f.state;
  }
  private draw(): void {
    const { use: u } = this;
    const f = this.host.fmt;
    const k = f.factor / this.mm;
    this.el.replaceChildren(
      h('h2', {}, '전에 만든 부품 찾기'),
      hintLine('고른 STEP 파일들에서 이 부품과 같은 것 · 거울 짝 · 조금 다른 것을 찾습니다. 파일은 이 브라우저 안에서만 읽고 어디로도 보내지 않습니다.'),
      this.asks,
      h('div', { class: 'fit-limits' }, limitField('같다고 볼 거리', f.unit ? ` (${f.unit})` : '', fieldNum(Number((u.gap * k).toPrecision(8)), 6), this.wrong, (x) => {
        if (x === null || !gapOk(x / k)) return '같다고 볼 거리는 0.003 mm부터 5 mm까지입니다. 그보다 가는 차이는 파일에 적힌 좌표의 반올림과 가를 수 없습니다.';
        u.gap = x / k;
        this.changed();
        return null;
      })),
      selectRow('어디까지 볼지', SHARES.map(([p, label]): [string, string] => [String(p), label]), String(u.share), (v) => {
        u.share = Number(v);
        this.changed();
      }),
      hintLine(`앱이 정한 처음 값: 거리 ${f.len(FIRST.gap / this.mm)} · 같은 정도 ${FIRST.share}%. 같은 정도는 겉넓이로 세고, 달라진 면은 바뀐 만큼만 뺍니다(부품 크기의 5%보다 더 바뀌었으면 모두).`),
      this.wrong,
      this.told,
      ...MADE_LIMITS.map((s) => hintLine(s)),
      h('div', { class: 'tree-tools' }, this.button('닫기', () => this.gone(), '전에 만든 부품 찾기를 닫습니다')),
    );
    this.ask();
    this.tell();
  }
  /** 값을 바꾸면 앞의 답은 그 값의 것이 아니다 */
  private changed(): void {
    keepMade(this.use);
    if (this.phase !== 'none') this.clear();
    this.ask();
    this.tell();
  }
  private ask(): void {
    const { d, picks, files, use: u } = this;
    const held = (document.activeElement as HTMLElement | null)?.dataset?.made;
    const keep = h('input', { type: 'checkbox' }) as HTMLInputElement;
    keep.checked = u.keep;
    keep.dataset.made = 'keep';
    keep.addEventListener('change', () => {
      u.keep = keep.checked;
      keepMade(u);
    });
    const mine = (own: string[] | null): void => {
      this.wrong.hidden = !own || own.length > 0;
      if (!this.wrong.hidden) {
        this.wrong.textContent = '3D나 나무에서 부품을 고른 뒤 누르십시오.';
        return;
      }
      this.picks = own;
      this.changed();
    };
    const names = picks ? [...new Set(picks.map((id) => placeName(d, id)))] : [];
    const seek = this.button('찾기', () => void this.find(), undefined, 'find');
    seek.disabled = !files.length || this.phase === 'busy';
    this.asks.replaceChildren(
      h('div', { class: 'vol-line' }, h('b', {}, span('찾을 부품:')), ' ', picks ? fileSpan(names.slice(0, 3).join(', ') + (names.length > 3 ? ' …' : '')) : span('조립의 모든 부품')),
      h('div', { class: 'tree-tools' }, this.button('고른 부품으로', () => mine(this.selected()), '3D나 나무에서 고른 부품이나 바디를 찾습니다', 'sel'), ...(picks ? [this.button('조립의 모든 부품으로', () => mine(null), '이 문서의 모든 부품을 하나씩 찾습니다', 'all')] : [])),
      h('div', { class: 'vol-line' }, h('b', {}, span('찾을 데:')), ' ', span(files.length ? `STEP 파일 ${fmtCount(files.length)}개` : '고르지 않음'), ...(this.left ? [' · ', span(`STEP이 아닌 파일 ${fmtCount(this.left)}개는 뺐습니다`)] : [])),
      h('div', { class: 'tree-tools' }, this.button('파일들 고르기…', () => this.choose('files'), 'STEP 파일을 여럿 고릅니다', 'files'), ...('webkitdirectory' in HTMLInputElement.prototype && !this.host.touch ? [this.button('폴더 고르기…', () => this.choose('folder'), '폴더와 그 안의 폴더에 든 STEP 파일을 모두 봅니다', 'folder')] : [])),
      h('label', { class: 'check' }, keep, span('읽은 요약을 이 브라우저에 남기기(다음에 빨리 찾음)')),
      hintLine('켜면 부품마다의 부피와 면의 넓이 같은 수만 남깁니다. 형상과 파일 · 부품의 이름은 남기지 않습니다.'),
      ...(this.sums ? [h('div', { class: 'tree-tools' }, this.button(`남긴 요약 ${fmtCount(this.sums)}개 지우기`, () => void clearSums().then(() => {
        this.sums = 0;
        this.ask();
        this.asks.querySelector<HTMLElement>('[data-made=keep]')?.focus({ preventScroll: true });
      }), undefined, 'wipe'))] : []),
      h('div', { class: 'tree-tools' }, seek),
    );
    if (held) this.asks.querySelector<HTMLElement>(`[data-made=${held}]`)?.focus({ preventScroll: true });
  }

  // ───────────────────────── 찾기 ─────────────────────────

  private open(): Worker {
    if (this.worker) return this.worker;
    const w = (this.worker = new Worker(new URL('../worker/made.worker.ts', import.meta.url), { type: 'module', name: 'opencad-step-made' }));
    const lose = (why: string): void => {
      if (this.worker !== w) return;
      this.end();
      this.broken(why);
    };
    w.onmessage = ({ data: m }: MessageEvent<MadeResponse>) => {
      if (this.worker === w) this.hear(m);
    };
    w.onerror = (ev) => {
      ev.preventDefault();
      lose('message' in ev ? (ev.message ? failReason(ev.message) : GONE) : '전에 만든 부품을 찾는 기능을 받지 못했습니다. 새로 고친 뒤 다시 누르십시오.');
    };
    w.onmessageerror = () => lose(GONE);
    return w;
  }
  private async now(): Promise<MadeFind['now']> {
    const { d, host } = this;
    const data = d.original ?? new Blob([await host.source!.read(new AbortController().signal, () => {}, () => {})]);
    return { name: d.name, data, hidden: !!d.hiddenShown, ...(d.most ? { placements: d.most } : {}) };
  }
  private async find(): Promise<void> {
    if (!this.files.length || this.phase === 'busy') return;
    this.clear();
    const turn = (this.turn = ++seq);
    this.phase = 'busy';
    this.step = { fraction: 0, stage: '지금 문서를 읽는 중', file: -1 };
    this.ask();
    this.tell('halt');
    try {
      const known = this.use.keep ? await readSums(this.files.map((f) => sumKey(f.file))) : [];
      const now = await this.now();
      if (this.turn !== turn || this.phase !== 'busy') return;
      this.open().postMessage({ id: turn, type: 'find', now, picks: this.picks, gap: this.use.gap, share: this.use.share / 100, files: this.files.map((f, i) => ({ name: f.name, data: f.file, ...(known[i] ? { known: known[i] } : {}) })) } satisfies MadeFind);
    } catch (e) {
      if (this.turn === turn) this.broken(failReason(errorText(e)));
    }
  }
  private broken(why: string): void {
    if (this.phase === 'busy') this.phase = 'cut';
    if (this.over && !this.over.at) this.over.why = why;
    this.wrong.hidden = false;
    this.wrong.textContent = why;
    this.ask();
    this.tell();
  }
  private hear(m: MadeResponse): void {
    if (m.type === 'error' && (!m.id || m.id === this.turn || m.id === this.asked)) {
      if (!m.id) this.end();
      return this.broken(m.message ? friendlyError(m.message) : GONE);
    }
    if (m.type === 'shown') return void (m.id === this.asked && this.put(m.overlay));
    if (m.id !== this.turn) return;
    if (m.type === 'progress') {
      this.step = { fraction: m.fraction, stage: m.stage, file: m.file ?? -1 };
      return this.beat();
    }
    if (m.type === 'targets') this.targets = m.targets;
    if (m.type === 'file') {
      const f = this.files[m.file]!;
      f.state = { parts: m.parts, ...(m.skipped ? { skipped: true } : {}), ...(m.self ? { self: true } : {}), ...(m.fail === undefined ? {} : { fail: m.fail }), ...(m.lost ? { lost: m.lost } : {}) };
      this.rows.push(...m.rows);
      if (m.sum && this.use.keep) void saveSum(sumKey(f.file), m.sum).then(countSums).then((n) => (this.sums = n));
    }
    if (m.type === 'found') {
      this.phase = 'done';
      this.ask();
      return this.tell();
    }
    // 볼 것이 없던 파일에서는 목록을 다시 그리지 않는다
    if (m.type === 'file' && m.rows.length) this.tell();
  }
  /** 막대와 지금 파일의 이름만 고친다 */
  private beat(): void {
    const bar = this.told.querySelector('progress');
    if (!bar) return;
    bar.value = this.step.fraction;
    const at = this.told.querySelector('.made-at');
    const { file } = this.step;
    if (at) at.replaceChildren(...(file < 0 ? [] : [num(`${fmtCount(file + 1)} / ${fmtCount(this.files.length)}`), ' ', fileSpan(this.files[file]!.name)]));
  }

  // ───────────────────────── 답 ─────────────────────────

  private tell(focus?: string): void {
    const { phase, rows, files, targets } = this;
    const held = focus ?? (this.told.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.made : undefined);
    if (phase === 'none') {
      this.told.replaceChildren(...(files.length ? [] : [h('p', { class: 'hint', role: 'status' }, '찾을 데의 파일들을 고른 뒤 「찾기」를 누르십시오.')]));
      return;
    }
    const seen = files.filter((f) => f.state);
    const count = (k: MadeRow['kind']): number => rows.filter((r) => r.kind === k).length;
    const sum = ([['same', '같은 것'], ['mirror', '거울 짝'], ['scaled', '크기만 다른 것'], ['doubt', '가리지 못한 것'], ['near', '조금 다른 것']] as const).flatMap(([k, label]) => (count(k) ? [h('span', {}, `${label} ${fmtCount(count(k))}개`)] : []));
    const lost = seen.reduce((n, f) => n + (f.state!.lost ?? 0), 0);
    const bad = seen.filter((f) => f.state!.fail !== undefined);
    const skipped = seen.filter((f) => f.state!.skipped).length;
    const none = targets.filter((t) => t.why);
    const list = this.sorted();
    const lone = targets.length < 2;
    const empty = phase === 'busy' ? [] : targets.map((t, i) => ({ t, i })).filter(({ t, i }) => !t.why && !rows.some((r) => r.target === i));
    this.told.replaceChildren(
      ...(phase === 'busy' ? [h('p', { class: 'hint' }, h('span', { role: 'status' }, this.step.stage), ' ', h('span', { class: 'made-at' })), h('progress', { class: 'cmp-bar', max: 1, value: this.step.fraction, 'aria-label': '전에 만든 부품 찾기' }), h('div', { class: 'tree-tools' }, this.button('멈추기', () => this.halt(), undefined, 'halt'))] : []),
      ...(phase === 'busy' && !rows.length ? [] : [h('p', { class: 'move-say', role: phase === 'busy' ? null : 'status' }, h('b', {}, `파일 ${fmtCount(seen.length)}개를 봤습니다.`), ' ', ...(sum.length ? sum.flatMap((x, i) => (i ? [' · ', x] : [x])) : [span('찾은 것이 없습니다.')]))]),
      ...(phase === 'cut' ? [h('p', { class: 'dlg-error' }, `파일 ${fmtCount(files.length - seen.length)}개는 보지 않고 멈췄습니다.`)] : []),
      ...(none.length ? [h('p', { class: 'dlg-error' }, span('닫힌 입체가 아니어서 찾을 수 없는 부품:'), ' ', fileSpan(none.map(targetText).join(', ')))] : []),
      ...(skipped ? [hintLine(`남긴 요약에 볼 것이 없어 읽지 않은 파일 ${fmtCount(skipped)}개`)] : []),
      ...(seen.some((f) => f.state!.self) ? [hintLine('지금 연 파일과 똑같은 파일은 뺐습니다.')] : []),
      ...(lost ? [hintLine(`그 파일들에서 닫힌 입체가 아니어서 견주지 못한 부품 ${fmtCount(lost)}개`)] : []),
      ...(bad.length ? [h('details', {}, h('summary', { 'data-made': 'bad' }, span(`읽지 못한 파일 ${fmtCount(bad.length)}개`)), ...bad.map((f) => h('div', { class: 'vol-line' }, fileSpan(f.name), ' — ', span(friendlyError(f.state!.fail!)))))] : []),
      ...(empty.length && !lone ? [h('p', { class: 'vol-line' }, h('b', {}, span('전에 만든 것을 찾지 못한 부품:')), ' ', fileSpan(empty.map(({ t }) => targetText(t)).join(', ')))] : []),
      ...(list.length ? [
        hintLine('줄을 누르면 지금 부품 위에 겹쳐 봅니다. 다른 것은 「전에 만든 것 → 지금 부품」의 차례로 적습니다.'),
        h('p', { class: 'mold-key now' }, span('지금 부품에서 다른 면')), h('p', { class: 'mold-key was' }, span('전에 만든 것의 모서리와 다른 면')),
        ...growList(rows, this.grown, 40, list, h('div', { role: 'list', 'aria-label': '전에 만든 부품' }), (r) => this.line(r, lone), (n) => `그 밖 ${fmtCount(list.length - n)}줄은 목록에 넣지 않았습니다.`),
        ...(phase === 'busy' ? [] : [h('div', { class: 'tree-tools' }, this.button('PDF로 저장', () => this.save('pdf'), undefined, 'pdf'), this.button('CSV로 저장', () => this.save('csv'), undefined, 'csv'), this.button('엑셀로 저장', () => this.save('xlsx'), undefined, 'xlsx'))]),
      ] : []),
    );
    this.beat();
    if (held) this.told.querySelector<HTMLElement>(`[data-made="${held}"]`)?.focus({ preventScroll: true });
  }
  /** 찾을 부품의 차례, 그 안에서 가까운 차례 */
  private sorted(): MadeRow[] {
    return [...this.rows].sort((a, b) => a.target - b.target || rankOf(a) - rankOf(b) || a.file - b.file || a.part - b.part);
  }
  private line(r: MadeRow, lone: boolean): HTMLElement {
    const f = this.host.fmt;
    const { over, mm } = this;
    const own = `${r.target}-${r.file}-${r.part}`;
    const on = over?.row === r;
    const b = h('button', { type: 'button', class: 'link-btn', 'aria-pressed': String(on), 'data-made': own, title: on ? '겹쳐 본 것을 치웁니다' : '지금 부품 위에 겹쳐 봅니다' }, fileSpan(this.files[r.file]!.name));
    b.classList.toggle('sel', on);
    b.addEventListener('click', () => void this.show(r));
    const row = (...kids: (Node | string)[]): HTMLElement => h('div', { class: 'vol-line' }, ...kids);
    const word = ([ko, value]: FaceBit): (Node | string)[] => [span(ko), ...(value ? [' ', num(value)] : [])];
    const words = r.lines.map((l) => row(...faceBits(l, f, mm).flatMap((x, i) => [...(i ? [' · '] : []), ...word(x)])));
    return h('div', { role: 'listitem' },
      h('div', { class: 'prop-row has-vol' }, b, h('span', { class: 'chip dim-chip', title: '같은 정도' }, shareText(r, f))),
      row(h('b', {}, span(kindText(r))), ' · ', fileSpan(targetText(r)), ...(r.body ? [' · ', span('바디 하나')] : []), ...(lone ? [] : [' ← ', fileSpan(targetText(this.targets[r.target]!))])),
      ...words.slice(0, 8),
      ...(words.length > 8 ? [h('details', {}, h('summary', { 'data-made': `${own}-more` }, span(`그 밖에 다른 것 ${fmtCount(words.length - 8)}개`)), ...words.slice(8))] : []),
      ...r.spec.map((l) => row(...specNodes(l, f, true))),
      ...[...noteTexts(r, f, mm), ...unknownText(r.unknown)].map((s) => row(span(s))),
      ...(on && !over!.at ? [h('p', { class: over!.why ? 'dlg-error' : 'hint', role: 'status' }, over!.why ?? '겹쳐 놓을 파일을 읽는 중…')] : []));
  }
  private halt(): void {
    this.end();
    this.phase = 'cut';
    this.ask();
    this.tell();
    this.asks.querySelector<HTMLElement>('[data-made=find]')?.focus({ preventScroll: true });
  }
  private save(what: 'pdf' | 'csv' | 'xlsx'): void {
    const { d, host } = this;
    const source: MadeSource = { d, targets: this.targets, files: this.files, rows: this.sorted(), use: { ...this.use }, part: this.phase === 'cut', shown: this.over?.at ? this.over.row : null };
    void import('./madepaper').catch(host.fail?.('전에 만든 부품의 저장 기능을 받지 못했습니다.', () => this.save(what))).then(async (m) => {
      if (!m || d.made !== this) return;
      try {
        const file = what === 'csv' ? m.madeCsv(source, host.fmt) : what === 'xlsx' ? await m.madeXlsx(source, host.fmt) : m.madePdf(source, host.fmt, host.viewer ?? null);
        if (d.made === this) await host.saveDxf?.(file);
      } catch (e) {
        if (d.made === this) host.toast?.([`찾은 것을 저장하지 못했습니다: ${failReason(errorText(e))}`], 'error', 8000);
      }
    });
  }

  before(ids: readonly string[], label: (ko: string) => string): string | null {
    if (this.phase === 'none' || !this.targets.length) return null;
    const at = this.targets.findIndex((t) => t.ids.some((id) => ids.includes(id)));
    const [best] = this.sorted().filter((r) => r.target === at);
    if (!best) return '';
    return `${this.files[best.file]!.name} · ${label(kindText(best))}${best.kind === 'near' ? ` ${shareText(best, this.host.fmt)}` : ''}`;
  }

  // ───────────────────────── 겹쳐 보기 ─────────────────────────

  get tagged(): boolean {
    return !!this.over;
  }
  private async show(r: MadeRow): Promise<void> {
    if (this.over?.row === r) {
      this.erase();
      this.tell();
      return this.host.drawMarks();
    }
    this.erase();
    this.over = { row: r, at: null, ...(r.why === 'pose' ? { why: '겹쳐 놓을 자리를 정하지 못해 보일 수 없습니다.' } : {}) };
    this.tell();
    this.host.drawMarks();
    if (r.why === 'pose') return;
    const id = (this.asked = ++seq);
    try {
      const now = await this.now();
      if (this.asked !== id) return;
      this.open().postMessage({ id, type: 'show', now, picks: this.picks, gap: this.use.gap, share: this.use.share / 100, file: { name: this.files[r.file]!.name, data: this.files[r.file]!.file }, part: r.part, target: r.target } satisfies MadeShow);
    } catch (e) {
      if (this.asked === id) this.broken(failReason(errorText(e)));
    }
  }
  private put(at: MadeOverlay | null): void {
    const { over, host, d } = this;
    if (!over) return;
    if (at) over.at = at;
    else over.why = '겹쳐 놓을 자리를 정하지 못해 보일 수 없습니다.';
    this.tell();
    if (!at) return;
    // 그 부품만 옅게 두고 겹친다
    host.selectItems(at.ids, targetText(this.targets[over.row.target]!));
    this.alone = !host.isolated;
    if (host.isolated) host.unisolate?.();
    host.isolateSelection?.('hide');
    host.paint?.({});
    this.faded = { ids: at.ids, was: at.ids.map((id) => d.opacity?.get(id)) };
    for (const id of at.ids) d.opacity?.set(id, FAINT);
    host.applyLooks?.();
    const v = host.viewer;
    if (v?.flyTo && !spread(d)) {
      const cam = v.getCamera();
      void v.flyTo(cameraLooking(cam, cameraBack(cam), at.box, v.canvas.clientWidth / Math.max(1, v.canvas.clientHeight)));
    }
    host.drawMarks();
  }
  /** 겹친 것을 치우고 옅게 둔 것을 되돌린다 */
  private erase(): void {
    this.wipe();
    if (this.faded) {
      const { ids, was } = this.faded;
      ids.forEach((id, i) => (was[i] === undefined ? this.d.opacity?.delete(id) : this.d.opacity?.set(id, was[i]!)));
      this.faded = null;
      this.host.applyLooks?.();
      if (this.alone && this.host.isolated) this.host.unisolate?.();
      // 겹쳐 보려고 거둔 강조(그사이 다른 것을 고르지 않았으면)
      if (this.d.items?.ids.join() === ids.join()) this.host.paint?.({ ids });
    }
    this.over = null;
    this.asked = 0;
  }
  private wipe(): void {
    if (this.drawn) for (const id of LAYERS) this.drawn.removeMesh?.(id);
    this.drawn = null;
  }
  marks(v: Viewer3d): Annotation3d[] {
    const at = this.over?.at;
    const live = !!at && !spread(this.d) && at.ids.some((id) => this.host.isVisible(id));
    if (!live) this.wipe();
    else if (this.drawn !== v) {
      this.wipe();
      this.drawn = v;
      const size = Math.hypot(...[0, 1, 2].map((k) => at.box.max[k]! - at.box.min[k]!));
      const make = (id: string, positions: Float32Array, color: Rgba, alpha: number, edges?: Float32Array): void => {
        if (!positions.length && !edges?.length) return;
        // 선만 있는 것도 상자가 있게 삼각형 하나(넓이 0)를 둔다
        const mesh: Mesh3d = { id, positions: positions.length ? lifted(positions, 4e-4 * size) : Float32Array.from([...at.box.min, ...at.box.max], (c, i) => c - at.origin[i % 3]!), color: [color[0], color[1], color[2], alpha], origin: [...at.origin], triangleEdges: false, fit: false, edges: edges ?? new Float32Array(0) };
        if (!positions.length) mesh.indices = Uint32Array.of(0, 1, 1);
        v.setMesh?.(mesh);
        v.setItemLooks?.([[id, { opacity: alpha, pickable: false, edgeColor: [...color] }]]);
      };
      make(LAYERS[0], at.now, NOW, 1);
      make(LAYERS[1], at.old, WAS, 0.55);
      make(LAYERS[2], new Float32Array(0), WAS, 1, at.edges);
    }
    return [];
  }
}
/** 부품의 면과 겹쳐 얼룩지지 않게 삼각형마다 바깥으로 조금 띄운다 */
function lifted(P: Float32Array, by: number): Float32Array {
  const out = new Float32Array(P.length);
  for (let i = 0; i + 8 < P.length; i += 9) {
    const [ax, ay, az, bx, by1, bz] = [P[i + 3]! - P[i]!, P[i + 4]! - P[i + 1]!, P[i + 5]! - P[i + 2]!, P[i + 6]! - P[i]!, P[i + 7]! - P[i + 1]!, P[i + 8]! - P[i + 2]!];
    const n = [ay * bz - az * by1, az * bx - ax * bz, ax * by1 - ay * bx];
    const l = Math.hypot(n[0]!, n[1]!, n[2]!) || 1;
    for (let k = 0; k < 9; k++) out[i + k] = P[i + k]! + (by * n[k % 3]!) / l;
  }
  return out;
}
