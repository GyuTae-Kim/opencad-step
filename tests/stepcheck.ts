/**
 * 584차: 조립 차례 PDF를 되읽는 도우미. 쪽마다 몇째 단계인지, 표에 적은 것, 번호와 그 지시선이 가리키는 점, 굵은 선(이번에 끼울 것)과 가는 선(앞에서 놓은 것), 따라간 선, 적은 말을 읽는다.
 * 앱의 쓰기 코드를 쓰지 않는다(pdfread.ts)
 */
import { partAsk } from '../src/app/bom';
import type { SheetAsk } from '../src/app/paper';
import { projectRequest } from '../src/app/projectrun';
import { assembling } from '../src/app/steppdf';
import { packFaceSurfaces } from '../src/facesurf';
import { camera, type Loaded } from './centercheck';
import { split } from './pdfcheck';
import { isText, type P2, type PdfPage, type PdfPath, readPdf } from './pdfread';

/** 앱이 투영도 워커에 넘기는 요청을 구조화 복제해 셈하고 되읽는다 */
export function saveSteps(d: Loaded, ask: Partial<SheetAsk> = {}, n: readonly number[] = [1, -1, 1], shown: (id: string) => boolean = () => true) {
  const sheet: SheetAsk = { paper: '', scale: 0, name: 'a.step', date: '2026-12-25', ...ask };
  const parts = partAsk(d as never, shown);
  const meshes = d.scene.meshes.filter((m) => shown(m.id));
  const req = structuredClone({ ...projectRequest(d, meshes, camera(n), { how: 'view', steps: true, parts, sheet }), surfaces: packFaceSurfaces(d.surfaces) });
  const job = assembling(req, sheet);
  const r = job.draw();
  return { ...r, req, parts, job, pages: r.text ? readPdf(r.text).pages : [] };
}

export interface StepPage {
  /** 몇째 단계인지(마지막의 다 끼운 그림 · 부품표 쪽은 0) */
  no: number;
  of: number;
  /** 묶음을 말하는 줄(없으면 '')과 그 묶음을 만들 개수 */
  lead: string;
  make: number;
  rows: { no: string; name: string; qty: number }[];
  tags: { no: string; pin: P2 }[];
  bold: P2[][];
  thin: P2[][];
  smooth: P2[][];
  trails: P2[][];
  notes: string[];
  scale: number;
  sheet: string;
}
export function readStep(p: PdfPage): StepPage {
  const [frame, marks] = split(p);
  const words = frame.filter(isText);
  /** 표제란에서 이름표 바로 뒤에 적은 값 */
  const cell = (label: string): string => words[words.findIndex((w) => w.text === label) + 1]?.text ?? '';
  const [a, b] = cell('Scale').split(':').map(Number) as [number, number];
  const at = marks.findIndex((m) => isText(m) && /^Step \d+ of \d+$/.test(m.text));
  const art = marks.slice(0, at < 0 ? undefined : at);
  const said = (at < 0 ? marks : marks.slice(at)).filter(isText);
  const [no, of] = at < 0 ? [0, 0] : (/^Step (\d+) of (\d+)$/.exec(said[0]!.text)!.slice(1).map(Number) as [number, number]);
  const near = (x: number, y: number): boolean => Math.abs(x - y) < 1e-3;
  const heads = said.filter((w) => ['NO.', 'NAME', 'QTY'].includes(w.text));
  const rows: StepPage['rows'] = [];
  const notes: string[] = [];
  let lead = '';
  for (const w of said) {
    const head = heads.find((h) => near(h.at[0], w.at[0]) && w.at[1] < h.at[1] - 1e-3);
    if (heads.includes(w) || /^(Step \d|Parts (list|for)|\* Not)/.test(w.text)) continue;
    if (!head) {
      if (/^(Subassembly|Main)/.test(w.text) || (lead && near(w.at[1], said.find((x) => x.text.startsWith(lead.split('  ')[0]!))!.at[1]))) lead += `${lead && '  '}${w.text}`;
      else notes.push(w.text);
    } else if (head.text === 'NO.') rows.push({ no: w.text, name: '', qty: 0 });
    else if (head.text === 'NAME') rows[rows.length - 1]!.name += w.text;
    else rows[rows.length - 1]!.qty = Number(w.text);
  }
  const paths = art.filter((m): m is PdfPath => !isText(m));
  const lines = (is: (m: PdfPath) => boolean): P2[][] => paths.filter((m) => !m.fill && is(m)).flatMap((m) => m.at);
  const pins = paths.filter((m) => m.fill).flatMap((m) => m.at.map((l): P2 => [l.slice(0, 24).reduce((s, q) => s + q[0], 0) / 24, l.slice(0, 24).reduce((s, q) => s + q[1], 0) / 24]));
  const page = words.findIndex((w) => w.text === 'Sheet');
  const num = marks.filter(isText).at(-1);
  return {
    no,
    of,
    lead,
    make: Number(/- make (\d+)/.exec(lead)?.[1] ?? 1),
    rows,
    tags: art.filter(isText).filter((w) => /^(\d+|[A-Z]+|-)$/.test(w.text)).slice(0, pins.length).map((w, i) => ({ no: w.text, pin: pins[i]! })),
    bold: lines((m) => near(m.width, 0.5) && !m.dash.length),
    thin: lines((m) => near(m.width, 0.18) && !m.dash.length),
    smooth: lines((m) => near(m.width, 0.25) && m.gray > 0),
    trails: lines((m) => m.dash.length > 2),
    notes: notes.filter((t) => !/^\d+\/\d+$/.test(t)),
    scale: a / b,
    sheet: page < 0 ? '' : (num?.text ?? ''),
  };
}
