/**
 * 부품 도면 한 벌의 대화 상자(590차 — 「부품 도면 한 벌…」을 누를 때 받는 조각): 부품표의 종류마다 도면 한 쪽씩을 PDF 하나나 DXF 묶음으로. 넣을 부품을 고르고, 몇 쪽 얼마쯤 걸릴지 말하고, 그리는 동안 나아간 만큼을 보인다(그리는 일은 setjob.ts).
 *
 * - 처음에 켜 둔 것은 고른 부품, 고른 것이 없으면 보이는 부품이다. 볼트처럼 사는 부품을 이름으로 짐작해 빼지는 않는다. 대신 이름이 같은 종류는 한 줄이고, 이름으로 찾아 나온 줄을 한꺼번에 끌 수 있다
 * - 595차: 앞 판을 고르면(revisefield.ts) 다시 내야 하는 부품만 켜고, 줄마다 무엇이 바뀌었는지를 적는다
 * - 그리는 도중에 멈추면 그때까지 그린 것을 저장하고, 창을 닫으면 아무것도 남기지 않는다
 */
import type { FaceSurfacePayload } from '../facesurf';
import { kindRows } from './bom';
import { closeDialog, openDialog, selectRow } from './dialog';
import type { Fmt } from './display';
import { selectionItemIds, type StepDoc } from './doc';
import { h, icon } from './dom';
import { memory as press } from './flatjob';
import { fmtCount } from './format';
import { isolateText } from './ftext';
import { growList } from './panelview';
import { PAPERS } from './paper';
import { errorText, failReason } from './protocol';
import { makeSet, type SetFile, type SetJob, type SetKind, type SetOptions, titleOf, weigh } from './setjob';
import { redrawn, revisionFor, STATES } from './revise';
import { type ReviseHost, reviseField } from './revisefield';
import { warningNodes } from './warnparts';

/** 앱이 넘기는 것 */
export interface SetHost extends ReviseHost {
  readonly doc: StepDoc | null;
  readonly fmt: Fmt;
  isVisible(id: string): boolean;
  saveDxf(x: SetFile): Promise<void>;
  /** 면 표에 식이 없는 곡면(없는 문서면 null) */
  surfacesOf(d: StepDoc): Promise<FaceSurfacePayload | null> | null;
  /** 부피 적분이 끝나기를 기다린다: 부품의 번호와 질량이 부품표 CSV와 같게. 그사이 다른 문서를 열었으면 거짓 */
  measured(d: StepDoc, why: string): Promise<boolean>;
}

/** 이 창에서 기억하는 것 */
const memory: SetOptions = { how: 'third', file: 'pdf', paper: '', flat: true, inside: 'auto', all: true };
/** 한 번에 그리는 줄의 수(나머지는 「N줄 더 보기」) */
const ROWS = 200;

/** 걸릴 시간을 사람이 읽는 꼴로 */
export function lasting(seconds: number): string {
  if (seconds < 10) return '10초 안쪽';
  if (seconds <= 50) return `약 ${fmtCount(Math.ceil(seconds / 10) * 10)}초`;
  return `약 ${fmtCount(Math.max(1, Math.round(seconds / 60)))}분`;
}

