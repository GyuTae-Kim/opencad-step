/**
 * 체결 부품 표의 파일(593차 — 저장할 때 받는 조각): 살 목록과 볼트마다의 CSV, 그리고 둘을 함께 적은 A4 세로의 PDF. 줄과 값은 화면의 표(fasttable.ts)와 같고, 글은 화면 언어로 적는다(fastwords.ts).
 * 번호는 부품표의 번호라 부품표 CSV와 부품 도면 한 벌에서 찾을 수 있다
 */
import { translate } from '../../site/i18n-core.mjs';
import { flat } from './bom';
import { type Fmt, screenLanguage } from './display';
import type { StepDoc } from './doc';
import { toCsv } from './export';
import type { FileNote } from './facedxf';
import { boltFaults, type BuyRow, type FastLimits, type Item, type Joint } from './fasttable';
import type { FastTable } from './fastview';
import { CLASH_KIND, DOUBT, FAULT, flagText, itemBits, itemName, kindName, specText } from './fastwords';
import type { FitSide } from './fittable';
import { fmtCount } from './format';
import { sizeKey } from './wrench';
import { inker } from './nameink';
import { lenSections } from './boltlenpaper';
import { splitBuy } from './boltswap';
import type { LenTable } from './boltlenask';
import type { P2 } from './outline';
import { placeName } from './panelview';
import { areaOf, PAPERS } from './paper';
import { type Page, pdfFile } from './pdf';
import { sheetAsk } from './pdfdlg';
import { type Line, Type } from './pdftext';
import { paperName } from './placed';
import { PLAIN, THIN } from './projectpdf';
import { emptySheet, numberSheet, type SetWords } from './setpaper';
import { stepWords } from './stepsay';
import { ENGLISH } from './stepwords';
import { boltTags, DIM, endWords, fixText, KEY_DIM, sayText, swing, talkOf, TOOL, TRY_NOTES, triedSize, WRENCH_LIMITS, type WrenchTable } from './wrenchask';
import { tallies } from './wrenchkinds';

type File = Omit<FileNote, 'text'> & { text: string };
type Say = (ko: string) => string;

/** 이름과 다른 것의 글 */
const clashText = (x: Item, f: Fmt, tr: Say): string[] => x.clash.map((c) => tr(c.what === 'kind' ? CLASH_KIND[c.name as keyof typeof CLASH_KIND] : c.what === 'd' ? `이름에는 ${c.name}` : `이름의 길이 ${f.len(c.name as number)}`));
const boltNotes = (j: Joint, l: FastLimits, f: Fmt, tr: Say): string[] => [...j.flags.map((q) => tr(flagText(q, f))), ...boltFaults(j, l).map((q) => tr(FAULT[q]))];
const sideNo = (s: FitSide): string => (s.no === null ? s.name : String(s.no));

