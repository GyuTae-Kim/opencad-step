/**
 * 부품 도면 한 벌을 만드는 일(590차 — 부품 도면 조각): 켠 부품을 하나씩 투영도 워커(partdraw.ts)에 물어 그림을 받고, 판금이면 검사 워커(sheetmetal.ts)의 답으로 전개도를 이어, PDF 하나나 부품마다의 DXF를 담은 ZIP으로 묶는다.
 *
 * - 부품은 놓인 자리에서 떼어 제 좌표로 그린다. 거울에 비친 자리는 그렇지 않은 자리가 하나라도 있으면 그것을 그리고, 거울인 것의 수를 적는다
 * - 부품마다 따로 묻는다: 하나가 실패해도 다음 것을 그리고, 멈추면 그때까지 받은 것으로 파일을 만든다. 워커가 죽으면 새로 띄워 이어 간다. 그리지 못한 까닭은 부품표의 그 줄에 적는다
 * - 일의 양: 부품 종류마다 그 부품만 셈한다(세 그림 · 등각 그림 · 판금 보기). 조립이 커도 부품 하나의 일은 같다
 */
import { translate } from '../../site/i18n-core.mjs';
import { buildZip } from '../convert/zip';
import { cutAsks, cutTitle } from './cutlist';
import { straightened } from './cutsheet';
import type { FaceSurfacePayload } from '../facesurf';
import { flat, type KindRow } from './bom';
import { DEFAULT_DISPLAY, type Fmt, screenLanguage } from './display';
import type { StepDoc } from './doc';
import { type FileNote, NO_UNIT } from './facedxf';
import { safeFileName } from './filename';
import { found, howLong, type Laid, lay, lostNote, nameOf, pageOf, remarkOf } from './flatjob';
import { flatDxf, flatSheets, sheetShape } from './flatpaper';
import { fmtCount } from './format';
import { toCsv } from './export';
import { inker } from './nameink';
import { type Paper, PAPERS } from './paper';
import type { PartAnswer, PartAsk, PartDrawn, SurfaceAsk } from './partdraw';
import { type Page, pdfFile } from './pdf';
import { sheetAsk } from './pdfdlg';
import { Type } from './pdftext';
import { massText } from './physics';
import type { CutAsk } from './projectdxf';
import { projectRequest } from './projectrun';
import { errorText, failReason } from './protocol';
import { type CoverRow, coverOf, emptySheet, numberSheet, type PartHead, type SetWords, type SheetHead } from './setpaper';
import { sectionFrame } from './sectioncut';
import type { FlatSheet } from './sheetflat';
import type { SheetRequest, SheetResponse, SheetResult } from './sheetmetal';
import { stepWords } from './stepsay';
import { ENGLISH } from './stepwords';

export interface SetOptions {
  how: 'third' | 'first';
  file: 'pdf' | 'dxf';
  paper: string;
  /** 판금 부품의 전개도를 잇는지 */
  flat: boolean;
  /** 단면(594차): 바깥에서 깊이가 보이지 않는 부품에 저절로, 「도면에 넣을 단면」이 지나는 부품은 그 자리로(나머지는 저절로), 넣지 않기(없으면 이것) */
  inside?: 'auto' | 'list' | 'off';
  /** 부품표에 끈 부품도 적는지 */
  all: boolean;
}
export interface SetKind {
  row: KindRow;
  title: string;
  on: boolean;
}
/** 부품의 이름: 제품 번호가 이름과 다르면 함께 */
export const titleOf = ({ name, id }: Pick<KindRow, 'name' | 'id'>): string => (name && id && id !== name ? `${name} (${id})` : name || id);

type Mesh = StepDoc['scene']['meshes'][number];
/** 저장할 파일과 알림 */
export type SetFile = Omit<FileNote, 'text'> & { text?: string | Blob };
/** 그린 부품 하나 */
interface Made {
  sheets: { page: Page; paper: Paper }[];
  files: { name: string; text: string }[];
  notes: string[];
  flats: Laid[];
  turned: boolean;
  iso: boolean;
  /** 넣은 단면과 상세 그림의 수(594차) */
  cuts: number;
  closeups: number;
}

