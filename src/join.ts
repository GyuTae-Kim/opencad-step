/**
 * 555차: 조립 파일과 부품 파일 여럿을 한 문서로 잇는다 — 조립 하나를 「조립 파일 + 부품 파일들」로 낸 파일(extfiles.ts)은 하나씩 열면 형상이 빠진다.
 * 조립이 이름으로 가리킨 파일을 함께 받은 것(고른 파일 여럿 · ZIP 안의 파일) 가운데서 찾고, 받지 않은 파일은 찾으러 가지 않는다(요청을 보내지 않는다).
 *
 * 글을 합치지 않는다: 파일마다 따로 색인한 StepFile을 번호만 옮겨(base) 하나처럼 보이게 하고(JoinedFile), 조립의 부품 자리에 부품 파일의 제품을 세운다(structure.ts).
 * 단위 · 글자 인코딩 · 색은 파일마다 제 것 그대로 읽힌다. 파일 하나를 여는 길은 이 파일을 거치지 않는다.
 *
 * 조립인지: 이 파일에 형상이 없는 부품이 함께 받은 다른 파일을 가리킬 때만(도면 · CAD 원본을 가리키는 단품은 조립이 아니다).
 */
import { bidiEdges, kindName } from './archive';
import { type ExternalFile, readExternalFiles, uriFile } from './extfiles';
import { UNREAD, UNUSED } from './messages';
import { ID_LIMIT, type Joined, refId, type StepEntity, StepFile, text } from './part21';
import { drawable, readStructure, type Structure } from './structure';

/** 함께 받은 파일 하나. read는 STEP 글(압축은 풀어서) — 읽지 못하거나 STEP이 아니면 던진다 */
export interface StepSource {
  /** 이름(ZIP 안이면 경로까지) */
  name: string;
  /** 어림 크기(작은 것부터 훑고, 같은 조건이면 큰 조립을 연다) */
  size: number;
  read(): Promise<Uint8Array>;
}

export interface Assembly {
  file: StepFile;
  /** 이은 파일들의 차례(조립 파일이 앞) */
  used: number[];
  /** 이은 STEP 글의 크기 합 */
  size: number;
  /** 알림 가운데 이은 파일만 다시 열면 나오지 않는 것(쓰지 않은 파일 · 잇지 못한 파일) */
  missing: string[];
  /** 알림(쓰지 않은 파일 · 잇지 못한 파일 · 서로 가리키는 파일 …) */
  notes: string[];
}

const base = (s: string): string => s.replace(/^.*[\\/]/, '');
const plain = (s: string): string => kindName(s).normalize('NFC').toLowerCase().trim();
/** 견줄 이름: 끝 이름 · 보이지 않는 글자 없이 · NFC · 소문자, 압축과 STEP 확장자의 다른 꼴은 같은 것으로. STEP이 아닌 확장자(CAD 원본 등)는 그대로라 맞지 않는다 */
const keyOf = (s: string): string => base(plain(s)).replace(/\.gz$/, '').replace(/\.(stpz|step|p21)$/, '.stp');
const decoded = (s: string): string => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};
/** 경로 → 마디들(「.」 · 드라이브 · 주소 머리는 뺀다) */
const steps = (s: string): string[] => plain(s).replace(/^[a-z][a-z0-9+.-]*:/, '').split(/[\\/]+/).filter((x) => x && x !== '.');
const isolated = (s: string): string => `\u2068${bidiEdges(s)}\u2069`;
const names = (l: readonly string[]): string => l.map(isolated).join(', ');

