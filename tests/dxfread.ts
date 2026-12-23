/** 558차: 저장한 윤곽 DXF를 다시 읽는 작은 읽개(시험 도우미) — 꼭 필요한 칸만, 앱의 쓰기 코드(src/app/dxf.ts)를 쓰지 않는다 */
export interface DxfEntity {
  type: string;
  layer: string;
  /** 두 끝점(CIRCLE · 한 바퀴 ELLIPSE · 닫힌 LWPOLYLINE은 없음) */
  ends?: [[number, number], [number, number]];
  /** ½∮(x dy − y dx) — 도형이 적힌 방향으로 */
  green: number;
  /** 도형 위 점들(차례로) */
  at: [number, number][];
  /** 칸 번호 → 값들 */
  c: Map<number, number[]>;
}

export interface Dxf {
  header: Map<string, string>;
  layers: string[];
  entities: DxfEntity[];
  handles: string[];
  owners: string[];
  /** 563차: 치수(그림은 blocks의 그 이름)와, 도형이 든 블록 — 도형마다 종류 · 칸 · 글자 칸(1) */
  /** 564차: 모형 공간의 글(TEXT) — 놓은 점(at: 가운데로 맞췄으면 그 가운데), 높이 */
  words: { layer: string; text: string; at: [number, number]; h: number; mid: boolean }[];
  dims: { layer: string; block: string; style: string; c: Map<number, number[]> }[];
  blocks: Map<string, { type: string; c: Map<number, number[]>; text: string }[]>;
  /** 표 항목: 표 이름 → 항목 이름 → 숫자 칸들 */
  tables: Map<string, Map<string, Map<number, number[]>>>;
}

/** 드부어 — 유리 B-스플라인의 점 */
export function spline(p: number, U: number[], P: number[][], t: number): [number, number] {
  let k = p;
  while (k < P.length - 1 && U[k + 1]! <= t) k++;
  const d = Array.from({ length: p + 1 }, (_, j) => P[k - p + j]!.slice());
  for (let r = 1; r <= p; r++)
    for (let j = p; j >= r; j--) {
      const i = k - p + j;
      const a = (t - U[i]!) / (U[i + p - r + 1]! - U[i]!);
      d[j] = d[j]!.map((v, q) => (1 - a) * d[j - 1]![q]! + a * v);
    }
  return [d[p]![0]! / d[p]![2]!, d[p]![1]! / d[p]![2]!];
}

export function readDxf(text: string): Dxf {
  const rows = text.replace(/\r\n$/, '').split('\r\n');
  if (rows.length % 2) throw new Error('칸과 값이 짝이 맞지 않음');
  const tags = Array.from({ length: rows.length / 2 }, (_, i): [number, string] => [Number(rows[i * 2]), rows[i * 2 + 1]!]);
  const out: Dxf = { header: new Map(), layers: [], entities: [], handles: [], owners: [], words: [], dims: [], blocks: new Map(), tables: new Map() };
  let section = '';
  let name = '';
  let cur: { type: string; tags: [number, string][] } | null = null;
  let block = '';
  const done = (): void => {
    if (!cur) return;
    const c = new Map<number, number[]>();
    for (const [code, v] of cur.tags) if ((code >= 10 && code < 80) || code === 90 || code === 210 || code === 230) c.set(code, [...(c.get(code) ?? []), Number(v)]);
    if (section === 'TABLES' && cur.type === 'LAYER') out.layers.push(cur.tags.find(([k]) => k === 2)![1]);
    const word = (code: number): string => cur!.tags.find(([k]) => k === code)?.[1] ?? '';
    if (section === 'TABLES' && word(2)) {
      const all = new Map<number, number[]>();
      for (const [code, v] of cur.tags) all.set(code, [...(all.get(code) ?? []), Number(v)]);
      const t = out.tables.get(cur.type);
      if (t) t.set(word(2), all);
      else out.tables.set(cur.type, new Map([[word(2), all]]));
    }
    if (section === 'BLOCKS') {
      if (cur.type === 'BLOCK') out.blocks.set((block = word(2)), []);
      else if (cur.type !== 'ENDBLK') out.blocks.get(block)!.push({ type: cur.type, c, text: word(1) });
    }
    if (section === 'ENTITIES' && cur.type === 'DIMENSION') out.dims.push({ layer: word(8), block: word(2), style: word(3), c });
    else if (section === 'ENTITIES' && cur.type === 'TEXT') {
      const mid = c.has(72);
      if (mid && (c.get(72)![0] !== 1 || c.get(73)![0] !== 2)) throw new Error('글의 맞춤이 다름');
      out.words.push({ layer: word(8), text: word(1), at: mid ? [c.get(11)![0]!, c.get(21)![0]!] : [c.get(10)![0]!, c.get(20)![0]!], h: c.get(40)![0]!, mid });
    } else if (section === 'ENTITIES') out.entities.push(entity(cur.type, word(8), c));
    cur = null;
  };
  for (const [code, v] of tags) {
    if ((code === 5 && section !== 'HEADER') || code === 105) out.handles.push(v);
    if (code === 330 || code === 340 || code === 350 || code === 390) out.owners.push(v);
    if (code === 0) {
      done();
      if (v !== 'SECTION' && v !== 'ENDSEC') cur = { type: v, tags: [] };
      else section = '';
    } else if (code === 2 && !cur && !section) section = v;
    else if (section === 'HEADER') {
      if (code === 9) name = v;
      else if (!out.header.has(name)) out.header.set(name, v);
    } else cur?.tags.push([code, v]);
  }
  return out;
}

