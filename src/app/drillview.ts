/**
 * 드릴 프로그램의 대화 상자(608차 — 「드릴 프로그램…」을 누를 때 받는 조각): 고른 부품(없으면 보이는 부품)의 구멍을 찾아(검사 워커), 뚫을 쪽 · 원점과 축 · 높이 · 규격마다의 나사 · 공구마다의 번호와 회전수 · 이송을
 * 받아 Fanuc 꼴의 글을 짓는다(drill.ts). 지은 글은 바로 도로 읽어(drillread.ts) 모형의 구멍과 견주고, 다르면 저장하지 않는다.
 *
 * - 회전수와 이송은 비워 두고 짐작하지 않는다. 빈 칸이 있으면 무엇이 없는지 말한다. 같은 공구에 한 번 넣은 값은 이 문서에서 다른 부품과 다른 쪽에도 쓴다
 * - 구멍의 번호(A1)는 제품 탭의 구멍 표와 같다. 그래서 보이는 바디를 모두 찾는다
 * - 넣는 칸은 값이 바뀌어도 다시 만들지 않는다: 값을 치고 바로 다음 칸이나 단추로 가도 그 칸이 그대로 있다
 */
import { closeDialog, openDialog, selectRow } from './dialog';
import { fieldNum, type Fmt, sceneMm } from './display';
import { selectionItemIds, type StepDoc } from './doc';
import { h } from './dom';
import { drillPart, careText, DRILL_LIMITS, faultText, finishDrill, FLATS, BIG, LACK, LEAN_HINT, leanText, type Made, makeDrill, ORIGINS, originWords, RESTS, skipText, startTool, startUse, threadsFor, toolText, turnText, ZEROS } from './drillask';
import { byTag, type Care, type DrillPart, type DrillUse, type HoleUse, lacksOf, type Origin, plain, planDrill, sideOf, type Tool, type ToolUse, turnsOf, waysOf } from './drill';
import { type Frame, toFrame, type V3 } from './drillbody';
import { type SheetRow, sheetCsv, sheetZip } from './drillsheet';
import { easyTurn, planSides, type SidePlan, turnFrom, useIn } from './drillsides';
import type { FileNote } from './facedxf';
import { nameOf } from './flatjob';
import { fmtCount } from './format';
import type { HoleRequest, HoleResponse, HoleResult } from './holes';
import { type Bit, endWord, holeBits, holeShape, holeTable } from './holetable';
import { wayText } from './milltable';
import { errorText, failReason } from './protocol';
import { work } from './askwork';
import { warningNodes } from './warnparts';

/** 앱이 넘기는 것 */
export interface DrillHost {
  readonly doc: StepDoc | null;
  readonly fmt: Fmt;
  isVisible(id: string): boolean;
  saveDxf(x: Omit<FileNote, 'text'> & { text?: string | Blob }): Promise<void>;
}
type Mesh = StepDoc['scene']['meshes'][number];
/** 부품 하나와 그 부품에서 고른 것 */
interface Job {
  mesh: Mesh;
  name: string;
  part: DrillPart;
  use: DrillUse;
  /** 뚫을 쪽과 규격의 글자 → 고른 것 */
  picks: Map<string, HoleUse>;
  /** 규격의 글자 → 이미 저장한 프로그램의 쪽 */
  done: Map<string, string>;
  /** 모든 쪽을 한 번에 짓는지와, 쪽마다 고른 X축과 원점 */
  every: { on: boolean; seats: Map<string, { x?: V3; origin?: Origin }> };
}
interface Kept {
  /** 형상마다 찾은 구멍 */
  found: Map<Float32Array, HoleResult | null>;
  use: Omit<DrillUse, 'up' | 'x'> | null;
  jobs: Map<string, Pick<Job, 'use' | 'picks' | 'done' | 'every'>>;
  tools: Map<string, ToolUse>;
  last: string;
}
/** 문서마다 넣은 값: 닫았다 열어도 그대로다 */
const memory = new WeakMap<StepDoc, Kept>();
const TOO_BIG = '드릴보다 보링이나 엔드밀의 일이라 처음에는 꺼 둠';
const KINDS: readonly Tool['kind'][] = ['centre', 'drill', 'bore', 'sink', 'tap'];
const MISSING = '드릴 프로그램 기능을 받지 못했습니다. 새로 고친 뒤 다시 여십시오.';

const span = (s: string): HTMLElement => h('span', {}, s);
const join = (l: readonly (Node | string)[]): (Node | string)[] => l.flatMap((x, i) => (i ? [' · ', x] : [x]));
/** 있던 것은 건드리지 않고 넣고 빼기만 한다: 초점이 든 칸이 떨어졌다 붙지 않게 */
function settle(box: HTMLElement, list: readonly HTMLElement[]): void {
  for (const x of [...box.children]) if (!list.includes(x as HTMLElement)) x.remove();
  list.forEach((x, i) => {
    if (box.children[i] !== x) box.insertBefore(x, box.children[i] ?? null);
  });
}

export function openDrill(host: DrillHost, d: StepDoc): void {
  const kept = memory.get(d) ?? memory.set(d, { found: new Map(), use: null, jobs: new Map(), tools: new Map(), last: '' }).get(d)!;
  const chosen = new Set(selectionItemIds(d));
  const shown = d.scene.meshes.filter((m) => host.isVisible(m.id));
  const meshes = chosen.size ? d.scene.meshes.filter((m) => chosen.has(m.id)) : shown;
  const box = h('div', { class: 'flat-box drill' });
  let stop: (() => void) | null = null;
  const dlg = openDialog('드릴 프로그램', [box], { cls: 'flat drill', onClose: () => stop?.() });
  const show = (): void => {
    stop = null;
    if (dlg.el.isConnected && host.doc === d) box.replaceChildren(...body(host, d, kept, meshes, shown));
  };
  const shapes: HoleRequest['shapes'] = [];
  const order: Float32Array[] = [];
  // 번호가 구멍 표와 같게 보이는 것을 모두. 같은 형상은 한 번만
  for (const [positions, m] of new Map([...shown, ...meshes].map((x) => [x.positions, x]))) {
    if (kept.found.has(positions)) continue;
    const s = holeShape(m, d.faces, d.edges);
    if (!s) kept.found.set(positions, null);
    else {
      shapes.push({ ...s, cuts: true });
      order.push(positions);
    }
  }
  if (!shapes.length) return show();
  const count = h('span', {}, ` 0 / ${fmtCount(shapes.length)}`);
  box.append(h('p', { class: 'dlg-text', role: 'status' }, span('구멍을 찾는 중…'), count));
  stop = work<HoleResponse>(
    () => new Worker(new URL('../worker/check.worker.ts', import.meta.url), { type: 'module', name: 'opencad-step-drill' }),
    (id) => ({ id, type: 'holes', shapes }) satisfies HoleRequest,
    (m, end) => {
      if (m.type === 'progress') count.textContent = ` ${fmtCount(m.done)} / ${fmtCount(m.total)}`;
      else if (m.type === 'holes') {
        end();
        order.forEach((p, i) => kept.found.set(p, m.holes[i]!));
        show();
      }
    },
    (why) => {
      stop = null;
      box.replaceChildren(h('p', { class: 'dlg-text', role: 'alert' }, span('구멍을 찾지 못했습니다:'), ' ', ...warningNodes(why, true)));
    },
    MISSING,
  );
}

