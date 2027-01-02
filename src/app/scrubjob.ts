/**
 * 정보를 지운 STEP을 만드는 일(625차 — DOM 없음, 견주기 워커에서 돈다): 원본을 다시 읽어 담을 부품만 옮겨 적고(scrub.ts), 그 파일을 처음부터 다시 열어 확인한 뒤에만 돌려준다.
 *
 * 확인하는 것(하나라도 어긋나면 파일을 내지 않는다):
 * - 남은 글: 새 파일의 따옴표 속 글을 모두 세어, 정해진 낱말과 새로 적은 이름 말고는 하나도 없는지. 주석 · 이진 글 · 아스키가 아닌 바이트 · 다른 구역이 없는지
 * - 부품: 놓인 자리마다 바디와 삼각형의 수, 부피, 차지하는 상자가 화면에 연 원본의 것과 같은지(같은 곡면 품질로 푼다). 더 든 부품이 없는지
 * 새로 적은 이름이 원본에도 있던 글이면 그렇다고 말한다(사람이 적은 조립 이름에 원래 이름이 들기도 한다)
 */
import { DEFAULT_LABEL, type Seen, seenOf } from './scrubask';
import { stepToScene, type StepMeta } from '../scene';
import { readStructure } from '../structure';
import { sceneUnitMm } from '../units';
import { isStandard, MAKER, scrub, type ScrubPart, textsOf } from './scrub';
import { openSource, stampOf } from './stepjob';

export interface ScrubAsk {
  id: number;
  type: 'scrub';
  file: { name: string; data: Blob };
  /** keep은 바디 일부만 담을 때 담을 바디들(scrubask.ts bodyMarks — 627차) */
  parts: { def: number; id: string; name: string; at: (number[] | undefined)[]; seen: Seen[]; keep?: [face: number, nth: number][] }[];
  title: string;
  /** 새 파일의 이름 */
  name: string;
  /** 부품 이름을 원본 그대로 두었는지 */
  named: boolean;
  colors: boolean;
  mm: number;
  quality: { tolerance?: number; angleTolerance?: number };
}
/** 새 파일에 남은 글 하나. also는 원본에도 있던 글 */
export interface LeftText {
  text: string;
  count: number;
  what: 'word' | 'new' | 'kept' | 'seat';
  also?: true;
}
export interface ScrubDone {
  blob: Blob;
  texts: LeftText[];
  /** 부품 종류와 놓인 자리의 수, 바디의 수 */
  parts: number;
  seats: number;
  bodies: number;
  hidden: number;
  wires: number;
  styles: number;
  /** 바디 일부만 담은 부품에서, 화면에 그리지 않아 함께 뺀 형상 */
  unread: number;
}
export type ScrubAnswer = { id: number; type: 'progress'; fraction: number } | { id: number; type: 'scrubbed'; result: ScrubDone } | { id: number; type: 'error'; message: string };

/** 목록에 적는 차례: 살펴볼 것부터 */
const ORDER: readonly LeftText['what'][] = ['kept', 'new', 'seat', 'word'];
/** 크고 작은 글자와 앞뒤 빈칸을 가리지 않고 견준다 */
const plain = (s: string): string => s.trim().toLowerCase();

