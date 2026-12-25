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
  /** 574차: 층의 선종류 · 굵기 대신 적은 것(6 · 370) */
  own?: { type: string; weight: number };
}
/** 574차: 빗금(HATCH) — 고리마다의 점들(원호는 잘게 나눈 것)과 그 안의 넓이(짝홀 — 고리는 서로 만나지 않는다), 무늬 이름과 선의 각(도) · 지나는 점 · 옆 선까지의 거리 */
export interface DxfHatch {
  layer: string;
  rings: [number, number][][];
  area: number;
  pattern: string;
  angle: number;
  base: [number, number];
  step: number;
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
  /** 594차: 적은 글(칸 1 — 없으면 빈 글). 이 치수만의 배율은 c의 1040 */
  dims: { layer: string; block: string; style: string; text: string; c: Map<number, number[]> }[];
  blocks: Map<string, { type: string; c: Map<number, number[]>; text: string }[]>;
  /** 574차: 빗금과, 채운 세모(SOLID)의 세 귀 */
  hatches: DxfHatch[];
  solids: { layer: string; at: [number, number][] }[];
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
  const out: Dxf = { header: new Map(), layers: [], entities: [], handles: [], owners: [], words: [], dims: [], hatches: [], solids: [], blocks: new Map(), tables: new Map() };
  let section = '';
  let name = '';
  let cur: { type: string; tags: [number, string][] } | null = null;
  let block = '';
  const done = (): void => {
    if (!cur) return;
    const c = new Map<number, number[]>();
    for (const [code, v] of cur.tags) if ((code >= 10 && code < 80) || code === 90 || code === 210 || code === 230 || code === 1040) c.set(code, [...(c.get(code) ?? []), Number(v)]);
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
    if (section === 'ENTITIES' && cur.type === 'DIMENSION') out.dims.push({ layer: word(8), block: word(2), style: word(3), text: word(1), c });
    else if (section === 'ENTITIES' && cur.type === 'TEXT') {
      const mid = c.has(72);
      if (mid && (c.get(72)![0] !== 1 || c.get(73)![0] !== 2)) throw new Error('글의 맞춤이 다름');
      out.words.push({ layer: word(8), text: word(1), at: mid ? [c.get(11)![0]!, c.get(21)![0]!] : [c.get(10)![0]!, c.get(20)![0]!], h: c.get(40)![0]!, mid });
    } else if (section === 'ENTITIES' && cur.type === 'HATCH') out.hatches.push(hatch(cur.tags, word(8)));
    else if (section === 'ENTITIES' && cur.type === 'SOLID') {
      const at = [10, 11, 12, 13].map((k): [number, number] => [c.get(k)![0]!, c.get(k + 10)![0]!]);
      if (at[2]!.join() !== at[3]!.join()) throw new Error('세모가 아님');
      out.solids.push({ layer: word(8), at: at.slice(0, 3) });
    } else if (section === 'ENTITIES') out.entities.push({ ...entity(cur.type, word(8), c), ...(word(370) || word(6) ? { own: { type: word(6), weight: Number(word(370)) } } : {}) });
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

/** HATCH의 칸을 적힌 차례대로 읽는다: 꺾은선 경계(92에 2)만, 볼록은 원호로 */
function hatch(tags: readonly [number, string][], layer: string): DxfHatch {
  let i = tags.findIndex(([k, v]) => k === 100 && v === 'AcDbHatch') + 1;
  const next = (code: number): string => {
    const [k, v] = tags[i++] ?? [NaN, ''];
    if (k !== code) throw new Error(`HATCH: ${code} 자리에 ${k}`);
    return v;
  };
  const num = (code: number, want?: number): number => {
    const v = Number(next(code));
    if (!Number.isFinite(v) || (want !== undefined && v !== want)) throw new Error(`HATCH: ${code} = ${v}`);
    return v;
  };
  for (const [k, v] of [[10, 0], [20, 0], [30, 0], [210, 0], [220, 0], [230, 1]] as const) num(k, v);
  const pattern = next(2);
  num(70, 0);
  num(71, 0);
  const rings = Array.from({ length: num(91) }, () => {
    if (!(num(92) & 2)) throw new Error('HATCH: 꺾은선 경계가 아님');
    const curved = num(72);
    num(73, 1);
    const list = Array.from({ length: num(93) }, () => [num(10), num(20), curved ? num(42) : 0] as const);
    num(97, 0);
    return list.flatMap(([x, y, w], k): [number, number][] => {
      const [u, v] = list[(k + 1) % list.length]!;
      if (!w) return [[x, y]];
      // 현의 왼쪽(반시계)으로 볼록한 원호: 처짐 = 볼록 × 현 ÷ 2
      const turn = 4 * Math.atan(w);
      const l = Math.hypot(u - x, v - y);
      const rad = l / 2 / Math.sin(turn / 2);
      const n = 360;
      const from = Math.atan2(v - y, u - x) - turn / 2;
      return Array.from({ length: n }, (_, j): [number, number] => {
        // 접선 방향 from에서 시작해 도는 원호 위의 점
        const a = (turn * j) / n;
        return [x + rad * (Math.sin(from + a) - Math.sin(from)), y - rad * (Math.cos(from + a) - Math.cos(from))];
      });
    });
  });
  num(75, 0);
  num(76, 1);
  const [turned, scale] = [num(52), num(41)];
  num(77, 0);
  num(78, 1);
  const angle = num(53);
  const base: [number, number] = [num(43), num(44)];
  const [dx, dy] = [num(45), num(46)];
  num(79, 0);
  if (((turned + 45 - angle) % 360 + 360) % 360 > 1e-9) throw new Error('HATCH: 무늬를 돌린 각과 선의 각이 다름');
  const way = (angle * Math.PI) / 180;
  const step = Math.hypot(dx, dy);
  if (Math.abs(dx * Math.cos(way) + dy * Math.sin(way)) > step * 1e-6) throw new Error('HATCH: 옮김이 선에 직각이 아님');
  if (Math.abs(step / scale - 3.175) > 1e-5 && Math.abs(step / scale - 0.125) > 1e-6) throw new Error(`HATCH: 배율 ${scale}과 간격 ${step}이 다름`);
  const sizes = rings.map((r) => Math.abs(r.reduce((n, p, k) => n + p[0] * r[(k + 1) % r.length]![1] - p[1] * r[(k + 1) % r.length]![0], 0) / 2));
  const within = (p: [number, number], r: [number, number][]): boolean => r.reduce((on, a, k) => (a[1] > p[1] !== r[(k + 1) % r.length]![1] > p[1] && p[0] < a[0] + ((r[(k + 1) % r.length]![0] - a[0]) * (p[1] - a[1])) / (r[(k + 1) % r.length]![1] - a[1]) ? !on : on), false);
  const area = rings.reduce((n, r, k) => n + (rings.filter((q, j) => j !== k && within(r[0]!, q)).length % 2 ? -1 : 1) * sizes[k]!, 0);
  return { layer, rings, area, pattern, angle, base, step };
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
