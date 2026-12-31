/**
 * 전에 만든 부품 찾기의 파일(617차 — 저장할 때 받는 조각): A4 세로의 PDF(찾을 부품마다 가까운 차례의 표, 겹쳐 보고 있으면 그 그림), 찾은 것마다 한 줄인 CSV, 찾은 것과 본 파일의 두 장짜리 엑셀. 말은 화면(madeview.ts)과 같고 화면 언어로 적는다
 */
import type { Viewer3d } from 'opencad-viewer3d';
import { translate } from '../../site/i18n-core.mjs';
import { flat } from './bom';
import { faceBits } from './compareview';
import { specBits } from './comparespec';
import { type Fmt, screenLanguage } from './display';
import { toCsv } from './export';
import type { FileNote } from './facedxf';
import { fmtCount } from './format';
import { mmOf } from './liftask';
import { kindText, MADE_LIMITS, noteTexts, shareText, targetText, unknownText } from './madeask';
import type { MadeRow } from './madejob';
import { type MadeSource, NOW, type Picked, WAS } from './madeview';
import { inker } from './nameink';
import type { P2 } from './outline';
import { areaOf, PAPERS } from './paper';
import { type Page, pdfFile } from './pdf';
import { sheetAsk } from './pdfdlg';
import { type Line, Type } from './pdftext';
import { paperName } from './placed';
import { PLAIN, THIN } from './projectpdf';
import { friendlyError } from './protocol';
import { emptySheet, numberSheet, type SetWords } from './setpaper';
import { type Shot, shoot } from './shot';
import { stepWords } from './stepsay';
import { ENGLISH } from './stepwords';
import { type Cell, writeXlsx } from './xlsx';

type File = Omit<FileNote, 'text'> & { text: string | Blob };
type Say = (ko: string) => string;
/** 다른 것마다 한 마디 */
function changes(r: MadeRow, f: Fmt, mm: number, tr: Say): string[] {
  return [
    ...r.lines.map((l) => faceBits(l, f, mm).map(([ko, v]) => `${tr(ko)}${v ? ` ${v}` : ''}`).join(' · ')),
    ...r.spec.map((l) => specBits(l, f, tr).flatMap((b) => (typeof b === 'string' ? [b] : [])).join('')),
  ];
}
const remarks = (r: MadeRow, f: Fmt, mm: number, tr: Say): string[] => [...noteTexts(r, f, mm), ...unknownText(r.unknown)].map(tr);
const partOf = (r: MadeRow, tr: Say): string => `${flat(targetText(r))}${r.body ? ` (${tr('바디 하나')})` : ''}`;
const stateOf = (x: Picked, tr: Say): string => {
  const s = x.state;
  if (!s) return tr('보지 않음');
  if (s.fail !== undefined) return `${tr('읽지 못함')}: ${tr(friendlyError(s.fail))}`;
  if (s.self) return tr('지금 연 파일');
  return tr(s.skipped ? '남긴 요약에 볼 것이 없어 읽지 않음' : '견줬음');
};

