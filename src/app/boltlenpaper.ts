/**
 * 볼트 종류 줄이기의 파일(618차 — 저장할 때 받는 조각): 볼트마다 한 줄인 CSV, 길이마다의 개수와 볼트마다의 장이 든 엑셀, 체결 부품 표의 PDF에 넣는 두 표. 값은 화면의 답(boltlen.ts)과 같고 글은 화면 언어로 적는다
 */
import { translate } from '../../site/i18n-core.mjs';
import { answerText, blocksOf, deepText, groupWords, lenOf, LEN_NOTES, type LenTable, LIMIT, partAt, rangeText, sumText, tally, growText, unthreaded, whyText, wrongText } from './boltlenask';
import { distinct, type Limits, type Say } from './boltlen';
import { type Again, splitBuy, stateText } from './boltswap';
import { type Fmt, screenLanguage } from './display';
import type { StepDoc } from './doc';
import { toCsv } from './export';
import type { FileNote } from './facedxf';
import type { FastTable } from './fastview';
import { itemName } from './fastwords';
import { fmtCount } from './format';
import { type Cell, writeXlsx } from './xlsx';

type File = Omit<FileNote, 'text'> & { text: string | Blob };
type Tr = (ko: string) => string;

/** 넣은 한계를 한 줄씩(쓰지 않아 비어 있는 것은 빼고) */
const limitsOf = (x: LenTable, f: Fmt, tr: Tr): string[] => (['held', 'clear', 'least', 'most'] as const).flatMap((k: keyof Limits) => (x.limits[k] === null ? [] : [`${tr(LIMIT[k])} ${k === 'held' ? f.num(x.limits[k]!, 3) : f.len(x.limits[k]! / x.base.mm)}`]));
/** 줄의 까닭: 지금 길이가 범위 밖인지, 범위의 두 끝, 낮춰 본 틈 */
function notesOf(s: Say, x: LenTable, t: FastTable, d: StepDoc, f: Fmt, tr: Tr): string[] {
  const wrong = wrongText(s);
  return [...(wrong ? [tr(wrong)] : []), ...whyText(s, partAt(t, x.base, d), f).map((w) => whyLine(w, tr)), ...(s.bolt.gap ? [tr(`조이면 없어질 수 있는 틈 ${f.len(s.bolt.gap / x.base.mm)}만큼 낮춰 봄`)] : [])];
}
/** 까닭 한 줄: 둘째만 파일의 글이다 */
const whyLine = (w: readonly string[], tr: Tr): string => w.map((v, i) => (i === 1 ? v : tr(v))).filter(Boolean).join(' ');
/** 묶음의 이름 */
const nameOf = (x: LenTable, i: number, f: Fmt, tr: Tr): string => { const { words, file } = groupWords(x.base.groups[i]!, f); return [tr(words), ...file].join(' · '); };

