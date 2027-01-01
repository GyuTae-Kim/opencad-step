/**
 * 이 부품을 빼려면의 파일(616차 — 저장할 때 받는 조각): 설명서 꼴의 A4 세로 PDF(걸음마다 그림과 풀 것 · 공구 · 무게 · 떨어질 것, 끝에 걸음의 표)와 걸음마다 한 줄인 CSV. 값과 글은 화면(pullview.ts)과 같고 화면 언어로 적는다.
 * 거꾸로 조립하는 차례는 같은 표의 「조립 차례」 칸이다
 */
import type { Viewer3d } from 'opencad-viewer3d';
import { translate } from '../../site/i18n-core.mjs';
import { type Fmt, screenLanguage } from './display';
import { toCsv } from './export';
import type { FileNote } from './facedxf';
import type { V3 } from './fits';
import { fmtCount } from './format';
import { mmOf } from './liftask';
import { inker } from './nameink';
import type { P2 } from './outline';
import { areaOf, PAPERS } from './paper';
import { type Page, pdfFile } from './pdf';
import { sheetAsk } from './pdfdlg';
import { type Line, Type } from './pdftext';
import { PARTIAL, paperName, partial } from './placed';
import { PLAIN, THIN } from './projectpdf';
import { boltText, dirText, FALL_WORD, kgText, LOOSE, LOOSE_HOW, nameText, PULL_LIMITS, type PullName, type PullRow, toolLines, workText } from './pullask';
import { eachPoint, FALLING, PULLED, type PullSource } from './pullview';
import { emptySheet, numberSheet, type SetWords } from './setpaper';
import { type Shot, shoot } from './shot';
import { stepWords } from './stepsay';
import { ENGLISH } from './stepwords';
import { cameraLooking } from './viewhelp';

type File = Omit<FileNote, 'text'> & { text: string | Blob };
type Say = (ko: string) => string;
const notesOf = (s: PullSource, saved: string): string[] => [saved, ...(partial(s.d) ? [PARTIAL] : [])];
const names = (l: readonly PullName[]): string => l.map(nameText).join(', ');
/** 부품의 이름이 든 토막은 옮기지 않는다 */
const words = (bits: readonly string[], tr: Say): string => bits.map((b) => (/^\d+\. /.test(b) ? b : tr(b))).join(' ');
/** 줄 하나의 살펴볼 것들 */
function cares(r: PullRow, f: Fmt, tr: Say): string[] {
  return [
    ...r.falls.map((x) => `${tr(FALL_WORD[x.how])} ${names(x.names)} (${tr(kgText(f, x))})`),
    ...r.tight.map(([p, q]) => `${tr('틈이 없는 끼움이라 빠지지 않을 수 있음:')} ${nameText(p)} ↔ ${nameText(q)}`),
    ...r.holes.map((x) => `${tr('볼트가 있을 수 있음(맞댄 구멍에 그려지지 않음):')} ${nameText(x.a)} ↔ ${nameText(x.b)} Ø${f.lenNum(x.d)} ×${fmtCount(x.count)}`),
    ...(r.spring.length ? [`${tr('벌리거나 오므려 빼는 고리:')} ${names(r.spring)}`] : []),
  ];
}
const what = (r: PullRow, f: Fmt, tr: Say): string => [names(r.names), ...(boltText(r, f) ? [boltText(r, f)].map(tr) : []), ...(r.ride.length ? [`${tr('달려서 함께 나옴:')} ${names(r.ride)}`] : [])].join(' · ');
const isLast = (r: PullRow, s: PullSource): boolean => r === s.table.rows[s.table.rows.length - 1];

