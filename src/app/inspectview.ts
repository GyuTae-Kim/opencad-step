/**
 * 검사표(598차 — 도구 단추를 처음 누를 때 받는 조각): 제품 탭의 묶음 하나. 고른 부품에서 잴 것(파일의 치수와 공차 · 구멍 · 전체 치수 · 지금 잰 것)을 후보로 보이고, 사람이 고른 것에 번호를 매겨 3D와 도면에 붙이고,
 * 시료마다 적은 값을 한계와 견준다(inspect.ts). 저장과 들이기는 그때 받는 조각(inspectpaper.ts)이 한다.
 *
 * - 부품은 도면과 같은 제 좌표로 읽는다. 전체 치수와 구멍은 투영도 워커가 도면과 같은 셈으로 돌려준다(partread.ts)
 * - 번호 · 넣은 공차 · 잰 값은 이 브라우저에 부품마다 남긴다(inspectstore.ts). 같은 이름의 부품이 든 파일을 다시 열면 자리와 갈래로 짝을 지어 같은 것에 같은 번호를 잇고, 달라진 것을 말한다. 반이 안 되게 맞으면 다른 부품으로 보고 잇지 않는다
 * - 앱이 정하지 않는 것: 공차가 없는 치수의 공차, 참고 치수의 합격
 */
import type { Viewer3d } from 'opencad-viewer3d';
import type { Annotation3d } from 'opencad-viewer3d/annotate';
import type { V3 } from '../math';
import { type KindRow, kindRows } from './bom';
import { DEFAULT_DISPLAY } from './display';
import type { SetHost } from './drawset';
import { type StepDoc, selectionItemIds } from './doc';
import { h, once } from './dom';
import { type FindHost, goTo, hintLine } from './findgroup';
import { fmtCount } from './format';
import { fileSpan } from './ftext';
import { pickFile } from './infoview';
import { addRows, carry, cellText, fitsPart, type General, type Item, type Judged, joinRow, judgeRow, limitsOf, needText, notesOf, readGeneral, readTol, type Row, type Sheet, shortName, show, signedText, signs, splitRow, tolText, type Verdict, VERDICTS } from './inspect';
import type { PartRead } from './inspectask';
import { findItems, measuredItems } from './inspectfind';
import type { Source } from './inspectpaper';
import { composing } from './keys';
import type { PanelHost } from './panel';
import { growList, pairKeys } from './panelview';
import type { PartAnswer, PartAsk, ReadAnswer, ReadAsk, SurfaceAsk } from './partdraw';
import { projectRequest } from './projectrun';
import { errorText, failReason } from './protocol';
import { dropSheet, generalText, keepGeneral, keepSheet, keptSheets } from './inspectstore';
import { Desk, mirrored, ownMeshes, ownPoint, titleOf } from './setjob';
import { warningNodes } from './warnparts';

export type InspectHost = PanelHost & Partial<FindHost> & Partial<Pick<SetHost, 'surfacesOf'>> & { readonly touch?: boolean };

type Mesh = StepDoc['scene']['meshes'][number];
type Ask = Omit<PartAsk, 'id'> | Omit<ReadAsk, 'id'>;
const GROUPS: [Item['group'], string][] = [['dim', '파일에 적힌 치수'], ['geo', '파일에 적힌 기하 공차'], ['size', '전체 치수'], ['hole', '구멍'], ['own', '지금 잰 것']];
/** 원 안의 수 글자(없으면 괄호에) */
const ringed = (no: string): string => {
  const n = no.includes('.') ? 0 : Number(no);
  return n >= 1 && n <= 20 ? String.fromCharCode(0x245f + n) : n > 20 && n <= 35 ? String.fromCharCode(0x323c + n) : n > 35 && n <= 50 ? String.fromCharCode(0x328d + n) : `(${no})`;
};
/** 이 창에서 기억하는 것 */
const memory: { how: 'third' | 'first' } = { how: 'third' };

export class InspectView {
  readonly el = h('section', { class: 'prop-group insp' });
  private row: KindRow | null = null;
  private place: KindRow['places'][number] | null = null;
  private meshes: Mesh[] = [];
  private read: PartRead | null = null;
  private found: Item[] = [];
  private stray = 0;
  private sheet: Sheet = blank('');
  private key = '';
  private general: General[] = [];
  private sample = 0;
  private tags = true;
  private news: string[] = [];
  private desk: Desk<Ask, PartAnswer | ReadAnswer> | null = null;
  private seq = 0;
  private at = new Map<string, number>();
  private shown = new WeakMap<Sheet, number>();
  private readonly more = new WeakMap<Item[], number>();
  /** 연 접이 칸들(다시 그려도 그대로) */
  private readonly open = new Set<string>();
  private lines = new Map<Row, () => void>();
  private tell: (() => void) | null = null;