/** 619차: 볼트 종류를 줄여 둔 것(lens)이 있으면 살 길이마다 줄을 나누고, 파일의 길이 곁에 살 길이를 적는다 */
export function buyCsv(t: Pick<FastTable, 'buy' | 'doubts'> & Partial<Pick<FastTable, 'joints'>>, f: Fmt, tr: Say = (x) => x, lens: LenTable | null = null): (string | number)[][] {
  const u = (ko: string): string => `${tr(ko)}${f.unit ? ` (${f.unit})` : ''}`;
  const n = (v: number | null | undefined): string | number => (v ? Number((v * f.factor).toFixed(5)) + 0 : '');
  const some = lens?.plans.length && t.joints ? { joints: t.joints, mm: lens.base.mm } : null;
  const rows = [...(some ? splitBuy({ joints: some.joints, buy: t.buy }, lens!) : t.buy.map((row) => ({ row, to: null }))), ...t.doubts.map((row) => ({ row, to: null }))];
  return [
    [tr('종류'), tr('호칭'), tr('개수'), tr('번호'), tr('이름'), u('잰 지름'), u(some ? '파일의 길이' : '길이'), ...(some ? [u('살 길이'), tr('길이 바꿈')] : []), u('두께'), u('맞변이나 바깥지름'), u('머리 높이'), tr('비고')],
    ...rows.map(({ row: { first: x, items, nos, names }, to }) => {
      const thin = x.kind === 'nut' || x.kind === 'washer';
      const bits = x.kind ? itemBits(x, f).filter((s) => !/^(?:맞변|높이|머리 지름|머리 높이) /.test(s)) : [DOUBT[x.doubt!]];
      return [tr(x.kind ? kindName(x) : '모름'), x.size?.label ?? '', items.length, nos.join('; '), names.join('; ') || tr('(이름 없음)'), n(x.d), n(thin ? 0 : x.long), ...(some ? [n(thin ? 0 : to === null ? x.long : to / some.mm), to === null ? (x.kind === 'bolt' ? tr('그대로') : '') : `${f.len(x.long)} → ${f.len(to / some.mm)}`] : []), n(thin ? x.long : 0), n(x.wide), n(x.high && !thin ? x.high : 0), [...bits.map(tr), ...clashText(x, f, tr)].join('; ')];
    }),
  ];
}
export function boltCsv(t: Pick<FastTable, 'bolts' | 'ids' | 'sideOf'>, l: FastLimits, f: Fmt, nameOf: (id: string) => string, tr: Say = (x) => x): (string | number)[][] {
  const u = (ko: string): string => `${tr(ko)}${f.unit ? ` (${f.unit})` : ''}`;
  const n = (v: number | null): string | number => (v === null ? '' : Number((v * f.factor).toFixed(5)) + 0);
  return [
    [tr('번호'), tr('이름'), tr('종류'), tr('호칭'), u('길이'), tr('조인 부품'), u('조이는 두께'), tr('물린 데'), tr('물린 부품'), u('물린 길이'), u('나온 길이'), u('구멍 바닥까지'), tr('와셔(볼트 머리 쪽)'), tr('와셔(너트 쪽)'), u('X'), u('Y'), u('Z'), tr('살펴볼 것')],
    ...t.bolts.flatMap(({ list }) =>
      list.map((j) => {
        const { bolt } = j;
        const many = (l2: readonly number[]): string => l2.map((s) => sideNo(t.sideOf(s))).join('; ');
        const how = [...new Set(j.into.map((q) => tr(q.how === 'nut' ? '너트' : '나사 구멍')))].join('; ');
        return [bolt.side.no ?? '', nameOf(t.ids[bolt.seat]!), tr(kindName(bolt)), bolt.size?.label ?? '', n(bolt.long), many(j.parts), n(j.grip), how, many(j.into.map((q) => q.seat)), n(j.held), n(j.out), n(j.room), j.washers[0].length, j.washers[1].length, ...bolt.found!.o.map(n), boltNotes(j, l, f, tr).join('; ')];
      }),
    ),
  ];
}
export function fastCsvFile(d: StepDoc, t: FastTable, l: FastLimits, f: Fmt, what: 'buy' | 'bolts', lens: LenTable | null = null): File {
  const tr: Say = (ko) => translate(ko, screenLanguage());
  const buy = what === 'buy';
  // 화면에 쓰는 이름에는 글의 방향을 가두는 보이지 않는 글자가 있다
  const rows = buy ? buyCsv(t, f, tr, lens) : boltCsv(t, l, f, (id) => tr(placeName(d, id)).replace(/[\u2066-\u2069]/g, ''), tr);
  return { text: `\ufeff${toCsv(rows)}`, type: 'text/csv', tail: buy ? '-fasteners.csv' : '-bolts.csv', notes: [buy ? `체결 부품의 살 목록을 CSV로 저장했습니다: 모두 ${fmtCount(rows.length - 1)}줄.` : `볼트마다의 표를 CSV로 저장했습니다: 볼트마다 한 줄, 모두 ${fmtCount(rows.length - 1)}줄.`] };
}

