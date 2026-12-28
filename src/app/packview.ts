/**
 * 상자에 담기(614차 — 도구 단추를 처음 누를 때 받는 조각): 제품 탭의 묶음 하나. 보이는 부품들을 가진 상자에 나눠 담거나 맞춰 짤 상자를 셈하고, 상자마다 담긴 것 · 무게 · 넣는 차례와 팔레트에 놓는 법을 보인다.
 * 셈은 pack.ts · hug.ts(워커), 말은 packask.ts, 그림은 packpic.ts, 저장은 그때 받는 조각(packpaper.ts)이다
 *
 * - 담는 것은 누른 때 보이던 부품이다. 값을 바꾸면 바로 다시 셈하고, 셈하는 동안 앞의 답은 흐리게 둔다
 * - 3D에는 고른 상자 하나를 부품들 옆에 세우고, 넣는 차례대로 진짜 형상을 채워 보인다. 파일의 부품은 제자리다
 */
import type { Viewer3d } from 'opencad-viewer3d';
import type { Annotation3d } from 'opencad-viewer3d/annotate';
import type { Rgba } from 'opencad-viewer3d/types';
import { work } from './askwork';
import { type KindRow, kindRows } from './bom';
import { selectRow } from './dialog';
import { fieldNum } from './display';
import { propsPendingFor, selectionItemIds, spread, type StepDoc } from './doc';
import { h } from './dom';
import { type FindHost, hintLine, type Host, limitField } from './findgroup';
import { fmtCount } from './format';
import { fileSpan } from './ftext';
import { inHug } from './hug';
import { mmOf, talkOf as liftTalk, UPS, upText } from './liftask';
import { type PackAnswer, put, type V3 } from './pack';
import { type BoxRow, type BoxSum, type Bundle, CORNER, DECK_NOTE, deckOf, DECKS, EMPTY_BOX, ENDS, fullBoxes, hugAsk, type Hugs, jobOf, keepPack, keptPack, kgText, layersOf, leastText, letter, misfitText, type NumKey, PACK_LIMITS, type Packing, type PackMarks, type PackRequest, type PackResponse, type PackUse, palletsOf, panelRows, type Piece, pieceName, piecesOf, START, sumOf, talkOf, wrongOf } from './packask';
import { packPic } from './packpic';
import { growList, pairKeys } from './panelview';
import { MATERIALS } from './physics';
import { PARTIAL, partial } from './placed';
import { errorText, failReason } from './protocol';
import { cameraBack, cameraLooking } from './viewhelp';
import { warningNodes } from './warnparts';

export type PackHost = Host & Partial<Pick<FindHost, 'saveDxf' | 'fail' | 'measured'>>;
const span = (s: string): HTMLElement => h('span', {}, s);
const num = (s: string): HTMLElement => h('span', { class: 'num' }, s);
const IDS = { box: 'pack-box', had: 'pack-had', now: 'pack-now' } as const;
const WOOD: Rgba = [0.55, 0.36, 0.14, 1];
const HAD: Rgba = [0.62, 0.68, 0.76, 1];
const NOW: Rgba = [0.95, 0.55, 0.1, 1];
/** 3D에 채우는 삼각형이 이보다 많으면 부품을 두른 네모로 보인다 */
const HEAVY = 1_500_000;
const svg = (tag: string, attrs: Record<string, string | number>, ...kids: Element[]): SVGElement => {
  const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  e.append(...kids);
  return e;
};

export class PackView implements PackMarks {
  readonly el = h('section', { class: 'prop-group lift' });
  private readonly mm: number;
  private readonly use: PackUse;
  private readonly typed = new Map<number, number>();
  private readonly stands = new Set<string>();
  private readonly tops = new Set<string>();
  private readonly grown = new WeakMap<object, number>();
  private bundles: Bundle[] = [];
  private rows: KindRow[] = [];
  private shown = new Set<string>();
  private pieces: Piece[] = [];
  private hugs: Hugs | null = null;
  private got: Packing | null = null;
  private sums: BoxSum[] = [];
  private stop: (() => void) | null = null;
  /** 3D와 그림에 보이는 상자와, 거기까지 넣은 수 */
  private open = 0;
  private step = Infinity;
  private seen = false;
  private drawn = '';
  private readonly wrong = h('p', { class: 'dlg-error', role: 'alert', hidden: true });
  private readonly list = h('div', {});
  private readonly told = h('p', { class: 'hint', role: 'status' });
  private readonly out = h('div', {});

  constructor(private readonly d: StepDoc, private host: PackHost, private readonly gone: () => void) {
    this.mm = mmOf(d);
    this.use = { ...START, ...keptPack() };
    if (!this.use.boxes.length) this.use.boxes = [{ ...EMPTY_BOX }];
    this.el.addEventListener('keydown', pairKeys);
  }
  /** 제품 탭을 다시 그렸다. 길이의 단위나 자릿수를 바꿨으면 이 묶음의 수도 다시 적는다 */
  follow(host: PackHost): void {
    const { unit, places } = this.host.fmt;
    this.host = host;
    if (this.shown.size && this.pieces.length && (unit !== host.fmt.unit || places !== host.fmt.places)) this.draw();
  }
  /** 단추를 누를 때마다. 담은 것이 있으면 그대로 둔다 */
  start(): void {
    if (this.shown.size) return this.draw();
    this.gather();
  }
  drop(): void {
    this.halt();
    this.erase();
  }
  private halt(): void {
    this.stop?.();
    this.stop = null;
  }

