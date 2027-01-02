/**
 * 「여러 가닥의 배선」 칸(628차 — 호스와 케이블의 조각에 들어 있다): 끝의 이름과 가닥의 표를 받아, 가닥마다 지나는 길과 자를 길이, 토막마다 지나는 가닥과 묶음의 지름, 끝마다 모이는 가닥을 보인다.
 * 물음과 말은 wiresask.ts, 셈은 워커(hosenear.ts → wires.ts), 파일은 hosepaper.ts. 가닥을 누르면 3D에서 지나는 길이 밝아진다
 */
import { selectRow } from './dialog';
import { h } from './dom';
import { hintLine } from './findgroup';
import { fmtCount } from './format';
import { fileSpan, isolateText } from './ftext';
import type { Run, Talk } from './hoseask';
import { pickFile } from './infoview';
import { errorText, failReason } from './protocol';
import type { NetDone } from './wires';
import { BAD_ROW, type BadRow, byComma, type Harness, judgeNet, kinkSaid, NET_LIMITS, netHead, type NetSaid, readWires, sizeText, termsOf, WIRE_CUT_NOTE, type WireSaid, wiresText } from './wiresask';
import { readCsv, readTable } from './xlsx';

/** 호스의 묶음이 건네는 것 */
export interface WireHost {
  readonly harness: Harness;
  /** mm 하나가 화면 단위로 얼마인지 */
  readonly k: number;
  readonly unit: string;
  readonly touch: boolean;
  runs(): readonly Run[];
  title(i: number): string;
  net(): NetDone | null;
  waiting(): boolean;
  talk(): Talk;
  field(label: string, kind: 'share', get: () => number | null, put: (v: number | null) => void): HTMLElement;
  /** 넣은 것이 바뀌었다: 남기고 다시 셈한다 */
  changed(): void;
  /** 3D를 다시 그리고, 토막들이 보이게 */
  drawn(parts: readonly number[] | null): void;
  button(label: string, run: () => void, title?: string): HTMLButtonElement;
  save(): void;
}
const span = (s: string): HTMLElement => h('span', {}, s);
const num = (s: string): HTMLElement => h('span', { class: 'num' }, s);
/** 사람이 적은 이름: 방향을 가두고, 번역하지 않는다 */
const own = (s: string): HTMLElement => h('b', {}, fileSpan(s));

export class WirePane {
  readonly el = h('div', { class: 'hose-wires' });
  /** 누른 가닥이나 토막. 3D에서 밝힌다 */
  private lit: { wire: number } | { part: number } | null = null;
  said: NetSaid | null = null;
  private readonly top = h('div', {});
  private readonly out = h('div', {});
  private readonly wrong = h('p', { class: 'dlg-error', role: 'alert', hidden: true });
  private topKey = '';
  /** 읽지 못한 줄이 있어 아직 넣지 않은 글 */
  private draft: string | null = null;
  /** 파일을 고를 때마다 하나씩: 앞 파일의 표가 뒤늦게 들어오지 않게 */
  private turn = 0;
  constructor(private readonly host: WireHost) {}