/** 볼트마다 한 줄. again이 있으면 지금 길이와 바꾼 길이로 조일 수 있는지도(619차) */
export function lenRows(d: StepDoc, t: FastTable, x: LenTable, f: Fmt, tr: Tr = (s) => s, again: Again | null = null): (string | number)[][] {
  const u = (ko: string): string => `${tr(ko)}${f.unit ? ` (${f.unit})` : ''}`;
  const n = (mm: number): string | number => (Number.isFinite(mm) ? Number(((mm / x.base.mm) * f.factor).toFixed(5)) + 0 : '');
  return [
    [tr('번호'), tr('볼트'), u('지금 길이'), u('바꿀 길이'), u('되는 길이부터'), u('되는 길이까지'), tr('길이 바꿈'), tr('까닭'), ...(again ? [tr('지금 길이로 공구'), tr('바꾼 길이로 공구')] : []), u('X'), u('Y'), u('Z')],
    ...x.plans.flatMap((p, i) =>
      p.says.map((s) => {
        const at = t.joints[s.bolt.joint]!.bolt.found!.o.map((c) => Number((c * f.factor).toFixed(5)) + 0);
        return [x.base.tags[s.bolt.joint]!, nameOf(x, i, f, tr), n(s.bolt.now), n(s.to), s.range ? n(s.range.lo) : '', s.range ? n(s.range.hi) : '', tr(answerText(s, lenOf(f, x.base.mm))), [...(s.range?.short ? [tr(rangeText(s.range, lenOf(f, x.base.mm)))] : []), ...notesOf(s, x, t, d, f, tr)].join('; '), ...(again ? [again.now, again.then].map((r) => tr(stateText(r, s.bolt.joint))) : []), ...at];
      }),
    ),
  ];
}
/** 묶음의 길이마다 지금과 바꾼 뒤의 개수 */
function countsOf(x: LenTable, i: number): { long: number; was: number; now: number }[] {
  const [g, p] = [x.base.groups[i]!, x.plans[i]!];
  const all = distinct([...g.lengths, ...p.after]);
  const [was, now] = [tally(p.says, all, (s) => s.bolt.now), tally(p.says, all, (s) => s.to)];
  return all.map((long, k) => ({ long, was: was[k]!.many, now: now[k]!.many }));
}
/** 묶음 밑에 적는 말: 모으지 못하는 볼트, 구멍을 깊게 하면, 나사를 낸 길이 */
function saidOf(d: StepDoc, t: FastTable, x: LenTable, i: number, f: Fmt, tr: Tr): string[] {
  const n = lenOf(f, x.base.mm);
  const part = partAt(t, x.base, d);
  const p = x.plans[i]!;
  const why = (s: Say, k: number): string => `${x.base.tags[s.bolt.joint]!} ${s.fixed || s.stuck ? tr(answerText(s, n)) : whyLine(whyText(s, part, f)[k] ?? [], tr)}`;
  const many = unthreaded(p);
  return [
    ...blocksOf(p, n).map(({ a, b, text }) => `${tr('한 길이로 모으지 못하는 볼트')}: ${why(a, 1)} · ${why(b, 0)} · ${tr(text)}`),
    ...x.deeper[i]!.slice(0, 3).map((q) => `${q.bolts.map((b) => x.base.tags[b.joint]).join(', ')}: ${tr(deepText(q, n))}`),
    ...(many ? [tr(growText(many))] : []),
  ];
}

interface Section {
  name: string;
  cols: (readonly [ko: string, wide: number, right?: true | 'len'])[];
  rows: { cells: string[]; notes: string[]; off: boolean }[];
  said: string[];
}
/** 체결 부품 표의 PDF(fastpaper.ts)에 넣는 두 표 */
export function lenSections(d: StepDoc, t: FastTable, x: LenTable, f: Fmt, tr: Tr): Section[] {
  const n = lenOf(f, x.base.mm);
  const num = (v: number): string => (Number.isFinite(v) ? f.lenNum(v / x.base.mm) : '—');
  return [
    {
      name: '볼트 종류 줄이기', cols: [['볼트', 0], ['길이', 30, 'len'], ['지금 개수', 30, true], ['바꾼 뒤 개수', 34, true]], said: [limitsOf(x, f, tr).join(' · '), ...LEN_NOTES.map(tr)].filter(Boolean),
      rows: x.plans.flatMap((p, i) => countsOf(x, i).map(({ long, was, now }, k, l) => ({ cells: [k ? '' : nameOf(x, i, f, tr), num(long), was ? fmtCount(was) : '—', now ? fmtCount(now) : '—'], notes: k === l.length - 1 ? [tr(sumText(p, x.base.groups[i]!.lengths.length)), ...saidOf(d, t, x, i, f, tr)] : [], off: false }))),
    },
    {
      name: '볼트마다 되는 길이', cols: [['번호', 34], ['볼트', 0], ['지금 길이', 22, 'len'], ['되는 길이', 34, 'len'], ['바꿀 길이', 22, 'len'], ['개수', 15, true]], said: [],
      rows: x.rows.flatMap((list, i) => list.map(({ first: s, says, tags }) => ({
        cells: [tags, nameOf(x, i, f, tr), num(s.bolt.now), s.range && !s.range.short ? `${num(s.range.lo)} ~ ${s.range.hi === Infinity ? '' : num(s.range.hi)}`.trim() : '—', num(s.to), fmtCount(says.length)],
        notes: [...(s.stuck || s.fixed ? [tr(answerText(s, n))] : []), ...(s.range?.short ? [tr(rangeText(s.range, n))] : []), ...notesOf(s, x, t, d, f, tr)], off: s.stuck || s.fine === false,
      }))),
    },
  ];
}