  // ───────────────────────── 담을 것 ─────────────────────────

  /** 지금 보이는 부품들로 */
  private gather(): void {
    const { d, host } = this;
    this.shown = new Set(d.scene.meshes.filter((m) => host.isVisible(m.id)).map((m) => m.id));
    const why = '부피를 구하는 중입니다 — 끝나면 무게를 셈합니다.';
    if (propsPendingFor(d, this.shown) && host.measured) {
      this.el.replaceChildren(h('h2', {}, '상자에 담기'), h('p', { class: 'hint', role: 'status' }, why));
      void host.measured(d, why).then((same) => same && d.pack === this && this.weigh());
    } else this.weigh();
  }
  /** 담을 것을 다시 모으고(무게 · 묶음이 바뀌었다) 두른 네모부터 묻는다 */
  private weigh(): void {
    const { d } = this;
    this.rows = kindRows(d);
    this.pieces = piecesOf(d, this.rows, (id) => this.shown.has(id), this.typed, this.use.what, this.bundles);
    this.hugs = null;
    this.draw();
    this.ask();
  }
  private bundle(): void {
    this.complain('');
    const picked = new Set(selectionItemIds(this.d));
    const taken = new Set(this.bundles.flatMap((b) => [...b.ids]));
    // 바디 하나를 골라도 그 부품을 통째로
    const places = this.rows.flatMap((r) => r.places).filter((p) => p.ids.some((id) => picked.has(id) && this.shown.has(id)));
    const fresh = places.filter((p) => !p.ids.some((id) => taken.has(id)));
    if (fresh.length < 2) return this.complain(places.length > fresh.length ? '고른 부품은 이미 묶음에 들었습니다.' : '제품 나무에서 부품 둘 이상이 든 조립을 고른 뒤 누르십시오.');
    this.bundles.push({ ids: new Set(fresh.flatMap((p) => p.ids)), parts: fresh.length });
    this.weigh();
  }
  private complain(why: string): void {
    this.wrong.hidden = !why;
    this.wrong.replaceChildren(...(why ? warningNodes(why, true) : []));
  }

  // ───────────────────────── 묻기 ─────────────────────────

  private send(req: PackRequest extends infer R ? (R extends PackRequest ? Omit<R, 'id'> : never) : never, doing: string, on: (m: PackResponse) => void): void {
    this.halt();
    const count = num('');
    const quit = this.button('멈추기', () => {
      this.halt();
      this.lose('멈췄습니다. 값을 바꾸면 다시 셈합니다.');
    });
    this.told.replaceChildren(span(doing), count, ' ', quit);
    this.out.classList.add('wrench-old');
    this.stop = work<PackResponse>(
      () => new Worker(new URL('../worker/pack.worker.ts', import.meta.url), { type: 'module', name: 'opencad-step-pack' }),
      (id) => ({ id, ...req }),
      (m, end) => {
        if (m.type === 'progress') count.textContent = ` ${this.host.fmt.num((100 * m.done) / Math.max(1, m.total), 0)}%`;
        else {
          end();
          this.stop = null;
          on(m);
        }
      },
      (why) => {
        this.stop = null;
        this.lose(why);
      },
      '상자에 담기 기능을 받지 못했습니다. 새로 고친 뒤 다시 누르십시오.',
    );
  }
  /** 답이 없다: 까닭을 말하고 앞의 답을 지운다 */
  private lose(why: string): void {
    this.got = null;
    this.sums = [];
    this.out.classList.remove('wrench-old');
    this.out.replaceChildren();
    this.told.replaceChildren(why);
    this.host.drawMarks();
  }
  private ask(): void {
    const { d, pieces, use: u } = this;
    this.halt();
    if (!pieces.length) return this.lose('보이는 부품이 없습니다.');
    if (!this.hugs) {
      this.send(hugAsk(d, pieces, u.up), '부품의 크기를 재는 중…', (m) => {
        if (m.type !== 'hugs') return;
        this.hugs = m.hugs;
        this.goods();
        this.ask();
      });
      return;
    }
    const { hugs } = this;
    if (hugs.some((x) => !x[0] || !x[1])) return this.lose('크기를 잴 수 없는 부품이 있습니다. 숨긴 뒤 「지금 보이는 부품으로」를 누르십시오.');
    if (u.box === 'own' && !fullBoxes(u).length) return this.lose('가진 상자의 안 치수 셋을 넣으십시오. 바깥 치수가 아니라 속의 치수입니다.');
    const now = { ...u, boxes: u.boxes.map((b) => ({ ...b })) };
    const job = jobOf(pieces, hugs, now, this.stands, this.tops, this.host.fmt.unit === 'in');
    this.send({ type: 'pack', job }, '담아 보는 중…', (m) => {
      if (m.type !== 'pack') return;
      const answer: PackAnswer = m.answer;
      this.got = { use: now, pieces, hugs: hugs.map((x, i) => x[this.stands.has(pieces[i]!.tag) ? 1 : 0]!), job, answer };
      this.sums = answer.bins.map((_, i) => sumOf(this.got!, i));
      this.open = 0;
      this.step = Infinity;
      this.answer();
      this.host.drawMarks();
    });
  }