  /** 밝힐 토막들 */
  litParts(): Set<number> {
    const { lit, said } = this;
    return new Set(!lit || !said ? [] : 'part' in lit ? [lit.part] : (said.wires[lit.wire]?.parts ?? []));
  }
  update(): void {
    const { host } = this;
    const net = host.net();
    this.said = net && host.harness.wires.length ? judgeNet(host.runs(), host.harness, net) : null;
    if (this.lit && (!this.said || ('wire' in this.lit ? this.lit.wire >= this.said.wires.length : this.lit.part >= this.said.parts.length))) this.lit = null;
    this.show();
  }
  private show(): void {
    const { host } = this;
    if (!this.el.childElementCount) this.el.append(h('h3', { class: 'fit-kind' }, '여러 가닥의 배선'), this.top, this.wrong, this.out);
    const terms = termsOf(host.runs());
    const active = document.activeElement as HTMLElement | null;
    const held = this.top.contains(active) ? active!.dataset.key : undefined;
    const key = JSON.stringify([terms.map((t) => [t.tag, t.name, t.twice, t.at.map((a) => [host.title(a.run), a.end])]), host.harness, host.unit, host.k]);
    if (key !== this.topKey) {
      this.topKey = key;
      this.top.replaceChildren(...this.head(terms));
      if (held) this.top.querySelector<HTMLElement>(`[data-key="${CSS.escape(held)}"]`)?.focus({ preventScroll: true });
    }
    const was = this.out.contains(active) ? active!.dataset.key : undefined;
    this.out.replaceChildren(...this.answer());
    if (was) this.out.querySelector<HTMLElement>(`[data-key="${CSS.escape(was)}"]`)?.focus({ preventScroll: true });
  }

  // ───────────────────────── 넣는 것 ─────────────────────────