const HEAD = ['찾을 부품', '파일', '부품', '놓인 수', '찾은 갈래', '같은 정도 (%)', '배율'] as const;
const cellsOf = (s: MadeSource, r: MadeRow, tr: Say): (string | number)[] => [flat(targetText(s.targets[r.target]!)), flat(s.files[r.file]!.name), partOf({ ...r, count: 1 }, tr), r.count, tr(kindText(r)), r.kind === 'near' || r.kind === 'doubt' ? Math.min(99.9, Math.floor(r.share * 1000) / 10) : 100, r.scale ? Number(r.scale.toPrecision(7)) : 1];
export function madeCsv(s: MadeSource, f: Fmt): File {
  const tr: Say = (ko) => translate(ko, screenLanguage());
  const mm = mmOf(s.d);
  const rows: (string | number)[][] = [
    [...HEAD.map(tr), `${tr('가장 멀리 벌어진 거리')}${f.unit ? ` (${f.unit})` : ''}`, tr('다른 것(전에 만든 것 → 지금 부품)'), tr('비고')],
    ...s.rows.map((r) => [...cellsOf(s, r, tr), r.off === undefined ? '' : Number(((r.off / mm) * f.factor).toFixed(6)), changes(r, f, mm, tr).join('; '), remarks(r, f, mm, tr).join(' ')]),
  ];
  return { text: `\ufeff${toCsv(rows)}`, type: 'text/csv', tail: '-made-before.csv', notes: [`찾은 것을 CSV로 저장했습니다: 모두 ${fmtCount(s.rows.length)}줄.`] };
}
export async function madeXlsx(s: MadeSource, f: Fmt): Promise<File> {
  const tr: Say = (ko) => translate(ko, screenLanguage());
  const mm = mmOf(s.d);
  const head = (l: string[]): Cell[] => l.map((text) => ({ text, bold: true }));
  const cell = (v: string | number): Cell => (typeof v === 'number' ? { num: String(v) } : v);
  const text = await writeXlsx([
    { name: tr('찾은 것'), head: 1, wide: [24, 36, 24, 8, 24, 12, 10, 60, 50], rows: [head([...HEAD.map(tr), tr('다른 것(전에 만든 것 → 지금 부품)'), tr('비고')]), ...s.rows.map((r): Cell[] => [...cellsOf(s, r, tr).map(cell), changes(r, f, mm, tr).join('; '), remarks(r, f, mm, tr).join(' ')])] },
    { name: tr('본 파일'), head: 1, wide: [48, 10, 10, 50], rows: [head([tr('파일'), tr('부품 수'), tr('찾은 것'), tr('비고')]), ...s.files.map((x, i): Cell[] => [flat(x.name), x.state && !x.state.self && x.state.fail === undefined ? { num: String(x.state.parts) } : '', { num: String(s.rows.filter((r) => r.file === i).length) }, stateOf(x, tr)])] },
  ]);
  return { text, type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', tail: '-made-before.xlsx', notes: [`찾은 것을 엑셀로 저장했습니다: 찾은 것 ${fmtCount(s.rows.length)}줄, 본 파일 ${fmtCount(s.files.length)}줄.`] };
}

/** 종이 mm: 제목, 줄 높이, 작은 글, 줄의 위아래 여백, 그림의 가장 큰 높이 */
const [BIG, ROW, SMALL, AIR, TALL] = [4.5, 4, 2, 1.1, 80];
type Col = readonly [head: string, wide: number, right?: true];
export function madePdf(s: MadeSource, f: Fmt, viewer: Viewer3d | null, photo: (v: Viewer3d) => Shot | null = shoot): File {
  const { d, use: u } = s;
  const mm = mmOf(d);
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
  const area = areaOf(paper);
  const file = flat(paperName(d));
  const head = { file, date: sheetAsk({ paper: '', scale: 0 }, d.name).date, unit: f.unit };
  const title = `${tr('전에 만든 부품 찾기')} — ${file}`;
  const pages: Page[] = [];
  let page!: Page;
  let y = 0;
  const put = (text: string | Line, at: P2, h: number, { most = Infinity, right = false } = {}): void => {
    type.draw(page, typeof text === 'object' ? text : type.fold(text, h)[0]!, at, h, { most, right });
    page.pen(THIN);
  };
  const turn = (): void => {
    page = emptySheet(paper, head, type, say);
    pages.push(page);
    y = area.y + area.h - BIG;
    put(title, [area.x, y], BIG, { most: area.w });
    y -= 3;
  };
  const para = (text: string, h = PLAIN, step = 4.6): void => {
    for (const l of type.fold(text, h, area.w)) {
      if (y - step < area.y) turn();
      put(l, [area.x, (y -= step)], h);
    }
  };
  /** 칸마다 여러 줄. 한 쪽보다 긴 줄은 쪽을 넘겨 이어 적는다 */
  const table = (name: string, cols: readonly Col[], rows: readonly string[][][]): void => {
    const need = cols.map(([, most]) => most);
    const spare = area.w - need.reduce((n, v) => n + v, 0);
    const blanks = need.filter((v) => !v).length || 1;
    const wide = need.map((v) => v || spare / blanks);
    const edges = wide.reduce<number[]>((e, v) => [...e, e[e.length - 1]! + v], [area.x]);
    const heads = cols.map(([text], i) => type.fold(text, SMALL, wide[i]! - 1.6));
    const deep = heads.reduce((m, l) => Math.max(m, l.length), 1) * 3.2 + 2 * AIR;
    const cell = (text: Line, i: number, base: number, h: number): void => put(text, [cols[i]![2] ? edges[i + 1]! - 0.8 : edges[i]! + 0.8, base], h, { right: !!cols[i]![2], most: wide[i]! - 1.6 });
    const top = (): void => {
      page.line([area.x, y], [area.x + area.w, y]);
      heads.forEach((l, i) => l.forEach((q, n) => cell(q, i, y - AIR - SMALL - 0.3 - n * 3.2, SMALL)));
      y -= deep;
      page.pen(0.5);
      page.line([area.x, y], [area.x + area.w, y]);
      page.pen(THIN);
    };
    const lines = rows.map((r) => r.map((q, i) => q.flatMap((t) => type.fold(t, PLAIN, wide[i]! - 1.6))));
    if (y - 8 - deep - 3 * ROW < area.y) turn();
    y -= 2;
    for (const l of type.fold(name, 3, area.w)) put(l, [area.x, (y -= 4.8)], 3);
    y -= 1.5;
    top();
    for (const r of lines) {
      const many = r.reduce((m, l) => Math.max(m, l.length), 1);
      const room = (): number => Math.floor((y - area.y - 2 * AIR) / ROW);
      if (room() < Math.min(many, 3)) {
        turn();
        y -= 2;
        top();
      }
      for (let from = 0; from < many; ) {
        const n = Math.min(many - from, Math.max(1, room()));
        r.forEach((l, i) => l.slice(from, from + n).forEach((q, k) => cell(q, i, y - AIR - PLAIN - 0.5 - k * ROW, PLAIN)));
        y -= n * ROW + 2 * AIR;
        page.line([area.x, y], [area.x + area.w, y]);
        from += n;
        if (from < many) {
          turn();
          y -= 2;
          top();
        }
      }
    }
    y -= 2.5;
  };
  turn();
  y -= 1;
  const seen = s.files.filter((x) => x.state).length;
  para(tr(`파일 ${fmtCount(seen)}개를 봤습니다.`), 3.5, 5.6);
  para(`${tr('같다고 볼 거리')} ${f.len(u.gap / mm)} · ${tr('어디까지 볼지')}: ${u.share < 100 ? tr(`같은 정도가 ${u.share}% 넘게`) : tr('같은 것과 거울 짝만')}`);
  if (s.part) para(`! ${tr(`파일 ${fmtCount(s.files.length - seen)}개는 보지 않고 멈췄습니다.`)}`, 3, 5);
  for (const x of MADE_LIMITS) para(tr(x));
  // 겹쳐 보고 있는 것의 그림
  const shot = s.shown && viewer ? photo(viewer) : null;
  if (shot) {
    const by = Math.min(area.w / shot.w, TALL / shot.h);
    const [w, high] = [shot.w * by, shot.h * by];
    if (y - high - 12 < area.y) turn();
    para(`${tr('겹쳐 본 것:')} ${flat(s.files[s.shown!.file]!.name)} · ${partOf(s.shown!, tr)}`, 3, 5.5);
    y -= 1.5;
    page.picture(0, [area.x + (area.w - w) / 2, y - high], w, high);
    y -= high + 5;
    ([['지금 부품에서 다른 면', NOW], ['전에 만든 것의 모서리와 다른 면', WAS]] as const).reduce((x, [ko, c]) => {
      page.pen(THIN, [], 0, c.slice(0, 3) as [number, number, number]);
      page.fill([[[x, y], [x + 3, y], [x + 3, y + 3], [x, y + 3]]]);
      page.pen(THIN);
      const text = tr(ko);
      put(text, [x + 4.2, y + 0.5], PLAIN);
      return x + 4.2 + type.wide(text, PLAIN) + 6;
    }, area.x);
    y -= 2;
  }
  const cols: Col[] = [[tr('파일'), 0], [tr('부품'), 29], [tr('찾은 갈래'), 27], [tr('같은 정도'), 14, true], [tr('다른 것(전에 만든 것 → 지금 부품)'), 74]];
  const none: string[] = [];
  s.targets.forEach((t, i) => {
    const rows = s.rows.filter((r) => r.target === i);
    if (!rows.length) none.push(`${flat(targetText(t))}${t.why ? ` (${tr('닫힌 입체가 아님')})` : ''}`);
    else table(flat(targetText(t)), cols, rows.map((r) => [[flat(s.files[r.file]!.name)], [partOf(r, tr)], [tr(kindText(r))], [shareText(r, f)], [...changes(r, f, mm, tr), ...remarks(r, f, mm, tr)]]));
  });
  if (none.length) para(`${tr('전에 만든 것을 찾지 못한 부품:')} ${none.join(', ')}`, 3, 5);
  const bad = s.files.filter((x) => x.state?.fail !== undefined);
  if (bad.length) table(tr('읽지 못한 파일'), [[tr('파일'), 0], [tr('까닭'), 90]], bad.map((x) => [[flat(x.name)], [tr(friendlyError(x.state!.fail!))]]));
  pages.forEach((p, i) => numberSheet(p, paper, i + 1, pages.length));
  return { text: pdfFile(pages, title, type.fonts, undefined, shot ? [shot] : []), type: 'application/pdf', tail: '-made-before.pdf', notes: [`찾은 것을 PDF로 저장했습니다: 모두 ${fmtCount(pages.length)}쪽.`] };
}