/** 공구가 되는지: 끼워서 잡고 있을 수만 있는 것은 따로(614차) */
const canText = (x: { ok: boolean; hold: boolean }): string => (x.ok ? '예' : x.hold ? '잡을 수만 있음' : '아니요');
const NOW = { socket: '넣은 소켓', spanner: '넣은 스패너', keyShort: '넣은 육각 렌치', keyLong: '넣은 육각 렌치', driver: '넣은 드라이버' } as const;
/** 볼트의 끝마다 공구마다 한 줄. 한 번에 견준 공구가 있으면(614차) 넣은 공구의 줄 뒤에 같은 칸으로 적는다: 그 답은 모두 놓인 채로 본 것이라 볼트를 조일 수 있는지의 칸들은 비운다 */
export function wrenchCsv(t: Pick<FastTable, 'joints'>, w: WrenchTable, f: Fmt, tr: Say = (x) => x): (string | number)[][] {
  const { mm } = w.ask;
  const u = (ko: string): string => `${tr(ko)}${f.unit ? ` (${f.unit})` : ''}`;
  const n = (v: number): number => Number(((v / mm) * f.factor).toFixed(5)) + 0;
  const k = talkOf(f, mm);
  const { tools } = w.ask;
  const dims = (s: number | string, side: 'out' | 'in' | 'rec', keys: readonly (keyof typeof DIM)[], over: object = {}): string => {
    const x = { ...(tools[side][s] as unknown as Record<string, number>), ...over } as Record<string, number>;
    return keys.map((q) => `${tr(side === 'in' ? KEY_DIM[q as keyof typeof KEY_DIM] : DIM[q])} ${k.len(x[q]!)}`).join(', ');
  };
  const KEYS_OF = { socket: ['out', ['wide', 'long', 'deep']], spanner: ['out', ['arm', 'thick', 'jaw']], key: ['in', ['long', 'short']], keyShort: ['in', ['long', 'short']], keyLong: ['in', ['long', 'short']], driver: ['rec', ['blade', 'reach', 'grip', 'hand']] } as const;
  const tried = w.tried?.kinds.map((q) => (q.now ? null : q)) ?? [];
  return [
    [tr('번호'), tr('종류'), tr('호칭'), tr('조일 수 있는지'), tr('뒤에 끼울 볼트'), tr('뒤에 놓을 부품'), tr('볼트 머리나 너트'), tr('공구'), tr('공구의 이름'), tr('공구의 치수'), tr('되는 공구'), tr('한 번에 도는 각'), tr('까닭'), tr('막는 것'), tr('하나만 바꾸면 되는 치수'), u('X'), u('Y'), u('Z')],
    ...w.rows.flatMap((x) =>
      x.joints.flatMap((i) => {
        const [j, say] = [w.result.joints[i]!, t.joints[i]!];
        const lines = x.lines(f);
        const part = (head: string): string => lines.find((l) => l[0] === head)?.[1] ?? '';
        const left = [x.tagOf(i), tr(kindName(say.bolt)), say.bolt.size?.label ?? '', lines[0]!.map(tr).join(' '), part('뒤에 끼울 볼트:'), part('뒤에 놓을 부품:')];
        return j.ends.flatMap((e, end) => {
          const at = w.ask.joints[i]!.ends[end]!.o.map(n);
          const path = endWords(w, i, end, x.ends[end]!).map(tr);
          if (!e.tools.length) return [[...left, tr(x.ends[end]!), '', '', '', '', '', path.join('; '), '', '', ...at]];
          const { drive } = w.ask.joints[i]!.ends[end]!;
          const size = typeof drive === 'string' ? '' : sizeKey(drive.s);
          return [
            ...e.tools.map((s) => [...left, tr(x.ends[end]!), tr(TOOL[s.tool]), tr(NOW[s.tool]), dims(size, KEYS_OF[s.tool][0], KEYS_OF[s.tool][1]), tr(canText(s)), swing(s), [...path, ...(s.ok ? [] : [tr(sayText(s, k))])].join('; '), x.under({ ...s, fix: [] }, f)[0]?.[1] ?? '', s.fix.map((q) => fixText(s, q, k).map(tr).join(' ')).join('; '), ...at]),
            ...(w.tried?.says[i] ?? []).flatMap(({ end: at0, trial, say: s0 }) => {
              const q = tried[trial];
              if (!q || at0 !== end) return [];
              const s = { ...s0, fix: [] };
              return [[...left.slice(0, 3), '', '', '', tr(x.ends[end]!), tr(TOOL[s.tool]), q.own === undefined ? tr(q.name) : flat(q.name), dims(q.key, KEYS_OF[q.tool][0], KEYS_OF[q.tool][1], triedSize(tools, q)), tr(canText(s)), swing(s), s.ok ? '' : tr(sayText(s, k)), x.under(s, f)[0]?.[1] ?? '', '', ...at]];
            }),
          ];
        });
      }),
    ),
  ];
}
export function wrenchCsvFile(_d: StepDoc, t: FastTable, w: WrenchTable, f: Fmt): File {
  const rows = wrenchCsv(t, w, f, (ko) => translate(ko, screenLanguage()));
  return { text: `\ufeff${toCsv(rows)}`, type: 'text/csv', tail: '-wrenches.csv', notes: [`볼트를 조일 공구의 답을 CSV로 저장했습니다: 볼트의 끝마다 공구마다 한 줄, 모두 ${fmtCount(rows.length - 1)}줄.`] };
}