export function pullCsv(s: PullSource, f: Fmt): File {
  const tr: Say = (ko) => translate(ko, screenLanguage());
  const unit = f.unit ? ` (${f.unit})` : '';
  const { rows } = s.table;
  const n = (v: number): number => Number((v * f.factor).toPrecision(6)) + 0;
  const list: (string | number)[][] = [
    [tr('걸음'), tr('조립 차례'), tr('하는 일'), tr('부품'), tr('볼트'), tr('개수'), ...'XYZ'.split('').map((c) => `${tr('빼는 방향')} ${c}`), `${tr('벗어나기까지')}${unit}`, tr('공구'), `${tr('무게')} (kg)`, tr('떨어질 것'), tr('살펴볼 것')],
    ...rows.map((r) => {
      const care = cares({ ...r, falls: [] }, f, tr);
      return [r.no, rows.length + 1 - r.no, tr(workText(r, isLast(r, s))), [names(r.names), ...(r.ride.length ? [`${tr('달려서 함께 나옴:')} ${names(r.ride)}`] : [])].join(' · '), boltText(r, f) && tr(boltText(r, f)), r.kind === 'bolt' ? r.steps.length : r.names.reduce((m, x) => m + x.count, 0), ...r.way.map((v) => Number(v.toFixed(6)) + 0), n(r.go), toolLines(r, f, mmOf(s.d), s.nameOf).map((b) => words(b, tr)).join(' / '), r.kg > 0 ? `${r.least ? '≥ ' : ''}${Number(r.kg.toPrecision(6))}` : '', r.falls.map((x) => `${tr(FALL_WORD[x.how])} ${names(x.names)}`).join('; '), [...(r.before.length ? [`${tr('공구가 들어가게 먼저 뺀 것:')} ${names(r.before)}`] : []), ...care].join('; ')];
    }),
  ];
  return { text: `\ufeff${toCsv(list)}`, type: 'text/csv', tail: '-removal.csv', notes: notesOf(s, `빼는 차례를 CSV로 저장했습니다: 걸음마다 한 줄, 모두 ${fmtCount(rows.length)}줄.`) };
}

/** 걸음마다의 그림: 모든 걸음에서 움직이는 것들을 두른 한 자리에서, 위쪽이 위로 가게 비스듬히 */
function pictures(s: PullSource, v: Viewer3d, photo: (v: Viewer3d) => Shot | null, was0: number | null): (Shot | null)[] {
  const was = v.getCamera();
  const aspect = v.canvas.clientWidth / Math.max(1, v.canvas.clientHeight);
  const { rows } = s.table;
  const move = new Map<string, V3[]>();
  const b = s.d.scene.bounds;
  const size = b ? Math.hypot(...[0, 1, 2].map((k) => b.max[k]! - b.min[k]!)) : 1;
  for (const r of rows) for (const id of r.meshes) move.set(id, [...(move.get(id) ?? [[0, 0, 0]]), r.way.map((c) => c * (r.go + 0.2 * size)) as V3]);
  const [min, max]: [V3, V3] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
  for (const m of s.d.scene.meshes) {
    const by = move.get(m.id);
    if (by) eachPoint(m, (p) => { for (const q of by) for (let k = 0; k < 3; k++) [min[k], max[k]] = [Math.min(min[k]!, p[k]! + q[k]!), Math.max(max[k]!, p[k]! + q[k]!)]; });
  }
  const up = s.use.up;
  const side: V3 = Math.abs(up[0]) > 0.9 ? [0, 1, 0] : [1, 0, 0];
  const other: V3 = [up[1] * side[2] - up[2] * side[1], up[2] * side[0] - up[0] * side[2], up[0] * side[1] - up[1] * side[0]];
  const dir = up.map((c, k) => 0.5 * c + 0.55 * side[k]! - 0.7 * other[k]!) as V3;
  try {
    return rows.map((_, i) => {
      s.dress?.(i);
      v.setCamera(cameraLooking(was, dir, { min, max }, aspect));
      return photo(v);
    });
  } finally {
    s.dress?.(was0);
    v.setCamera(was);
  }
}

/** 종이 mm: 제목, 그림의 폭과 가장 큰 높이, 글의 줄 높이 */
const [BIG, WIDE, TALL, STEP] = [4.5, 82, 58, 4.4];
type Col = readonly [head: string, wide: number, right?: true];