function body(host: DrillHost, d: StepDoc, kept: Kept, meshes: readonly Mesh[], shown: readonly Mesh[]): HTMLElement[] {
  const f = host.fmt;
  const mm = sceneMm(d.scene.units) || 1;
  const inch = d.scene.units === 'inch';
  const len = (v: number): string => f.len(v / mm);
  const num = (v: number, places: number): string => f.num(v, places);
  // ── 부품: 형상과 놓인 자세가 같으면 하나 ──
  const all = [...new Set([...shown, ...meshes])];
  const results: HoleResult[] = [];
  const of = new Map<string, number>();
  const at = new Map<Float32Array, number>();
  for (const m of all) {
    const r = kept.found.get(m.positions);
    if (!r) continue;
    if (!at.has(m.positions)) at.set(m.positions, results.push(r) - 1);
    of.set(m.id, at.get(m.positions)!);
  }
  const seen = new Set(all.map((m) => m.id));
  const table = holeTable(d, results, of, (id) => seen.has(id), true);
  const jobs: Job[] = [];
  const had = new Set<string>();
  for (const m of meshes) {
    const r = kept.found.get(m.positions);
    const M = m.matrix;
    const key = `${at.get(m.positions)} ${M ? [0, 1, 2, 4, 5, 6, 8, 9, 10].map((k) => M[k]!.toFixed(6)).join() : ''}`;
    if (!r?.holes.length || had.has(key)) continue;
    had.add(key);
    const part = drillPart(d, m, { ...holeShape(m, d.faces, d.edges)!, cuts: true }, r, table);
    if (!part) continue;
    const old = kept.jobs.get(m.id);
    const { up } = waysOf(part.holes)[0]!;
    const job: Job = { mesh: m, name: nameOf(d, m.id), part, use: old?.use ?? { ...(kept.use ?? startUse(inch)), origin: 'bl', up, x: turnsOf(part.rim, up)[0]! }, picks: old?.picks ?? new Map(), done: old?.done ?? new Map(), every: old?.every ?? { on: false, seats: new Map() } };
    kept.jobs.set(m.id, job);
    jobs.push(job);
  }
  if (!jobs.length) return [h('p', { class: 'dlg-text' }, '뚫을 구멍이 있는 부품이 없습니다. 닫힌 입체에서 원기둥 벽이 있는 구멍만 봅니다.')];
  /** 이름이 같은 부품(놓인 자세가 다르거나 거울에 비친 것)을 가른다 */
  const nameAt = (i: number): string => {
    const { name, mesh } = jobs[i]!;
    const nth = jobs.slice(0, i + 1).filter((x) => x.name === name).length;
    const M = mesh.matrix;
    const turned = !!M && M[0]! * (M[5]! * M[10]! - M[9]! * M[6]!) - M[4]! * (M[1]! * M[10]! - M[9]! * M[2]!) + M[8]! * (M[1]! * M[6]! - M[5]! * M[2]!) < 0;
    return `${name}${nth > 1 ? ` (${nth})` : ''}${turned ? ' — 거울에 비친 부품' : ''}`;
  };
  let job = jobs.find((x) => x.mesh.id === kept.last) ?? jobs[0]!;
  let made: Made | null = null;

  const toolOf = (t: Tool): ToolUse => {
    let x = kept.tools.get(t.key);
    if (!x) {
      // 번호는 아직 쓰지 않은 가장 작은 수
      const used = new Set([...kept.tools.values()].map((q) => q.no));
      let no = 1;
      while (used.has(no)) no++;
      kept.tools.set(t.key, (x = { ...startTool(t), no }));
    }
    return x;
  };
  const plainNum = (v: number, places: number): string => String(Number(v.toFixed(places)) + 0);
  const tooBig = (spec: string): boolean => job.part.holes.find((q) => specOf(q.tag) === spec)!.d > BIG;
  const specOf = (tag: string): string => tag.replace(/\d/g, '');
  const pickOf = (tag: string): HoleUse => {
    const [spec, here] = [specOf(tag), job.every.on ? '*' : wayText(job.use.up, plainNum)];
    const key = `${here} ${spec}`;
    let x = job.picks.get(key);
    // 모든 쪽에서는 쪽을 고르고 넣은 나사를 이어 쓴다
    if (!x && job.every.on) {
      const had = [...job.picks].find(([k, v]) => k.endsWith(` ${spec}`) && v.tap)?.[1];
      job.picks.set(key, (x = { on: !tooBig(spec), tap: had?.tap ?? null, deep: had?.deep ?? null }));
    }
    // 관통 구멍은 두 쪽에서 다 나온다: 다른 쪽의 프로그램에 넣어 저장했으면 여기서는 끈 채로
    if (!x) job.picks.set(key, (x = { on: !tooBig(spec) && (job.done.get(spec) ?? here) === here, tap: null, deep: null }));
    return x;
  };

  // ── 칸 ──
  const wrong = h('p', { class: 'dlg-error', role: 'alert', hidden: true });
  const tell = (why: string): void => {
    wrong.hidden = !why;
    wrong.textContent = why;
  };
  const unit = f.unit ? ` (${f.unit})` : '';
  const shownLen = (v: number): number => Number(((v / mm) * f.factor).toPrecision(10));
  const taken = (v: number): number => (v / f.factor) * mm;
  /** 수를 넣는 칸. take가 까닭을 돌려주면 받지 않는다. 비우면 null이 온다 */
  const field = (label: string, tail: string, get: () => number | null, take: (v: number | null) => string, name = label): HTMLElement & { show?: () => void } => {
    const text = (): string => {
      const v = get();
      return v === null ? '' : fieldNum(v, 6);
    };
    const el = h('input', { type: 'number', class: 'dlg-input', step: 'any', min: '0', inputmode: 'decimal', autocomplete: 'off', value: text(), 'aria-label': name, 'data-i18n-ui': '' });
    el.addEventListener('change', () => {
      const v = el.value === '' ? null : Number(el.value.replace(',', '.'));
      const why = el.validity.badInput || (v !== null && !Number.isFinite(v)) ? '수를 읽지 못했습니다.' : take(v);
      tell(why);
      if (why) return;
      el.value = text();
      build();
    });
    return Object.assign(h('label', { class: 'fit-field' }, h('span', {}, span(label), tail), el), { show: () => void (el.value = text()) });
  };
  const lengthField = (label: string, key: 'safe' | 'near' | 'over' | 'spot', least: 0 | 1): ReturnType<typeof field> =>
    field(label, unit, () => shownLen(job.use[key]), (v) => {
      if (v === null || (least ? !(v > 0) : v < 0)) return least ? '높이와 깊이는 0보다 큰 수입니다.' : '더 나가는 길이는 0이거나 그보다 큰 수입니다.';
      const next = { ...job.use, [key]: taken(v) };
      if (next.near >= next.safe) return '접근 높이는 안전 높이보다 낮아야 합니다.';
      set({ [key]: taken(v) });
      return '';
    });
  /** 고른 것을 이 부품과, 다음에 처음 여는 부품의 처음 값으로 */
  const set = (x: Partial<DrillUse>): void => {
    Object.assign(job.use, x);
    const { up: _up, x: _x, ...rest } = job.use;
    kept.use = rest;
  };
  /** 있던 고르기 칸의 내용을 바꾼다 */
  const choose = (label: string, hint?: string): { el: HTMLElement; put: (options: [string, string][], value: string, go: (v: string) => void) => void } => {
    let go: (v: string) => void = () => {};
    const el = selectRow(label, [], '', (v) => go(v), hint);
    const sel = el.querySelector('select')!;
    return {
      el,
      put: (options, value, next) => {
        go = next;
        sel.replaceChildren(...options.map(([v, text]) => h('option', { value: v, selected: v === value }, text)));
      },
    };
  };
  const side = choose('뚫을 쪽', '공구가 있는 쪽입니다. 방향은 부품이 지금 놓인 자리의 X · Y · Z입니다.');
  const turn = choose('프로그램의 X축');
  const origin = choose('원점(X0 Y0)');
  const heights = [lengthField('안전 높이', 'safe', 1), lengthField('접근 높이', 'near', 1), lengthField('관통한 뒤 더 나가기', 'over', 0), lengthField('센터 깊이', 'spot', 1)];
  const zero = choose('Z0');
  const flat = choose('바닥이 평평한 막힌 구멍', '온지름을 깊이에 맞추면 드릴 끝은 더 들어가고, 드릴 끝을 맞추면 온지름이 모자랍니다.');
  const flag = (label: string, key: 'centre' | 'mist' | 'rigid'): { el: HTMLElement; show: () => void } => {
    const el = h('input', { type: 'checkbox' });
    el.addEventListener('change', () => {
      set({ [key]: el.checked });
      build();
    });
    return { el: h('label', { class: 'check nest-flip' }, el, span(label)), show: () => (el.checked = job.use[key]) };
  };
  const flags = [flag('센터를 먼저 뚫기', 'centre'), flag('절삭유 켜기(M8)', 'mist'), flag('탭 앞에 M29 넣기(리지드 탭)', 'rigid')];
  const offset = choose('좌표계');
  const number = field('프로그램 번호 O', '', () => job.use.number, (v) => {
    if (v === null || !Number.isInteger(v) || v < 1 || v > 9999) return '프로그램 번호는 1부터 9999까지의 정수입니다.';
    set({ number: v });
    return '';
  });

  // ── 구멍의 규격 ──
  const bits = (l: readonly Bit[]): HTMLElement => h('span', {}, ...l.map((b) => (typeof b === 'string' ? b : 'ko' in b ? span(b.ko) : 'len' in b ? len(b.len) : 'deg' in b ? (b.aside ? ` (${f.deg(b.deg)})` : f.deg(b.deg)) : fmtCount(b.n))));
  interface Row {
    el: HTMLElement;
    key: string;
    notes: HTMLElement;
  }
  let rows: Row[] = [];
  const list = h('ul', { class: 'nest-parts drill-holes', role: 'list' });
  const others = h('p', { class: 'dlg-hint' });
  const specs = (): void => {
    const { holes } = job.part;
    const mine = holes.filter((x) => job.every.on || sideOf(x, job.use.up));
    const keys = [...new Set(mine.map((x) => specOf(x.tag)))].sort(byTag);
    rows = keys.map((key): Row => {
      const own = mine.filter((x) => specOf(x.tag) === key);
      const one = own[0]!;
      const pick = pickOf(one.tag);
      const on = h('input', { type: 'checkbox' });
      on.checked = pick.on;
      on.addEventListener('change', () => {
        pick.on = on.checked;
        more.hidden = !pick.on;
        build();
      });
      const threads = threadsFor(one.d, inch);
      const deep = field('나사 깊이', unit, () => (pick.deep === null ? null : shownLen(pick.deep)), (v) => {
        if (v !== null && !(v > 0)) return '나사 깊이는 0보다 큰 수입니다.';
        pick.deep = v === null ? null : taken(v);
        return '';
      }, `${key}: 나사 깊이`);
      const tap = selectRow('탭', [['', '나사 없음'], ...threads.map(({ t, fit }): [string, string] => [t.label, fit === 'core' ? t.label : fit === 'nominal' ? `${t.label} — 바깥지름으로 그린 구멍` : `${t.label} — 밑구멍이 맞지 않음`])], pick.tap?.label ?? '', (v) => {
        pick.tap = threads.find((x) => x.t.label === v)?.t ?? null;
        deep.hidden = !pick.tap || one.through;
        build();
      });
      tap.querySelector('select')!.setAttribute('aria-label', `${key}: 탭`);
      deep.hidden = !pick.tap || one.through;
      const more = h('div', { class: 'drill-more', hidden: !pick.on }, ...(threads.length ? [tap, deep] : []));
      const notes = h('div', { class: 'drill-notes' });
      return {
        key, notes,
        el: h('li', {}, h('label', { class: 'set-row' }, on, h('span', { class: 'set-no num' }, key), h('span', { class: 'set-name num' }, ...join([h('span', {}, `Ø${len(one.d)} `, span(endWord(one)), ...(one.through ? [] : [` ${len(one.depth)}`])), ...holeBits(one).map(bits)])), h('span', { class: 'set-many num' }, `×${fmtCount(own.length)}`)), more, notes),
      };
    });
    list.replaceChildren(...rows.map((r) => r.el));
    const rest = holes.length - mine.length;
    others.hidden = !rest || job.every.on;
    others.textContent = `다른 쪽에서 뚫어야 하는 구멍 ${fmtCount(rest)}개는 이 프로그램에 없습니다. 쪽을 바꿔 따로 저장하십시오.`;
  };

  // ── 공구 ──
  const tools = h('ul', { class: 'nest-parts drill-tools', role: 'list' });
  const items = new Map<string, { el: HTMLElement; name: HTMLElement }>();
  const speed = inch ? ' (in/min)' : ' (mm/min)';
  const item = (t: Tool): { el: HTMLElement; name: HTMLElement } => {
    const old = items.get(t.key);
    if (old) return old;
    const x = toolOf(t);
    const label = toolText(t, len, (v) => f.deg(v));
    const cell = (name: string, tail: string, key: 'no' | 's' | 'f' | 'wait' | 'tip' | 'lead', check: (v: number) => string, need = false): HTMLElement =>
      field(name, tail, () => x[key], (v) => {
        if (v === null) {
          if (need) return '이 칸은 비울 수 없습니다.';
          (x as Record<typeof key, number | null>)[key] = null;
          return '';
        }
        const why = check(v);
        if (!why) x[key] = v;
        return why;
      }, `${name}: ${label}`);
    const whole = (v: number): string => (v >= 1 && Number.isInteger(v) ? '' : '공구 번호와 회전수는 1이거나 그보다 큰 정수입니다.');
    const cells = [
      cell('공구 번호', '', 'no', (v) => whole(v) || (v > 9999 ? '공구 번호와 회전수는 1이거나 그보다 큰 정수입니다.' : '')),
      cell('회전수', ' (rpm)', 's', whole),
      ...(t.kind === 'tap' ? [] : [cell('이송', speed, 'f', (v) => (v > 0 ? '' : '이송은 0보다 큰 수입니다.'))]),
      ...(t.kind === 'drill' ? [field('쪼아 뚫는 깊이', unit, () => (x.peck === null ? null : shownLen(x.peck)), (v) => {
        if (v !== null && !(taken(v) >= 0.05)) return '쪼아 뚫는 깊이가 너무 작습니다. 비우면 한 번에 뚫습니다.';
        x.peck = v === null ? null : taken(v);
        return '';
      }, `쪼아 뚫는 깊이: ${label}`)] : []),
      ...(t.kind === 'bore' || t.kind === 'sink' ? [cell('머무는 시간', ' (s)', 'wait', (v) => (v >= 0 && v <= 60 ? '' : '머무는 시간은 0부터 60초까지입니다.'))] : []),
      ...(t.kind === 'centre' || (t.kind === 'drill' && t.angle === undefined) ? [cell('드릴 끝 각', ' (°)', 'tip', (v) => (v >= 60 && v <= 170 ? '' : '끝 각은 60°부터 170°까지입니다.'), true)] : []),
      ...(t.kind === 'tap' ? [cell('탭 끝의 온전하지 않은 산', '', 'lead', (v) => (v >= 0 && v <= 20 ? '' : '온전하지 않은 산은 0부터 20까지입니다.'), true)] : []),
    ];
    const name = h('p', { class: 'drill-tool num' });
    const made = { el: h('li', {}, name, h('div', { class: 'fit-limits', role: 'group', 'aria-label': label }, ...cells)), name };
    items.set(t.key, made);
    return made;
  };

  // ── 지은 것 ──
  const told = h('p', { class: 'dlg-text drill-told', role: 'status' });
  const pic = h('div', { class: 'flat-pic drill-pic' });
  const text = h('pre', { class: 'drill-text', tabindex: 0, role: 'region', 'aria-label': '지은 프로그램', translate: 'no', dir: 'ltr' });
  const save = h('button', { type: 'button', class: 'btn primary', disabled: true }, 'NC 파일로 저장');
  const numberText = (v: number): string => String(v).padStart(4, '0');
  /** 모든 쪽을 담은 파일을 짓는다. 지을 수 없으면 null */
  let whole: (() => Promise<Parameters<DrillHost['saveDxf']>[0]>) | null = null;
  /** 부품이 여럿이면 파일 이름에 부품의 이름을 */
  const own = (): string => (jobs.length > 1 ? `-${plain(job.name).replace(/[^A-Z0-9]+/g, '_')}` : '');
  const send = (file: Parameters<DrillHost['saveDxf']>[0] | Promise<Parameters<DrillHost['saveDxf']>[0]>): void => {
    // 저장했다는 알림이 상자 뒤에 있다
    closeDialog();
    if (host.doc !== d) return;
    void Promise.resolve(file).then((x) => host.saveDxf(x)).catch((e: unknown) => host.saveDxf({ notes: [`파일로 내보내지 못했습니다: ${failReason(errorText(e))}`] }));
  };
  save.addEventListener('click', () => {
    if (job.every.on) return void (whole && send(whole()));
    const body = made?.text;
    if (!body || made!.check!.faults.length) return;
    const n = made!.check!.holes;
    const here = wayText(job.use.up, plainNum);
    for (const o of made!.plan.ops) job.done.set(specOf(job.part.holes[o.hole]!.tag), here);
    send({ text: body, type: 'text/plain', tail: `${own()}-O${numberText(job.use.number)}.nc`, notes: [`드릴 프로그램을 저장했습니다: 구멍 ${fmtCount(n)}개.`, DRILL_LIMITS[0]] });
  });
  /** 번호들과 까닭: 「A1, A2: 까닭」. 까닭의 토막은 줄바꿈으로 가른다 */
  const note = (cls: string, by: ReadonlyMap<string, string[]>): HTMLElement[] => [...by].map(([why, tags]) => h('p', { class: `nest-facts ${cls}` }, h('span', { class: 'num' }, `${[...tags].sort(byTag).join(', ')}: `), ...why.split('\n').flatMap((x, i) => [...(i ? [' '] : []), span(x)])));
  const angle = (v: number): string => f.deg(v);
  /** 규격마다 뺀 까닭과 살필 것을 적는다. bad는 번호 → 까닭의 토막들, off는 꺼진 규격의 말 */
  const remark = (bad: ReadonlyMap<number, string[]>, cares: ReadonlyMap<number, readonly Care[]>, off: (spec: string) => string[]): void => {
    for (const r of rows) {
      const [no, care] = [new Map<string, string[]>(), new Map<string, string[]>()];
      job.part.holes.forEach((x, i) => {
        if (specOf(x.tag) !== r.key) return;
        const s = bad.get(i)?.join('\n');
        if (s) no.set(s, [...(no.get(s) ?? []), x.tag]);
        for (const c of cares.get(i) ?? []) {
          const why = careText(c, len, angle);
          if (!care.get(why)?.includes(x.tag)) care.set(why, [...(care.get(why) ?? []), x.tag]);
        }
      });
      r.notes.replaceChildren(...note('dlg-error', no), ...note('fold-care', care), ...off(r.key).map((s) => h('p', { class: 'nest-facts' }, s)));
    }
  };
  /** 두른 네모의 크기 */
  const sizes = ({ solid: { lo, hi } }: Made['plan']): string => `${f.lenNum((hi[0] - lo[0]) / mm)} × ${len(hi[1] - lo[1])}`;
  const wordsOf = (use: DrillUse, setup?: string): Parameters<typeof makeDrill>[4] => ({ part: job.name.replace(/[\u2066-\u2069]/g, ''), from: wayText(use.up, plainNum).replaceAll('−', '-'), x: wayText(use.x, plainNum).replaceAll('−', '-'), origin: originWords(use.origin, use.zero), ...(setup ? { setup } : {}) });
  const showTools = (list: readonly Tool[], many: (t: Tool) => number): void => {
    settle(tools, list.map((t) => {
      const x = item(t);
      x.name.replaceChildren(h('b', {}, span(toolText(t, len, angle))), ` ×${fmtCount(many(t))}`);
      return x.el;
    }));
    tools.hidden = !list.length;
  };
  const lackWords = (lacks: ReturnType<typeof lacksOf>): (Node | string)[] => [span('넣지 않은 값이 있어 아직 짓지 않았습니다:'), ' ', ...lacks.flatMap((x, i) => [...(i ? ['; '] : []), h('span', {}, span(toolText(x.tool, len, angle)), ' — ', ...join(x.lacks.map((l) => span(LACK[l]))))])];
  const skipWords = (n: number): (Node | string)[] => (n ? [' ', h('b', {}, span(`까닭이 있어 뺀 구멍 ${fmtCount(n)}개는 뚫지 않습니다.`))] : []);
  const belowWords = (v: number): (Node | string)[] => (v > 0.01 ? [span(`드릴이 부품의 밑으로 ${len(v)} 나옵니다. 그만큼 받침을 비우십시오.`)] : []);
  const wrongWords = (list: readonly { program?: string; x: NonNullable<Made['check']>['faults'][number] }[]): (Node | string)[] => [span('지은 프로그램을 도로 읽으니 모형과 달라 저장하지 않습니다:'), ' ', ...list.slice(0, 20).flatMap(({ program, x }, i) => [...(i ? ['; '] : []), h('span', {}, ...(program ? [`${program} `] : []), ...(x.hole ? [`${x.hole} `] : []), span(faultText(x, len)))])];

  function build(): void {
    kept.last = job.mesh.id;
    whole = null;
    if (job.every.on) return buildEvery();
    const { part, use } = job;
    const m = (made = makeDrill(part, use, (i) => pickOf(part.holes[i]!.tag), toolOf, wordsOf(use), (p) => !lacksOf(p.tools, toolOf).length));
    const { plan } = m;
    showTools(plan.tools, (t) => plan.ops.filter((o) => o.tool === t.key).length);
    remark(new Map([...plan.skips].map(([i, s]) => [i, [skipText(s, len)]])), plan.cares, (key) => {
      const there = job.done.get(key);
      return pickOf(`${key}1`).on ? [] : there !== undefined && there !== wayText(use.up, plainNum) ? [`${there} 쪽의 프로그램에 넣어 저장한 구멍`] : tooBig(key) ? [TOO_BIG] : [];
    });
    const lacks = lacksOf(plan.tools, toolOf);
    const faults = m.check?.faults ?? [];
    told.className = `dlg-text drill-told${m.text && faults.length ? ' dlg-error' : ''}`;
    told.replaceChildren(
      ...(!plan.ops.length
        ? [span('이 쪽에서 뚫을 구멍이 없습니다.')]
        : lacks.length
          ? lackWords(lacks)
          : faults.length
            ? wrongWords(faults.map((x) => ({ x })))
            : [span(`지은 프로그램을 도로 읽어, 구멍 ${fmtCount(m.check!.holes)}개의 자리와 지름과 깊이가 모형과 같고 급속이 살에 닿지 않는 것을 확인했습니다.`)]),
      ...skipWords(plan.skips.size),
      ...(plan.below > 0.01 ? [' ', ...belowWords(plan.below)] : []),
    );
    save.disabled = !m.text || faults.length > 0;
    text.hidden = !m.text;
    text.textContent = m.text?.replaceAll('\r', '') ?? '';
    pic.replaceChildren(picture(job, m, sizes(plan), (i) => pickOf(part.holes[i]!.tag).on));
  }

  // ── 모든 쪽을 한 번에(609차): 쪽마다의 놓기를 카드로, 저마다의 X축과 원점을 고른다 ──
  const picHint = h('p', { class: 'dlg-hint' }, '공구 쪽에서 내려다본 그림입니다. 파란 구멍은 이 프로그램이 뚫고, 점선 구멍은 고르지 않았거나 까닭이 있어 뺀 것입니다. X와 Y를 적은 두 선은 프로그램의 축이고, 만나는 데가 원점입니다.');
  const seatsHint = h('p', { class: 'dlg-label' }, '놓는 차례');
  const seats = h('ol', { class: 'fold-steps drill-seats', role: 'list' });
  interface Card {
    el: HTMLElement;
    turn: ReturnType<typeof choose>;
    origin: ReturnType<typeof choose>;
    head: HTMLElement;
    facts: HTMLElement;
    pic: HTMLElement;
  }
  const cards = new Map<string, Card>();
  const cardOf = (key: string): Card => {
    const had = cards.get(key);
    if (had) return had;
    const [turn, origin] = [choose('프로그램의 X축'), choose('원점(X0 Y0)')];
    const [head, facts, view] = [h('p', { class: 'fold-title num' }), h('div', { class: 'drill-facts' }), h('div', { class: 'flat-pic drill-pic' })];
    const card = { el: h('li', { class: 'fold-step', role: 'group' }, head, facts, turn.el, origin.el, view), turn, origin, head, facts, pic: view };
    cards.set(key, card);
    return card;
  };
  function buildEvery(): void {
    const { part } = job;
    const { holes } = part;
    const pick = (i: number): HoleUse => pickOf(holes[i]!.tag);
    const sides: SidePlan = planSides(part, job.use, pick, toolOf);
    let was: Frame | null = null;
    const steps = sides.setups.map((s, n) => {
      const key = wayText(s.up, plainNum);
      const mine = job.every.seats.get(key) ?? {};
      const use: DrillUse = { ...job.use, up: s.up, x: mine.x ?? easyTurn(part.rim, s.up, was), origin: mine.origin ?? 'bl', number: job.use.number + n };
      const plan = planDrill(part, use, useIn(s, pick), toolOf, sides.sinks);
      const turn = was && turnFrom(was, plan.frame);
      const first = !was;
      was = plan.frame;
      return { s, key, use, plan, turn, first, program: `O${numberText(use.number)}` };
    });
    // ── 공구: 모든 프로그램이 함께 쓴다 ──
    const all = new Map<string, Tool>();
    for (const { plan } of steps) for (const t of plan.tools) if (!all.has(t.key) || all.get(t.key)!.d < t.d) all.set(t.key, t);
    const list = [...all.values()].sort((a, b) => KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind) || a.d - b.d);
    showTools(list, (t) => steps.reduce((n, x) => n + x.plan.ops.filter((o) => o.tool === t.key).length, 0));
    // ── 까닭과 살필 것 ──
    const bad = new Map<number, string[]>();
    for (const x of sides.left) bad.set(x.hole, x.sides.length ? x.sides.flatMap(({ up, skip }) => [...(x.sides.length > 1 ? [`${wayText(up, num)} 쪽:`] : []), skipText(skip, len)]) : [leanText(x.lean === undefined ? null : angle(x.lean)), LEAN_HINT]);
    const cares = new Map<number, Care[]>();
    steps.forEach(({ plan }, n) => {
      const early = new Set(steps.slice(0, n).flatMap((x) => [...x.s.holes].flatMap(([i, how]) => (how === 'all' ? [holes[i]!.tag] : []))));
      for (const [i, l] of plan.cares)
        for (const c of l) {
          // 저쪽에서 파는 넓은 자리와, 앞선 프로그램이 뚫은 위의 구멍은 살필 것이 아니다
          if ((c.why === 'undercut' && !sides.grooved.has(i)) || (c.why === 'above' && c.tags!.every((t) => early.has(t)))) continue;
          cares.set(i, [...(cares.get(i) ?? []), c]);
        }
    });
    remark(bad, cares, (key) => (pickOf(`${key}1`).on || !tooBig(key) ? [] : [TOO_BIG]));
    // ── 짓기 ──
    const lacks = lacksOf(list, toolOf);
    const over = job.use.number + steps.length - 1 > 9999;
    const done = !steps.length || lacks.length || over ? null : steps.map((x, n) => ({ ...x, made: finishDrill(part, x.use, useIn(x.s, pick), toolOf, wordsOf(x.use, `SETUP ${n + 1} OF ${steps.length}`), x.plan) }));
    const faults = done?.flatMap(({ program, made }) => made.check!.faults.map((x) => ({ program, x }))) ?? [];
    told.className = `dlg-text drill-told${faults.length || over ? ' dlg-error' : ''}`;
    told.replaceChildren(
      ...(!steps.length
        ? [span('뚫을 수 있는 구멍이 없습니다.')]
        : over
          ? [span('프로그램 번호가 9999를 넘습니다. 첫 번호를 줄이십시오.')]
          : !done
            ? lackWords(lacks)
            : faults.length
              ? wrongWords(faults)
              : [span(`지은 프로그램 ${fmtCount(done.length)}개를 도로 읽어, 구멍 ${fmtCount(new Set(steps.flatMap((x) => [...x.s.holes.keys()])).size)}개의 자리와 지름과 깊이가 모형과 같고 급속이 살에 닿지 않는 것을 확인했습니다.`)]),
      ...skipWords(sides.left.length),
    );
    text.hidden = !done;
    text.textContent = done?.map((x) => x.made.text!.replaceAll('\r', '')).join('\n') ?? '';
    save.disabled = !done || faults.length > 0;
    // ── 카드 ──
    const places = (v: V3): V3 => v.map((c) => (c / mm) * f.factor) as V3;
    const rows: SheetRow[] = steps.map((x): SheetRow => {
      const tagged = (how: 'all' | 'wide'): string[] => [...x.s.holes].flatMap(([i, w]) => (w === how ? [holes[i]!.tag] : [])).sort(byTag);
      return {
        program: x.program, up: x.key, rest: RESTS[x.s.rest], turn: x.first ? '' : turnText(x.turn, angle), x: wayText(x.use.x, plainNum),
        origin: ORIGINS.find(([k]) => k === x.use.origin)?.[1] ?? `구멍 ${x.use.origin.slice(5)}의 가운데`,
        at: places(x.plan.frame.o), offset: x.use.offset, holes: tagged('all'), wide: tagged('wide'), below: (Math.max(0, x.plan.below) / mm) * f.factor, tools: x.plan.tools.map((t) => toolOf(t).no ?? 0).filter(Boolean),
      };
    });
    steps.forEach((x, n) => {
      const [card, r] = [cardOf(x.key), rows[n]!];
      const change = (v: { x?: V3; origin?: Origin }): void => {
        job.every.seats.set(x.key, { ...job.every.seats.get(x.key), ...v });
        build();
      };
      const turns = turnsOf(part.rim, x.s.up);
      card.el.setAttribute('aria-label', `${fmtCount(n + 1)}. ${x.program}`);
      card.head.replaceChildren(h('b', {}, `${fmtCount(n + 1)}. ${x.program} — `, span(`${wayText(x.s.up, num)} 쪽을 위로`)), ' · ', span(`구멍 ${fmtCount(x.s.holes.size)}개`));
      const line = (label: string, ...tail: (Node | string)[]): HTMLElement => h('p', { class: 'nest-facts num' }, span(label), ' ', ...tail);
      card.facts.replaceChildren(
        h('p', { class: 'nest-facts num' }, ...join([span(r.rest), ...(r.turn ? [h('span', {}, span('앞 놓기에서'), ' ', span(r.turn))] : [])])),
        line('모형에서 원점의 자리:', `X ${f.lenNum(x.plan.frame.o[0] / mm)} · Y ${f.lenNum(x.plan.frame.o[1] / mm)} · Z ${len(x.plan.frame.o[2])}`),
        ...(r.holes.length ? [line('뚫는 구멍:', r.holes.join(', '))] : []),
        ...(r.wide.length ? [line('넓은 자리만 파는 구멍:', r.wide.join(', '))] : []),
        ...(x.plan.below > 0.01 ? [h('p', { class: 'nest-facts num' }, ...belowWords(x.plan.below))] : []),
      );
      card.turn.put(turns.map((v, i) => [String(i), `X는 부품의 ${wayText(v, num)} 방향`]), String(Math.max(0, turns.findIndex((v) => v.every((c, k) => Math.abs(c - x.use.x[k]!) < 1e-6)))), (v) => change({ x: turns[Number(v)]! }));
      card.origin.put([...ORIGINS, ...holes.filter((q) => sideOf(q, x.s.up)).map((q): [string, string] => [`hole:${q.tag}`, `구멍 ${q.tag}의 가운데`])], x.use.origin, (v) => change({ origin: v as Origin }));
      card.pic.replaceChildren(picture({ part, use: x.use }, x, sizes(x.plan), (i) => x.s.holes.has(i)));
    });
    settle(seats, steps.map((x) => cardOf(x.key).el));
    whole = !done || faults.length ? null : async () => {
      const by = new Map<string, string[]>();
      for (const [i, why] of bad) by.set(why.join('\n'), [...(by.get(why.join('\n')) ?? []), holes[i]!.tag]);
      const csv = sheetCsv(rows, [...by].map(([why, tags]) => ({ why, tags: tags.sort(byTag).join(' ') })), f.unit);
      return { text: await sheetZip([...done.map((x) => ({ name: `${x.program}.nc`, text: x.made.text! })), { name: 'setups.csv', text: csv }]), type: 'application/zip', tail: `${own()}-drill.zip`, notes: [`드릴 프로그램 ${fmtCount(done.length)}개와 놓는 차례의 표(setups.csv)를 ZIP 하나에 담았습니다.`, DRILL_LIMITS[0]] };
    };
  }

  /** 부품이나 뚫을 쪽을 바꾼 뒤 칸들을 다시 채운다 */
  function refill(): void {
    const { part, use } = job;
    const ways = waysOf(part.holes);
    const which = Math.max(0, ways.findIndex((w) => w.up.every((v, k) => Math.abs(v - use.up[k]!) < 1e-6)));
    const every: [string, string][] = ways.length > 1 ? [['every', '모든 쪽을 한 번에: 쪽마다 프로그램 하나씩']] : [];
    side.put([...ways.map((w, i): [string, string] => [String(i), `${wayText(w.up, num)} 쪽에서: 구멍 ${fmtCount(w.n)}개`]), ...every], job.every.on ? 'every' : String(which), (v) => {
      job.every.on = v === 'every';
      if (job.every.on) {
        refill();
        return build();
      }
      const { up } = ways[Number(v)]!;
      const keep = use.origin.startsWith('hole:') && !part.holes.some((x) => `hole:${x.tag}` === use.origin && sideOf(x, up));
      Object.assign(use, { up, x: turnsOf(part.rim, up)[0]!, ...(keep ? { origin: 'bl' } : {}) });
      refill();
      build();
    });
    for (const x of [turn.el, origin.el, pic, picHint]) x.hidden = job.every.on;
    seats.hidden = seatsHint.hidden = !job.every.on;
    save.textContent = job.every.on ? '모든 프로그램을 ZIP으로 저장' : 'NC 파일로 저장';
    if (!job.every.on) seats.replaceChildren();
    cards.clear();
    const turns = turnsOf(part.rim, use.up);
    turn.put(turns.map((x, i) => [String(i), `X는 부품의 ${wayText(x, num)} 방향`]), String(Math.max(0, turns.findIndex((x) => x.every((v, k) => Math.abs(v - use.x[k]!) < 1e-6)))), (v) => {
      use.x = turns[Number(v)]!;
      build();
    });
    origin.put([...ORIGINS, ...part.holes.filter((x) => sideOf(x, use.up)).map((x): [string, string] => [`hole:${x.tag}`, `구멍 ${x.tag}의 가운데`])], use.origin, (v) => {
      use.origin = v as Origin;
      build();
    });
    zero.put([...ZEROS] as [string, string][], use.zero, (v) => {
      set({ zero: v as DrillUse['zero'] });
      build();
    });
    flat.put([...FLATS] as [string, string][], use.flat, (v) => {
      set({ flat: v as DrillUse['flat'] });
      build();
    });
    offset.put([54, 55, 56, 57, 58, 59].map((g): [string, string] => [`G${g}`, `G${g}`]), use.offset, (v) => {
      set({ offset: v });
      build();
    });
    for (const x of [...heights, number]) x.show?.();
    for (const x of flags) x.show();
    specs();
  }
  refill();
  build();
  return [
    h('p', { class: 'dlg-text' }, '모형의 구멍에서 머시닝센터의 드릴 프로그램(Fanuc)을 짓습니다. 회전수와 이송은 앱이 짐작하지 않으니 공구마다 넣으십시오.'),
    ...(jobs.length > 1 ? [selectRow('가공할 부품', jobs.map((_, i): [string, string] => [String(i), nameAt(i)]), String(jobs.indexOf(job)), (v) => {
      job = jobs[Number(v)]!;
      tell('');
      refill();
      build();
    })] : [h('p', { class: 'flat-name', 'data-i18n-ui': '' }, job.name)]),
    side.el, turn.el, origin.el, zero.el,
    pic, picHint,
    h('div', { class: 'fit-limits', role: 'group', 'aria-label': '높이와 번호' }, ...heights, number),
    flat.el, offset.el,
    ...flags.map((x) => x.el),
    wrong,
    h('p', { class: 'dlg-label' }, '구멍 규격'), list, others,
    h('p', { class: 'dlg-label' }, '공구'), tools,
    seatsHint, seats,
    told,
    text,
    h('div', { class: 'dlg-actions nest-save' }, save),
    h('p', { class: 'dlg-hint' }, `프로그램의 단위는 파일과 같은 ${inch ? '인치(G20)' : 'mm(G21)'}입니다. 구멍마다 안전 높이로 돌아갑니다(G98).`),
    ...DRILL_LIMITS.map((s) => h('p', { class: 'dlg-hint' }, s)),
  ];
}