function entity(type: string, layer: string, c: Map<number, number[]>): DxfEntity {
  const v = (code: number): number => c.get(code)![0]!;
  const N = 720;
  const sample = (f: (t: number) => [number, number], a: number, b: number): [number, number][] => Array.from({ length: N + 1 }, (_, i) => f(a + ((b - a) * i) / N));
  let at: [number, number][] = [];
  let green = NaN;
  let closed = false;
  if (type === 'LINE') at = [[v(10), v(20)], [v(11), v(21)]];
  else if (type === 'LWPOLYLINE') {
    at = c.get(10)!.map((x, i) => [x, c.get(20)![i]!]);
    if (at.length !== v(90)) throw new Error('꼭짓점 수가 다름');
    closed = v(70) === 1;
    if (closed) at.push(at[0]!);
  } else if (type === 'CIRCLE' || type === 'ARC' || type === 'ELLIPSE') {
    const o = [v(10), v(20)] as const;
    const major = type === 'ELLIPSE' ? [v(11), v(21)] : [v(40), 0];
    const k = type === 'ELLIPSE' ? v(40) : 1;
    if (k > 1) throw new Error('타원의 비가 1보다 큼');
    const rad = type === 'ARC' ? Math.PI / 180 : 1;
    let [a, b] = type === 'CIRCLE' ? [0, 2 * Math.PI] : type === 'ARC' ? [v(50) * rad, v(51) * rad] : [v(41), v(42)];
    if (b <= a) b += 2 * Math.PI;
    closed = b - a > 2 * Math.PI - 1e-9;
    at = sample((t) => [o[0] + Math.cos(t) * major[0]! - Math.sin(t) * k * major[1]!, o[1] + Math.cos(t) * major[1]! + Math.sin(t) * k * major[0]!], a, b);
    const [s, e] = [at[0]!, at[N]!];
    green = ((b - a) * k * (major[0]! ** 2 + major[1]! ** 2) + o[0] * (e[1] - s[1]) - o[1] * (e[0] - s[0])) / 2;
  } else if (type === 'SPLINE') {
    const p = v(71);
    const U = c.get(40)!;
    const w = c.get(41);
    const P = c.get(10)!.map((x, i) => [x * (w?.[i] ?? 1), c.get(20)![i]! * (w?.[i] ?? 1), w?.[i] ?? 1]);
    if (U.length !== v(72) || P.length !== v(73) || U.length !== P.length + p + 1) throw new Error('매듭 · 조절점 수가 다름');
    for (let i = 1; i < U.length; i++) if (U[i]! < U[i - 1]!) throw new Error('매듭이 거꾸로');
    at = sample((t) => spline(p, U, P, t), U[p]!, U[P.length]!);
  } else throw new Error(`모르는 도형 ${type}`);
  if (Number.isNaN(green)) green = at.slice(1).reduce((n, q, i) => n + at[i]![0] * q[1] - at[i]![1] * q[0], 0) / 2;
  return { type, layer, green, at, c, ...(closed ? {} : { ends: [at[0]!, at[at.length - 1]!] }) };
}

/** 도형들을 끝점끼리 이어 고리로: 넓이(부호 없이)와 끝점의 가장 큰 틈. 이어지지 않으면 오류 */
export function loopsOf(list: readonly DxfEntity[], tol = 1e-3): { area: number; gap: number; layer: string; types: string }[] {
  const left = [...list];
  const out: { area: number; gap: number; layer: string; types: string }[] = [];
  const d = (a: [number, number], b: [number, number]): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
  while (left.length) {
    const first = left.shift()!;
    if (!first.ends) {
      out.push({ area: Math.abs(first.green), gap: 0, layer: first.layer, types: first.type });
      continue;
    }
    let area = first.green;
    let gap = 0;
    let [start, end] = first.ends;
    const types = [first.type];
    while (types.length === 1 || d(start, end) > tol) {
      const i = left.findIndex((x) => x.ends && x.layer === first.layer && (d(x.ends[0], end) <= tol || d(x.ends[1], end) <= tol));
      if (i < 0) {
        if (d(start, end) <= tol) break;
        throw new Error(`이어지지 않음: ${types.join()} ${end}`);
      }
      const x = left.splice(i, 1)[0]!;
      const fwd = d(x.ends![0], end) <= d(x.ends![1], end);
      gap = Math.max(gap, d(x.ends![fwd ? 0 : 1], end));
      end = x.ends![fwd ? 1 : 0];
      area += fwd ? x.green : -x.green;
      types.push(x.type);
    }
    gap = Math.max(gap, d(start, end));
    out.push({ area: Math.abs(area), gap, layer: first.layer, types: types.join('+') });
  }
  return out;
}