  private head(terms: ReturnType<typeof termsOf>): HTMLElement[] {
    const { host } = this;
    const say = hintLine('한 줄에 여러 가닥이 함께 가다 갈라지면, 가지가 될 줄의 끝을 「다른 줄에 붙이기」로 줄기에 붙이고 가닥을 표에 적으십시오. 가닥마다 자를 길이와 토막마다 묶음의 지름을 냅니다.');
    if (terms.length < 2) return [say, hintLine('줄의 두 끝을 고르면 여기에 끝의 이름이 나옵니다.')];
    const rows = terms.flatMap((t) => t.at.map((a) => {
      const input = h('input', { type: 'text', class: 'dlg-input', value: t.tag, autocomplete: 'off', spellcheck: 'false', maxlength: '40', 'data-key': `tag${a.run}-${a.end}` }) as HTMLInputElement;
      input.addEventListener('change', () => this.rename(a.run, a.end, input.value.trim()));
      return h('label', { class: 'fit-field' }, h('span', {}, span(host.title(a.run)), ' ', span(a.end ? '뒤 끝' : '첫 끝'), ' · ', fileSpan(t.name), ...(t.twice ? [' · ', h('span', { class: 'fit-why' }, '같은 이름이 다른 자리에도 있음')] : [])), input);
    }));
    const box = h('textarea', { class: 'dlg-input insp-general', rows: '5', spellcheck: 'false', placeholder: 'W1; E1; E2; 1.8; 10\nW2; E1; E3; 2.4', 'aria-label': '가닥의 표', 'data-key': 'table' }) as HTMLTextAreaElement;
    box.value = this.draft ?? wiresText(host.harness.wires, host.k);
    box.addEventListener('change', () => this.take(readCsv(box.value.replace(/\n+$/, '')), byComma(box.value), box.value));
    return [say, h('h4', { class: 'fit-kind' }, '끝의 이름'), h('div', { class: 'fit-limits', role: 'group', 'aria-label': '끝의 이름' }, ...rows),
      h('h4', { class: 'fit-kind' }, '가닥의 표'), box,
      hintLine(`한 줄에 한 가닥씩 이름; 첫 끝; 뒤 끝; 바깥 지름; 굽힘 반지름을 적습니다. 지름과 반지름은 비워도 되지만, 그것이 드는 답은 나오지 않습니다. 스프레드시트에서 복사해 붙여 넣어도 됩니다.`),
      ...(host.unit ? [hintLine(`길이의 단위는 ${host.unit}입니다. 굽힘 반지름은 굽은 안쪽에서 잰 값으로 봅니다.`)] : []),
      h('div', { class: 'tree-tools' }, host.button('CSV나 엑셀에서 넣기…', () => pickFile(this.el, host.touch, (f) => void this.load(f), '.csv,.xlsx,.txt,text/csv'), '표 파일의 첫 장을 읽어 가닥의 표를 바꿉니다')),
      this.adder(terms.map((t) => t.tag)),
      h('div', { class: 'fit-limits' }, host.field('가닥의 여유', 'share', () => host.harness.spare, (v) => void (host.harness.spare = v)))];
  }
  /** 한 가닥씩 더하는 칸 */
  private adder(tags: readonly string[]): HTMLElement {
    const { host } = this;
    const pick = { from: tags[0]!, to: tags[1]! };
    const text = (label: string, more: Record<string, string> = {}): HTMLInputElement => h('input', { type: 'text', class: 'dlg-input', autocomplete: 'off', spellcheck: 'false', maxlength: '40', 'aria-label': label, 'data-key': label, ...more }) as HTMLInputElement;
    const [name, od, bend] = [text('더할 가닥의 이름'), text('더할 가닥의 바깥 지름', { inputmode: 'decimal' }), text('더할 가닥의 굽힘 반지름', { inputmode: 'decimal' })];
    const cell = (label: string, el: HTMLElement): HTMLElement => h('label', { class: 'fit-field' }, span(label), el);
    const at = (key: 'from' | 'to', label: string): HTMLElement => {
      const row = selectRow(label, tags.map((t): [string, string] => [t, isolateText(t)]), pick[key], (v) => void (pick[key] = v));
      const el = row.querySelector('select')!;
      el.setAttribute('aria-label', key === 'from' ? '더할 가닥의 첫 끝' : '더할 가닥의 뒤 끝');
      el.dataset.key = `add-${key}`;
      el.setAttribute('data-i18n-skip', '');
      return row;
    };
    const add = host.button('가닥 더하기', () => {
      const { wires, bad } = readWires([[name.value, pick.from, pick.to, od.value, bend.value]], 1 / host.k, false);
      if (bad.length) return this.complain([span(BAD_ROW[bad[0]!.why])]);
      if (this.draft !== null) return this.complain([span('표에 읽지 못한 줄이 있습니다. 먼저 고치십시오.')]);
      this.complain(null);
      host.harness.wires.push(...wires);
      host.changed();
    });
    return h('div', { role: 'group', 'aria-label': '한 가닥 더하기' }, h('h4', { class: 'fit-kind' }, '한 가닥 더하기'), at('from', '첫 끝'), at('to', '뒤 끝'), h('div', { class: 'fit-limits' }, cell('이름', name), cell('바깥 지름', od), cell('굽힘 반지름', bend)), h('div', { class: 'tree-tools' }, add));
  }
  private complain(why: (Node | string)[] | null): void {
    this.wrong.hidden = !why;
    this.wrong.replaceChildren(...(why ?? []));
  }
  /** 끝의 이름을 바꾸면 그 끝을 가리키던 가닥도 따라 바꾼다. 같은 이름이 둘이던 것은 어느 것의 가닥인지 모르므로 그대로 둔다 */
  private rename(run: number, end: 0 | 1, to: string): void {
    const { host } = this;
    const r = host.runs()[run]!;
    const e = end ? r.to! : r.from!;
    const was = termsOf(host.runs()).find((t) => t.tag === e.tag);
    if (!to) {
      this.topKey = '';
      this.complain([span('끝의 이름을 비울 수 없습니다.')]);
      return this.show();
    }
    this.complain(null);
    // 한 커넥터에서 나가는 줄이 여럿이면 함께
    for (const a of was && !was.twice ? was.at : [{ run, end }]) {
      const x = host.runs()[a.run]!;
      (a.end ? x.to! : x.from!).tag = to;
    }
    if (was && !was.twice) for (const w of host.harness.wires) {
      if (w.from === was.tag) w.from = to;
      if (w.to === was.tag) w.to = to;
    }
    host.changed();
  }
  /** 표의 줄들을 넣는다. 하나라도 읽지 못하면 넣지 않는다 */
  private take(rows: readonly (readonly string[])[], comma: boolean, text: string | null): void {
    const { host } = this;
    const { wires, bad } = readWires(rows, 1 / host.k, comma);
    if (bad.length) {
      this.draft = text;
      // 까닭마다 줄의 번호를 모아
      const why = [...new Set(bad.map((b: BadRow) => b.why))];
      this.complain([span('읽지 못한 줄이 있어 표를 넣지 않았습니다.'), ' ', ...why.flatMap((w, i) => { const at = bad.filter((b) => b.why === w).map((b) => fmtCount(b.row)); return [...(i ? [' · '] : []), span(`읽지 못한 줄: ${at.slice(0, 12).join(', ')}${at.length > 12 ? ' …' : ''}`), ' ', span(BAD_ROW[w])]; })]);
      // 낡은 답을 보이지 않는다
      if (text !== null) {
        this.said = null;
        this.lit = null;
        this.out.replaceChildren();
        host.drawn(null);
      }
      return;
    }
    this.draft = null;
    this.complain(null);
    host.harness.wires = wires;
    this.topKey = '';
    host.changed();
  }
  private async load(f: File): Promise<void> {
    const turn = ++this.turn;
    try {
      const bytes = new Uint8Array(await f.arrayBuffer());
      const table = (await readTable(bytes)).find((t) => t.rows.some((r) => r.some((c) => c.trim())));
      // 읽는 사이 다른 파일을 골랐거나 묶음을 닫았다
      if (turn !== this.turn || !this.el.isConnected) return;
      if (!table) return this.complain([span('표에 가닥이 없습니다.')]);
      this.take(table.rows, !(bytes[0] === 0x50 && bytes[1] === 0x4b) && byComma(new TextDecoder().decode(bytes.subarray(0, 4096))), null);
    } catch (e) {
      if (turn === this.turn) this.complain([span(`표를 읽지 못했습니다: ${failReason(errorText(e))}`)]);
    }
  }