  // ───────────────────────── 화면 ─────────────────────────

  private button(label: string, run: () => void, title?: string): HTMLButtonElement {
    const b = h('button', { type: 'button', class: 'btn small', ...(title ? { title } : {}) }, label) as HTMLButtonElement;
    b.addEventListener('click', run);
    return b;
  }
  /** 값 칸 하나. 길이는 화면 단위로 넣는다 */
  private field(label: string, kind: 'len' | 'kg' | 'rho' | 'pct' | 'count', key: NumKey | keyof BoxRow, get: () => number | null, set: (v: number | null) => void): HTMLElement {
    const f = this.host.fmt;
    const k = kind === 'len' ? f.factor / this.mm : 1;
    const v = get();
    const tail = kind === 'len' ? (f.unit ? ` (${f.unit})` : '') : kind === 'kg' ? ' (kg)' : kind === 'rho' ? ' (g/cm³)' : kind === 'pct' ? ' (%)' : '';
    return limitField(label, tail, v === null ? '' : fieldNum(Number((v * k).toPrecision(10)), 6), this.wrong, (x) => {
      const why = wrongOf(key, x === null ? null : x / k);
      if (why) return why;
      set(x === null ? null : x / k);
      keepPack(this.use);
      this.ask();
      return null;
    });
  }
  private value(label: string, kind: Parameters<PackView['field']>[1], key: NumKey): HTMLElement {
    const { use: u } = this;
    return this.field(label, kind, key, () => u[key], (v) => ((u as unknown as Record<string, number | null>)[key] = v));
  }
  private group(name: string, ...kids: HTMLElement[]): HTMLElement {
    return h('div', { class: 'fit-limits', role: 'group', 'aria-label': name }, ...kids);
  }
  private draw(): void {
    const { use: u, host, d } = this;
    const f = host.fmt;
    const set = <K extends keyof PackUse>(key: K, v: PackUse[K], again: 'ask' | 'weigh' | 'draw' = 'ask'): void => {
      u[key] = v;
      keepPack(u);
      this.complain('');
      if (again === 'weigh') return this.weigh();
      if (again === 'draw') this.draw();
      this.ask();
    };
    const what = selectRow('담는 법', [['each', '부품을 하나씩'], ['whole', '조립을 통째로 하나']], u.what, (v) => set('what', v as PackUse['what'], 'weigh'));
    const lost = this.pieces.some((p) => p.kg === null);
    const rho = lost || d.density !== null
      ? selectRow('밀도가 없는 부품의 재질', [['', '고르지 않음'], ...MATERIALS.map(([name, v]): [string, string] => [String(v), name]), ...(d.density !== null && !MATERIALS.some(([, r]) => r === d.density) ? [[String(d.density), `${f.num(d.density / 1000, 3)} g/cm³`] as [string, string]] : [])], d.density === null ? '' : String(d.density), (v) => {
        host.setDensity(v ? Number(v) : null);
        this.weigh();
      })
      : null;
    const own = u.boxes.map((b, i) => {
      const cell = (label: string, kind: 'len' | 'kg', key: keyof BoxRow): HTMLElement => {
        return this.field(label, kind, key, () => b[key], (v) => (b[key] = v));
      };
      const cut = this.button('이 상자 빼기', () => {
        u.boxes.splice(i, 1);
        if (!u.boxes.length) u.boxes.push({ ...EMPTY_BOX });
        set('boxes', u.boxes, 'draw');
        this.el.querySelector<HTMLElement>('.pack-more')?.focus({ preventScroll: true });
      });
      cut.setAttribute('aria-label', `상자 ${fmtCount(i + 1)} 빼기`);
      return h('div', {}, h('p', { class: 'hint' }, h('b', {}, `상자 ${fmtCount(i + 1)}`)), this.group(`상자 ${fmtCount(i + 1)}`, cell('안 가로', 'len', 'l'), cell('안 세로', 'len', 'w'), cell('안 높이', 'len', 'h'), cell('판의 두께', 'len', 'thick'), cell('빈 상자의 무게', 'kg', 'tare'), cell('담을 수 있는 무게', 'kg', 'load')), ...(u.boxes.length > 1 || fullBoxes(u).length ? [h('div', { class: 'tree-tools' }, cut)] : []));
    });
    const more = this.button('상자 더하기', () => {
      u.boxes.push({ ...EMPTY_BOX });
      this.draw();
      this.answer();
      [...this.el.querySelectorAll<HTMLElement>('[data-boxes] .fit-limits')].at(-1)?.querySelector<HTMLElement>('input')?.focus({ preventScroll: true });
    });
    more.classList.add('pack-more');
    const deck = DECKS.findIndex(([l, w]) => l === u.deckL && w === u.deckW);
    this.el.replaceChildren(
      h('h2', {}, '상자에 담기'),
      ...(partial(d) ? [h('p', { class: 'dlg-error' }, PARTIAL)] : []),
      what,
      this.group('몇 벌', this.value('몇 벌', 'count', 'sets')),
      h('div', { class: 'tree-tools' }, this.button('지금 보이는 부품으로', () => this.gather(), '숨긴 부품을 빼고 다시 담습니다'), ...(u.what === 'each' ? [this.button('고른 것을 한 묶음으로', () => this.bundle(), '제품 나무에서 고른 조립을 따로 떼지 않고 하나로 담습니다')] : [])),
      ...(u.what === 'each' ? this.bundles.map((b, i) => h('div', { class: 'tree-tools' }, h('span', {}, `묶음 ${letter(i)}의 부품 ${fmtCount(b.parts)}개`), ' ', this.button('풀기', () => {
        this.bundles.splice(i, 1);
        // 남은 묶음의 표시(A · B …)가 바뀐다: 묶음에 정해 둔 것은 지운다
        for (const l of [this.stands, this.tops]) for (const t of [...l]) if (!/^\d/.test(t)) l.delete(t);
        this.weigh();
      }))) : []),
      ...(rho ? [rho] : []),
      this.list,
      h('h3', { class: 'fit-kind' }, '담을 상자'),
      selectRow('담을 상자', [['made', '맞춰 짜기'], ['own', '가진 상자에 담기']], u.box, (v) => set('box', v as PackUse['box'], 'draw')),
      ...(u.box === 'own'
        ? [h('div', { 'data-boxes': '' }, ...own), h('div', { class: 'tree-tools' }, more), hintLine('안 치수는 속의 치수입니다. 두께를 넣으면 바깥 치수를 셈하고, 비운 무게는 모르는 것으로 봅니다.')]
        : [
            this.group('판', this.value('판의 두께', 'len', 'thick'), this.value('판의 밀도', 'rho', 'rho')),
            selectRow('옆판끼리', Object.entries(CORNER), u.corner, (v) => set('corner', v as PackUse['corner'])),
            selectRow('바닥과 뚜껑', Object.entries(ENDS), u.ends, (v) => set('ends', v as PackUse['ends'])),
            this.group('한계', this.value('바깥 가로의 한도', 'len', 'maxL'), this.value('바깥 세로의 한도', 'len', 'maxW'), this.value('바깥 높이의 한도', 'len', 'maxH'), this.value('한 상자에 담을 무게의 한도', 'kg', 'load')),
            hintLine('한도를 비우면 모두 드는 상자 하나로 짭니다. 안 치수는 1 mm(인치 화면에서는 1/16″)까지 올림한 것입니다.'),
          ]),
      h('h3', { class: 'fit-kind' }, '놓는 법'),
      this.group('완충', this.value('부품 사이의 완충', 'len', 'between'), this.value('벽 쪽의 완충', 'len', 'wall'), this.value('밑면이 받쳐지는 몫', 'pct', 'hold')),
      selectRow('세워 둘 때 위로 오는 쪽', UPS.map((v, i): [string, string] => [String(i), upText(v, f)]), String(Math.max(0, UPS.findIndex((v) => v.every((c, k) => c === u.up[k])))), (v) => {
        u.up = UPS[Number(v)]!;
        this.hugs = null;
        this.ask();
      }),
      h('h3', { class: 'fit-kind' }, '팔레트'),
      selectRow('팔레트의 크기', [['', '직접 넣기'], ...DECKS.map(([l, w], i): [string, string] => [String(i), `${f.lenNum(l / this.mm)} × ${f.lenNum(w / this.mm)}${f.unit ? ` ${f.unit}` : ''}`])], deck < 0 ? '' : String(deck), (v) => {
        if (v === '') return;
        [u.deckL, u.deckW] = DECKS[Number(v)]!;
        keepPack(u);
        this.draw();
        this.ask();
      }),
      this.group('팔레트', this.value('팔레트의 가로', 'len', 'deckL'), this.value('팔레트의 세로', 'len', 'deckW'), this.value('위로 쌓는 높이', 'len', 'deckH'), this.value('실을 수 있는 무게', 'kg', 'deckKg')),
      hintLine('가로 · 세로 · 쌓는 높이를 넣으면 상자를 팔레트에 놓아 봅니다. 높이에는 팔레트의 두께를 넣지 않습니다.'),
      hintLine(DECK_NOTE),
      hintLine('완충과 판의 두께, 받쳐지는 몫의 처음 값은 앱이 정한 것입니다. 넣은 값은 이 브라우저에 남아 다음에도 씁니다.'),
      this.wrong,
      this.told,
      this.out,
      ...PACK_LIMITS.map((s) => hintLine(s)),
      h('div', { class: 'tree-tools' }, this.button('닫기', () => this.gone(), '상자에 담기를 닫습니다. 넣은 무게와 묶음은 지워집니다.')),
    );
    this.goods();
    if (this.got) this.answer();
  }
  /** 담을 것마다의 줄: 두른 네모와 무게, 눕혀도 되는지 · 위에 얹어도 되는지 */
  private goods(): void {
    const { use: u, host, d } = this;
    const f = host.fmt;
    const t = talkOf(d, f);
    const { kg } = liftTalk(d, f);
    const all = this.pieces.reduce((n, p) => n + p.count, 0);
    const row = (x: { p: Piece; i: number }): HTMLElement => {
      const { p, i } = x;
      const name = pieceName(p, u.what);
      const tick = (label: string, own: string, off: Set<string>): HTMLElement => {
        const box = h('input', { type: 'checkbox', 'aria-label': own }) as HTMLInputElement;
        box.checked = !off.has(p.tag);
        box.addEventListener('change', () => {
          if (box.checked) off.delete(p.tag);
          else off.add(p.tag);
          this.goods();
          this.ask();
          [...this.list.querySelectorAll('input')].find((q) => q.getAttribute('aria-label') === own)?.focus({ preventScroll: true });
        });
        return h('label', { class: 'check' }, box, span(label));
      };
      const size = this.hugs?.[i]?.[this.stands.has(p.tag) ? 1 : 0]?.size;
      const weight = p.no === null ? null : limitField('하나의 무게', ' (kg)', this.typed.has(p.no) ? fieldNum(this.typed.get(p.no)!, 6) : '', this.wrong, (v) => {
        if (v !== null && !(v > 0)) return '0보다 큰 수를 넣으십시오.';
        if (v === null) this.typed.delete(p.no!);
        else this.typed.set(p.no!, v);
        this.weigh();
        return null;
      });
      weight?.querySelector('input')!.setAttribute('aria-label', `하나의 무게 (kg): ${p.tag}. ${name}`);
      return h('div', { role: 'listitem', class: p.kg === null && 'fit-off' },
        h('div', { class: 'prop-row' }, h('span', {}, h('b', { class: 'num' }, p.tag), ' ', p.no === null ? span(name) : fileSpan(name)), h('span', { class: 'chip dim-chip' }, `×${fmtCount(p.count * u.sets)}`)),
        h('div', { class: 'vol-line' }, ...(size ? [num(t.dims(size)), ' · '] : []), p.kg === null ? h('span', { class: 'fit-why' }, p.known > 0 ? `무게를 다 알지 못함: ≥ ${kg(p.known)}` : '무게를 모름') : num(`${p.rough ? '≈ ' : ''}${kg(p.kg)}`)),
        h('div', {}, tick('눕혀도 됨', `눕혀도 됨: ${p.tag}`, this.stands), tick('위에 얹어도 됨', `위에 얹어도 됨: ${p.tag}`, this.tops)),
        ...(weight ? [weight] : []));
    };
    const box = h('details', { open: (this.list.querySelector('details') as HTMLDetailsElement | null)?.open ?? false }, h('summary', {}, span('담을 것마다의 크기와 무게')), ...growList(d, this.grown, 30, this.pieces.map((p, i) => ({ p, i })), h('div', { role: 'list', 'aria-label': '담을 것' }), row, (n) => `그 밖 ${fmtCount(this.pieces.length - n)}줄은 목록에 넣지 않았습니다.`));
    this.list.replaceChildren(h('p', { class: 'move-say' }, span(`담을 것의 갈래 ${fmtCount(this.pieces.length)}개`), ' · ', span(`한 벌의 수 ${fmtCount(all)}개`)), ...(this.pieces.some((p) => p.kg === null) ? [h('p', { class: 'dlg-error' }, '무게를 모르는 것이 있습니다. 그것이 든 상자의 무게 앞에는 ≥를 답니다.')] : []), box);
  }