  constructor(private readonly d: StepDoc, private readonly host: InspectHost, private readonly gone: () => void) {
    this.el.addEventListener('keydown', pairKeys);
    this.general = readGeneral(generalText()).list;
  }
  stop(): void {
    this.seq++;
    this.desk?.end(new Error());
    this.desk = null;
  }
  private close(): void {
    this.stop();
    this.gone();
  }

  /** 지금 고른 부품의 표를 연다(고른 것이 없으면 부품이 한 종류뿐인 문서만) */
  start(): void {
    void this.begin().catch((e: unknown) => this.say(failReason(errorText(e)), true));
  }
  private async begin(): Promise<void> {
    const { d, host } = this;
    this.stop();
    const mine = this.seq;
    if (!((await host.measured?.(d, '부피를 구하는 중입니다 — 끝나면 검사표를 엽니다.')) ?? true) || mine !== this.seq) return;
    const solid = new Map(d.scene.meshes.map((m) => [m.id, m]));
    const kinds = kindRows(d).map((row) => ({ ...row, places: row.places.filter((p) => p.ids.some((id) => (solid.get(id)?.positions.length ?? 0) >= 9)) })).filter((r) => r.places.length);
    const chosen = new Set(selectionItemIds(d));
    const mineRows = chosen.size ? kinds.filter((r) => r.places.some((p) => p.ids.some((id) => chosen.has(id)))) : kinds;
    if (mineRows.length !== 1) return this.say(kinds.length ? '검사할 부품을 한 종류만 고른 뒤 다시 누르십시오.' : '검사할 형상이 든 부품이 없습니다.');
    const row = mineRows[0]!;
    const held = row.places.filter((p) => p.ids.some((id) => chosen.has(id)));
    const place = [...held, ...row.places].find((p) => !mirrored(p.matrix)) ?? row.places[0]!;
    this.say('부품에서 잴 것을 읽는 중…');
    const meshes = ownMeshes(place.ids.flatMap((id) => solid.get(id) ?? []), place.matrix);
    const read = await this.ask({ type: 'read', job: this.job(row, meshes) });
    if (mine !== this.seq) return;
    [this.row, this.place, this.meshes, this.read] = [row, place, meshes, (read as ReadAnswer).result];
    this.search(kinds.length === 1);
    this.recall();
    this.draw();
    host.drawMarks();
    // 읽는 동안에는 한 줄뿐이라 본문이 다 구르지 못했다: 다 그린 뒤에 묶음의 머리로
    const body = this.el.closest('.panel-body');
    if (body) body.scrollTop += this.el.getBoundingClientRect().top - body.getBoundingClientRect().top;
  }
  private search(alone: boolean): void {
    const got = findItems(this.d, this.meshes, this.read, alone);
    [this.found, this.stray] = [got.items, got.stray];
  }
  private job(row: KindRow, meshes: readonly Mesh[]): ReadAsk['job'] {
    const node = { name: row.name, productId: row.id, meshIds: meshes.map((m) => m.id), children: [] };
    return projectRequest({ ...this.d, products: [node] }, [...meshes], null, { how: 'third', notes: false, holes: { ...DEFAULT_DISPLAY, decimals: this.host.fmt.decimals } });
  }
  private async ask(x: Ask): Promise<PartAnswer | ReadAnswer> {
    if (!this.desk) {
      const surfaces = (await this.host.surfacesOf?.(this.d)) ?? null;
      this.desk ??= new Desk<Ask, PartAnswer | ReadAnswer>(() => new Worker(new URL('../worker/project.worker.ts', import.meta.url), { type: 'module', name: 'opencad-step-inspect' }), () => ({ type: 'surfaces', surfaces }) satisfies Omit<SurfaceAsk, 'id'>);
    }
    return this.desk.ask(x);
  }

  // ───────────────────────── 남기기 ─────────────────────────