  // ───────────────────────── 답 ─────────────────────────

  private press(lit: NonNullable<WirePane['lit']>): void {
    const same = JSON.stringify(lit) === JSON.stringify(this.lit);
    this.lit = same ? null : lit;
    this.show();
    this.host.drawn(same ? null : [...this.litParts()]);
  }
  /** 매듭들을 이은 글 */
  private way(s: NetSaid, knots: readonly number[]): (Node | string)[] {
    return knots.flatMap((k, i) => { const x = s.knots[k]!; return [...(i ? [' → '] : []), x.own ? fileSpan(x.text) : span(x.text)]; });
  }
  private name(w: WireSaid): HTMLElement {
    return w.wire.name ? own(w.wire.name) : h('b', {}, `가닥 ${fmtCount(w.no)}`);
  }
  private answer(): HTMLElement[] {
    const { host, said: s, lit } = this;
    if (!host.harness.wires.length || this.draft !== null) return [];
    if (host.waiting()) return [h('p', { class: 'hint', role: 'status' }, '계산 중…')];
    if (!s) return [h('p', { class: 'hint', role: 'status' }, '줄의 두 끝을 고르면 가닥의 길을 냅니다.')];
    const t = host.talk();
    const row = (on: boolean, key: string, name: Node[], value: string, press: () => void, ...under: (Node | string)[][]): HTMLElement => {
      const b = h('button', { type: 'button', class: `link-btn${on ? ' sel' : ''}`, 'data-key': key, 'aria-pressed': String(on), title: '누르면 3D에서 지나는 데가 밝아집니다' }, ...name);
      b.addEventListener('click', press);
      return h('div', { role: 'listitem' }, h('div', { class: 'prop-row has-vol' }, b, h('b', { class: 'num' }, value)), ...under.map((l) => h('div', { class: 'vol-line' }, ...l)));
    };
    const wire = (w: WireSaid, i: number): HTMLElement => {
      if (w.why) return h('div', { role: 'listitem', class: 'fit-off' }, h('div', { class: 'prop-row' }, this.name(w), h('b', { class: 'num' }, '—')), h('div', { class: 'vol-line' }, h('span', { class: 'fit-why' }, span(w.why), ...(w.tag ? [' ', own(w.tag)] : []))));
      return row(!!lit && 'wire' in lit && lit.wire === i, `wire${i}`, [this.name(w)], w.cut === null ? '—' : t.up(w.cut), () => this.press({ wire: i }), [span('지나는 길'), ' ', num(t.up(w.long!)), ' · ', ...this.way(s, w.knots)], ...w.kinks.flatMap((k) => kinkSaid(k, t).map((x) => [h('span', { class: x.bad ? 'fit-why' : '' }, ...this.way(s, k.knots), ' · ', span(x.text))])));
    };
    const part = (p: NetSaid['parts'][number], i: number): HTMLElement => {
      const { hi, lo } = sizeText(p.part, t);
      const under: (Node | string)[][] = [[h('span', {}, host.title(p.part.line)), ' · ', span('길이'), ' ', num(t.up(p.part.b - p.part.a)), ' · ', span(`가닥 ${fmtCount(p.part.wires.length)}개`)]];
      if (p.part.wires.length) under.push([span('들어가는 지름'), ' ', num(hi ?? '—'), ...(lo ? [' · ', span('이보다 작을 수는 없는 지름'), ' ', num(lo)] : [])]);
      if (p.tight) under.push([h('span', { class: 'fit-why' }, span(`묶음의 굽은 안쪽 반지름 ${t.down(p.inner!)}: 가닥의 굽힘 반지름 ${t.near(p.need!)}보다 급합니다`))]);
      for (const x of p.why) under.push([h('span', { class: 'fit-why' }, span(x))]);
      return row(!!lit && 'part' in lit && lit.part === i, `part${i}`, this.way(s, [p.part.u, p.part.v]) as Node[], hi ? `Ø${hi}` : p.part.wires.length || p.part.maybe.length ? '—' : '', () => this.press({ part: i }), ...under);
    };
    const save = host.button('가닥의 표 CSV로 저장', () => host.save());
    return [
      h('p', { class: `move-say${s.lost || s.bent || s.cramped ? ' bad' : ''}`, role: 'status' }, h('b', {}, netHead(s))),
      ...s.blank.map((x) => hintLine(x)),
      ...s.twins.map((x) => h('p', { class: 'hint' }, span('이름이 같은 가닥이 있습니다. 따로 세었습니다:'), ' ', own(x.name), ` ×${fmtCount(x.many)}`)),
      h('h4', { class: 'fit-kind' }, '가닥마다 자를 길이'),
      h('div', { role: 'list', 'aria-label': '가닥마다 자를 길이' }, ...s.wires.map(wire)),
      ...(s.wires.some((w) => w.cut !== null) ? [hintLine(WIRE_CUT_NOTE)] : []),
      h('h4', { class: 'fit-kind' }, '토막마다 묶음의 지름'),
      h('div', { role: 'list', 'aria-label': '토막마다 묶음의 지름' }, ...s.parts.map(part)),
      h('h4', { class: 'fit-kind' }, '끝마다 모이는 가닥'),
      h('div', { role: 'list', 'aria-label': '끝마다 모이는 가닥' }, ...s.ends.map((e) => h('div', { role: 'listitem' }, h('div', { class: 'prop-row' }, own(e.term.tag), h('b', { class: 'num' }, fmtCount(e.wires.length))), h('div', { class: 'vol-line' }, fileSpan(e.term.name), ...(e.wires.length ? [' · ', ...e.wires.flatMap((w, i) => [...(i ? [' · '] : []), this.name(s.wires[w]!)])] : []))))),
      ...NET_LIMITS.map((x) => hintLine(x)),
      h('div', { class: 'tree-tools' }, save),
    ];
  }
}