  // ───────────────────────── 답 ─────────────────────────

  private answer(): void {
    const { got, d, host, sums } = this;
    if (!got) return;
    const f = host.fmt;
    const t = talkOf(d, f);
    const { kg } = liftTalk(d, f);
    const { answer: a, pieces } = got;
    this.out.classList.toggle('wrench-old', !!this.stop);
    const many = a.bins.reduce((n, b) => n + b.spots.length, 0);
    const lost = a.misfits.reduce((n, m) => n + got.job.goods[m.goods]!.count, 0);
    if (!this.stop) this.told.replaceChildren(h('b', {}, a.bins.length ? `상자 ${fmtCount(a.bins.length)}개에 들어감` : '들어가는 것이 없음'), ' · ', span(`넣은 것 ${fmtCount(many)}개`), ...(lost ? [' · ', h('b', { class: 'fit-why' }, `넣지 못한 것 ${fmtCount(lost)}개`)] : []));
    const pallets = palletsOf(got, sums);
    const row = (x: { s: BoxSum; i: number }): HTMLElement => {
      const { s, i } = x;
      const on = this.open === i;
      const b = h('button', { type: 'button', class: 'link-btn', title: '이 상자의 그림을 보고 3D에 세웁니다', ...(on ? { 'aria-current': 'true' } : {}) }, h('b', { class: 'num' }, `${i + 1}.`), ' ', span(`안 치수 ${t.dims(s.box.size)}`));
      b.addEventListener('click', () => {
        this.open = i;
        this.step = Infinity;
        this.seen = true;
        this.answer();
        this.host.drawMarks();
        this.look();
        this.out.querySelector<HTMLElement>('[aria-current]')?.focus({ preventScroll: true });
      });
      const off = s.g ? [s.g[0] - s.box.size[0] / 2, s.g[1] - s.box.size[1] / 2] : null;
      return h('div', { role: 'listitem' },
        h('div', { class: 'prop-row has-vol' }, b, h('span', { class: 'chip dim-chip' }, kgText(s.gross, s, kg))),
        h('div', { class: 'vol-line' }, h('span', {}, `바깥 치수 ${t.dims(s.box.outer)}`), ' · ', h('span', {}, `채운 몫 ${f.num(100 * s.full, 0)}%`), ...(s.box.tare === null ? [' · ', span('빈 상자의 무게를 모름')] : [' · ', span(`빈 상자 ${kg(s.box.tare)}`)])),
        h('div', { class: 'vol-line' }, ...s.holds.flatMap((q, n) => [...(n ? [' · '] : []), h('b', { class: 'num' }, pieces[q.piece]!.tag), num(` ×${fmtCount(q.count)}`)])),
        ...(off && Math.hypot(off[0]! / s.box.size[0], off[1]! / s.box.size[1]) > 0.1 ? [h('div', { class: 'vol-line lift-care' }, `무게중심이 가운데에서 가로 ${t.len(off[0]!)}, 세로 ${t.len(off[1]!)} 비킴`)] : []),
        ...(on ? [this.picture(s, i)] : []));
    };
    const bins = sums.map((s, i) => ({ s, i }));
    this.out.replaceChildren(
      ...(a.bins.length ? [hintLine(...leastText(a).flatMap((q, i) => [...(i ? [' · '] : []), span(q)]))] : []),
      ...a.misfits.map((m) => h('p', { class: 'dlg-error lift-care' }, h('b', { class: 'num' }, pieces[m.goods]!.tag), ' ', ...misfitText(m, got, t, kg).flatMap((q, k) => [...(k ? [' · '] : []), span(q)]))),
      ...growList(d, this.grown, 30, bins, h('div', { role: 'list', 'aria-label': '상자마다' }), row, (n) => `그 밖 ${fmtCount(bins.length - n)}줄은 목록에 넣지 않았습니다.`),
      ...(a.pallets
        ? [
            h('h3', { class: 'fit-kind' }, '팔레트에 놓기'),
            h('p', { class: 'move-say' }, pallets.length ? `팔레트 ${fmtCount(pallets.length)}개` : '팔레트에 드는 상자가 없음'),
            ...a.pallets.misfits.map((m) => h('p', { class: 'dlg-error lift-care' }, `상자 ${fmtCount(m.goods + 1)}: 팔레트의 한도를 넘음`)),
            h('div', { role: 'list', 'aria-label': '팔레트마다' }, ...pallets.map((p, i) => h('div', { role: 'listitem' }, h('div', { class: 'prop-row' }, span(`팔레트 ${fmtCount(i + 1)}: 상자 ${fmtCount(p.spots.length)}개, ${fmtCount(p.tiers)}단`), h('span', { class: 'chip dim-chip' }, kgText(p.kg, { sure: p.sure, rough: false }, kg))), h('div', { class: 'vol-line' }, span(`쌓은 높이 ${t.len(p.high)}`), ' · ', span('놓인 상자'), ' ', num(p.spots.map((q) => q.goods + 1).join(', '))), this.svgOf([got.use.deckL!, got.use.deckW!, p.high], p.spots.map((q) => ({ ...q, goods: q.goods })), p.spots.length, (q) => String(q + 1), `팔레트 ${fmtCount(i + 1)}의 그림`)))),
          ]
        : deckOf(got.use) || !a.bins.length ? [] : [hintLine('팔레트의 크기와 쌓는 높이를 넣으면 상자를 놓는 법도 셈합니다.')]),
      ...(a.bins.length ? [h('div', { class: 'tree-tools' }, this.button('그림과 쪽지 PDF로 저장', () => this.save('pdf')), this.button('엑셀로 저장', () => this.save('xlsx')), this.button('CSV로 저장', () => this.save('csv')))] : []),
    );
  }
  /** 연 상자: 그림과 넣는 차례, 판의 치수 */
  private picture(s: BoxSum, i: number): HTMLElement {
    const got = this.got!;
    const t = talkOf(this.d, this.host.fmt);
    const all = s.bin.spots.length;
    const at = Math.min(this.step, all);
    const go = (to: number, side: string): void => {
      this.step = Math.max(1, Math.min(all, to));
      this.seen = true;
      this.answer();
      this.host.drawMarks();
      const b = this.out.querySelector<HTMLButtonElement>(`[data-step="${side}"]`);
      (b?.disabled ? this.out.querySelector<HTMLElement>('[data-step]:not([disabled])') : b)?.focus({ preventScroll: true });
    };
    const step = (label: string, side: string, to: number): HTMLButtonElement => {
      const b = this.button(label, () => go(to, side));
      b.dataset.step = side;
      b.disabled = to < 1 || to > all;
      return b;
    };
    const layers = layersOf(s.bin, got.use.between / 2);
    const under = layers.filter((v) => v < at).at(-1) ?? 0;
    const over = layers.find((v) => v > at) ?? all + 1;
    const last = s.bin.spots[at - 1]!;
    const panels = got.job.own ? [] : panelRows(got, i);
    return h('div', { class: 'flat-pic' },
      this.svgOf(s.box.size, s.bin.spots, at, (g) => got.pieces[g]!.tag, `상자 ${fmtCount(i + 1)}의 그림`),
      ...(all > 1 ? [h('div', { class: 'tree-tools' }, step('한 켜 아래', 'under', under), step('앞의 것', 'back', at - 1), step('다음 것', 'next', at + 1), step('한 켜 위', 'over', over))] : []),
      h('p', { class: 'hint', role: 'status' }, span(`넣는 차례 ${fmtCount(at)} / ${fmtCount(all)}`), ' · ', h('b', { class: 'num' }, got.pieces[last.goods]!.tag), ' ', span(`안쪽 귀에서 ${last.at.map(t.num).join(', ')}`), ' · ', span(`놓인 크기 ${t.dims(last.size)}`)),
      ...(panels.length ? [h('div', { role: 'list', 'aria-label': '판의 자르는 치수' }, ...panels.map((p) => h('div', { role: 'listitem', class: 'prop-row' }, span(p.name), h('span', { class: 'num' }, `${t.dims(p.size)} ×${fmtCount(p.count)}`))))] : []));
  }
  private svgOf(size: V3, spots: readonly BoxSum['bin']['spots'][number][], upTo: number, tag: (goods: number) => string, label: string): SVGElement {
    const on = spots.slice(0, upTo);
    const p = packPic(size, on);
    const [x0, y0, x1, y1] = p.box;
    const air = 0.03 * Math.max(x1 - x0, y1 - y0);
    const at = ([x, y]: readonly [number, number]): string => `${Number((x - x0 + air).toFixed(3))},${Number((y1 - y + air).toFixed(3))}`;
    const line = (l: readonly [readonly [number, number], readonly [number, number]][], dash: boolean): SVGElement => svg('path', { d: l.map(([a, b]) => `M${at(a)}L${at(b)}`).join(''), fill: 'none', stroke: 'var(--text-dim)', 'stroke-width': 1, 'vector-effect': 'non-scaling-stroke', ...(dash ? { 'stroke-dasharray': '4 3' } : {}) });
    const [W, H] = [x1 - x0 + 2 * air, y1 - y0 + 2 * air];
    const big = 0.045 * Math.max(W, H);
    const fill = ['var(--bg-input)', 'var(--accent-soft)', 'var(--border-soft)'] as const;
    return svg('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': label },
      line(p.back, false),
      ...p.faces.map((q) => svg('polygon', { points: q.pts.map(at).join(' '), fill: fill[q.tone], stroke: 'var(--text)', 'stroke-width': upTo < spots.length && q.spot === upTo - 1 ? 2.5 : 1, 'stroke-linejoin': 'round', 'vector-effect': 'non-scaling-stroke' })),
      ...p.tags.map((q) => {
        const [x, y] = at(q.at).split(',');
        const s = tag(on[q.spot]!.goods);
        const e = svg('text', { x: x!, y: y!, 'text-anchor': 'middle', 'dominant-baseline': 'central', 'font-size': Math.min(big, (1.1 * q.wide) / Math.max(1, 0.6 * s.length)), fill: 'var(--text)' });
        e.textContent = s;
        return e;
      }),
      line(p.front, true));
  }
  private save(what: 'pdf' | 'csv' | 'xlsx'): void {
    const { d, host, got, sums } = this;
    if (!got) return;
    void import('./packpaper').catch(host.fail?.('상자에 담기의 저장 기능을 받지 못했습니다.', () => this.save(what))).then(async (m) => {
      if (!m || d.pack !== this) return;
      const s = { d, got, sums };
      try {
        await host.saveDxf?.(what === 'csv' ? m.packCsv(s, host.fmt) : what === 'xlsx' ? await m.packXlsx(s, host.fmt) : m.packPdf(s, host.fmt));
      } catch (e) {
        if (d.pack === this) host.toast?.([`상자에 담은 것을 저장하지 못했습니다: ${failReason(errorText(e))}`], 'error', 8000);
      }
    });
  }

  // ───────────────────────── 3D ─────────────────────────

  get tagged(): boolean {
    return this.seen && !!this.got?.answer.bins.length;
  }
  private erase(): void {
    if (this.drawn) for (const id of Object.values(IDS)) this.host.viewer?.removeMesh?.(id);
    this.drawn = '';
  }
  /** 상자의 안쪽 귀에서 잰 점(mm) → 장면: 부품들의 오른쪽에 위쪽을 맞춰 세운다 */
  private seat(size: V3): (p: readonly number[]) => V3 {
    const { d, mm } = this;
    const z = this.use.up;
    const x: V3 = Math.abs(z[0]) > 0.5 ? [0, 1, 0] : [1, 0, 0];
    const y: V3 = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
    const { min: lo, max: hi } = d.scene.bounds ?? { min: [0, 0, 0], max: [0, 0, 0] };
    const along = (e: V3, far: boolean): number => e.reduce((n, c, k) => n + c * (c > 0 === far ? hi[k]! : lo[k]!), 0) * mm;
    const o = [along(x, true) + 0.15 * Math.max(...size) + 1, along(y, false), along(z, false)];
    return (p) => [0, 1, 2].map((k) => (x[k]! * (o[0]! + p[0]!) + y[k]! * (o[1]! + p[1]!) + z[k]! * (o[2]! + p[2]!)) / mm) as V3;
  }
  marks(v: Viewer3d): Annotation3d[] {
    const { got, d } = this;
    const live = this.seen && !!got && !spread(d) && this.open < got.answer.bins.length;
    const s = live ? this.sums[this.open]! : null;
    const at = s ? Math.min(this.step, s.bin.spots.length) : 0;
    const key = s ? JSON.stringify([this.open, at, s.box.size, s.bin.spots, got!.use.up]) : '';
    if (key !== this.drawn) {
      this.erase();
      if (s) this.paint(v, s, at);
      this.drawn = key;
    }
    if (!s) return [];
    const go = this.seat(s.box.size);
    const q = s.bin.spots[at - 1]!;
    const a = go(q.at.map((c, k) => c + q.size[k]! / 2));
    return v.project(a)?.onScreen ? [{ kind: 'point', a, label: got!.pieces[q.goods]!.tag }] : [];
  }
  private paint(v: Viewer3d, s: BoxSum, at: number): void {
    const { d, mm } = this;
    const got = this.got!;
    const go = this.seat(s.box.size);
    const meshes = new Map(d.scene.meshes.map((m) => [m.id, m]));
    const spots = s.bin.spots.slice(0, at);
    const tris = spots.reduce((n, q) => n + got.pieces[q.goods]!.ids.reduce((m, id) => m + (meshes.get(id)!.indices?.length ?? meshes.get(id)!.positions.length / 3) / 3, 0), 0);
    /** 부품의 점(파일의 자리, 장면 단위) → 상자 안의 자리 */
    const seats = spots.map((q) => (p: V3): V3 => go(put(inHug(got.hugs[q.goods]!, p.map((c) => c * mm)), got.job.goods[q.goods]!.size, q.turn, q.at)));
    const boxes = tris > HEAVY;
    const paint = (id: string, from: number, to: number, color: Rgba): void => {
      if (to <= from) return;
      const own = spots.slice(from, to).map((q, i) => ({ q, in3d: seats[from + i]!, list: boxes ? [] : got.pieces[q.goods]!.ids.map((x) => meshes.get(x)!) }));
      const pos = new Float32Array(own.reduce((n, x) => n + (boxes ? 108 : x.list.reduce((m, y) => m + 3 * (y.indices?.length ?? y.positions.length / 3), 0)), 0));
      const lines = new Float32Array(own.reduce((n, x) => n + x.list.reduce((m, y) => m + (y.edges?.length ?? 0), 0), 0));
      let [i, j] = [0, 0];
      for (const { q, in3d, list } of own) {
        if (boxes)
          for (const n of [0, 2, 3, 0, 3, 1, 4, 5, 7, 4, 7, 6, 0, 1, 5, 0, 5, 4, 2, 6, 7, 2, 7, 3, 0, 4, 6, 0, 6, 2, 1, 3, 7, 1, 7, 5]) {
            pos.set(go([0, 1, 2].map((k) => q.at[k]! + ((n >> k) & 1 ? q.size[k]! : 0))), i);
            i += 3;
          }
        for (const { matrix: M, origin: o, positions: P, indices: I, edges: E } of list) {
          const spot = (A: ArrayLike<number>, n: number): V3 => {
            const w: V3 = [A[n]! + (o?.[0] ?? 0), A[n + 1]! + (o?.[1] ?? 0), A[n + 2]! + (o?.[2] ?? 0)];
            return in3d(M ? ([0, 1, 2].map((k) => M[k]! * w[0] + M[k + 4]! * w[1] + M[k + 8]! * w[2] + M[k + 12]!) as V3) : w);
          };
          const all = Array.from({ length: P.length / 3 }, (_, n) => spot(P, n * 3));
          for (let n = 0; n < (I?.length ?? all.length); n++, i += 3) pos.set(all[I ? I[n]! : n]!, i);
          for (let n = 0; E && n < E.length; n += 3, j += 3) lines.set(spot(E, n), j);
        }
      }
      v.setMesh?.({ id, positions: pos, edges: lines, color: [...color], triangleEdges: false, fit: false });
      v.setItemLooks?.([[id, { opacity: 1, pickable: false }]]);
    };
    const whole = at >= s.bin.spots.length;
    paint(IDS.had, 0, whole ? at : at - 1, HAD);
    if (!whole) paint(IDS.now, at - 1, at, NOW);
    const [l, w, high] = s.box.size;
    const corner = (n: number): V3 => go([n & 1 ? l : 0, n & 2 ? w : 0, n & 4 ? high : 0]);
    const rim = [[0, 1], [1, 3], [3, 2], [2, 0], [4, 5], [5, 7], [7, 6], [6, 4], [0, 4], [1, 5], [2, 6], [3, 7]].flatMap(([a, b]) => [...corner(a!), ...corner(b!)]);
    v.setMesh?.({ id: IDS.box, positions: new Float32Array(0), edges: Float32Array.from(rim), color: [...WOOD], triangleEdges: false, fit: false });
    v.setItemLooks?.([[IDS.box, { opacity: 1, pickable: false, edgeColor: [...WOOD] }]]);
  }
  /** 연 상자가 화면에 차게 */
  private look(): void {
    const v = this.host.viewer;
    const s = this.sums[this.open];
    if (!v || !s || spread(this.d)) return;
    const go = this.seat(s.box.size);
    const at = Array.from({ length: 8 }, (_, n) => go([n & 1 ? s.box.size[0] : 0, n & 2 ? s.box.size[1] : 0, n & 4 ? s.box.size[2] : 0]));
    const box = { min: [0, 1, 2].map((k) => at.reduce((m, p) => Math.min(m, p[k]!), Infinity)) as V3, max: [0, 1, 2].map((k) => at.reduce((m, p) => Math.max(m, p[k]!), -Infinity)) as V3 };
    const cam = v.getCamera();
    void v.flyTo(cameraLooking(cam, cameraBack(cam), box, v.canvas.clientWidth / Math.max(1, v.canvas.clientHeight)));
  }
}
