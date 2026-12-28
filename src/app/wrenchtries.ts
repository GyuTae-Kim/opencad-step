/**
 * 여러 공구를 한 번에 견주기(613차 — 조일 공구의 칸 wrenchview.ts 안): 넣은 치수, 직접 읽은 규격 · 제품표의 치수, 이름을 붙여 남긴 제 공구를 볼트마다 대어 보고, 공구마다 어느 볼트에 되는지를 한 줄로 보인다.
 * 치수를 고치거나 다시 셈하면 앞의 답은 지운다. 답은 조일 공구의 표(WrenchTable.tried)에도 두어 CSV와 PDF가 함께 적는다(614차 — fastpaper.ts). 갈래의 표는 wrenchkinds.ts, 셈은 wrench.ts의 tryTools(같은 워커)
 */
import type { Fmt } from './display';
import { h } from './dom';
import type { FastTable } from './fastview';
import { hintLine } from './findgroup';
import { fmtCount } from './format';
import { fileSpan } from './ftext';
import { boltTags, sayText, talkOf, TRY_NOTES, type Tried, triedSize } from './wrenchask';
import { type Kind, keepOwn, kindsOf, OWN_DIMS, ownTools, tallies } from './wrenchkinds';
import type { InSize, OutSize, Tools, Trial, TrySay, WrenchAsk } from './wrench';

const span = (s: string): HTMLElement => h('span', {}, s);

/** 칸이 묻는 것: 지금의 공구와 물음, 화면의 단위, 이 공구의 치수를 넣기 */
export interface TriesHost {
  tools(): Tools;
  readonly mm: number;
  readonly t: FastTable;
  fmt(): Fmt;
  ask(): WrenchAsk | null;
  use(k: Kind): void;
  /** 견준 답을 표에 둔다(null이면 지운다) */
  keep(x: Tried | null): void;
  /** 워커에 묻고, 멈추는 함수를 돌려준다 */
  send(trials: readonly Trial[], got: (says: TrySay[][]) => void, fail: (why: string) => void): () => void;
}
const few = (l: readonly string[]): string => (l.length > 12 ? `${l.slice(0, 12).join(', ')} …` : l.join(', '));

export class Tries {
  readonly el = h('details', { class: 'wrench-tries' }, h('summary', {}, span('여러 공구를 한 번에 견주기')));
  private readonly body = h('div', {});
  private own = ownTools();
  private stop: (() => void) | null = null;
  private got: Tried | null = null;
  private error = '';
  constructor(private readonly on: TriesHost) {
    this.el.append(this.body);
    this.el.addEventListener('toggle', () => {
      if (!this.body.firstChild) this.draw();
    });
  }
  /** 치수를 고쳤거나 다시 셈했다: 앞의 답은 이제 틀리다 */
  clear(): void {
    this.halt();
    this.on.keep((this.got = null));
    this.error = '';
    this.draw();
  }
  halt(): void {
    this.stop?.();
    this.stop = null;
  }
  /** 누른 단추가 다시 그려져 없어졌다: 대어 보는 단추로 */
  private back(): void {
    this.body.querySelector<HTMLElement>('.wrench-go button')?.focus({ preventScroll: true });
  }
  private kinds(): Kind[] {
    return kindsOf(this.on.tools(), this.own).flatMap((g) => g.list);
  }
  private run(): void {
    const ask = this.on.ask();
    if (!ask) return;
    this.halt();
    this.on.keep((this.got = null));
    this.error = '';
    const list = this.kinds();
    const trials = list.map(({ tool, key, dims }): Trial => ({ tool, key, dims }));
    const done = (): void => {
      this.stop = null;
      this.draw();
      this.back();
    };
    const end = this.on.send(
      trials,
      (says) => {
        this.on.keep((this.got = { kinds: list, says }));
        done();
      },
      (why) => {
        this.error = why;
        done();
      },
    );
    if (!this.error) this.stop = end;
    this.draw();
  }