  private near(): number {
    return 1e-4 * Math.max(1e-9, this.read ? Math.hypot(...this.read.size) : 1);
  }
  /** 이 브라우저에 남겨 둔 표 가운데 이 부품의 것 */
  private recall(): void {
    const { row, d } = this;
    [this.key, this.news, this.sample] = ['', [], 0];
    this.at.clear();
    let best: { key: string; sheet: Sheet; score: number; file: string } | null = null;
    for (const k of keptSheets()) {
      if (!((row!.name && k.name === row!.name) || (row!.id && k.id === row!.id) || k.file === d.name)) continue;
      const sheet = carry(k.sheet, this.found, this.near());
      const score = sheet.rows.filter((r) => !r.gone).length / Math.max(1, sheet.rows.length) + (k.file === d.name ? 0.5 : 0) + k.at * 1e-15;
      if (fitsPart(sheet) && (!best || score > best.score)) best = { key: k.key, sheet, score, file: k.file };
    }
    this.sheet = best?.sheet ?? blank(titleOf(row!));
    if (!best) return;
    // 고친 파일이면 새로 남긴다: 앞 판에서 잰 값을 덮어쓰지 않는다
    if (best.file === d.name && !best.sheet.rows.some((r) => r.was || r.gone)) this.key = best.key;
    this.told();
  }
  /** 이어 쓴 표에서 달라진 것 */
  private told(): void {
    const { rows } = this.sheet;
    const n = (is: (r: Row) => unknown): number => rows.filter(is).length;
    const [changed, lost] = [n((r) => r.was), n((r) => r.gone)];
    const known = new Set(this.sheet.left);
    const fresh = signs(this.free().filter((x) => x.group !== 'own')).filter((x) => !known.has(x)).length;
    this.news = [`앞에 매긴 번호 ${fmtCount(rows.length)}개를 이어서 씁니다.`, ...(changed ? [`앞 판과 달라진 줄: ${fmtCount(changed)}`] : []), ...(lost ? [`이 파일에 없는 줄: ${fmtCount(lost)}`] : []), ...(this.sheet.left && fresh ? [`번호가 없는 것 가운데 새로 생겼거나 바뀐 것: ${fmtCount(fresh)}`] : [])];
  }
  private save(): void {
    const { row, d, sheet } = this;
    if (!this.key && !sheet.rows.length) return;
    sheet.left = signs(this.free().filter((x) => x.group !== 'own'));
    const key = keepSheet({ key: this.key, name: row!.name, id: row!.id, file: d.name, sheet });
    if (key) this.key = key;
    else this.host.toast?.('이 브라우저에 검사표를 남기지 못했습니다. 닫기 전에 엑셀이나 CSV로 저장하십시오.', 'warn', 8000);
  }

  // ───────────────────────── 3D의 번호 ─────────────────────────

  get tagged(): boolean {
    return this.tags && this.sheet.rows.length > 0;
  }
  /** 번호의 덧그림(뷰어 조각의 holeMarks가 함께 건다). 같은 자리의 번호들은 한 글상자에. 화면 밖의 점은 뺀다(코어가 글상자만 화면 끝에 모은다) */
  marks(v: Viewer3d): Annotation3d[] {
    if (!this.tagged || !this.place) return [];
    const id = this.place.ids[0]!;
    if (!this.host.isVisible(id)) return [];
    const M = v.itemLook(id)?.matrix;
    const on = (p: V3): boolean => !!v.project(p)?.onScreen;
    const go = (p: V3): V3 => {
      const w = this.world(p);
      return M ? ([0, 1, 2].map((k) => M[k]! * w[0] + M[k + 4]! * w[1] + M[k + 8]! * w[2] + M[k + 12]!) as V3) : w;
    };
    const spots = new Map<string, { p: V3; label: string }>();
    const out: Annotation3d[] = [];
    for (const r of this.sheet.rows) {
      if (r.gone) continue;
      const [a, b] = r.span?.map(go) ?? [];
      if (a && b && (on(a) || on(b))) out.push({ kind: 'distance', a, b, label: `${ringed(r.no)} ${needText(r)}` });
      for (const p of r.at.slice(0, r.group === 'dim' && r.count === 1 ? 1 : undefined)) {
        const key = p.map((v) => v.toPrecision(6)).join();
        const had = spots.get(key);
        if (had) had.label += ringed(r.no);
        else spots.set(key, { p, label: ringed(r.no) });
      }
    }
    for (const { p, label } of spots.values()) {
      const a = go(p);
      if (on(a)) out.push({ kind: 'point', a, label });
    }
    return out;
  }
  /** 제 좌표 → 장면 */
  private world(p: V3): V3 {
    const m = this.place?.matrix;
    if (!m) return p;
    const s = Math.hypot(m[0]!, m[1]!, m[2]!) || 1;
    const hand = mirrored(m) ? -1 : 1;
    return [0, 1, 2].map((r) => (m[r]! * p[0] * hand + m[4 + r]! * p[1] + m[8 + r]! * p[2]) / s + m[12 + r]!) as V3;
  }
  /** 그 줄의 자리로(여럿이면 누를 때마다 다음 자리) */
  private go(r: Row): void {
    const { d, host, place } = this;
    const was = this.at.get(r.no);
    const i = was === undefined ? 0 : (was + 1) % Math.max(1, r.at.length);
    this.at.set(r.no, i);
    const label = `검사 번호 ${r.no}`;
    const faces = new Map<string, number[]>();
    if (r.faces) for (const id of place!.ids) d.faces?.tables[d.faces.tableOf.get(id) ?? -1]?.stepIds.forEach((s, f) => { if (r.faces!.includes(s)) faces.set(id, [...(faces.get(id) ?? []), f]); });
    else if (r.group === 'hole') for (const x of this.read?.holes ?? []) if (x.seats.some((s) => r.name.split(', ').includes(s.tag))) for (const [b, l] of x.faces) faces.set(place!.ids[b]!, l);
    if (!faces.size) return host.selectItems(place!.ids, label, true);
    const at = r.at[i];
    const m = r.marks[Math.min(i, r.marks.length - 1)];
    const n = m && m.axis === undefined ? m.n : undefined;
    if (!at || !n) return host.showFaces(faces, label);
    const [a, b] = [this.world(at), this.world([at[0] + n[0], at[1] + n[1], at[2] + n[2]])];
    const size = this.read ? Math.hypot(...this.read.size) : 1;
    goTo(d, host, faces, label, { at: a, dir: [b[0] - a[0], b[1] - a[1], b[2] - a[2]], half: Math.max((m && m.axis === undefined && m.r ? 4 * m.r : 0), 0.12 * size) });
  }