export async function openSet(host: SetHost, d: StepDoc): Promise<void> {
  if (!(await host.measured(d, '부피를 구하는 중입니다 — 끝나면 부품 도면의 창을 엽니다.'))) return;
  const chosen = new Set(selectionItemIds(d));
  const solid = new Map(d.scene.meshes.map((m) => [m.id, m]));
  const all = kindRows(d).map((row): SetKind => {
    const places = row.places.filter((p) => p.ids.some((id) => (solid.get(id)?.positions.length ?? 0) >= 9));
    const on = places.some((p) => p.ids.some((id) => (chosen.size ? chosen.has(id) : host.isVisible(id))));
    return { row: { ...row, places }, title: titleOf(row), on };
  });
  let rev = revisionFor(d);
  /** 앞 판을 고르면 다시 내야 하는 것만, 빼면 처음대로 */
  const first = new Map(all.map((k) => [k, k.on]));
  const choose = (): void => { for (const k of all) k.on = rev ? k.row.places.length > 0 && redrawn(rev.kinds.get(k.row.no)) : first.get(k)!; };
  choose();
  const can = all.filter((k) => k.row.places.length);
  if (!can.length) {
    openDialog('부품 도면 한 벌', [h('p', { class: 'dlg-text' }, '도면을 그릴 부품이 없습니다. 형상이 든 제품 구조가 있어야 부품마다 그립니다.')], { cls: 'flat' });
    return;
  }
  /** 이름이 같은 종류들이 한 줄 */
  const groups = [...can.reduce((m, k) => m.set(k.title, [...(m.get(k.title) ?? []), k]), new Map<string, SetKind[]>())].map(([name, list]) => ({ name, list, key: `${name} ${list.map((k) => k.row.no).join(' ')}`.toLowerCase() }));
  const cost = new Map(can.map((k) => [k, weigh(k.row.places[0]!.ids.flatMap((id) => solid.get(id) ?? []))]));

  let job: SetJob | null = null;
  const dlg = openDialog('부품 도면 한 벌', [], { cls: 'flat set', onClose: () => (job?.cancel(), was.stop()) });
  const box = dlg.el.querySelector('.dlg-body')!;

  // ── 부품 고르기 ──
  const say = h('p', { class: 'dlg-text set-say', role: 'status' });
  const go = h('button', { type: 'button', class: 'btn primary' }, icon('image', 16), h('span', {}, '도면 저장'));
  const wrong = h('p', { class: 'dlg-error', role: 'alert', hidden: true });
  const count = (): void => {
    const on = can.filter((k) => k.on);
    go.disabled = !on.length;
    const long = lasting(on.reduce((n, k) => n + cost.get(k)!, 0) / 1000);
    const words = memory.file === 'pdf' ? `적어도 ${fmtCount(on.length + 1)}쪽` : `적어도 DXF ${fmtCount(on.length)}개`;
    say.replaceChildren(...(on.length ? [h('span', {}, `켠 부품 ${fmtCount(on.length)}종`), ' · ', h('span', {}, words), ' · ', h('span', {}, long)] : [h('span', {}, '켠 부품이 없습니다.')]));
  };
  const rows = h('div', { class: 'set-rows' });
  let found = groups;
  /** 「N줄 더 보기」로 늘린 줄 수(찾는 글마다) */
  let shown = new WeakMap<StepDoc, number>();
  /** 앞 판과 견준 갈래(그대로인 것은 적지 않는다) */
  const tagsOf = (kinds: readonly SetKind[]): HTMLElement[] => {
    const states = new Set(kinds.flatMap((k) => rev?.kinds.get(k.row.no)?.state ?? []).filter((x) => x !== 'same'));
    return [...states].map((x) => h('span', { class: 'set-state' }, STATES[x]));
  };
  const line = ({ name, list: kinds }: (typeof groups)[number]): HTMLElement => {
    const cb = h('input', { type: 'checkbox' });
    const on = kinds.filter((k) => k.on).length;
    cb.checked = on > 0;
    cb.indeterminate = on > 0 && on < kinds.length;
    cb.addEventListener('change', () => {
      for (const k of kinds) k.on = cb.checked;
      count();
    });
    const no = kinds.slice(0, 3).map((k) => k.row.no).join(', ') + (kinds.length > 3 ? ' …' : '');
    const tags = tagsOf(kinds);
    return h('li', tags.length ? { class: 'set-told' } : {}, h('label', { class: 'set-row' }, cb, h('span', { class: 'set-no num' }, no), name ? h('span', { class: 'set-name', 'data-i18n-ui': '' }, isolateText(name)) : h('span', { class: 'set-name' }, '(이름 없음)'), ...(tags.length ? [h('span', { class: 'set-states' }, ...tags)] : []), h('span', { class: 'set-many num' }, `×${fmtCount(kinds.reduce((n, k) => n + k.row.count, 0))}`)));
  };
  const list = (): void => {
    rows.replaceChildren(...(found.length ? growList(d, shown, ROWS, found, h('ul', { role: 'list' }), line, (n) => `처음 ${fmtCount(n)}개만 보입니다.`) : [h('p', { class: 'set-none' }, '찾는 이름의 부품이 없습니다.')]));
    for (const b of [allOn, allOff]) b.disabled = !found.length;
  };
  const turn = (label: string, on: boolean): HTMLButtonElement => {
    const b = h('button', { type: 'button', class: 'btn small' }, label);
    b.addEventListener('click', () => {
      for (const g of found) for (const k of g.list) k.on = on;
      list();
      count();
    });
    return b;
  };
  const [allOn, allOff] = [turn('나온 것 모두 켜기', true), turn('나온 것 모두 끄기', false)];
  const only = h('button', { type: 'button', class: 'btn small', hidden: !rev }, '바뀐 것만 켜기');
  only.addEventListener('click', () => {
    choose();
    list();
    count();
  });
  const was = reviseField(host, d, '앞 판의 STEP 파일을 고르면 새로 생기거나 바뀐 부품의 도면만 켭니다. 달라진 곳은 구름과 번호로 두르고 앞 판의 치수를 함께 적습니다. 면의 나눔이나 번호만 다른 부품은 바뀐 것으로 보지 않습니다.', (r) => {
    rev = r;
    only.hidden = !r;
    choose();
    list();
    count();
  });
  const find = h('input', { type: 'search', class: 'dlg-input', spellcheck: 'false', autocapitalize: 'off', autocorrect: 'off', autocomplete: 'off' });
  find.addEventListener('input', () => {
    const want = find.value.trim().toLowerCase();
    found = want ? groups.filter((g) => g.key.includes(want)) : groups;
    shown = new WeakMap();
    list();
  });

  const bare = all.length - can.length;
  const kField = `판금 부품이면 전개도를 이어서 넣습니다. K 값(지금 ${host.fmt.num(press.k, 4)})과 직접 넣은 길이는 「판금 전개도…」의 것을 씁니다.`;
  /** 기억한 「도면에 넣을 단면의 자리로」는 그 목록이 있는 문서에서만 */
  const sections = (): 'auto' | 'list' | 'off' => (memory.inside === 'list' && !d.cuts?.length ? 'auto' : (memory.inside ?? 'auto'));
  const sync = (): void => void (paperRow.hidden = memory.file === 'dxf');
  const paperRow = selectRow('용지', [['', '자동'], ...PAPERS.map(({ key, name, w, h: t }): [string, string] => [key, `${name} ${w > t ? '가로' : '세로'}`])], memory.paper, (v) => (memory.paper = v), '자동은 부품마다 A4나 A3에서 고릅니다. 축척은 부품마다 용지에 들어가는 가장 큰 표준 축척입니다.');
  const form = h(
    'div',
    { class: 'flat-box' },
    h('p', { class: 'dlg-text' }, '부품마다 한 쪽에 세 그림과 전체 치수, 구멍 표, 등각 그림이 들고, 첫 쪽은 부품표입니다. 부품은 조립에 놓인 방향이 아니라 그 부품을 그린 좌표로 놓습니다.'),
    was.el,
    h('div', { class: 'set-pick', role: 'group', 'aria-label': '도면을 그릴 부품' }, h('label', { class: 'dlg-row' }, h('span', { class: 'dlg-label' }, '이름·번호로 찾기'), find), rows, h('div', { class: 'set-all' }, allOn, allOff, only)),
    ...(bare ? [h('p', { class: 'dlg-hint' }, `형상이 없는 부품 ${fmtCount(bare)}종은 부품표에만 적습니다.`)] : []),
    selectRow('저장할 파일', [['pdf', 'PDF 하나로'], ['dxf', '부품마다 DXF(ZIP)']], memory.file, (v) => {
      memory.file = v as SetOptions['file'];
      sync();
      count();
    }),
    selectRow('그림 놓기', [['third', '제3각법(한국·미국·일본)'], ['first', '제1각법(유럽·중국)']], memory.how, (v) => (memory.how = v as SetOptions['how'])),
    paperRow,
    selectRow(
      '단면과 상세',
      [['auto', '속이 안 보이는 부품에만'], ...(d.cuts?.length ? [['list', '도면에 넣을 단면의 자리로'] as [string, string]] : []), ['off', '넣지 않기']],
      sections(),
      (v) => (memory.inside = v as SetOptions['inside']),
      '막힌 구멍·단이 진 구멍·주머니·관처럼 바깥에서 깊이가 보이지 않으면 그 축을 지나는 단면도와 깊이·두께 치수를 더하고, 작은 것은 상세 그림으로 크게 그립니다. 자를 자리를 바꾸려면 단면 도구로 고른 자리를 「도면에 넣을 단면…」에 더한 뒤 여기서 고르십시오. 그 단면이 지나지 않는 부품은 저절로 고른 자리로 그립니다.',
    ),
    selectRow('판금 전개도', [['on', '넣기'], ['off', '넣지 않기']], memory.flat ? 'on' : 'off', (v) => (memory.flat = v === 'on'), kField),
    selectRow('부품표에 적을 것', [['all', '조립의 모든 부품'], ['on', '켠 부품만']], memory.all ? 'all' : 'on', (v) => (memory.all = v === 'all'), '모든 부품을 적으면 도면을 끈 부품도 개수와 함께 표에 남습니다.'),
    wrong,
    say,
    h('div', { class: 'dlg-actions' }, go),
  );
  sync();
  list();
  count();

  // ── 그리는 동안 ──
  const bar = h('progress', { class: 'cmp-bar', max: 1, value: 0, 'aria-label': '부품 도면을 그리는 중' });
  const now = h('p', { class: 'dlg-text num' });
  const halt = h('button', { type: 'button', class: 'btn small' }, '멈추고 그때까지 저장');
  halt.addEventListener('click', () => {
    halt.disabled = true;
    job?.stop();
  });
  const work = h('div', { class: 'flat-box', hidden: true }, h('p', { class: 'dlg-text' }, '부품을 하나씩 그리는 중입니다. 창을 닫으면 아무것도 저장하지 않고 그만둡니다.'), bar, now, h('div', { class: 'dlg-actions' }, halt));
  box.append(form, work);

  const back = (why: (string | HTMLElement)[]): void => {
    job = null;
    if (!dlg.el.isConnected) return;
    [form.hidden, work.hidden, wrong.hidden] = [false, true, false];
    wrong.replaceChildren(...why);
    // 까닭은 저장 단추 위에 있다: 긴 상자에서도 보이게 끝으로 굴린다
    dlg.el.scrollTop = dlg.el.scrollHeight;
    go.focus({ preventScroll: true });
  };
  go.addEventListener('click', () => {
    const total = can.filter((k) => k.on).length;
    [form.hidden, work.hidden, wrong.hidden, halt.disabled] = [true, false, true, false];
    halt.focus({ preventScroll: true });
    const mine = (job = makeSet(d, host.fmt, all, { ...memory, inside: sections() }, host.surfacesOf(d), (done, fraction, left) => {
      bar.value = fraction;
      now.replaceChildren(`${fmtCount(done)} / ${fmtCount(total)}`, ...(left === null ? [] : [' · ', h('span', {}, '남은 시간'), ' ', h('span', {}, lasting(left))]));
    }, rev));
    mine.done.then(
      (file) => {
        if (!file || job !== mine || !dlg.el.isConnected) return;
        job = null;
        closeDialog();
        // 그리는 사이 다른 문서를 열었으면(끌어 놓기) 그 문서의 이름으로 저장하지 않는다
        if (host.doc === d) void host.saveDxf(file);
      },
      (e: unknown) => {
        if (job === mine) back(e instanceof Event ? ['부품 도면 기능을 받지 못했습니다.'] : [h('span', {}, '도면을 저장하지 못했습니다:'), ' ', ...warningNodes(failReason(errorText(e)), true)]);
      },
    );
  });
}