const NS = 'http://www.w3.org/2000/svg';
const el = (tag: string, attrs: Record<string, string | number>, ...kids: (Node | string)[]): SVGElement => {
  const e = document.createElementNS(NS, tag);
  for (const [n, v] of Object.entries(attrs)) e.setAttribute(n, String(v));
  e.append(...kids);
  return e;
};
/** 공구 쪽에서 본 그림: 모서리, 이 쪽의 구멍과 번호, 원점과 두 축 */
function picture({ part, use }: Pick<Job, 'part' | 'use'>, { plan }: Pick<Made, 'plan'>, sizes: string, on: (hole: number) => boolean): SVGElement {
  const F = plan.frame;
  const { lo, hi } = plan.solid;
  const [w, t] = [hi[0] - lo[0], hi[1] - lo[1]];
  const k = 1000 / Math.max(w, t, 1e-6);
  const X = (v: number): string => ((v - lo[0]) * k).toFixed(1);
  const Y = (v: number): string => ((hi[1] - v) * k).toFixed(1);
  // 원점이 부품에서 크게 떨어졌으면 그리지 않는다
  const near = lo[0] < w * 0.6 && hi[0] > -w * 0.6 && lo[1] < t * 0.6 && hi[1] > -t * 0.6;
  const [cx, cy] = near ? [-lo[0] * k, hi[1] * k] : [0, t * k];
  const [x0, x1, y0, y1] = [Math.min(0, cx), Math.max(w * k, near ? cx + 130 : 0), Math.min(0, near ? cy - 130 : 0), Math.max(t * k, cy)];
  const pad = 46;
  const svg = el('svg', { viewBox: [x0 - pad, y0 - pad, x1 - x0 + 2 * pad, y1 - y0 + 2 * pad].map((v) => v.toFixed(1)).join(' '), role: 'img', 'aria-label': `공구 쪽에서 본 부품: ${sizes}` });
  const drawn = new Set<string>();
  const L = part.lines;
  for (let i = 0; i < L.length; i += 6) {
    const [a, b] = [toFrame(F, [L[i]!, L[i + 1]!, L[i + 2]!]), toFrame(F, [L[i + 3]!, L[i + 4]!, L[i + 5]!])];
    const [p, q] = [`${X(a[0])} ${Y(a[1])}`, `${X(b[0])} ${Y(b[1])}`];
    if (p !== q) drawn.add(p < q ? `M${p}L${q}` : `M${q}L${p}`);
  }
  svg.append(el('path', { class: 'drill-edge', d: [...drawn].join('') }));
  const mine = part.holes.flatMap((x, i) => {
    const s = sideOf(x, use.up);
    return s ? [{ x, i, at: toFrame(F, x.mouths[s > 0 ? 0 : 1]!.at) }] : [];
  });
  const size = Math.max(9, Math.min(30, 600 / Math.sqrt(mine.length + 1)));
  const tags: { at: readonly number[]; side: number; list: string[] }[] = [];
  for (const { x, i, at } of mine) {
    const go = on(i) && !plan.skips.has(i);
    const r = Math.max(4, (x.d / 2) * k);
    svg.append(el('circle', { class: go ? 'drill-on' : 'drill-off', cx: X(at[0]), cy: Y(at[1]), r: r.toFixed(1) }));
    const side = Number(X(at[0])) + Math.max(r, (x.mouths[sideOf(x, use.up) > 0 ? 0 : 1]!.d / 2) * k) + 4;
    // 한 축에 놓인 것들의 번호는 한 줄에
    const had = tags.find((q) => Math.hypot(q.at[0] - at[0], q.at[1] - at[1]) < 1e-3);
    if (had) {
      had.list.push(x.tag);
      had.side = Math.max(had.side, side);
    } else tags.push({ at, side, list: [x.tag] });
  }
  for (const { at, side, list } of tags) svg.append(el('text', { class: mine.length > 40 ? 'drill-tag' : 'drill-tag drill-few', x: side.toFixed(1), y: Number(Y(at[1])), dy: '0.36em', 'font-size': size.toFixed(1) }, list.sort(byTag).join(', ')));
  if (near)
    svg.append(
      el('path', { class: 'drill-axis', d: `M${cx.toFixed(1)} ${cy.toFixed(1)}h110m-14 -8l14 8l-14 8M${cx.toFixed(1)} ${cy.toFixed(1)}v-110m-8 14l8 -14l8 14` }),
      el('circle', { class: 'drill-zero', cx: cx.toFixed(1), cy: cy.toFixed(1), r: 7 }),
      el('text', { class: 'drill-word', x: (cx + 116).toFixed(1), y: cy.toFixed(1), dy: '0.36em' }, 'X'),
      el('text', { class: 'drill-word', x: cx.toFixed(1), y: (cy - 118).toFixed(1), 'text-anchor': 'middle' }, 'Y'),
    );
  return svg;
}
