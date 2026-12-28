/**
 * 595차: 앞 판과 달라진 부품의 도면 — 부품표의 종류마다 무엇이 바뀌었는지(번호가 밀리거나 다시 내보낸 것은 아님), 바뀐 데의 구름과 번호, 치수 · 구멍 표의 앞 값, 앞 판에만 있는 선, 부품표와 CSV.
 * 594차에서 남은 것: 상세 그림의 원이 단면의 이름을 지나지 않는지, 꺾는 자리를 건너 잰 바닥 두께를 적지 않는지. 답은 부품을 지은 수에서 손으로 셈했다
 */
import { inflateRawSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import '../site/i18n.mjs';
import { apartText, changeText } from '../src/app/changewords';
import { netOf, pick } from '../src/app/changes';
import { DEFAULT_DISPLAY, Fmt } from '../src/app/display';
import type { StepDoc } from '../src/app/doc';
import { turnedText } from '../src/app/holesheet';
import type { Seg } from '../src/app/outline';
import { gather, type Job, projectionDxf } from '../src/app/projectdxf';
import { drawPart } from '../src/app/partdraw';
import { PAPERS } from '../src/app/paper';
import { Page, pdfFile } from '../src/app/pdf';
import { projectionPdf } from '../src/app/projectpdf';
import { sheetAsk } from '../src/app/pdfdlg';
import { projectRequest } from '../src/app/projectrun';
import { redrawn, type Revision, tallyWords } from '../src/app/revise';
import { makeSet, type SetFile, type SetOptions, titleOf } from '../src/app/setjob';
import { quoteCsv } from '../src/app/quotepaper';
import { priced, type QuoteRow, turnsFor, turnsIn } from '../src/app/quote';
import type { KindRow } from '../src/app/bom';
import { load, Moved } from './centercheck';
import { type Dxf, readDxf } from './dxfread';
import { type Bore, drilled } from './holeText';
import { isText, type PdfText, readPdf } from './pdfread';
import { askFor, bytesOf, type Kind, revised } from './revisecheck';
import { installWorkers } from './setcheck';
import { extrude, pts, rect, rev as turned, revolve, type Seg as Edge } from './solids';

const thru = (x: number, y: number, r: number, h: number): Bore => [x, y, pts([r, h], [r, 0])];
const blind = (x: number, y: number, r: number, h: number, d: number): Bore => [x, y, pts([r, h], [r, h - d], [0, h - d])];
const plate = (size: [number, number, number], ...b: Bore[]) => (w: Moved): number[] => [drilled(w, size, b)];
const disc = (x: number, y: number, r: number): Edge[] => [{ p: [x - r, y], arc: [x, y, true] }, { p: [x + r, y], arc: [x, y, true] }];
const bush = (l: number) => (w: Moved): number[] => [revolve(w, pts([10, 0], [15, 0], [15, l], [10, l]))];
const rod = (w: Moved): number[] => [revolve(w, pts([0, 0], [4, 0], [4, 30], [0, 30]))];
const nut = (w: Moved): number[] => [extrude(w, [rect(0, 0, 12, 12), turned(disc(6, 6, 3))], 0, 6)];

/** 앞: 판(Ø9 둘 · Ø8 하나) 둘, 부싱, 핀 둘, 덮개, 너트, 빠질 것 */
const OLD: Kind[] = [
  { name: 'Plate', make: plate([100, 60, 10], thru(15, 15, 4.5, 10), thru(85, 15, 4.5, 10), thru(50, 45, 4, 10)), at: [[0, 0, 0], [0, 200, 0]], mat: 'SS400' },
  { name: 'Bush', make: bush(30), at: [[300, 0, 0]], mat: 'S45C' },
  { name: 'Pin', make: rod, at: [[400, 0, 0], [420, 0, 0]] },
  { name: 'Cover', make: plate([40, 30, 5], thru(20, 15, 3, 5)), at: [[500, 0, 0]] },
  { name: 'Nut', make: nut, at: [[600, 0, 0]] },
  { name: 'Spacer', make: bush(8), at: [[700, 0, 0]] },
];
/**
 * 지금: 앞에 새 부품이 끼어 번호가 하나씩 밀림. 판은 두께 10 → 12, 앞의 두 구멍 Ø9 → Ø11, 뒤의 구멍을 (50, 45)에서 (55, 45)로, 구멍 하나 더함. 부싱은 재질만, 핀은 넷으로, 덮개는 벽을 반쪽 둘로 나눠 다시 적은 것,
 * 너트는 자리만, 받침(Spacer)은 빠짐
 */
const NOW: Kind[] = [
  { name: 'Bracket', make: plate([30, 30, 4]), at: [[-100, 0, 0]] },
  { name: 'Plate', make: plate([100, 60, 12], thru(15, 15, 5.5, 12), thru(85, 15, 5.5, 12), thru(55, 45, 4, 12), thru(20, 45, 3, 12)), at: [[0, 0, 0], [0, 200, 0]], mat: 'SS400' },
  { name: 'Bush', make: bush(30), at: [[300, 0, 0]], mat: 'SUS304' },
  { name: 'Pin', make: rod, at: [[400, 0, 0], [420, 0, 0], [440, 0, 0], [460, 0, 0]] },
  { name: 'Cover', make: (w) => [extrude(w, [rect(0, 0, 40, 30), turned(disc(20, 15, 3))], 0, 5)], at: [[500, 0, 0]] },
  { name: 'Nut', make: nut, at: [[600, 40, 0]] },
];
const mtext = (x: Dxf): string[] => x.dims.map(({ block }) => x.blocks.get(block)!.find((e) => e.type === 'MTEXT')!.text.replaceAll('\\U+2205', 'Ø'));

describe('595차 앞 판과 달라진 부품', () => {
  let d: StepDoc;
  let rev: Revision;
  let rows: KindRow[];
  beforeAll(async () => {
    ({ d, rev, rows } = await revised(bytesOf(OLD), bytesOf(NOW, 37)));
  });
  const rowOf = (name: string): KindRow => rows.find((r) => r.name === name)!;

  it('번호가 밀리고 면을 다르게 나눠 다시 적은 것은 그대로이고, 모양 · 재질 · 개수 · 자리만 바뀐 것과 새 부품 · 빠진 부품을 가린다', () => {
    expect(rows.map((r) => { const x = rev.kinds.get(r.no)!; return [r.no, r.name, x.state, x.was && `${x.was.no} ×${x.was.count}`, redrawn(x)]; })).toEqual([
      [1, 'Bracket', 'new', null, true],
      [2, 'Plate', 'shape', '1 ×2', true],
      [3, 'Bush', 'facts', '2 ×1', true],
      [4, 'Pin', 'count', '3 ×2', false],
      [5, 'Cover', 'same', '4 ×1', false],
      [6, 'Nut', 'count', '5 ×1', false],
    ]);
    expect([rev.gone.map((g) => [g.row.no, g.row.name, g.by]), tallyWords(rev)]).toEqual([[[6, 'Spacer', undefined]], ['모양이 바뀐 부품 1종', '새 부품 1종', '재질·이름·공차가 바뀐 부품 1종', '빠진 부품 1종', '개수나 자리만 바뀐 부품 2종', '그대로인 부품 1종']]);
    // 앞 판의 무게도 부품표와 같은 부피에서: 100 × 60 × 10에서 구멍 셋을 뺀 것
    const volume = 100 * 60 * 10 - Math.PI * 10 * (2 * 4.5 ** 2 + 4 ** 2);
    expect(Math.abs(rev.kinds.get(2)!.was!.kg! - volume * 7850e-9)).toBeLessThan(1e-9);
  });

  it('DXF: 달라진 데마다 구름과 번호를 저마다의 층에 두고, 앞 판에만 있는 선 · 치수와 구멍 표의 앞 값을 적는다. 앞 판이 없으면 그 층도 없다', () => {
    const job = askFor(d, rev, rowOf('Plate'));
    const done = projectionDxf(structuredClone(job));
    const x = readDxf(done.text!);
    expect([done.revised!.seen, mtext(x).sort()]).toEqual([job.was!.lines.map(() => 'show'), ['100', '100', '12 (was 10)', '12 (was 10)', '60', '60']]);
    const words = x.words.map((w) => w.text);
    // 달라진 것의 표: 구멍 지름 둘 · 옮김 · 더함 · 두께(차례는 견주기의 것)
    const told = job.was!.lines.map((l) => changeText(l, 1, 3, 3)).sort();
    expect(told).toEqual(['Flat face: to the opposite face 12 (was 10), moved 2', 'Hole %%c6: added', 'Hole %%c8: moved 5', 'Hole x2: %%c11 (was %%c9)']);
    expect(['Changes from the previous file', 'Hole %%c8: moved 5', 'Hole x2: %%c11 (was %%c9)', '55 (was 50)', '%%c11 Through 12', '(was %%c9 Through 10)', '(was %%c8 Through 10)', 'Added'].filter((t) => !words.includes(t))).toEqual([]);
    // 구름은 위 그림에서 바뀐 네 구멍을 두르고(그대로인 것은 없다), 앞 그림과 오른쪽 그림에서 두께를 두른다
    const layers = new Set(x.entities.map((e) => e.layer));
    expect(['PREVIOUS', 'REVISION_CLOUD', 'REVISIONS'].filter((l) => !layers.has(l))).toEqual([]);
    expect([...new Set(x.words.filter((w) => w.layer === 'REVISIONS' && w.mid).map((w) => w.text))].sort()).toEqual(['1', '2', '3', '4']);
    // 바뀐 구멍의 둘레 네 쪽에 모두 물결이 있다(구멍의 자리는 그 원의 가운데에서)
    const arcs = x.entities.filter((e) => e.layer === 'REVISION_CLOUD').map((e) => e.at[e.at.length >> 1]!);
    const rounds = x.entities.filter((e) => e.layer === 'VISIBLE' && e.type === 'CIRCLE');
    const ringed = rounds.map((e) => { const [cx, cy, r] = [e.c.get(10)![0]!, e.c.get(20)![0]!, e.c.get(40)![0]!]; const near = arcs.filter(([u, v]) => Math.hypot(u - cx, v - cy) < r + 14); return [r, [[1, 0], [-1, 0], [0, 1], [0, -1]].every(([a, b]) => near.some(([u, v]) => (u - cx) * a! + (v - cy) * b! > r))]; });
    expect(ringed.sort((p, q) => Number(p[0]) - Number(q[0]))).toEqual([[3, true], [4, true], [5.5, true], [5.5, true]]);
    // 앞 판의 치수는 잰 값 뒤에 붙인 글이라 CAD에서 치수가 그대로 산다
    expect(x.dims.map((q) => q.text).filter(Boolean)).toEqual(['<> (was 10)', '<> (was 10)']);
    const { was: _, ...bare } = job;
    const plain = projectionDxf(structuredClone(bare as Job));
    expect([plain.revised, /REVISION|PREVIOUS|was/.test(plain.text!)]).toEqual([undefined, false]);
  });

  it('PDF: 구름과 번호가 들어와도 한 쪽이고, 번호의 세모와 표의 글이 다른 글에 겹치지 않는다', () => {
    const done = projectionPdf(structuredClone({ ...askFor(d, rev, rowOf('Plate')), sheet: sheetAsk({ paper: '', scale: 0 }, 'plate') }), sheetAsk({ paper: '', scale: 0 }, 'plate'));
    const { pages } = readPdf(done.text!);
    const texts = pages[0]!.marks.filter(isText);
    const box = (t: PdfText): number[] => { const w = t.text.length * t.h * 0.5; return t.up ? [t.at[0] - t.h, t.at[1], t.at[0], t.at[1] + w] : [t.at[0], t.at[1], t.at[0] + w, t.at[1] + t.h]; };
    const met = texts.flatMap((a, i) => texts.slice(i + 1).flatMap((b) => { const [p, q] = [box(a), box(b)] as [number[], number[]]; return p[0]! < q[2]! - 0.05 && q[0]! < p[2]! - 0.05 && p[1]! < q[3]! - 0.05 && q[1]! < p[3]! - 0.05 ? [`${a.text} · ${b.text}`] : []; }));
    expect([pages.length, met, texts.filter((t) => t.text.startsWith('12 (was 10)')).length]).toEqual([1, [], 2]);
  });

  describe('한 벌로 저장', () => {
    beforeAll(() => installWorkers());
    afterAll(() => void vi.unstubAllGlobals());
    const make = async (o: Partial<SetOptions>): Promise<SetFile> => (await makeSet(d, new Fmt('mm', DEFAULT_DISPLAY, 'en-US'), rows.map((row) => ({ row, title: titleOf(row), on: redrawn(rev.kinds.get(row.no)) })), { how: 'third', file: 'pdf', paper: '', flat: false, inside: 'auto', all: true, ...o }, null, () => {}, rev).done)!;

    it('부품표에 줄마다 바뀐 것과 빠진 부품을 적고, 다시 내야 하는 것만 그린다. CSV에는 앞 판의 개수와 바뀐 것의 칸이 든다', async () => {
      const pdf = await make({});
      const { pages } = readPdf(pdf.text as string);
      const cover = pages[0]!.marks.filter(isText).map((t) => t.text);
      expect([pages.length, pdf.tail, pdf.notes[1]]).toEqual([4, '-changed-parts.pdf', '모양이 바뀐 부품 1종의 도면에 달라진 곳을 구름과 번호로 두르고, 앞 판의 값을 함께 적었습니다.']);
      expect(['2 → 4', '1 → 0', 'New part.', 'Material S45C → SUS304', 'Quantity 2 → 4', 'Removed part.', 'Earlier item no.: 6'].filter((t) => !cover.some((s) => s.replace(/<2192>/g, '→').includes(t)))).toEqual([]);
      // ZIP의 첫 항목이 부품표다
      const zip = Buffer.from(await ((await make({ file: 'dxf' })).text as Blob).arrayBuffer());
      const from = 30 + zip.readUInt16LE(26) + zip.readUInt16LE(28);
      const csv = inflateRawSync(zip.subarray(from, from + zip.readUInt32LE(18))).toString('utf8').replace('\ufeff', '').split('\r\n');
      expect(csv[0]!.split(',')).toEqual('Item no.,Name,Product number,Material,Mass each (kg),Quantity,Quantity (earlier),What changed,Files,Notes'.split(','));
      expect(csv.filter((l) => /^4,Pin|Spacer/.test(l)).map((l) => l.replace(/"/g, ''))).toEqual(['4,Pin,Pin,,,4,2,Quantity 2 → 4,,', ',Spacer,Spacer,,,0,1,Removed part. Earlier item no.: 6,,']);
    });
  });

  it('안쪽만 바뀌어 숨은 선으로만 드러나는 것은 그것을 지나는 단면을 더해 보인다. 단면을 넣지 않기로 했으면 숨은 선에 구름을 두른다', async () => {
    // 관통 구멍 뒤쪽 여는 자리의 모따기: 앞 · 위 · 오른쪽 어디에서도 보이는 선이 달라지지 않는다
    const sink = (c: number): Bore => [30, 20, c ? pts([4, 20], [4, c], [4 + c, 0]) : pts([4, 20], [4, 0])];
    const { d: q, rev: r, rows: [row] } = await revised(bytesOf([{ name: 'P', make: plate([60, 40, 20], sink(0)) }]), bytesOf([{ name: 'P', make: plate([60, 40, 20], sink(1)) }]));
    const read = (inside: boolean): unknown[] => { const x = projectionDxf(structuredClone(askFor(q, r, row!, { inside }))); return [x.revised!.seen, x.cuts?.on ?? []]; };
    expect([read(true), read(false)]).toEqual([[['show'], ['A']], [['faint'], []]]);
  });

  it('막힌 구멍을 관통으로 바꾸면 곁에 같은 막힌 구멍이 겹쳐 있어도 앞 그림의 윗변이 아니라 옆선이 늘어난 데와 단면에 구름을 두른다', async () => {
    // 앞에서 보면 네 구멍이 둘씩 겹쳐, 달라지는 것은 숨은 옆선이 바닥까지 내려오는 것뿐이다
    const spots = [[25, 25], [25, 55], [155, 25], [155, 55]] as const;
    const four = (open: boolean) => plate([180, 80, 24], ...spots.map(([x, y], i): Bore => (open && !i ? thru(x, y, 6, 24) : blind(x, y, 6, 24, 12))));
    const { d: q, rev: r, rows: [row] } = await revised(bytesOf([{ name: 'P', make: four(false) }]), bytesOf([{ name: 'P', make: four(true) }]));
    const job = askFor(q, r, row!);
    const marks = gather(structuredClone(job))!.was!.marks;
    const bare = gather(structuredClone({ ...job, inside: false }))!.was!;
    expect([marks.map((m) => [m.view > 2, m.boxes.map((b) => b.map(Math.round))]), bare.seen, bare.marks.map((m) => m.view)]).toEqual([[[true, [[19, 12, 31, 24], [19, 12, 31, 12], [19, 0, 31, 24]]]], ['faint'], [0, 2]]);
  });

  it('615차: 판을 늘이면서 늘어난 데에 구멍을 더하면, 앞 그림에서는 늘어난 변에만 구름을 두르고 구멍은 위 그림에서 두른다', async () => {
    const wide = (more: boolean) => plate([more ? 190 : 180, 60, 16], thru(more ? 50 : 40, 45, 5, 16), ...(more ? [thru(180, 12, 5.5, 16)] : []));
    const { d: q, rev: r, rows: [row] } = await revised(bytesOf([{ name: 'P', make: wide(false) }]), bytesOf([{ name: 'P', make: wide(true) }]));
    const { marks, seen } = gather(structuredClone(askFor(q, r, row!)))!.was!;
    const lines = r.kinds.get(row!.no)!.links![0]!.lines;
    const added = lines.findIndex((l) => l.what === 'hole' && l.op === 'new') + 1;
    expect([added > 0, seen[added - 1], marks.filter((m) => m.no === added).map((m) => m.view)]).toEqual([true, 'show', [1]]);
  });

  it('단면의 깊이에도 앞 값을 적되, 단의 높이가 바뀌어 다른 벽을 재게 된 것에는 적지 않는다', async () => {
    const turnedBody = (s: number) => (w: Moved): number[] => [revolve(w, pts([10, 0], [22, 0], [22, s], [15, s], [15, 30], [10, 30]))];
    const pair = async (a: Kind['make'], b: Kind['make']): Promise<string[]> => {
      const { d: q, rev: r, rows: [row] } = await revised(bytesOf([{ name: 'P', make: a }]), bytesOf([{ name: 'P', make: b }]));
      const ask = sheetAsk({ paper: '', scale: 0 }, 'p');
      return readPdf(projectionPdf(structuredClone(askFor(q, r, row!, { sheet: ask })), ask).text!).pages[0]!.marks.filter(isText).map((t) => t.text).filter((t) => /^Ø?[\d.]+ \(was/.test(t)).sort();
    };
    expect(await pair(plate([120, 80, 60], blind(60, 40, 6, 60, 24)), plate([120, 80, 60], blind(60, 40, 6, 60, 30)))).toEqual(['30 (was 24)', '30 (was 36)']);
    // 벽: 앞 판은 위쪽(5), 지금은 아래쪽 턱(12)이 가장 길다
    expect(await pair(turnedBody(10), turnedBody(20))).toEqual([]);
  });

  it('견적: 앞 판의 양과의 차를 개수까지 곱해 셈하고, 새 부품과 빠진 부품도 합에 든다', () => {
    const row = (no: number, count: number, kg: number, cut: number): QuoteRow => ({ no, name: `P${no}`, id: '', material: '', kg, rough: false, picked: false, rho: 1000, area: 1, count, places: [{ ids: ['a'] }], files: '', bodies: [{ form: 'plate', size: [1, 10, 100], least: true, rough: false, n: 1 }], lost: false, holes: [], drilled: 2, skips: 0, cut: { outer: cut, inner: 0, windows: 0 }, uncut: false, roughCut: false, bends: 0, folded: false });
    const cost = (r: QuoteRow) => ({ row: r, cost: priced(r, { kg: null, metre: null, hole: 5, bend: null, part: null, margin: 0 }, 1) });
    const [was, now, fresh, gone] = [cost(row(1, 2, 0.5, 100)), cost(row(2, 4, 0.5, 120)), cost(row(3, 1, 0.1, 10)), cost(row(4, 1, 0.3, 50))];
    expect(turnsFor(now, was).map((t) => [t.key, t.was, t.now])).toEqual([['count', 2, 4], ['stockKg', 0.002, 0.004], ['kg', 1, 2], ['cut', 200, 480], ['holes', 4, 8], ['all', 20, 40]]);
    const { turns, lost } = turnsIn([{ now, was }, { now: fresh, was: null }], [gone]);
    expect([turns.map((t) => [t.key, Number(t.was.toFixed(9)), Number(t.now.toFixed(9))]), lost]).toEqual([[['count', 3, 5], ['stockKg', 0.003, 0.005], ['kg', 1.3, 2.1], ['cut', 250, 490], ['holes', 6, 10], ['all', 30, 50]], []]);
    const csv = quoteCsv(d, [{ ...now, was }, { ...fresh, was: null }], { kg: null, metre: null, hole: 5, bend: null, part: null, margin: 0 }, new Fmt('mm', DEFAULT_DISPLAY, 'ko-KR'), (s) => s, { name: 'old', gone: [gone] });
    const tail = csv.map((l) => l.slice(-7, -1));
    expect(tail).toEqual([['개수(앞 판)', '소재 무게 합 증감 (kg)', '자르는 길이 합 증감 (mm)', '구멍 수 합 증감', '굽힘 수 합 증감', '금액 증감'], [2, 0.002, 280, 4, 0, 20], [0, 0.001, 10, 2, 0, 10], [1, -0.001, -50, -2, 0, -10], [3, 0.002, 240, 4, 0, 20]]);
  });

  it('선끼리 빼기: 같은 직선 · 같은 원에 놓인 만큼만 지우고, 가로지르기만 한 것은 지우지 않는다. 값과 구멍 규격의 앞뒤 글', () => {
    const line = (a: [number, number], b: [number, number]): Seg => ({ kind: 'line', a, b });
    const ring = (r: number, t0 = 0, t1 = 2 * Math.PI): Seg => ({ kind: 'conic', c: [0, 0], u: [r, 0], v: [0, r], t0, t1 });
    const net = netOf([line([2, 0], [5, 0]), line([7, -3], [7, 3]), ring(3, 0, Math.PI)], 0.01, 20);
    expect(pick(line([0, 0], [10, 0]), net, 0.01, false).map((s) => (s.kind === 'line' ? [s.a[0], s.b[0]].map((v) => Math.round(v * 100) / 100) : null))).toEqual([[0, 2], [5, 10]]);
    const [arc] = pick(ring(3), net, 0.01, false) as Extract<Seg, { kind: 'conic' }>[];
    expect([pick(ring(3.1), net, 0.01, false)[0], arc!.t0 > Math.PI - 0.01, Math.abs(arc!.t1 - 2 * Math.PI) < 1e-9]).toEqual([ring(3.1), true, true]);
    expect(pick(line([0, 0], [10, 0]), net, 0.01, true).length).toBe(1);
    expect([apartText(10, 10.0004, 2), turnedText(['%%c9 Through 20', 'Counterbore %%c15 depth 9'], ['%%c8 Through 20']), turnedText(['%%c9 Through 20'], ['%%c9 Through 20', 'Counterbore %%c15 depth 9'])]).toEqual([['10', '10.0004'], ['%%c9 Through 20', '(was %%c8 Through 20)', 'Counterbore %%c15 depth 9 (added)'], ['%%c9 Through 20', 'Removed: Counterbore %%c15 depth 9']]);
  });
});

describe('595차 594차에서 남은 것', () => {
  const jobOf = (make: (w: Moved) => number[], turn = false, more: object = {}): Job => {
    const w = new Moved();
    if (turn) w.m = [[0, 0, 1], [1, 0, 0], [0, 1, 0]];
    const mm = w.context('mm');
    w.product('part', make(w), mm);
    const x = load(w);
    return { ...projectRequest(x, x.scene.meshes, null, { how: 'third', notes: true, holes: DEFAULT_DISPLAY, inside: true, ...more }), surfaces: null };
  };

  it('납작한 단면에서 상세 그림의 원이 단면의 이름을 지나지 않고, 원의 글자도 이름에 붙지 않는다', () => {
    const ask = sheetAsk({ paper: '', scale: 0 }, 'x');
    // 두께 10인 판의 접시 구멍: 원의 반지름이 판의 두께보다 크다
    const { marks } = readPdf(projectionPdf(jobOf(plate([60, 60, 10], [30, 30, pts([10, 10], [3, 3], [3, 0])]), false, { sheet: ask }), ask).text!).pages[0]!;
    const texts = marks.filter(isText);
    const title = texts.find((t) => t.text === 'SECTION A-A')!;
    const letter = texts.find((t) => t.text === 'B')!;
    const [x0, y0, x1, y1] = [title.at[0], title.at[1], title.at[0] + 11 * 0.6 * title.h, title.at[1] + title.h];
    // 원은 가는 선(0.25)의 곡선들이고, 제목의 상자 안에는 그 점이 없어야 한다(전에는 글 둘레만 비우고 지났다)
    const arcs = marks.flatMap((m) => (!isText(m) && !m.fill && !m.dash.length && Math.abs(m.width - 0.25) < 1e-3 && m.curves ? m.at : [])).filter((r) => r.length > 8);
    const mid = (r: readonly (readonly number[])[]): [number, number] => [(Math.min(...r.map((p) => p[0]!)) + Math.max(...r.map((p) => p[0]!))) / 2, r.reduce((m, p) => Math.max(m, p[1]!), -Infinity)];
    const under = arcs.map(mid).filter(([x, top]) => x > x0 && x < x1 && top < y1 + 40 && top > y0 - 40);
    expect([under.length > 0, under.every(([, top]) => top < y0 || top > y1 + 2)]).toEqual([true, true]);
    expect(letter.at[1] + letter.h < y0 - 1 || letter.at[0] > x1 + 1 || letter.at[0] < x0 - 1 - letter.h || letter.at[1] > y1 + 1).toBe(true);
  });

  it('601차: 달라진 것의 번호가 구멍 표의 원점에 두른 작은 원 위에 놓이지 않는다', async () => {
    // 단이 진 관의 안지름만 줄였다. 구멍이 보이는 그림의 왼쪽 아래 귀 곁에서 빈자리를 찾게 되는 크기
    const tube = (r: number): Kind => ({ name: 'P-101', make: (w) => [revolve(w, pts([r, 0], [10.2, 0], [10.2, 12.2], [8.4, 12.2], [8.4, 50.3], [r, 50.3]))] });
    const { d, rev, rows } = await revised(bytesOf([tube(5.7)]), bytesOf([tube(5.2)]));
    const got = drawPart(structuredClone({ ...askFor(d, rev, rows[0]!), sheet: sheetAsk({ paper: '', scale: 0 }, 'x') }), null);
    const size = PAPERS.find((q) => q.key === got.sheet!.paper)!;
    const page = new Page(size.w, size.h);
    page.put(got.pages[0]!);
    const { marks } = readPdf(pdfFile([page], 'x')).pages[0]!;
    // 원점의 원은 반지름 1 mm
    const rings = marks.flatMap((m) => (isText(m) ? [] : m.at)).filter((l) => l.length > 8 && Math.hypot(l[0]![0] - l.at(-1)![0], l[0]![1] - l.at(-1)![1]) < 1e-3 && Math.max(...l.map((q) => q[0])) - Math.min(...l.map((q) => q[0])) < 2.2);
    const near = marks.filter(isText).filter((t) => t.text === '1' && rings.some((l) => Math.hypot(l[0]![0] - t.at[0], l[0]![1] - t.at[1]) < 4));
    expect([rings.length, near.length]).toEqual([1, 0]);
  });

  it('꺾은 단면에서 꺾는 자리를 건너 저쪽 평면의 구멍까지 잰 바닥 두께는 적지 않는다', () => {
    // 24 두께의 판에 위에서 10, 아래에서 9 깊이로 막힌 구멍. 두 구멍은 다른 자리라 바닥은 14와 15이고, 단면에서는 마주 놓여 5로 재어졌다
    const x = projectionDxf(jobOf(plate([90, 60, 24], [30, 20, pts([6, 24], [6, 14], [0, 14])], [60, 22, pts([0, 9], [5, 9], [5, 0])]), true));
    expect([x.cuts!.bent, mtext(readDxf(x.text!)).slice(x.notes![1]).sort()]).toEqual([['A'], ['10', '9', 'Ø10', 'Ø12']]);
  });
});