export function pullPdf(s: PullSource, f: Fmt, viewer: Viewer3d | null, photo: (v: Viewer3d) => Shot | null = shoot, now: number | null = null): File {
  const { d, table: t } = s;
  const { answer: a, rows } = t;
  let pen: ReturnType<typeof inker> | null = null;
  try {
    pen = inker();
  } catch {
    // 캔버스를 쓸 수 없으면 글자의 유니코드 번호로 적힌다
  }
  const type = new Type(pen);
  const own = screenLanguage();
  const said = stepWords(own);
  // 글자를 그리지 못하게 막는 브라우저에서는 말이 모두 유니코드 번호가 된다: 영어로
  const lang = !said || type.knows(Object.values(said).join('')) ? own : 'en';
  const tr: Say = (ko) => translate(ko, lang);
  const say: SetWords = { say: (lang === own && said) || ENGLISH, material: '', mass: '' };
  const paper = PAPERS.find((p) => p.key === 'A4P')!;
  const area = areaOf(paper);
  const file = paperName(d).replace(/\s+/g, ' ').trim();
  const head = { file, date: sheetAsk({ paper: '', scale: 0 }, d.name).date, unit: f.unit };
  const title = `${tr('이 부품을 빼려면')} — ${s.target}`;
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
  const ids = (atoms: readonly number[]): string => names(atoms.map((x) => { const q = t.base.side.get(t.base.meshes[x]![0]!); return { no: q?.no ?? null, name: q?.name ?? '', count: 1 }; }));
  turn();
  y -= 1;
  para(a.ok ? tr(`먼저 풀 볼트 ${fmtCount(t.bolts)}개 · 먼저 뺄 것 ${fmtCount(t.parts)}개`) : tr('곧게는 나오지 않음'), 3.5, 5.6);
  if (a.ok && !a.sure) para(tr('더 적을 수 있음: 모든 묶음을 대어 보지 못했습니다.'));
  if (a.stuck?.atoms.length) para(`${tr('끝까지 막는 것:')} ${ids(a.stuck.atoms)}`);
  para(`${tr('움직이지 않을 것:')} ${a.fixed.length ? ids(a.fixed) : '—'} · ${tr('중력의 반대쪽')} ${dirText(s.use.up, f)} · ${tr('옆으로 남길 틈')} ${f.len(s.use.room / mmOf(d))}`);
  if (a.bound.length) para(`! ${tr('떼지 않는 것이라 함께 나옴:')} ${ids(a.bound)}`, 3, 5);
  if (a.loose.length) {
    para(`! ${tr(LOOSE)}`, 3, 5);
    for (const x of a.loose) para(`${ids(x.atoms)} — ${tr(FALL_WORD[x.how])}${x.riders.length ? ` · ${tr('거기 딸린 것:')} ${ids(x.riders)}` : ''}`);
    para(tr(LOOSE_HOW));
  }
  if (partial(d)) para(`! ${tr(PARTIAL)}`, 3, 5);
  if (s.unread) para(`! ${tr(`면을 읽지 못한 부품 ${fmtCount(s.unread)}개에서는 볼트와 끼움을 찾지 못했습니다. 그 부품을 묶은 볼트가 있는지 직접 보십시오.`)}`, 3, 5);
  for (const x of PULL_LIMITS) para(tr(x));
  // 색의 뜻
  y -= 6;
  ([['나오는 것', PULLED], ['떨어질 것', FALLING]] as const).reduce((x, [ko, c]) => {
    page.pen(THIN, [], 0, c.slice(0, 3) as [number, number, number]);
    page.fill([[[x, y], [x + 3, y], [x + 3, y + 3], [x, y + 3]]]);
    page.pen(THIN);
    put(tr(ko), [x + 4.2, y + 0.5], PLAIN);
    return x + 4.2 + type.wide(tr(ko), PLAIN) + 6;
  }, area.x);
  y -= 3;
  // 걸음마다: 왼쪽에 그림, 오른쪽에 글
  const shots = viewer ? pictures(s, viewer, photo, now) : [];
  const drawn: Shot[] = [];
  const room = area.w - WIDE - 5;
  for (const [i, r] of rows.entries()) {
    const shot = shots[i] ?? null;
    const by = shot ? Math.min(WIDE / shot.w, TALL / shot.h) : 0;
    const [w, high] = shot ? [shot.w * by, shot.h * by] : [0, 0];
    const text: { l: Line; h: number }[] = [];
    const add = (x: string, h = PLAIN): void => {
      for (const l of type.fold(x, h, shot ? room : area.w)) text.push({ l, h });
    };
    add(`${r.no}. ${tr(workText(r, isLast(r, s)))}${r.kind === 'bolt' ? ` ×${fmtCount(r.steps.length)}` : ''}`, 3.4);
    add(what(r, f, tr));
    add(`${tr(`방향 ${dirText(r.way, f)}`)}${r.go > 0 ? ` · ${tr(`벗어나기까지 ${f.len(r.go)}`)}` : ''} · ${tr(kgText(f, r))}${r.bench ? ` · ${tr('밖에 꺼내 놓고')}` : ''}`);
    for (const l of toolLines(r, f, mmOf(d), s.nameOf)) add(words(l, tr));
    if (r.before.length) add(`${tr('공구가 들어가게 먼저 뺀 것:')} ${names(r.before)}`);
    for (const x of cares(r, f, tr)) add(`! ${x}`, 2.7);
    const deep = text.reduce((n, x) => n + (x.h > 3 ? STEP + 1.2 : STEP), 0);
    const need = Math.max(high, deep) + 5;
    if (y - Math.min(need, area.h - 20) < area.y) turn();
    page.line([area.x, y], [area.x + area.w, y]);
    y -= 1.5;
    if (shot) page.picture(drawn.push(shot) - 1, [area.x + (WIDE - w) / 2, y - high], w, high);
    let at = y;
    for (const { l, h } of text) {
      at -= h > 3 ? STEP + 1.2 : STEP;
      if (at < area.y) {
        turn();
        at = y - STEP;
      }
      put(l, [area.x + (shot ? WIDE + 5 : 0), at], h);
    }
    y = Math.min(at, y - high) - 3;
  }
  if (rows.length) summary(tr('걸음의 표'), [['No.', 10, true], [tr('조립 차례'), 16, true], [tr('하는 일'), 34], [tr('부품'), 0], [tr('빼는 방향'), 24], [tr('무게'), 24, true]], rows.map((r) => [String(r.no), String(rows.length + 1 - r.no), `${tr(workText(r, isLast(r, s)))}${r.kind === 'bolt' ? ` ×${fmtCount(r.steps.length)}` : ''}`, what(r, f, tr), dirText(r.way, f), tr(kgText(f, r))]));
  function summary(name: string, cols: readonly Col[], list: readonly string[][]): void {
    const small = 2.1;
    const need = cols.map(([text, most]) => most && Math.max(most, ...text.split(' ').map((q) => type.wide(q, small) + 1.8)));
    const spare = area.w - need.reduce((n, v) => n + v, 0);
    const edges = need.reduce<number[]>((e, v) => [...e, e[e.length - 1]! + (v || spare)], [area.x]);
    const cell = (l: Line, i: number, base: number, h: number): void => put(l, [cols[i]![2] ? edges[i + 1]! - 0.8 : edges[i]! + 2, base], h, { right: !!cols[i]![2], most: edges[i + 1]! - edges[i]! - 2.8 });
    const row = (r: readonly string[], h: number): void => {
      const lines = r.map((q, i) => type.fold(q, h, edges[i + 1]! - edges[i]! - 2.8));
      const tall = lines.reduce((m, l) => Math.max(m, l.length), 1) * 4 + 2;
      if (y - tall < area.y) turn();
      lines.forEach((l, i) => l.forEach((q, n) => cell(q, i, y - 3.6 - n * 4, h)));
      y -= tall;
      page.line([area.x, y], [area.x + area.w, y]);
    };
    if (y - 24 < area.y) turn();
    put(name, [area.x, (y -= 5)], 3);
    y -= 1.5;
    row(cols.map(([h]) => h), small);
    for (const r of list) row(r, PLAIN);
  }
  pages.forEach((p, i) => numberSheet(p, paper, i + 1, pages.length));
  return { text: pdfFile(pages, title, type.fonts, undefined, drawn), type: 'application/pdf', tail: '-removal.pdf', notes: notesOf(s, `빼는 차례를 PDF로 저장했습니다: 모두 ${fmtCount(pages.length)}쪽.`) };
}