  // ───────────────────────── 그리기 ─────────────────────────

  private say(text: string, bad = false): void {
    this.el.replaceChildren(h('h2', {}, '검사표'), h('p', { class: 'hint', role: bad ? 'alert' : 'status' }, ...(bad ? [h('span', {}, '검사표를 열지 못했습니다:'), ' ', ...warningNodes(text, true)] : [text])), h('div', { class: 'tree-tools' }, this.button('닫기', () => this.close())));
  }
  private button(text: string, run: () => void, title?: string): HTMLButtonElement {
    const b = h('button', { type: 'button', class: 'btn small', ...(title ? { title } : {}) }, text);
    b.addEventListener('click', once(run));
    return b;
  }
  /** 글 한 줄을 받는 칸. 받지 않는 값의 까닭은 부르는 쪽이 칸 밑에 적는다 */
  private input(value: string, more: Record<string, string> = {}): HTMLInputElement {
    return h('input', { type: 'text', class: 'dlg-input', value, autocomplete: 'off', spellcheck: 'false', ...more });
  }
  /** 이름표를 단 칸 */
  private field(label: string, x: HTMLElement, tail = ''): HTMLElement {
    return h('label', { class: 'fit-field' }, h('span', {}, h('span', {}, label), tail), x);
  }
  private select(list: readonly (readonly [string, string])[], now: string, set: (v: string) => void): HTMLSelectElement {
    const s = h('select', { class: 'dlg-select' }, ...list.map(([v, text]) => h('option', { value: v }, text)));
    s.value = now;
    s.addEventListener('change', () => set(s.value));
    return s;
  }
  /** 한 번 더 눌러야 하는 단추(되돌릴 수 없는 일) */
  private sure(text: string, again: string, run: () => void): HTMLButtonElement {
    const b = h('button', { type: 'button', class: 'btn small' }, text);
    b.addEventListener('click', () => {
      if (b.dataset.sure) return run();
      b.dataset.sure = '1';
      b.textContent = again;
    });
    b.addEventListener('blur', () => {
      delete b.dataset.sure;
      b.textContent = text;
    });
    return b;
  }
  private fold(key: string, title: string, count: number | null, ...kids: HTMLElement[]): HTMLElement {
    const x = h('details', { open: this.open.has(key) }, h('summary', {}, h('span', {}, title), ...(count === null ? [] : [' ', h('b', { class: 'num' }, fmtCount(count))])), ...kids);
    x.addEventListener('toggle', () => void (x.open ? this.open.add(key) : this.open.delete(key)));
    return x;
  }
  /** 값을 바꾼 뒤: 남기고, 보이는 줄들의 판정과 셈을 고친다(칸은 그대로 두어 초점이 남는다) */
  private changed(): void {
    this.save();
    for (const f of this.lines.values()) f();
    this.tell?.();
  }
  /** 줄이 바뀐 뒤 */
  private again(focus?: string): void {
    this.save();
    this.draw();
    this.host.drawMarks();
    if (focus) this.el.querySelector<HTMLElement>(focus)?.focus({ preventScroll: true });
  }
  /** 아직 번호를 매기지 않은 후보 */
  private free(): Item[] {
    const used = new Set(this.sheet.rows.filter((r) => !r.gone).map((r) => r.code));
    return [...this.found, ...measuredItems(this.d, ownPoint(this.place?.matrix))].filter((x) => !used.has(x.code));
  }