export async function scrubParts(ask: Omit<ScrubAsk, 'id' | 'type'>, onStep: (fraction: number) => void = () => {}, now = new Date()): Promise<ScrubDone> {
  const { st, sources, home, own } = await openSource(ask.file, onStep);
  const parts = ask.parts.map((p): ScrubPart => ({ id: p.id, name: p.name, at: p.at, reps: st.repsOfPd(p.def).map((r) => { const [file, rep] = home(r); return { file, rep }; }), ...(p.keep ? { keep: p.keep.map(([face, nth]) => { const [file, id] = home(face); return { file, id, nth }; }) } : {}) }));
  own();
  const stamp = stampOf(now);
  const got = scrub(sources.map((s) => ({ f: s.file, st: readStructure(s.file) })), { parts, title: ask.title, name: ask.name, stamp, mm: ask.mm, colors: ask.colors });
  onStep(0.55);

  // ── 남은 글 ──
  const now1 = textsOf(got.bytes);
  const was = new Set<string>();
  for (const s of sources) for (const t of textsOf(s.file.bytes).list.keys()) was.add(plain(t));
  for (const s of [ask.file.name, ...sources.map((x) => x.name)]) was.add(plain(s.replace(/^.*[\\/]/, '').replace(/(\.(stp|step|p21|stpz|zip))?(\.gz)?$/i, '')));
  /** 사람이 적은 이름에 원본의 글이 통째로 들었는지. 두 글자까지와 정해진 낱말은 우연히 겹친다 */
  const holds = (s: string): boolean => [...was].some((t) => t.length > 2 && !isStandard(t) && plain(s).includes(t));
  const wrote = new Set([ask.title, ask.name, stamp, MAKER, ...ask.parts.flatMap((p) => [p.id, p.name])]);
  const names = new Set(ask.named ? ask.parts.flatMap((p) => [p.id, p.name]) : []);
  const texts: LeftText[] = [];
  let seats = 0;
  const stray: string[] = [];
  for (const [text, count] of now1.list) {
    if (/^\d+\.\d+$/.test(text) && !wrote.has(text)) seats += count;
    else if (wrote.has(text)) texts.push({ text, count, what: names.has(text) ? 'kept' : 'new', ...(text !== stamp && (was.has(plain(text)) || ((text === ask.title || text === ask.name) && holds(text))) ? { also: true as const } : {}) });
    else if (isStandard(text)) texts.push({ text, count, what: 'word' });
    else stray.push(text);
  }
  if (stray.length || now1.comments || now1.dark || now1.sections.join() !== 'HEADER,DATA') throw new Error(`새 파일에 지우지 못한 글이 남아 만들지 않았습니다: ${stray.slice(0, 3).join(', ') || '—'}`);
  if (seats) texts.push({ text: '1.1', count: seats, what: 'seat' });
  onStep(0.6);

  // ── 부품의 자리와 모양 ──
  const scene = stepToScene(got.bytes, { ...ask.quality, name: DEFAULT_LABEL, edges: false, curves: false, pmi: false, props: false, onProgress: (f) => onStep(0.6 + 0.35 * f) });
  const meta = ('step' in scene.meta! ? scene.meta.step : scene.meta) as StepMeta;
  const byId = new Map(scene.meshes.map((m) => [m.id, m]));
  const roots = meta.products;
  const many = ask.parts.reduce((n, p) => n + p.at.length, 0);
  const nodes = many === 1 && roots[0] && !roots[0].children.length ? roots : roots.flatMap((r) => r.children);
  const fail = (name: string): never => { throw new Error(`새 파일을 다시 열어 보니 원본과 달라 만들지 않았습니다: ${name}`); };
  /** 새 파일의 단위로 잰 것을 원본의 단위로 */
  const by = sceneUnitMm(scene.units as 'mm') / ask.mm;
  let at = 0;
  let bodies = 0;
  for (const p of ask.parts)
    for (const want of p.seen) {
      const n = nodes[at++];
      const have = n && seenOf(n.meshIds.map((id) => byId.get(id)!));
      if (!n || n.children.length || n.name !== p.name || !have || have.bodies !== want.bodies || have.triangles !== want.triangles) fail(p.name);
      // 좌표는 32비트 수라 놓인 자리가 멀수록 끝자리가 거칠다
      const size = Math.max(...want.box.map(Math.abs), 1e-9);
      if (want.box.some((v, k) => Math.abs(v - have!.box[k]! * by) > 2e-6 * size) || Math.abs(want.volume - have!.volume * by ** 3) > 1e-5 * (Math.abs(want.volume) + 1e-6 * want.reach ** 3)) fail(p.name);
      bodies += want.bodies;
    }
  if (at !== many || nodes.length !== many || scene.meshes.length !== bodies) fail(ask.title);
  onStep(1);
  return { blob: new Blob([got.bytes as BlobPart], { type: 'model/step' }), texts: ORDER.flatMap((what) => texts.filter((t) => t.what === what)), parts: ask.parts.length, seats: many, bodies, hidden: got.hidden, wires: got.wires, styles: got.styles, unread: got.unread };
}