/** 종이 mm: 제목 글자, 글줄과 작은 글줄의 높이, 줄의 위아래 여백 */
const BIG = 4.5;
const ROW = 4.2;
const LESS = 3.4;
const SMALL = 2;
const AIR = 1.3;

export function fastPdf(d: StepDoc, t: FastTable, l: FastLimits, f: Fmt, w: WrenchTable | null = null, lens: LenTable | null = null): File {
  let pen: ReturnType<typeof inker> | null = null;
  try {
    pen = inker();
  } catch {
    // 캔버스를 쓸 수 없으면 글자의 유니코드 번호로 적힌다
  }
  const type = new Type(pen);
  const own = screenLanguage();
  const words = stepWords(own);
  // 글자를 그리지 못하게 막는 브라우저에서는 말이 모두 유니코드 번호가 된다: 영어로
  const lang = !words || type.knows(Object.values(words).join('')) ? own : 'en';
  const tr: Say = (ko) => translate(ko, lang);
  const say: SetWords = { say: (lang === own && words) || ENGLISH, material: '', mass: '' };
  const paper = PAPERS.find((p) => p.key === 'A4P')!;
  const file = flat(paperName(d));
  const head = { file, date: sheetAsk({ paper: '', scale: 0 }, d.name).date, unit: f.unit };
  const a = areaOf(paper);
  const pages: Page[] = [];
  let page!: Page;
  let y = 0;
  const put = (text: string | Line, at: P2, h: number, { most = Infinity, right = false, tint = 0 } = {}): void => {
    type.draw(page, typeof text === 'string' ? type.fold(text, h)[0]! : text, at, h, { most, right, tint });
    page.pen(THIN);
  };
  const title = `${tr('체결 부품 표')} — ${file}`;
  const turn = (): void => {
    page = emptySheet(paper, head, type, say);
    pages.push(page);
    y = a.y + a.h - BIG;
    put(title, [a.x, y], BIG, { most: a.w });
    y -= 4;
  };
  turn();
  const limits = ([['나사 구멍에 물린 길이 최소(지름의 배)', l.held === null ? null : f.num(l.held, 3)], ['너트 밖으로 나온 길이 최소', l.least === null ? null : f.len(l.least)], ['너트 밖으로 나온 길이 최대', l.most === null ? null : f.len(l.most)]] as const).flatMap(([ko, v]) => (v === null ? [] : [`${tr(ko)} ${v}`]));
  const said = [
    tr('번호는 부품표의 번호입니다. 종류와 규격은 형상에서 읽은 것이고, 이름에 적힌 것과 다르면 둘 다 적습니다.'),
    ...(t.bolts.length ? [tr('조이는 두께는 머리 밑에서 첫 너트나 나사 구멍의 입구까지이고, 접시머리는 머리 위에서 잽니다. 조이는 두께와 물린 길이, 나온 길이를 더하면 볼트의 길이입니다.')] : []),
    ...(limits.length ? [`${tr('한계')}: ${limits.join(' · ')}`] : []),
  ];
  for (const s of said)
    for (const line of type.fold(s, PLAIN, a.w)) {
      y -= 4.6;
      put(line, [a.x, y], PLAIN);
    }

  /** 제목과 칸들의 표 하나. len이면 이름 뒤에 길이의 단위를 적는다. 너비가 0인 칸들은 남는 것을 나눠 갖는다. 너비는 독일어 머리가 낱말 가운데서 끊기지 않는 만큼 */
  const table = (name: string, cols: readonly (readonly [ko: string, wide: number, right?: true | 'len'])[], rows: readonly { cells: string[]; notes: string[]; off: boolean }[], said: readonly string[] = []): void => {
    if (!rows.length) return;
    const free = (a.w - cols.reduce((n, c) => n + c[1], 0)) / cols.filter((c) => !c[1]).length;
    const wide = cols.map((c) => c[1] || free);
    const edges = wide.reduce<number[]>((e, v) => [...e, e[e.length - 1]! + v], [a.x]);
    const heads = cols.map(([ko], i) => type.fold(`${tr(ko)}${cols[i]![2] === 'len' && f.unit ? ` (${f.unit})` : ''}`, SMALL, wide[i]! - 2));
    const deep = Math.max(...heads.map((x) => x.length)) * LESS + 2 * AIR;
    const cell = (s: string | Line, i: number, base: number, h: number): void => put(s, [cols[i]![2] ? edges[i + 1]! - 1 : edges[i]! + 1, base], h, { most: wide[i]! - 2, right: !!cols[i]![2] });
    const top = (): void => {
      page.line([a.x, y], [a.x + a.w, y]);
      heads.forEach((list, i) => list.forEach((s, k) => cell(s, i, y - AIR - SMALL - 0.4 - k * LESS, SMALL)));
      y -= deep;
      page.pen(0.5);
      page.line([a.x, y], [a.x + a.w, y]);
      page.pen(THIN);
    };
    const made = rows.map(({ cells, notes, off }) => {
      const lines = cells.map((s, i) => type.fold(s, PLAIN, wide[i]! - 2));
      const under = notes.length ? type.fold(notes.join(' · '), SMALL, a.w - 4) : [];
      return { lines, under, off, high: Math.max(...lines.map((x) => x.length)) * ROW + under.length * LESS + 2 * AIR };
    });
    const intro = said.flatMap((s) => type.fold(s, SMALL, a.w));
    if (y - 14 - intro.length * LESS - deep - made[0]!.high < a.y) turn();
    y -= 9;
    put(tr(name), [a.x, y], 3.2);
    for (const s of intro) {
      y -= LESS;
      put(s, [a.x, y - 0.6], SMALL, { tint: 0.35 });
    }
    y -= 2.5;
    top();
    for (const { lines, under, off, high } of made) {
      if (y - high < a.y) {
        turn();
        y -= 2;
        top();
      }
      const base = y - AIR - PLAIN - 0.6;
      lines.forEach((list, i) => list.forEach((s, k) => cell(s, i, base - k * ROW, PLAIN)));
      const low = y - AIR - Math.max(...lines.map((x) => x.length)) * ROW;
      under.forEach((s, k) => put(s, [a.x + 3, low - k * LESS - SMALL - 0.4], SMALL, { tint: off ? 0 : 0.35 }));
      if (off) {
        // 살펴볼 줄은 왼쪽에 굵은 선으로도 가린다
        page.pen(0.9);
        page.line([a.x, y - 0.7], [a.x, y - high + 0.7]);
        page.pen(THIN);
      }
      y -= high;
      page.line([a.x, y], [a.x + a.w, y]);
    }
  };
  const v = (x: number | null): string => (x === null ? '—' : f.lenNum(x));
  const names = (x: BuyRow): string => x.names.map((s) => flat(s) || tr('(이름 없음)')).join(', ');
  const buys = lens?.plans.length ? splitBuy(t, lens) : t.buy.map((row) => ({ row, to: null }));
  table('살 목록', [['번호', 20], ['종류와 규격', 62], ['이름', 0], ['개수', 15, true]], buys.map(({ row: x, to }) => ({ cells: [x.nos.join(', '), tr(itemName(x.first, f)), names(x), fmtCount(x.items.length)], notes: [...(to === null ? [] : [`${tr('살 길이')} ${f.len(to / lens!.base.mm)}`]), ...itemBits(x.first, f).map(tr), ...clashText(x.first, f, tr)], off: x.first.clash.length > 0 })));
  table('볼트마다', [['번호', 12], ['종류와 규격', 0], ['조인 부품', 22], ['조이는 두께', 19, 'len'], ['물린 길이', 23.5, 'len'], ['나온 길이', 18, 'len'], ['와셔', 14, true], ['개수', 16, true]], t.bolts.map(({ first: j, list }) => {
    const notes = boltNotes(j, l, f, tr);
    const into = j.into.length ? [`${tr(j.into.some((q) => q.how === 'nut') ? '너트' : '나사 구멍')} ${j.into.map((q) => sideNo(t.sideOf(q.seat))).join(', ')}`] : [];
    return { cells: [sideNo(j.bolt.side), tr(itemName(j.bolt, f)), j.parts.map((s) => sideNo(t.sideOf(s))).join(', ') || '—', v(j.grip), v(j.held), j.into.some((q) => q.how === 'nut') ? v(j.out) : '—', `${fmtCount(j.washers[0].length)} + ${fmtCount(j.washers[1].length)}`, fmtCount(list.length)], notes: [...into, ...(j.room === null || j.room < 0 ? [] : [tr(`구멍 바닥까지 ${f.len(j.room)}`)]), ...notes], off: notes.length > 0 };
  }));
  // 618차: 볼트 종류 줄이기
  if (lens?.plans.length) for (const x of lenSections(d, t, lens, f, tr)) table(x.name, x.cols, x.rows, x.said);
  if (w) {
    // 609차: 볼트마다 조일 공구. 번호는 화면과 CSV의 것(부품표의 번호와 몇째인지)
    const k = talkOf(f, w.ask.mm);
    const size = (v: number): string => k.len(v);
    const { tools } = w.ask;
    const used = [
      ...Object.entries(tools.out).map(([s, x]) => `${tr(`맞변 ${size(Number(s))}의 소켓과 스패너`)}: ${(['wide', 'long', 'deep', 'jaw', 'thick', 'arm'] as const).map((q) => `${tr(DIM[q])} ${size(x[q])}`).join(', ')}`),
      ...Object.entries(tools.in).map(([s, x]) => `${tr(`맞변 ${size(Number(s))}의 육각 렌치`)}: ${tr(KEY_DIM.long)} ${size(x.long)}, ${tr(KEY_DIM.short)} ${size(x.short)}`),
      ...Object.entries(tools.rec).map(([s, x]) => `${tr(`너비 ${size(Number(s))} 홈의 드라이버`)}: ${(['blade', 'reach', 'grip', 'hand'] as const).map((q) => `${tr(DIM[q])} ${size(x[q])}`).join(', ')}`),
      `${tr('부품과의 여유')} ${size(tools.gap)}`,
      ...(Object.keys(tools.out).length ? [`${tr(DIM.extend)} ${size(tools.extend)}`, `${tr(DIM.handle)} ${size(tools.handle)}`, `${tr('라쳇 자루의 굵기')} ${size(tools.handleThick)}`, `${tr('소켓을 한 번에 돌리는 각')} ${f.deg(tools.turn.socket)}`, `${tr('스패너를 한 번에 돌리는 각')} ${f.deg(tools.turn.spanner)}`] : []),
      ...(Object.keys(tools.in).length ? [`${tr('육각 렌치를 한 번에 돌리는 각')} ${f.deg(tools.turn.key)}`] : []),
    ];
    const order = w.result.order.map((i) => w.rows.find((x) => x.joints.includes(i))!.tagOf(i)).join(' → ');
    const say = (l: readonly string[]): string => l.map(tr).join(' ');
    table('조일 공구', [['번호', 24], ['종류와 규격', 61], ['조일 수 있는지', 0], ['개수', 15, true]], w.rows.map((x) => {
      const [head, ...rest] = x.lines(f);
      const one = x.joints[0]!;
      const ends = w.result.joints[one]!.ends;
      return {
        cells: [x.joints.map((i) => x.tagOf(i)).join(', '), tr(itemName(t.joints[one]!.bolt, f)), say(head!), fmtCount(x.joints.length)], off: x.say.state !== 'yes',
        notes: [...rest.map(say), ...ends.flatMap((e, i) => e.tools.flatMap((s) => (s.ok ? [] : [`${tr(x.ends[i]!)} ${tr(TOOL[s.tool])}: ${[tr(sayText(s, k)), ...x.under(s, f).map(say)].join(', ')}`])))],
      };
    }), [...WRENCH_LIMITS.map(tr), used.join(' · '), ...(order ? [`${tr('앞뒤가 매인 볼트를 조이는 차례:')} ${order}`] : [])]);
    if (w.tried) {
      // 614차: 한 번에 견준 공구. 화면은 까닭을 넷까지만 보이지만 종이에는 모두 적는다
      const { kinds, says } = w.tried;
      const ends = w.ask.joints.map((j) => j.ends.length);
      const list = tallies(says, kinds.length, boltTags(t), ends, (x) => sayText({ ...x.say, fix: [] }, k));
      const some = (tool: string): boolean => kinds.some((q) => q.tool === tool && !q.now && q.own === undefined);
      table('견준 공구', [['공구', 0], ['맞변', 23], ['공구의 치수', 72], ['되는 데', 20, true]], kinds.map((q, i) => {
        const [x, v] = [list[i]!, triedSize(tools, q)];
        const all = x.yes.length + x.hold.length + x.no.reduce((n, y) => n + y.tags.length, 0);
        const cell = q.tool === 'key' ? [[KEY_DIM.long, v.long], [KEY_DIM.short, v.short]] as const : q.tool === 'socket' ? [[DIM.wide, v.wide], [DIM.long, v.long]] as const : [[DIM.arm, v.arm], [DIM.thick, v.thick]] as const;
        return {
          cells: [q.own === undefined ? tr(q.name) : flat(q.name), size(Number(q.key)), cell.map(([ko, n]) => `${tr(ko)} ${size(n)}`).join(', '), `${fmtCount(x.yes.length)} / ${fmtCount(all)}`], off: !x.yes.length,
          notes: [...(x.yes.length ? [`${tr('들어가고 돎:')} ${x.yes.join(', ')}`] : []), ...(x.hold.length ? [`${tr('잡을 수만 있음:')} ${x.hold.join(', ')}`] : []), ...x.no.map((y) => `${y.tags.join(', ')} — ${tr(y.why)}`)],
        };
      }), [TRY_NOTES.how, ...(ends.some((n) => n > 1) ? [TRY_NOTES.two] : []), ...(some('socket') ? [TRY_NOTES.socket] : []), ...(some('spanner') ? [TRY_NOTES.spanner] : [])].map(tr));
    }
  }
  table('체결 부품인지 모름', [['번호', 20], ['이름', 0], ['잰 지름과 길이', 44], ['개수', 15, true]], t.doubts.map((x) => ({ cells: [x.nos.join(', '), names(x), x.first.found ? specText(x.first, f) : '—', fmtCount(x.items.length)], notes: [tr(DOUBT[x.first.doubt!]), ...clashText(x.first, f, tr)], off: false })));
  pages.forEach((p, i) => numberSheet(p, paper, i + 1, pages.length));
  return { text: pdfFile(pages, title, type.fonts), type: 'application/pdf', tail: '-fasteners.pdf', notes: [`체결 부품 표를 PDF로 저장했습니다: 모두 ${fmtCount(pages.length)}쪽.`] };
}