  private draw(): void {
    const { sheet, row } = this;
    this.lines = new Map();
    const list = h('div', { role: 'list', 'aria-label': '번호를 매긴 것' });
    const sum = h('p', { class: 'hint', role: 'status' });
    let told = '';
    this.tell = () => {
      const all = sheet.rows.map((r) => judgeRow(sheet, r, this.general).verdict);
      const bits = (Object.keys(VERDICTS) as Verdict[]).flatMap((v) => { const n = all.filter((x) => x === v).length; return n ? [[VERDICTS[v], n] as const] : []; });
      const text = JSON.stringify(bits);
      if (text === told) return;
      told = text;
      sum.replaceChildren(...bits.flatMap(([w, n], i) => [...(i ? [' · '] : []), h('span', {}, w), ' ', h('b', { class: 'num' }, fmtCount(n))]));
    };
    this.tell();
    const rows = growList(sheet, this.shown, 200, sheet.rows, list, (r) => this.line(r), (n) => `그 밖 ${fmtCount(sheet.rows.length - n)}줄은 목록에 넣지 않았습니다.`);
    this.el.replaceChildren(
      h('h2', {}, '검사표'),
      hintLine(fileSpan(titleOf(row!) || this.d.name)),
      ...(this.news.length ? [h('p', { class: 'hint insp-news', role: 'status' }, ...this.news.flatMap((t, i) => [...(i ? [' · '] : []), h('span', {}, t)]))] : []),
      ...(sheet.rows.length ? [sum, this.samples(), ...rows] : [hintLine('검사할 것을 골라 번호를 매기십시오. 번호는 3D와 도면에 함께 붙습니다.')]),
      ...this.choices(),
      this.writeIn(),
      this.generalBox(),
      this.headBox(),
      ...(sheet.rows.length ? [this.files()] : []),
      h('div', { class: 'tree-tools' }, this.button('표 들이기…', () => this.take(), '저장한 검사표나 측정기의 표(엑셀·CSV)에서 번호로 맞춰 잰 값을 넣습니다'), ...(sheet.rows.length ? [this.sure('번호와 잰 값 모두 지우기', '정말 모두 지우기', () => this.wipe())] : []), this.button('닫기', () => this.close())),
      ...(sheet.rows.length ? [hintLine('번호와 잰 값은 이 브라우저에만 남습니다. 다른 기기에서 이어 쓰려면 엑셀로 저장해 들이십시오.')] : []),
    );
  }