export async function lenFile(what: 'csv' | 'xlsx', d: StepDoc, t: FastTable, x: LenTable, f: Fmt, again: Again | null = null): Promise<File> {
  const tr: Tr = (ko) => translate(ko, screenLanguage());
  const rows = lenRows(d, t, x, f, tr, again);
  if (what === 'csv') return { text: `\ufeff${toCsv(rows)}`, type: 'text/csv', tail: '-bolt-lengths.csv', notes: [`볼트마다 되는 길이와 바꿀 길이를 CSV로 저장했습니다: 모두 ${fmtCount(rows.length - 1)}줄.`] };
  const u = f.unit ? ` (${f.unit})` : '';
  const cell = (v: string | number): Cell => (typeof v === 'number' ? { num: String(v), places: Math.min(3, (String(v).split('.')[1] ?? '').length) } : v);
  const bold = (l: (string | number)[]): Cell[] => l.map((s) => ({ text: String(s), bold: true }));
  const counts: Cell[][] = x.plans.flatMap((_, i) => [...countsOf(x, i).map(({ long, was, now }): Cell[] => [nameOf(x, i, f, tr), cell(Number(((long / x.base.mm) * f.factor).toFixed(5))), { num: String(was) }, { num: String(now) }]), ...saidOf(d, t, x, i, f, tr).map((s): Cell[] => [s])]);
  // 619차: 볼트 말고도 살 것 모두. 볼트는 살 길이마다 줄을 나눈다
  const n = (v: number): Cell => cell(Number((v * f.factor).toFixed(5)));
  const buys: Cell[][] = splitBuy(t, x).map(({ row: { first: q, items, nos, names }, to }) => {
    const thin = q.kind === 'nut' || q.kind === 'washer';
    return [tr(itemName(q, f)), thin ? '' : n(q.long), thin ? '' : n(to === null ? q.long : to / x.base.mm), { num: String(items.length) }, nos.join(', '), names.join(', ')];
  });
  const text = await writeXlsx([
    { name: tr('살 개수'), rows: [bold([tr('볼트'), `${tr('길이')}${u}`, tr('지금 개수'), tr('바꾼 뒤 개수')]), ...counts, [], ...[...limitsOf(x, f, tr), ...LEN_NOTES.map(tr)].map((s): Cell[] => [s])], wide: [44, 14, 12, 14], head: 1 },
    { name: tr('볼트마다'), rows: [bold(rows[0]!), ...rows.slice(1).map((r) => r.map(cell))], wide: [12, 34, 12, 12, 14, 14, 30, 60, ...(again ? [24, 24] : []), 12, 12, 12], head: 1 },
    { name: tr('살 목록'), rows: [bold([tr('종류와 규격'), `${tr('파일의 길이')}${u}`, `${tr('살 길이')}${u}`, tr('개수'), tr('번호'), tr('이름')]), ...buys], wide: [34, 14, 14, 10, 14, 40], head: 1 },
  ]);
  return { text, type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', tail: '-bolt-lengths.xlsx', notes: [`볼트 종류 줄이기를 엑셀로 저장했습니다: 살 개수 · 볼트마다 · 살 목록의 장, 볼트 ${fmtCount(rows.length - 1)}개.`] };
}