  private draw(): void {
    // 접힌 동안에는 비워 두고, 펼칠 때 짓는다
    if (!this.el.open) return this.body.replaceChildren();
    const f = this.on.fmt();
    const len = (v: number): string => f.len(v / this.on.mm);
    const groups = kindsOf(this.on.tools(), this.own);
    const k = talkOf(f, this.on.mm);
    const told = this.got && tallies(this.got.says, this.got.kinds.length, boltTags(this.on.t), this.on.ask()?.joints.map((j) => j.ends.length) ?? [], ({ say }) => sayText({ ...say, fix: [] }, k));
    let no = 0;
    const row = (k: Kind, i: number): HTMLElement => {
      const v = triedSize(this.on.tools(), k);
      const size = k.tool === 'socket' ? [`Ø${len(v.wide)}`, len(v.long)] : k.tool === 'spanner' ? [len(v.arm), len(v.thick)] : [len(v.long), len(v.short)];
      const t = told?.[i];
      const all = t ? t.yes.length + t.hold.length + t.no.reduce((n, q) => n + q.tags.length, 0) : 0;
      const use = h('button', { type: 'button', class: 'btn small' }, '이 치수로 넣기');
      use.addEventListener('click', () => {
        this.on.use(k);
        this.back();
      });
      const gone = h('button', { type: 'button', class: 'btn small' }, '지우기');
      gone.addEventListener('click', () => {
        this.own = this.own.filter((_, q) => q !== k.own);
        keepOwn(this.own);
        this.clear();
        this.back();
      });
      return h('div', { role: 'listitem', class: t && !t.yes.length && 'fit-off' },
        h('div', { class: 'prop-row' }, h('span', {}, h('b', {}, k.own === undefined ? span(k.name) : fileSpan(k.name)), ' ', h('span', { class: 'num hint' }, size.join(' × '))), t ? h('span', { class: 'chip dim-chip' }, `됨 ${fmtCount(t.yes.length)} / ${fmtCount(all)}`) : ''),
        ...(t
          ? [
              ...(t.yes.length && t.yes.length < all ? [h('div', { class: 'vol-line' }, span('들어가고 돎:'), ' ', h('span', { class: 'num' }, few(t.yes)))] : []),
              ...(t.hold.length ? [h('div', { class: 'vol-line' }, span('잡을 수만 있음:'), ' ', h('span', { class: 'num' }, few(t.hold)))] : []),
              ...t.no.slice(0, 4).map((q) => h('div', { class: 'vol-line wrench-why' }, h('b', { class: 'num' }, few(q.tags)), ' — ', span(q.why))),
              ...(t.no.length > 4 ? [h('div', { class: 'vol-line' }, `그 밖 ${fmtCount(t.no.length - 4)}개는 목록에 넣지 않았습니다.`)] : []),
            ]
          : []),
        ...(k.now ? [] : [h('div', { class: 'tree-tools' }, use, ...(k.own === undefined ? [] : [gone]))]),
      );
    };
    const go = h('button', { type: 'button', class: 'btn small' }, this.stop ? '멈추기' : '한 번에 대어 보기');
    go.addEventListener('click', () => {
      if (!this.stop) return this.run();
      this.halt();
      this.draw();
      this.back();
    });
    const two = this.on.t.joints.length && this.got && this.on.ask()?.joints.some((j) => j.ends.length > 1);
    this.body.replaceChildren(
      hintLine(TRY_NOTES.how),
      h('div', { class: 'tree-tools wrench-go' }, go, ...(this.stop ? [' ', h('span', { class: 'hint', role: 'status' }, '대어 보는 중…')] : [])),
      ...(this.error ? [h('p', { class: 'dlg-error', role: 'alert' }, this.error)] : []),
      ...(two ? [hintLine(TRY_NOTES.two)] : []),
      ...groups.flatMap(({ side, key, list, read }) => [
        h('p', { class: 'hint' }, side === 'out' ? `맞변 ${len(Number(key))}의 소켓과 스패너` : `맞변 ${len(Number(key))}의 육각 렌치`),
        h('div', { class: 'wrench-kinds', role: 'list', 'aria-label': side === 'out' ? `맞변 ${len(Number(key))}의 소켓과 스패너` : `맞변 ${len(Number(key))}의 육각 렌치` }, ...list.map((k) => row(k, no++))),
        ...(read ? [] : [hintLine('이 맞변은 규격과 제품표의 치수를 읽지 못해 넣은 값과 제 공구만 견줍니다.')]),
      ]),
      ...(groups.length ? [this.adder(groups)] : []),
      ...(groups.some((g) => g.side === 'out' && g.read)
        ? [hintLine(TRY_NOTES.socket), hintLine(TRY_NOTES.spanner)]
        : []),
      ...(told ? [hintLine('견준 답은 조일 공구 CSV와 체결 부품 표 PDF에도 적습니다.')] : []),
    );
  }
  /** 지금 넣은 치수를 이름을 붙여 남긴다 */
  private adder(groups: ReturnType<typeof kindsOf>): HTMLElement {
    const f = this.on.fmt();
    const name = h('input', { type: 'text', class: 'dlg-input', maxlength: '60', autocomplete: 'off' });
    const pick = h('select', { class: 'dlg-select' });
    groups.forEach(({ side, key }, i) => {
      const at = f.len(Number(key) / this.on.mm);
      for (const [tool, label] of side === 'in' ? ([['key', `맞변 ${at}의 육각 렌치`]] as const) : ([['socket', `맞변 ${at}의 소켓`], ['spanner', `맞변 ${at}의 스패너`]] as const)) pick.append(h('option', { value: `${i}:${tool}` }, label));
    });
    const wrong = h('p', { class: 'dlg-error', role: 'alert', hidden: true });
    const put = h('button', { type: 'button', class: 'btn small' }, '제 공구로 남기기');
    put.addEventListener('click', () => {
      const text = name.value.trim();
      wrong.hidden = !!text;
      if (!text) {
        wrong.textContent = '공구의 이름을 넣으십시오.';
        name.focus({ preventScroll: true });
        return;
      }
      const [i, tool] = pick.value.split(':') as [string, Trial['tool']];
      const { key } = groups[Number(i)]!;
      const x = this.on.tools()[tool === 'key' ? 'in' : 'out'][key]! as OutSize & InSize;
      this.own = [...this.own, { tool, key, name: text, dims: Object.fromEntries(OWN_DIMS[tool].map((k) => [k, x[k]])) }];
      keepOwn(this.own);
      this.clear();
      this.back();
    });
    return h('div', { class: 'wrench-own' }, h('p', { class: 'hint' }, '재어 넣은 치수를 이름을 붙여 이 브라우저에 남깁니다.'), h('div', { class: 'fit-limits' }, h('label', { class: 'fit-field' }, span('제 공구의 이름'), name), h('label', { class: 'fit-field' }, span('어느 공구'), pick)), wrong, h('div', { class: 'tree-tools' }, put));
  }
}