  /** 번호 하나의 줄 */
  private line(r: Row): HTMLElement {
    const { sheet } = this;
    const chip = h('span', { class: 'chip insp-chip' });
    const under = h('div', { class: 'vol-line' });
    const el = h('div', { role: 'listitem' });
    const head = h('button', { type: 'button', class: 'link-btn', 'data-pair': `검사 번호 ${r.no}`, title: '누르면 그 자리로 갑니다.' }, h('b', { class: 'num insp-no' }, r.no), ' ', h('span', {}, r.what), ...(r.name ? [' ', fileSpan(shortName(r.name))] : []));
    head.addEventListener('click', () => this.go(r));
    const tol = this.input(tolText(r.own === undefined ? r.tol : r.own, r.places), { placeholder: '±0.1', 'aria-label': `번호 ${r.no} 공차` });
    // 하나만 적는 칸이면 수 자판을(여럿이면 빈칸을 넣을 수 있어야 한다)
    const cell = this.input(r.cells[this.sample] ?? '', { 'data-cell': '', inputmode: r.count === 1 && Number(r.nominal) > 0 ? 'decimal' : 'text', 'aria-label': `번호 ${r.no} 잰 값` });
    const wrong = h('p', { class: 'dlg-error', role: 'alert', hidden: true });
    tol.addEventListener('change', () => {
      const t = readTol(tol.value, r.group);
      wrong.hidden = t !== undefined;
      if (t === undefined) return void (wrong.textContent = r.group === 'geo' ? '공차는 0.05처럼 크기 하나로 적으십시오.' : '공차는 ±0.1, +0.1/-0.05, 24.9~25.1, ≤25, ref 가운데 한 꼴로 적으십시오.');
      // 파일의 것과 같으면 넣은 것으로 치지 않는다
      if (tolText(t, r.places) === tolText(r.tol, r.places)) delete r.own;
      else r.own = t;
      tol.value = tolText(t, r.places);
      this.changed();
    });
    cell.addEventListener('change', () => {
      r.cells[this.sample] = cell.value.trim();
      this.changed();
    });
    for (const x of [tol, cell]) x.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || composing(e) || e.repeat) return;
      x.dispatchEvent(new Event('change'));
      if (x !== cell) return;
      const all = [...this.el.querySelectorAll<HTMLInputElement>('[data-cell]')];
      const next = all[all.indexOf(cell) + 1];
      next?.focus();
      next?.select();
    });
    const unit = r.unit && r.unit !== '°' ? ` (${r.unit})` : r.unit ? ' (°)' : '';
    const tools: HTMLElement[] = [];
    if (r.count > 1 && r.at.length === r.count) tools.push(this.button('자리마다 나누기', () => { splitRow(sheet, r); this.again(); }));
    if (r.no.includes('.')) tools.push(this.button('한 줄로 합치기', () => { joinRow(sheet, r); this.again(); }));
    const drop = (): void => {
      sheet.rows.splice(sheet.rows.indexOf(r), 1);
      this.again('[data-cell]');
    };
    tools.push(r.cells.some(Boolean) ? this.sure('빼기', '값까지 빼기', drop) : this.button('빼기', drop));
    const paint = (): void => {
      const { cells, verdict, off } = judgeRow(sheet, r, this.general);
      const now: Judged = cells[this.sample]!;
      const limits = limitsOf(r, this.general);
      chip.textContent = VERDICTS[verdict];
      chip.className = `chip insp-chip ${verdict}`;
      el.className = verdict === 'out' ? 'insp-row fit-off' : 'insp-row';
      const range = !limits ? '' : limits.lo && limits.hi ? `${show(limits.lo, r.places)} ~ ${show(limits.hi, r.places)}` : limits.hi ? `≤ ${show(limits.hi, r.places)}` : `≥ ${show(limits.lo!, r.places)}`;
      const read = r.cells[this.sample] ? cellText(r.cells[this.sample]!, r) : '';
      const bits: HTMLElement[] = [
        ...(r.nominal === null && !limits ? [] : [h('b', { class: 'num' }, needText(r))]),
        ...(range ? [h('span', { class: 'num' }, range)] : []),
        // 적은 글과 다르게 읽었으면(쉼표 소수 · 도분초) 읽은 값을 보인다
        ...(read && read !== r.cells[this.sample]!.trim() ? [h('span', {}, h('span', {}, '읽은 값'), ` ${read}`)] : []),
        ...(off ? [h('b', { class: 'fit-why' }, h('span', {}, '벗어난 양'), ` ${signedText(off, r.places)}`)] : now.dev && !now.off && verdict !== 'gone' && now.reads.length ? [h('span', {}, h('span', {}, '공칭과의 차'), ` ${signedText(now.dev, r.places)}`)] : []),
        ...notesOf(r, cells, limits).map((t) => h('span', { class: 'insp-note' }, t)),
      ];
      under.replaceChildren(...bits.flatMap((b, i) => (i ? [' · ', b] : [b])));
    };
    this.lines.set(r, paint);
    paint();
    el.append(h('div', { class: 'prop-row has-vol' }, head, chip), ...(r.gone ? [] : [h('div', { class: 'insp-in' }, this.field('공차', tol, unit), this.field('잰 값', cell, unit))]), wrong, h('div', { class: 'insp-foot' }, under, h('div', { class: 'tree-tools' }, ...tools)));
    return el;
  }

  /** 어느 시료의 값을 적는지 */
  private samples(): HTMLElement {
    const { sheet } = this;
    const title = (n: string, i: number): string => `#${i + 1}${n ? ` ${n}` : ''}`;
    const pick = this.select(sheet.samples.map((n, i) => [String(i), title(n, i)] as const), String(this.sample), (v) => {
      this.sample = Number(v);
      this.draw();
      this.el.querySelector<HTMLElement>('.insp-samples select')?.focus({ preventScroll: true });
    });
    const name = this.input(sheet.samples[this.sample] ?? '');
    name.addEventListener('change', () => {
      sheet.samples[this.sample] = name.value.trim();
      pick.options[this.sample]!.textContent = title(name.value.trim(), this.sample);
      this.save();
    });
    const add = this.button('시료 더하기', () => {
      this.sample = sheet.samples.push('') - 1;
      for (const r of sheet.rows) r.cells.push('');
      this.again('[data-cell]');
    });
    return h('div', { class: 'fit-limits insp-samples', role: 'group', 'aria-label': '시료' }, this.field('값을 적을 시료', pick), this.field('시료 이름', name), add);
  }

  /** 번호를 매기지 않은 후보들 */
  private choices(): HTMLElement[] {
    const free = this.free();
    const out = GROUPS.flatMap(([g, title]) => {
      const all = free.filter((x) => x.group === g);
      if (!all.length) return [];
      const add = (list: readonly Item[]): void => {
        this.news = [];
        addRows(this.sheet, list);
        this.open.add(g);
        this.again();
      };
      // 자리는 구멍마다 둘씩이라 많다: 지름과 깊이만 매기는 길을 따로 둔다
      const plain = all.filter((x) => !/^hole\.[xy]@/.test(x.code));
      return [this.fold(g, title, all.length,
        h('div', { class: 'tree-tools' }, ...(plain.length && plain.length < all.length ? [this.button('지름과 깊이만 번호 매기기', () => add(plain))] : []), this.button('모두 번호 매기기', () => add(all))),
        ...growList(all, this.more, 100, all, h('div', { role: 'list', 'aria-label': title }), (x) => {
          const b = h('button', { type: 'button', class: 'link-btn', title: '누르면 번호를 매깁니다' }, '＋ ', h('span', {}, x.what), ...(x.name ? [' ', fileSpan(shortName(x.name))] : []), ' ', h('b', { class: 'num' }, `${needText(x as Row)}${x.unit && x.unit !== '°' ? ` ${x.unit}` : ''}`));
          b.addEventListener('click', once(() => add([x])));
          return h('div', { role: 'listitem', class: 'prop-row' }, b);
        }, (n) => `그 밖 ${fmtCount(all.length - n)}개는 목록에 넣지 않았습니다.`))];
    });
    const stray = this.stray ? [hintLine(`어느 부품의 것인지 적혀 있지 않은 PMI ${fmtCount(this.stray)}개는 넣지 않았습니다.`)] : [];
    return [...(out.length ? [h('h3', { class: 'fit-kind' }, '검사할 것 더하기')] : []), ...out, ...stray, ...(this.d.ent.result ? [] : [hintLine('측정한 두 면이나 모서리의 값도 넣을 수 있습니다: 잰 채로 이 묶음의 「다시 읽기」를 누르십시오.')]), h('div', { class: 'tree-tools' }, this.button('다시 읽기', () => this.start(), '지금 고른 부품과 지금 잰 것으로 후보를 다시 모읍니다'))];
  }

  /** 도면에만 있거나 말로 적은 것을 직접 */
  private writeIn(): HTMLElement {
    const [what, size] = [this.input(''), this.input('', { inputmode: 'decimal' })];
    const wrong = h('p', { class: 'dlg-error', role: 'alert', hidden: true });
    const add = this.button('번호 매기기', () => {
      const n = size.value.trim() ? readTol(size.value, 'geo') : null;
      wrong.hidden = !!what.value.trim() && n !== undefined;
      if (!wrong.hidden) return void (wrong.textContent = '이름을 적고, 공칭은 수로 넣거나 비워 두십시오.');
      const { units } = this.d.scene;
      addRows(this.sheet, [{ group: 'own', code: `own.hand@${this.sheet.next}`, what: '직접 적은 것', name: what.value.trim(), sign: '', nominal: n?.max ?? null, unit: { mm: 'mm', inch: 'in', m: 'm' }[units as string] ?? '', places: 0, tol: null, mods: '', datums: '', count: 1, at: [], marks: [] }]);
      this.again();
    });
    return this.fold('hand', '직접 적어 더하기', null, h('div', { class: 'fit-limits' }, this.field('이름', what), this.field('공칭', size), add), wrong);
  }

  private generalBox(): HTMLElement {
    const box = h('textarea', { class: 'dlg-input insp-general', rows: '4', spellcheck: 'false', placeholder: '0.5 6 0.1\n6 30 0.2\n30 120 0.3', 'aria-label': '일반 공차의 표' });
    box.value = generalText();
    const wrong = h('p', { class: 'dlg-error', role: 'alert', hidden: true });
    box.addEventListener('change', () => {
      const { list, bad } = readGeneral(box.value);
      wrong.hidden = !bad;
      if (bad) return void (wrong.textContent = `초과, 이하, ± 값을 빈칸으로 나눠 적고, 구간은 겹치지 않아야 합니다. 읽지 못한 줄: ${fmtCount(bad)}`);
      this.general = list;
      keepGeneral(box.value.trim());
      this.changed();
    });
    return this.fold('general', '일반 공차', null, hintLine('공차가 없는 길이에 쓸 표입니다. 한 줄에 초과, 이하, ± 값을 적으십시오. 앱이 값을 넣어 두지 않습니다.'), box, wrong);
  }

  private headBox(): HTMLElement {
    const { head } = this.sheet;
    const field = (label: string, key: keyof Sheet['head'], more: Record<string, string> = {}): HTMLElement => {
      const x = this.input(head[key], more);
      x.addEventListener('change', () => {
        head[key] = x.value.trim();
        this.save();
      });
      return this.field(label, x);
    };
    return this.fold('head', '표에 적을 것', null, h('div', { class: 'fit-limits' }, field('부품 이름', 'part'), field('도면의 판', 'rev'), field('잰 사람', 'by'), field('날짜', 'date', { type: 'date' })));
  }

  private files(): HTMLElement {
    const tags = h('input', { type: 'checkbox' });
    tags.checked = this.tags;
    tags.addEventListener('change', () => {
      this.tags = tags.checked;
      this.host.drawMarks();
    });
    const how = this.select([['third', '제3각법(한국·미국·일본)'], ['first', '제1각법(유럽·중국)']], memory.how, (v) => (memory.how = v as 'third' | 'first'));
    return h('div', {}, h('label', { class: 'check' }, tags, h('span', {}, '3D에 번호 보이기')), this.field('그림 놓기', how), h('div', { class: 'tree-tools' }, this.button('도면과 표 PDF로 저장', () => this.out('pdf')), this.button('엑셀로 저장', () => this.out('xlsx')), this.button('CSV로 저장', () => this.out('csv'))));
  }

  // ───────────────────────── 저장 · 들이기 ─────────────────────────

  private paper(again: () => void): Promise<typeof import('./inspectpaper') | undefined> {
    return import('./inspectpaper').catch(this.host.fail?.('검사표 저장 기능을 받지 못했습니다.', again));
  }
  private out(what: 'pdf' | 'xlsx' | 'csv'): void {
    const { d, host } = this;
    void this.paper(() => this.out(what)).then(async (m) => {
      if (!m || d.inspect !== this) return;
      // 셈하는 사이 고친 것이 섞이지 않게 지금의 표를 떠 둔다
      const s: Source = { d, row: this.row!, meshes: this.meshes, sheet: JSON.parse(JSON.stringify(this.sheet)) as Sheet, general: this.general, how: memory.how };
      try {
        const file = what === 'csv' ? m.inspectCsv(s) : what === 'xlsx' ? await m.inspectXlsx(s) : await m.inspectPdf(s, host.fmt, (x) => this.ask(x) as Promise<PartAnswer>);
        if (d.inspect === this) await host.saveDxf?.(file);
      } catch (e) {
        if (d.inspect === this) host.toast?.([e instanceof Event ? '검사표 저장 기능을 받지 못했습니다.' : `검사표를 저장하지 못했습니다: ${failReason(errorText(e))}`], 'error', 8000);
      }
    });
  }
  private take(): void {
    pickFile(this.el, !!this.host.touch, (file) => void this.taken(file), '.xlsx,.csv,.txt,text/csv');
  }
  /** 고른 표 파일의 값을 넣는다 */
  async taken(file: Blob): Promise<void> {
    const { host, d } = this;
    const m = await this.paper(() => void this.taken(file));
    if (!m || d.inspect !== this) return;
    try {
      const got = await m.takeTable(new Uint8Array(await file.arrayBuffer()));
      if (d.inspect !== this) return;
      const own = got?.plan && !this.sheet.rows.length ? carry(got.plan, this.found, this.near()) : null;
      if (own && !fitsPart(own)) return host.toast?.('이 표의 번호가 지금 부품과 맞지 않아 들이지 않았습니다. 다른 부품의 표인지 확인하십시오.', 'warn', 8000);
      if (own) this.sheet = own;
      if (!got || !this.sheet.rows.length) return host.toast?.(got ? '먼저 번호를 매긴 뒤 표를 들이십시오. 표의 번호로 값을 맞춥니다.' : '표에서 잰 값의 칸을 찾지 못했습니다. 저장한 검사표이거나, 머리에 번호와 잰 값(measured)이라고 적힌 표여야 합니다.', 'warn', 8000);
      const { put, lost } = m.putCells(this.sheet, got);
      if (own) this.told();
      else this.news = [];
      this.news.push(`잰 값 ${fmtCount(put)}칸을 넣었습니다.`, ...(lost.length ? [`번호가 없어 넣지 않은 줄: ${lost.join(', ')}`] : []));
      this.again();
    } catch (e) {
      host.toast?.(`표를 읽지 못했습니다: ${failReason(errorText(e))}`, 'error', 8000);
    }
  }
  private wipe(): void {
    if (this.key) dropSheet(this.key);
    [this.key, this.sheet, this.news, this.sample] = ['', blank(titleOf(this.row!)), [], 0];
    this.draw();
    this.host.drawMarks();
  }
}

const blank = (part: string): Sheet => ({ v: 1, next: 1, rows: [], samples: [''], head: { part, rev: '', by: '', date: '' } });