/** 문서 개체나 셋째 판 REFERENCE 절이 있는 글인지(없으면 조립일 수 없어 색인하지 않는다) */
function mentions(b: Uint8Array): boolean {
  const d = new TextDecoder('latin1');
  for (let i = 0; i < b.length; i += 1 << 20) if (/\bDOCUMENT(_FILE|_WITH_CLASS)?\s*\(|\bREFERENCE\s*;/i.test(d.decode(b.subarray(i, i + (1 << 20) + 64)))) return true;
  return false;
}

interface Loaded {
  f: StepFile;
  st: Structure;
  /** 형상이 이 파일에 없는 제품 정의 → 가리킨 파일들 */
  needs: Map<number, ExternalFile[]>;
  /** 셋째 판의 바깥 개체 → 그 파일의 개체 */
  alias: Map<number, [file: number, id: number]>;
  size: number;
}

/** 제품 정의들 */
const definitions = (f: StepFile): number[] => f.idsOfType('PRODUCT_DEFINITION').concat(f.idsOfType('PRODUCT_DEFINITION_WITH_ASSOCIATED_DOCUMENTS'));
/** 제품 정의 → 그 제품의 [번호, 이름] */
function product(f: StepFile, pd: number): [string, string] {
  const p = f.get(refId(f.get(refId(f.get(pd)?.args[2]))?.args[2]));
  return [text(p?.args[0]).trim(), text(p?.args[1]).trim()];
}
const same = (a: string, b: string): boolean => a.normalize('NFC').toLowerCase() === b.normalize('NFC').toLowerCase();

function load(bytes: Uint8Array): Loaded {
  const f = new StepFile(bytes);
  const st = readStructure(f);
  const seen = new Map<number, boolean>();
  /** 제품 정의나 그 아래에 그릴 것이 있는지 */
  const shaped = (pd: number): boolean => {
    const hit = seen.get(pd);
    if (hit !== undefined) return hit;
    seen.set(pd, false);
    const yes = st.repsOfPd(pd).some((r) => drawable(f, r)) || (st.children.get(pd) ?? []).some((u) => shaped(u.child));
    seen.set(pd, yes);
    return yes;
  };
  const ownerOf = (r: number): number | undefined => st.repOwner.get(r) ?? st.linkedReps([r], undefined).flatMap((x) => st.srrLinks.get(x) ?? []).map((x) => st.repOwner.get(x)).find((x) => x !== undefined);
  const needs = new Map([...readExternalFiles(f, ownerOf)].filter(([pd]) => (st.isChild.has(pd) || st.pdReps.has(pd) || st.children.has(pd)) && !shaped(pd)));
  return { f, st, needs, alias: new Map(), size: bytes.length };
}

/** 뿌리 제품들(형상이나 아래 부품이 있거나 다른 파일을 가리키는 것) */
const hasContent = (x: Loaded, pd: number): boolean => x.st.children.has(pd) || x.needs.has(pd) || x.st.repsOfPd(pd).some((r) => drawable(x.f, r));
const rootsOf = (x: Loaded): number[] => definitions(x.f).filter((pd) => !x.st.isChild.has(pd) && hasContent(x, pd));

/** 제품 없이 적힌 표현들(사상의 원천으로만 쓰이는 것은 빼고) */
function looseReps(f: StepFile): number[] {
  const mapped = new Set(f.idsOfType('REPRESENTATION_MAP').map((id) => refId(f.get(id)?.args[1])));
  const out: number[] = [];
  for (const id of f.allIds()) {
    const t = f.typeOf(id);
    if ((t !== 'COMPLEX' && !t.endsWith('REPRESENTATION')) || /^(DRAUGHTING_MODEL|DEFINITIONAL_REPRESENTATION|MECHANICAL_DESIGN_GEOMETRIC_PRESENTATION_REPRESENTATION)$/.test(t)) continue;
    if (!mapped.has(id) && drawable(f, id)) out.push(id);
  }
  return out;
}

/**
 * 함께 받은 파일들에서 조립을 찾아 잇는다(조립이 없으면 null — 부르는 쪽은 전처럼 하나만 연다). 모든 파일을 한 번 훑는다: 조립은 대개 작은 파일이라 작은 것부터,
 * 훑은 글은 가장 큰 파일 하나만큼까지만 쥐고 나머지는 이을 때 다시 읽는다(무관한 파일 묶음을 여는 데 전보다 메모리를 많이 쓰지 않게)
 * own(556차 부품 파일 더하기): 앞의 own개는 이미 연 문서의 파일 — 여는 조립은 그 가운데서만 고르고(더한 파일이 더 큰 조립이어도 바꿔 열지 않는다), 더한 파일을 하나도 잇지 못하면 null
 */
export async function joinStep(sources: readonly StepSource[], onProgress: (fraction: number) => void = () => {}, own = sources.length): Promise<Assembly | null> {
  if (sources.length < 2) return null;
  const byKey = new Map<string, number[]>();
  sources.forEach((s, k) => {
    const key = keyOf(s.name);
    byKey.set(key, [...(byKey.get(key) ?? []), k]);
  });
  const paths = sources.map((s) => steps(s.name));
  /** 가리킨 파일 → 받은 파일(이름, 그다음 위치의 끝 이름). 같은 이름이 여럿이면 적힌 경로, 가리킨 파일과 같은 폴더, 똑같은 이름 차례로 가장 맞는 것 */
  const find = (x: ExternalFile, from: number, added = false): number => {
    const at = x.at ? decoded(x.at.replace(/[?#].*$/s, '')) : '';
    for (const n of [x.name, x.at ?? '', at]) {
      // 확장자 없이 적힌 이름(형식을 따로 적는 꼴)은 STEP 파일의 몸통 이름으로
      const list = n ? (byKey.get(keyOf(n)) ?? (/\.[a-z0-9]{1,7}$/i.test(base(n).trim()) ? undefined : byKey.get(`${keyOf(n)}.stp`))) : undefined;
      // 557차: 연 조립의 파일이 가리키면 그 조립에 든 것부터(더한 파일이 성한 파일을 바꾸지 않게) — added면 더한 파일 가운데서만
      const all = list?.filter((k) => k !== from && (!added || (k >= own && !failed.has(k) && !empty.has(k))));
      const mine = from < own ? all?.filter((k) => k < own) : all;
      const others = mine?.length ? mine : all;
      if (!others?.length) continue;
      if (others.length === 1) return others[0]!;
      const want = steps(at || n);
      const score = (k: number): number => {
        const p = paths[k]!;
        let tail = 0;
        while (tail < want.length && tail < p.length && want[want.length - 1 - tail] === p[p.length - 1 - tail]) tail++;
        const near = p.slice(0, -1).join('/') === paths[from]!.slice(0, -1).join('/');
        return tail * 4 + +near * 2 + +(p[p.length - 1] === base(plain(n)));
      };
      return others.reduce((a, b) => (score(b) > score(a) ? b : a));
    }
    return -1;
  };

  // ── 훑기: 다른 파일을 부품으로 놓은 파일들 ──
  const files = new Map<number, Loaded>();
  const kept = new Map<number, Uint8Array>();
  const failed = new Set<number>();
  /** 형상도 구조도 얻지 못한 파일 */
  const empty = new Set<number>();
  const links = new Map<number, Set<number>>();
  const order = sources.map((_, k) => k).sort((a, b) => sources[a]!.size - sources[b]!.size || a - b);
  const total = sources.reduce((n, s) => n + s.size, 0) || 1;
  let room = Math.max(...sources.map((s) => s.size));
  let done = 0;
  for (const k of order) {
    try {
      const bytes = await sources[k]!.read();
      const x = mentions(bytes) ? load(bytes) : null;
      const to = new Set<number>();
      for (const [, l] of x?.needs ?? []) for (const file of l) to.add(find(file, k));
      for (const uri of x?.f.references.values() ?? []) {
        const file = uriFile(uri);
        if (file) to.add(find(file, k));
      }
      to.delete(-1);
      if (to.size) {
        files.set(k, x!);
        links.set(k, to);
      } else if ((room -= bytes.length) >= 0) kept.set(k, bytes);
    } catch (e) {
      // 메모리가 모자란 것은 그대로 알린다(파일 탓으로 돌리지 않는다)
      if (e instanceof RangeError) throw e;
      failed.add(k);
    }
    onProgress(((done += sources[k]!.size) / total) * 0.8);
  }
  if (!links.size) return null;
  // 여는 조립: 다른 조립의 부품이 아닌 것 가운데 닿는 파일이 가장 많은 것(같으면 큰 것)
  const reach = (k: number, end = sources.length): number => {
    const seen = new Set([k]);
    for (const q of seen) for (const m of links.get(q) ?? []) if (m < end) seen.add(m);
    return seen.size;
  };
  const mine = [...links.keys()].filter((k) => k < own);
  const inner = new Set(mine.flatMap((k) => [...links.get(k)!]));
  const tops = mine.filter((k) => !inner.has(k));
  const main = (tops.length ? tops : mine).sort((a, b) => reach(b, own) - reach(a, own) || reach(b) - reach(a) || sources[b]!.size - sources[a]!.size || a - b)[0];
  if (main === undefined) return null;

  // ── 잇기 ──
  const used: number[] = [];
  /** 더한 파일이 대신한, 연 조립의 읽지 못한 파일 */
  const replaced = new Set<number>();
  /** 가리킨 파일을 찾아 읽는다(test: 쓸 것). 연 조립에 든 것이 읽지 못했거나 빈 파일이면 이름이 같은 더한 파일로(557차 — 전에는 깨진 것만 보고 더한 파일을 쓰지 않았다) */
  const seek = async <T>(file: ExternalFile, from: number, test: (y: Loaded) => T | null): Promise<[number, Loaded, T] | null> => {
    const bad: number[] = [];
    for (let m = find(file, from); m >= 0; m = find(file, from, true)) {
      const y = await use(m);
      const t = y && test(y);
      if (t) {
        for (const k of bad) if (k < own) replaced.add(k);
        return [m, y, t];
      }
      if (y) empty.add(m);
      bad.push(m);
    }
    return null;
  };
  /** 파일 하나를 읽어 쓴다(처음이면 셋째 판의 바깥 개체도 푼다). 읽지 못하면 null */
  const use = async (k: number): Promise<Loaded | null> => {
    if (used.includes(k)) return files.get(k)!;
    if (failed.has(k)) return null;
    let x = files.get(k);
    if (!x) {
      try {
        x = load(kept.get(k) ?? (await sources[k]!.read()));
      } catch (e) {
        if (e instanceof RangeError) throw e;
        failed.add(k);
        return null;
      }
      files.set(k, x);
      kept.delete(k);
    }
    used.push(k);
    for (const [n, uri] of x.f.references) {
      const file = uriFile(uri);
      const [m, y] = file ? ((await seek(file, k, () => true)) ?? [-1, null]) : [k, x];
      const name = /#(.*)$/s.exec(uri)?.[1] ?? '';
      const id = y?.f.anchors.get(name) ?? y?.f.anchors.get(decoded(name));
      if (id !== undefined && y!.f.has(id)) x.alias.set(n, [m, id]);
    }
    return x;
  };
  /** 부품 파일에서 그 부품을 대신할 것: 뿌리 제품 하나, 여럿이면 제품 번호 · 이름이 같은 것, 못 가리면 모두. 제품이 없으면 표현들 */
  const target = (y: Loaded, x: Loaded, pd: number): { pd?: number; under?: number[]; reps?: number[] } | null => {
    const roots = rootsOf(y);
    if (roots.length === 1) return { pd: roots[0]! };
    if (!roots.length) {
      const reps = looseReps(y.f);
      return reps.length ? { reps } : null;
    }
    const want = product(x.f, pd);
    const all = definitions(y.f).filter((p) => hasContent(y, p));
    for (const i of [0, 1] as const)
      for (const list of [roots, all]) {
        const hit = want[i] && list.find((p) => same(product(y.f, p)[i], want[i]));
        if (hit) return { pd: hit };
      }
    return { under: roots };
  };
  const stands: [k: number, pd: number, m: number, t: NonNullable<ReturnType<typeof target>>][] = [];
  const loops: string[] = [];
  const path = new Set<string>();
  const seen = new Set<string>();
  const visit = async (k: number, pd: number): Promise<void> => {
    const x = files.get(k)!;
    const there = x.f.has(pd) ? undefined : x.alias.get(pd);
    if (there) return path.has(there.join(':')) ? undefined : visit(...there);
    const key = `${k}:${pd}`;
    if (seen.has(key)) return;
    seen.add(key);
    path.add(key);
    let joined = false;
    for (const file of x.needs.get(pd) ?? []) {
      const got = await seek(file, k, (y) => target(y, x, pd));
      if (!got) continue;
      const [m, , t] = got;
      const below = t.pd ? [t.pd] : (t.under ?? []);
      if (below.some((b) => path.has(`${m}:${b}`))) {
        loops.push(`${isolated(base(sources[k]!.name))} → ${isolated(base(sources[m]!.name))}`);
        continue;
      }
      for (const b of below) await visit(m, b);
      stands.push([k, pd, m, t]);
      joined = true;
      break;
    }
    // 부품 파일이 하위 조립째 대신하면 이 파일에 적힌 (형상 없는) 아래 구조는 쓰지 않는다
    if (!joined) for (const u of x.st.children.get(pd) ?? []) if (!path.has(`${k}:${u.child}`)) await visit(k, u.child);
    path.delete(key);
  };
  const top = (await use(main))!;
  for (const pd of rootsOf(top)) await visit(main, pd);
  onProgress(1);
  // 형상도 구조도 얻지 못한 파일은 이은 것이 아니다
  const parts = used.filter((k) => !empty.has(k));
  if (parts.length < 2 || (own < sources.length && !parts.some((k) => k >= own))) return null;

  // ── 번호 옮기기 ──
  const starts = new Map<number, number>();
  const joined: Joined = { files: [], stands: new Map(), strays: [] };
  let next = 0;
  for (const k of parts) {
    const { f } = files.get(k)!;
    let max = 0;
    for (const id of f.allIds()) if (id > max) max = id;
    for (const id of f.references.keys()) if (id > max) max = id;
    // 번호가 이 앱의 한도를 넘게 되면(아주 큰 번호를 쓰는 파일 여럿) 빈 번호 없이 촘촘히
    const ids = next + max > ID_LIMIT ? Uint32Array.from([...f.allIds(), ...f.references.keys()]) : undefined;
    starts.set(k, next);
    joined.files.push({ name: base(sources[k]!.name), base: next, ...(ids ? { ids } : {}) });
    next += ids ? ids.length : max + 1;
  }
  // 부품 파일에 함께 든, 이 조립이 쓰지 않은 뿌리 제품(번호를 옮기기 전에 센다)
  const extras = parts.slice(1).flatMap((k) => rootsOf(files.get(k)!).filter((pd) => !seen.has(`${k}:${pd}`)).map((pd) => ({ k, pd, name: product(files.get(k)!.f, pd).reverse().find((s) => s) ?? `#${pd}` })));
  const local = new Map<number, (id: number) => number>();
  parts.forEach((k, i) => {
    const { f } = files.get(k)!;
    const { base: b, ids } = joined.files[i]!;
    const extra = ids && new Map([...f.references.keys()].map((id, q) => [id, f.count + q]));
    const last = (joined.files[i + 1]?.base ?? next) - b;
    // 이 파일에 없는 번호(깨진 참조)는 다른 파일의 개체로 이어지지 않게 0(없음)으로
    local.set(k, ids ? (id) => {
      const q = f.indexOf(id);
      return q >= 0 ? b + q : extra!.has(id) ? b + extra!.get(id)! : 0;
    } : (id) => (id < last ? b + id : 0));
  });
  const to = (k: number, id: number): number => local.get(k)!(id);
  const list = parts.map((k, i) => {
    const x = files.get(k)!;
    const own = local.get(k)!;
    const alias = new Map([...x.alias].filter(([, [m]]) => local.has(m)).map(([n, [m, id]]) => [n, to(m, id)]));
    x.f.renumber = alias.size ? (id) => alias.get(id) ?? own(id) : own;
    x.f.clearCache();
    return { f: x.f, own, base: joined.files[i]!.base, ids: joined.files[i]!.ids, open: [...x.f.references].filter(([n]) => !alias.has(n)) };
  });
  for (const [k, pd, m, t] of stands)
    joined.stands.set(to(k, pd), { ...(t.pd ? { pd: to(m, t.pd) } : {}), ...(t.under ? { under: t.under.map((b) => to(m, b)) } : {}), ...(t.reps ? { reps: t.reps.map((r) => to(m, r)) } : {}) });
  joined.strays = extras.map((x) => to(x.k, x.pd));

  const file = new JoinedFile(list, joined);
  const left = sources.map((_, k) => k).filter((k) => !parts.includes(k) && !failed.has(k) && !empty.has(k));
  const cut = parts.filter((k) => files.get(k)!.f.truncated);
  const bad = [...failed, ...empty].filter((k) => !replaced.has(k));
  const label = (l: readonly number[]): string => names(l.map((k) => sources[k]!.name));
  const missing: string[] = [];
  if (left.length) missing.push(`${UNUSED}${left.length}개: ${label(left)}`);
  if (bad.length) missing.push(`${UNREAD}${bad.length}개: ${label(bad)}`);
  const notes = [...missing];
  if (loops.length) notes.push(`파일들이 서로를 부품으로 가리켜 한쪽만 이었습니다: ${[...new Set(loops)].join(', ')}`);
  if (extras.length) notes.push(`부품 파일에 함께 들었지만 이 조립이 쓰지 않은 제품 ${extras.length}개: ${names(extras.map((x) => x.name))}`);
  if (cut.length) notes.push(`중간에 끊긴 파일 ${cut.length}개: ${label(cut)}`);
  return { file, used: parts, missing, size: parts.reduce((n, k) => n + files.get(k)!.size, 0), notes };
}

interface Part {
  f: StepFile;
  /** 이 파일의 번호 → 이은 번호 */
  own: (id: number) => number;
  base: number;
  ids?: Uint32Array;
  /** 풀지 못한 바깥 개체(셋째 판) */
  open: [number, string][];
}

/** 색인된 파일 여럿을 하나처럼 보이는 문서(번호는 파일마다 base만큼 옮긴 것) */
class JoinedFile extends StepFile {
  private lists = new Map<string, number[]>();
  private all: Uint32Array | null = null;
  /** 바로 앞에 본 파일 */
  private at = 0;

  constructor(
    private readonly list: readonly Part[],
    joined: Joined,
  ) {
    super(new Uint8Array(0));
    const sum = (key: 'count' | 'skipped' | 'overLimit'): number => list.reduce((n, p) => n + p.f[key], 0);
    Object.assign(this, {
      header: list[0]!.f.header,
      count: sum('count'),
      skipped: sum('skipped'),
      overLimit: sum('overLimit'),
      truncated: list.some((p) => p.f.truncated),
      references: new Map(list.flatMap((p) => p.open.map(([n, uri]) => [p.own(n), uri] as const))),
      joined,
    });
  }

  /** 번호가 든 파일(대개 바로 앞에 본 파일) */
  private part(id: number): Part {
    const l = this.list;
    const q = this.at;
    if (id >= l[q]!.base && (q + 1 >= l.length || id < l[q + 1]!.base)) return l[q]!;
    let lo = 0;
    let hi = l.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (l[mid]!.base <= id) lo = mid;
      else hi = mid - 1;
    }
    return l[(this.at = lo)]!;
  }
  private inside(p: Part, id: number): number {
    return p.ids ? (p.ids[id - p.base] ?? -1) : id - p.base;
  }

  override indexOf(id: number): number {
    const p = this.part(id);
    return p.f.indexOf(this.inside(p, id));
  }
  override typeOf(id: number): string {
    const p = this.part(id);
    return p.f.typeOf(this.inside(p, id));
  }
  override partNames(id: number): string[] | undefined {
    const p = this.part(id);
    return p.f.partNames(this.inside(p, id));
  }
  override get(id: number): StepEntity | undefined {
    const p = this.part(id);
    return p.f.get(this.inside(p, id));
  }
  override idsOfType(name: string): number[] {
    let l = this.lists.get(name);
    if (!l) this.lists.set(name, (l = this.list.flatMap((p) => p.f.idsOfType(name).map(p.own))));
    return l;
  }
  override typeCounts(): Map<string, number> {
    const m = new Map<string, number>();
    for (const p of this.list) for (const [t, n] of p.f.typeCounts()) m.set(t, (m.get(t) ?? 0) + n);
    return m;
  }
  override allIds(): Uint32Array {
    if (!this.all) {
      const out = (this.all = new Uint32Array(this.count));
      let q = 0;
      for (const p of this.list) for (const id of p.f.allIds()) out[q++] = p.own(id);
    }
    return this.all;
  }
  override clearCache(): void {
    for (const p of this.list ?? []) p.f.clearCache();
  }
}