/** 그리지 못한 까닭 */
interface Failed {
  why: string;
}
const failed = (x: Made | Failed | undefined): x is Failed => !!x && 'why' in x;

/** 그 자리에서 뗀 그물들(제 좌표). 거울에 비친 자리면 X를 뒤집어 비친 모양 그대로 */
export function ownMeshes(meshes: readonly Mesh[], matrix: readonly number[] | undefined): Mesh[] {
  if (!matrix) return [...meshes];
  const col = (k: number): number[] => [matrix[4 * k]!, matrix[4 * k + 1]!, matrix[4 * k + 2]!];
  const [a, b, c] = [col(0), col(1), col(2)] as [number[], number[], number[]];
  const size = Math.hypot(a[0]!, a[1]!, a[2]!) || 1;
  const hand = mirrored(matrix) ? -1 : 1;
  const R = [a.map((v) => (v * hand) / size), b.map((v) => v / size), c.map((v) => v / size)];
  /** 단위 행렬이어야 할 것의 반올림을 지운다 */
  const tidy = (v: number): number => (Math.abs(v - Math.round(v)) < 1e-12 ? Math.round(v) + 0 : v);
  return meshes.map((m) => {
    const M = m.matrix ?? [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    const own = Array.from({ length: 16 }, (_, i) => {
      const [k, r] = [(i - (i % 4)) / 4, i % 4];
      if (r === 3) return k === 3 ? 1 : 0;
      return tidy(R[r]!.reduce((n, v, q) => n + v * (M[4 * k + q]! - (k === 3 ? matrix[12 + q]! : 0)), 0));
    });
    const { matrix: _, ...rest } = m;
    return own.every((v, i) => v === +(i % 5 === 0)) ? rest : { ...rest, matrix: own as unknown as NonNullable<Mesh['matrix']> };
  });
}
/** 조립에서 고른 단면들 → 그 자리에서 뗀 부품의 좌표(ownMeshes와 같은 셈). 놓인 자리가 돌아 있으면 꺾은 것 · 반단면은 곧은 온단면으로 푼다 */
export function ownCuts(list: readonly CutAsk[], matrix: readonly number[] | undefined): CutAsk[] {
  if (!matrix) return [...list];
  const size = Math.hypot(matrix[0]!, matrix[1]!, matrix[2]!) || 1;
  const hand = mirrored(matrix) ? -1 : 1;
  const R = [0, 1, 2].map((k) => [0, 1, 2].map((r) => (matrix[4 * k + r]! * (k ? 1 : hand)) / size));
  const plain = R.every((row, k) => row.every((v, r) => Math.abs(v - +(k === r)) < 1e-12));
  return (plain ? list : straightened(list)).map((c): CutAsk => {
    const far = c.normal[0]! * matrix[12]! + c.normal[1]! * matrix[13]! + c.normal[2]! * matrix[14]!;
    const { bend } = c as CutAsk;
    const frame = sectionFrame(c.normal);
    const way = bend?.k ? frame.Y : frame.X;
    const aside = way[0] * matrix[12]! + way[1] * matrix[13]! + way[2] * matrix[14]!;
    return { ...c, normal: R.map((row) => row.reduce((n, v, r) => n + v * c.normal[r]!, 0)), offset: c.offset - far, ...(bend ? { bend: { ...bend, turns: bend.turns.map((t) => ({ at: t.at - aside, offset: t.offset - far })) } } : {}) };
  });
}
const mirrored = (m: readonly number[] | undefined): boolean => !!m && m[0]! * (m[5]! * m[10]! - m[9]! * m[6]!) - m[4]! * (m[1]! * m[10]! - m[9]! * m[2]!) + m[8]! * (m[1]! * m[6]! - m[5]! * m[2]!) < 0;

/** 부품 하나를 그리는 데 걸릴 시간의 어림(ms). 삼각형과 모서리 토막의 수에서 — 개발 기계에서 잰 것의 두 배쯤이다. 처음 말할 때만 쓰고, 그리는 동안은 잰 빠르기로 고친다 */
export function weigh(meshes: readonly Mesh[]): number {
  return meshes.reduce((n, m) => n + 0.012 * (m.indices ? m.indices.length : m.positions.length / 3) + 0.02 * ((m.edges?.length ?? 0) / 6), 10);
}

/** 하나씩 묻는 워커. 죽으면 다음 물음에 새로 띄운다 */
class Desk<A extends object, B extends { id: number; type: string }> {
  private worker: Worker | null = null;
  private seq = 0;
  private fail: ((e: unknown) => void) | null = null;
  constructor(
    private readonly make: () => Worker,
    private readonly first?: () => object,
  ) {}
  ask(what: A, tell?: (fraction: number) => void): Promise<B> {
    return new Promise<B>((resolve, reject) => {
      const id = ++this.seq;
      const end = (e: unknown): void => {
        this.fail = null;
        this.drop();
        reject(e);
      };
      this.fail = end;
      const gone = '검사 워커가 멈췄습니다(메모리가 모자랄 수 있습니다)';
      const fresh = !this.worker;
      const w = (this.worker ??= this.make());
      w.onmessage = ({ data: m }: MessageEvent<B | { id: number; type: 'progress'; done: number; total: number } | { id: number; type: 'error'; message: string }>) => {
        if (m.id && m.id !== id) return;
        if ('done' in m && 'total' in m) tell?.(m.done / m.total);
        else if ('message' in m && !m.id) end(new Error(gone));
        else {
          this.fail = null;
          if ('message' in m) reject(new Error(m.message || gone));
          else resolve(m as B);
        }
      };
      w.onerror = (ev) => {
        ev.preventDefault();
        end('message' in ev ? new Error(ev.message || gone) : ev);
      };
      w.onmessageerror = () => end(new Error(gone));
      if (fresh && this.first) w.postMessage({ id: 0, ...this.first() });
      w.postMessage({ id, ...what });
    });
  }
  /** 그만둔다: 기다리던 물음은 why로 끝난다 */
  end(why: unknown): void {
    if (this.fail) this.fail(why);
    else this.drop();
  }
  private drop(): void {
    this.worker?.terminate();
    this.worker = null;
  }
}

const STOPPED = Symbol('멈춤');
export interface SetJob {
  /** 멈추고 그때까지 그린 것을 묶는다 */
  stop: () => void;
  /** 아무것도 남기지 않고 그만둔다 */
  cancel: () => void;
  /** 저장할 파일과 알림. 그만뒀으면 null. 워커 파일을 받지 못하면 Event로 거절한다 */
  done: Promise<SetFile | null>;
}

/** kinds는 부품표의 차례이고 켠 것만 그린다. tell은 나아간 만큼(그린 종류의 수)과 남은 초(아직 모르면 null) */
export function makeSet(d: StepDoc, fmt: Fmt, kinds: readonly SetKind[], o: SetOptions, surfaces: Promise<FaceSurfacePayload | null> | null, tell: (done: number, fraction: number, left: number | null) => void): SetJob {
  let [stopped, off] = [false, false];
  let payload: FaceSurfacePayload | null = null;
  const pencil = new Desk<Omit<PartAsk, 'id'>, PartAnswer>(() => new Worker(new URL('../worker/project.worker.ts', import.meta.url), { type: 'module', name: 'opencad-step-parts' }), () => ({ type: 'surfaces', surfaces: payload }) satisfies Omit<SurfaceAsk, 'id'>);
  const press = new Desk<Omit<SheetRequest, 'id'>, Extract<SheetResponse, { type: 'sheets' }>>(() => new Worker(new URL('../worker/check.worker.ts', import.meta.url), { type: 'module', name: 'opencad-step-part-sheets' }));
  const halt = (): void => {
    stopped = true;
    pencil.end(STOPPED);
    press.end(STOPPED);
  };
  const run = async (): Promise<SetFile | null> => {
    payload = await surfaces;
    const paper = paperOf(d, fmt, o, kinds.length);
    const chosen = o.inside === 'list' ? cutAsks(d.cuts ?? []) : [];
    const list = kinds.filter((k) => k.on);
    const byId = new Map(d.scene.meshes.map((m) => [m.id, m]));
    const seats = list.map(({ row }) => {
      const place = row.places.find((p) => !mirrored(p.matrix)) ?? row.places[0]!;
      return { place, meshes: place.ids.flatMap((id) => byId.get(id) ?? []) };
    });
    const weights = seats.map((s) => weigh(s.meshes));
    const total = weights.reduce((n, v) => n + v, 0);
    const made = new Map<SetKind, Made | Failed>();
    const from = performance.now();
    let past = 0;
    for (const [i, k] of list.entries()) {
      if (stopped) break;
      const show = (part: number): void => {
        const now = past + weights[i]! * part;
        const ran = performance.now() - from;
        tell(i, now / total, ran > 1500 && now > 0 ? (ran * (total / now - 1)) / 1000 : null);
      };
      show(0);
      if (stopped) break;
      const { place, meshes } = seats[i]!;
      const own = ownMeshes(meshes, place.matrix);
      try {
        const node = { name: k.row.name, productId: k.row.id, meshIds: place.ids, children: [] };
        const { surfaces: _, ...job } = { ...projectRequest({ ...d, products: [node] }, own, null, { how: o.how, notes: true, holes: { ...DEFAULT_DISPLAY, decimals: fmt.decimals }, ...(o.inside && o.inside !== 'off' ? { inside: true } : {}), ...(chosen.length ? { cuts: ownCuts(chosen, place.matrix) } : {}), ...(o.file === 'pdf' ? { sheet: paper.ask } : {}) }), surfaces: null };
        const [{ result: drawn }, sheets] = await Promise.all([pencil.ask({ type: 'part', job }, show), o.flat ? readSheets(d, meshes, press) : []]);
        if (!(drawn.pages.length || drawn.text)) made.set(k, { why: '세 그림에 그릴 선이 없습니다.' });
        else made.set(k, paper.part(k, drawn, meshes, sheets, mirrored(place.matrix)));
      } catch (e) {
        if (e === STOPPED) break;
        // 워커 파일을 받지 못한 것은 다음 부품도 같다
        if (e instanceof Event) throw e;
        made.set(k, { why: failReason(errorText(e)) });
      }
      past += weights[i]!;
    }
    pencil.end(STOPPED);
    press.end(STOPPED);
    if (off) return null;
    tell(list.length, 1, 0);
    return paper.bind(kinds, made, stopped);
  };
  return {
    stop: halt,
    cancel: () => {
      off = true;
      halt();
    },
    done: run().finally(() => {
      pencil.end(STOPPED);
      press.end(STOPPED);
    }),
  };
}

/** 그물마다의 판금 답. 아는 것은 다시 묻지 않는다(전개도의 창과 함께 기억한다). 보지 못했으면 null */
async function readSheets(d: StepDoc, meshes: readonly Mesh[], press: Desk<Omit<SheetRequest, 'id'>, Extract<SheetResponse, { type: 'sheets' }>>): Promise<(SheetResult | null)[]> {
  const known = found.get(d) ?? found.set(d, new Map()).get(d)!;
  for (const m of meshes) {
    if (known.has(m.positions)) continue;
    const shape = sheetShape(d, m);
    if (!shape) known.set(m.positions, { why: 'mesh' });
    else {
      try {
        known.set(m.positions, (await press.ask({ type: 'sheets', shapes: [shape] })).sheets[0]!);
      } catch (e) {
        if (e === STOPPED || e instanceof Event) throw e;
      }
    }
  }
  return meshes.map((m) => known.get(m.positions) ?? null);
}

/** 넣은 단면이 무엇을 지나는지와, 넣지 못한 것(594차 — 부품표의 비고) */
function insideNotes({ cuts, rest, lost, missed, later }: NonNullable<PartDrawn['inside']>): string[] {
  return [
    ...cuts.flatMap(({ name, tags, pockets, voids }) => [
      ...(tags.length ? [`단면 ${cutTitle(name)}의 구멍: ${tags.join(', ')}.`] : []),
      ...(pockets ? [`단면 ${cutTitle(name)}의 주머니: ${fmtCount(pockets)}곳.`] : []),
      ...(voids ? [`단면 ${cutTitle(name)}의 막힌 빈 속: ${fmtCount(voids)}곳.`] : []),
    ]),
    ...(rest ? [`단면에 들지 못한 구멍·주머니 규격 ${fmtCount(rest)}종. 구멍의 깊이는 구멍 표에 있습니다.`] : []),
    ...(lost ? [`놓을 자리가 없어 넣지 않은 단면 치수 ${fmtCount(lost)}개.`] : []),
    ...(missed ? [`단면의 윤곽에서 확인하지 못해 적지 않은 치수 ${fmtCount(missed)}개.`] : []),
    ...(later ? [`상세 그림 ${fmtCount(later)}개는 다음 쪽에 있습니다.`] : []),
  ];
}

/** 종이와 파일을 만드는 쪽 */
function paperOf(d: StepDoc, fmt: Fmt, o: SetOptions, most: number): { ask: ReturnType<typeof sheetAsk>; part: (k: SetKind, drawn: PartDrawn, meshes: readonly Mesh[], sheets: readonly (SheetResult | null)[], mirror: boolean) => Made; bind: (kinds: readonly SetKind[], made: ReadonlyMap<SetKind, Made | Failed>, stopped: boolean) => Promise<SetFile> } {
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
  const tr = (ko: string): string => translate(ko, lang);
  const say: SetWords = { say: (lang === own && words) || ENGLISH, material: tr('재질'), mass: tr('질량') };
  const ask = { ...sheetAsk({ paper: o.paper, scale: 0 }, d.name) };
  const base: SheetHead = { file: flat(d.name), date: ask.date, unit: d.scene.units === 'inch' ? 'in' : d.scene.units === 'unknown' ? '' : d.scene.units };
  const nameFor = (k: SetKind): string => k.title || tr('(이름 없음)');
  const massOf = ({ kg, rough }: KindRow): string => (kg === null ? '' : `${rough ? '~' : ''}${massText(kg, (v, g) => fmt.num(v, g))}`);
  const headOf = (k: SetKind, notes: readonly string[]): PartHead => ({ no: String(k.row.no), name: nameFor(k), count: fmtCount(k.row.count), facts: [k.row.material, massOf(k.row), ...notes].filter(Boolean).join(' · ') });
  const fileFor = (k: SetKind, tail: string): string => safeFileName(`${String(k.row.no).padStart(String(most).length, '0')}_${nameFor(k)}`, `${k.row.count > 1 ? `_x${k.row.count}` : ''}${tail}`);

  const part = (k: SetKind, drawn: PartDrawn, meshes: readonly Mesh[], sheets: readonly (SheetResult | null)[], mirror: boolean): Made => {
    const others = k.row.places.filter((p) => mirrored(p.matrix) !== mirror).length;
    // 그림을 읽을 때 알아야 하는 것은 그 쪽의 표제란에도
    const own = [...(drawn.turned ? [`부품의 좌표축에서 ${fmt.deg(drawn.turned)} 돌려 그렸습니다.`] : []), ...(others ? [`이 가운데 ${fmtCount(others)}개는 거울에 비친 짝입니다.`] : [])];
    const notes = [...own, ...(drawn.holes?.[1] ? [`기울었거나 가려져 정면으로 보이지 않는 구멍 ${fmtCount(drawn.holes[1])}개는 구멍 표에 없습니다.`] : []), ...(drawn.holes?.[2] ? [`닫힌 입체가 아니거나 삼각형 면뿐인 바디 ${fmtCount(drawn.holes[2])}개는 구멍을 세지 않았습니다.`] : []), ...(drawn.inside ? insideNotes(drawn.inside) : [])];
    const head: SheetHead = { ...base, part: headOf(k, own.map(tr)) };
    const out: Made = { sheets: [], files: [], notes, flats: [], turned: drawn.turned > 0, iso: drawn.iso, cuts: drawn.inside?.cuts.length ?? 0, closeups: drawn.inside?.closeups.length ?? 0 };
    const used = drawn.sheet && PAPERS.find((p) => p.key === drawn.sheet!.paper)!;
    for (const ops of drawn.pages) {
      const page = emptySheet(used!, { ...head, scale: drawn.sheet!.scale, how: o.how }, type, say);
      page.put(ops);
      out.sheets.push({ page, paper: used! });
    }
    if (drawn.text) out.files.push({ name: fileFor(k, '.dxf'), text: drawn.text });
    if (sheets.some((s) => !s)) notes.push('판금인지 알아보지 못해 전개도가 없습니다.');
    sheets.forEach((result, i) => {
      if (!result || 'why' in result) return;
      const m = meshes[i]!;
      const laid = lay(d, { shape: m.positions, ids: Array.from({ length: k.row.count }, () => m.id), name: meshes.length > 1 ? nameOf(d, m.id) : nameFor(k), mirror, result })!;
      if (!laid.flat) {
        notes.push('펼치면 서로 겹쳐 전개도가 없습니다.');
        return;
      }
      const x = laid as Laid & { flat: FlatSheet };
      out.flats.push(x);
      const nth = out.flats.length;
      if (o.file === 'dxf') {
        out.files.push({ name: fileFor(k, `_flat${nth > 1 ? `-${nth}` : ''}.dxf`), text: flatDxf(x.flat, x.plan, d.scene.units, remarkOf(x)) });
        return;
      }
      const got = flatSheets([pageOf(d, x, fmt, lang)], ask, d.scene.units, type, say.say, (p, scale) => emptySheet(p, { ...head, scale }, type, say));
      if (got.lost) notes.push(lostNote(got.lost));
      out.sheets.push(...got.pages);
    });
    return out;
  };

  const bind = async (kinds: readonly SetKind[], made: ReadonlyMap<SetKind, Made | Failed>, stopped: boolean): Promise<SetFile> => {
    const good = kinds.flatMap((k) => {
      const x = made.get(k);
      return x && !failed(x) ? [{ k, x }] : [];
    });
    const bad = kinds.flatMap((k) => {
      const x = made.get(k);
      return failed(x) ? [{ k, why: x.why }] : [];
    });
    const left = kinds.filter((k) => k.on && !made.has(k));
    const names = bad.slice(0, 5).map(({ k }) => k.row.no).join(', ') + (bad.length > 5 ? ' …' : '');
    if (!good.length) return { notes: [stopped ? '아직 그린 부품이 없어 저장하지 않았습니다.' : '그린 부품이 없어 저장하지 않았습니다.', ...(bad[0] ? [bad[0].why] : [])] };
    /** 이름 밑에 적을 말(화면 언어로) */
    const noteOf = (k: SetKind): string[] => {
      const x = made.get(k);
      if (failed(x)) return [`${tr('그리지 못했습니다:')} ${tr(x.why)}`];
      if (x) return x.notes.map(tr);
      if (k.on) return [tr('멈춰서 그리지 않았습니다.')];
      return k.row.places.length ? [] : [k.row.files ? `${tr('형상이 다른 파일에 있습니다:')} ${k.row.files}` : tr('형상이 없습니다.')];
    };
    const listed = o.all ? kinds : kinds.filter((k) => k.on);
    const [rough, picked] = (['rough', 'picked'] as const).map((key) => listed.some((k) => k.row.kg !== null && k.row[key]));
    const flats = good.filter(({ x }) => x.flats.length);
    const cut = good.filter(({ x }) => x.cuts);
    const close = good.reduce((n, { x }) => n + x.closeups, 0);
    const tail = [
      ...(cut.length ? [`부품 ${fmtCount(cut.length)}종에 단면도를 넣고, 바깥에서 보이지 않는 깊이와 두께를 치수로 적었습니다.`] : []),
      ...(close ? [`작은 구멍과 주머니는 상세 그림 ${fmtCount(close)}개로 크게 그렸습니다.`] : []),
      ...(flats.length ? [`판금 부품 ${fmtCount(flats.length)}종은 전개도를 이어 넣었습니다.`, howLong(flats.flatMap(({ x }) => x.flats), fmt)] : []),
      ...(bad.length ? [`그리지 못한 부품 ${fmtCount(bad.length)}종은 부품표에 까닭을 적었습니다(번호 ${names}).`] : []),
      ...(left.length ? [`멈춰서 부품 ${fmtCount(left.length)}종은 그리지 않았습니다.`] : []),
      ...(good.some(({ x }) => x.turned) ? [`좌표축이 면과 비스듬한 부품 ${fmtCount(good.filter(({ x }) => x.turned).length)}종은 면이 그림과 나란하게 돌려 그렸습니다.`] : []),
    ];
    if (o.file === 'dxf') {
      const files = good.flatMap(({ x }) => x.files);
      const rows = [
        ['번호', '이름', '제품 번호', '재질', '개당 질량', '개수', '파일', '비고'].map((s) => (s === '개당 질량' ? `${tr(s)} (kg)` : tr(s))),
        ...listed.map((k) => {
          const x = made.get(k);
          return [k.row.no, k.row.name || k.title || tr('(이름 없음)'), k.row.id, k.row.material, k.row.kg ?? '', k.row.count, x && !failed(x) ? x.files.map((f) => f.name).join('; ') : '', noteOf(k).join(' ')];
        }),
      ];
      const enc = new TextEncoder();
      const zip = await buildZip([{ name: 'parts.csv', data: enc.encode(`\ufeff${toCsv(rows)}`) }, ...files.map((f) => ({ name: f.name, data: () => Promise.resolve(enc.encode(f.text)) }))]);
      return { text: zip, type: 'application/zip', tail: '-part-drawings.zip', notes: [`부품 도면 ${fmtCount(good.length)}종을 DXF ${fmtCount(files.length)}개로 저장해 부품표 CSV와 함께 ZIP 하나에 담았습니다.`, ...tail, ...(d.scene.units === 'unknown' ? [NO_UNIT] : [])] };
    }
    const cover = coverOf(
      PAPERS.find((p) => p.key === o.paper) ?? PAPERS.find((p) => p.key === 'A4P')!,
      base,
      {
        title: `${tr('부품 도면')} — ${base.file}`,
        facts: [`부품 ${fmtCount(listed.length)}종`, `모두 ${fmtCount(listed.reduce((n, k) => n + k.row.count, 0))}개`, `도면 ${fmtCount(good.length)}종`].map(tr).join(' · '),
        notes: [
          '번호와 개수는 부품표 CSV와 같습니다. 화면에서 줄을 누르면 그 부품의 도면으로 갑니다.',
          ...(rough ? ['~가 붙은 질량은 삼각형으로 어림한 부피에서 셈한 값입니다.'] : []),
          ...(picked ? ['파일에 밀도가 없는 부품의 질량은 속성 탭에서 고른 밀도로 셈했습니다.'] : []),
          ...(o.all || listed.length === kinds.length ? [] : [`조립의 다른 부품 ${fmtCount(kinds.length - listed.length)}종은 이 표에 없습니다.`]),
          ...(left.length ? [`그리는 도중에 멈춰 부품 ${fmtCount(left.length)}종의 도면이 없습니다.`] : []),
        ].map(tr),
      },
      listed.map((k): CoverRow => ({ no: String(k.row.no), name: nameFor(k), notes: noteOf(k), material: k.row.material, mass: massOf(k.row), count: fmtCount(k.row.count) })),
      type,
      say,
    );
    const at = new Map<SetKind, number>();
    let next = cover.pages;
    for (const { k, x } of good) {
      at.set(k, next);
      next += x.sheets.length;
    }
    const front = cover.draw((row) => at.get(listed[row]!) ?? null);
    const lead = PAPERS.find((p) => p.key === o.paper) ?? PAPERS.find((p) => p.key === 'A4P')!;
    const all = [...front.pages.map((page) => ({ page, paper: lead })), ...good.flatMap(({ x }) => x.sheets)];
    all.forEach(({ page, paper }, i) => numberSheet(page, paper, i + 1, all.length));
    const marks = [{ title: tr('부품표'), to: 0 }, ...good.map(({ k }) => ({ title: `${k.row.no} ${nameFor(k)}`, to: at.get(k)! }))];
    return {
      text: pdfFile(all.map((x) => x.page), `${tr('부품 도면')} — ${base.file}`, type.fonts, { links: front.links, marks }),
      type: 'application/pdf',
      tail: '-part-drawings.pdf',
      notes: [`부품 도면 ${fmtCount(good.length)}종을 PDF로 저장했습니다: 모두 ${fmtCount(all.length)}쪽. 첫 쪽은 부품표이고, 축척은 쪽마다 적었습니다.`, ...tail, ...(d.scene.units === 'unknown' ? ['단위를 모르는 파일이라 파일의 1을 1 mm로 보고 축척을 맞췄습니다.'] : [])],
    };
  };
  return { ask, part, bind };
}
