/**
 * 고른 부품만 담은 STEP(589차 — 순수, DOM 없음. 견주기 워커): 형상을 다시 만들지 않고 원본의 개체를 글자 그대로 골라 적는다. 번호 · 수의 자릿수 · 글의 부호화가 원본과 같다.
 *
 * 무엇을 담는지:
 * - 고른 제품 정의와 그 아래 제품들, 그 표현에서 앞으로 닿는 것 모두(형상 · 문맥 · 단위 · 조립 구조)
 * - 담은 것을 가리키는 것(양식 · 속성 · 의미 PMI · 결재 …): 그것이 가리키는 다른 것까지 모두 담을 수 있을 때만. 뺀 제품이나 그 형상에 닿으면 담지 않는다.
 *   여러 부품이 함께 쓰는 것(점 · 방향 · 색 · 단위 · 사람 …)에서는 거꾸로 따라가지 않는다 — 다른 부품의 것이 딸려 온다
 * - 묶음(레이어 · 양식 표현 · 범주 · 결재의 대상 목록 …)은 담은 것이 하나라도 든 것만, 남은 것만 가리키게 고쳐 적는다. 고쳐 적는 글은 이것뿐이다
 * 조립에서의 자리에 둘 때는 새 뿌리 제품 하나를 더해 그 아래에 놓는다. 원본의 윗조립은 담지 않는다(보내는 부품에 다른 부품과 조립의 이름이 딸려 가지 않게).
 */
import { Geometry } from '../geometry';
import { frameMatrix, identity, type M4, mul } from '../math';
import { ID_LIMIT, latin1, partOf, refId, refList, type StepFile } from '../part21';
import { repItems, type Structure } from '../structure';
import { contextUnits } from '../units';
import { r as real, stepString } from './stepText';

/** 여러 부품이 함께 쓰는 것: 여기서 거꾸로 따라가지 않는다 */
const SHARED =
  /(^|_)STYLES?(_|$)|COLOUR|FONT|CONTEXT$|_UNIT$|MEASURE_WITH_UNIT$|_ROLE$|_TYPE$|^(DIMENSIONAL_EXPONENTS|PERSON|ORGANIZATION|PERSON_AND_ORGANIZATION|DATE|CALENDAR_DATE|LOCAL_TIME|DATE_AND_TIME|COORDINATED_UNIVERSAL_TIME_OFFSET|APPROVAL_STATUS|SECURITY_CLASSIFICATION_LEVEL|PRODUCT_CATEGORY|EXTERNAL_SOURCE|GROUP)$/;
/** 함께 쓰기도 하는 점 · 방향 · 배치: 거기에 바로 입힌 양식만 따라간다 */
const POINT = /^(CARTESIAN_POINT|DIRECTION|VECTOR|AXIS1_PLACEMENT|AXIS2_PLACEMENT_[23]D|PLANAR_EXTENT)$/;
const ON_POINT = /STYLED_ITEM$|USAGE$/;
/** 묶음: 안쪽 목록에 든 것은 묶음이 끌어오지 않는다 */
const BUNDLE = /^(APPLIED|CC_DESIGN)_|^MECHANICAL_DESIGN_.*PRESENTATION_REPRESENTATION$|^(PRESENTATION_LAYER_ASSIGNMENT|(CONTEXT_DEPENDENT_)?INVISIBILITY|PRODUCT_RELATED_PRODUCT_CATEGORY|MATERIAL_DESIGNATION|DRAUGHTING_MODEL|PRESENTATION_(AREA|VIEW|REPRESENTATION))$/;
const PRODUCT = /^(PRODUCT_DEFINITION(_WITH_ASSOCIATED_DOCUMENTS)?|COMPOSITE_ASSEMBLY(_SEQUENCE)?_DEFINITION)$/;

const quoted = (s: string): string => `'${stepString(s)}'`;

/** 갈래의 비트 */
const SHARES = 1;
const POINTS = 2;
const BUNDLES = 4;
const MODEL = 8;
const DEFINES = 16;
const PROTOCOL = 32;
const APPLICATION = 64;
const TELLS = 128;

/** 목록 안쪽의 참조(묶음이 끌어오지 않는 것) */
const LOOSE = 0x80000000;
const NONE = 0x7fffffff;

function kindOf(names: readonly string[]): number {
  const any = (r: RegExp): boolean => names.some((n) => r.test(n));
  return (
    (any(SHARED) ? SHARES : 0) | (any(POINT) ? POINTS : 0) | (any(BUNDLE) ? BUNDLES : 0) | (any(PRODUCT) ? DEFINES : 0) | (any(ON_POINT) ? TELLS : 0) |
    (names.includes('DRAUGHTING_MODEL') ? MODEL : 0) | (names.includes('APPLICATION_PROTOCOL_DEFINITION') ? PROTOCOL : 0) | (names.includes('APPLICATION_CONTEXT') ? APPLICATION : 0)
  );
}

/** 머리에 적을 것: 새 파일 이름, 원본의 이름, 만든 때(ISO 8601) */
export interface Head {
  name: string;
  source: string;
  stamp: string;
}
/** 조립에서의 자리: 제품 정의마다 놓인 자리들(장면 단위의 4×4, 열 우선)과 그 이름 */
export interface Seats {
  title: string;
  /** 장면 단위 1 = 몇 mm */
  mm: number;
  list: { pd: number; name: string; at: readonly (readonly number[] | undefined)[] }[];
}
export interface Extracted {
  bytes: Uint8Array;
  /** 담은 개체 수 */
  count: number;
  /** 뺀 윗조립이 그 자리에만 덧입힌 색(담지 못한 것) */
  repainted: number;
}

/** 파일 하나의 참조 그림. 한 번 지어 두고 부품마다 고른다. 일의 양은 짓는 데 글의 길이, 고르는 데 담는 개체와 그것을 가리키는 것의 수 */
export class StepPicker {
  private readonly n: number;
  private readonly refs: Uint32Array;
  private readonly from: Uint32Array;
  private readonly back: Uint32Array;
  private readonly backFrom: Uint32Array;
  private readonly kind: Uint8Array;
  /** 어느 제품의 것인지(제품 정의의 차례 + 1). 여러 제품이 함께 쓰면 −1, 제품에서 닿지 않으면 0 */
  private readonly owner: Int32Array;
  /** 셋째 판의 바깥 개체를 가리키는 것 → 그 번호들 */
  private readonly outer = new Map<number, number[]>();
  /** 고르기마다의 표시: 담음(1) · 담지 못함(2) */
  private readonly mark: Uint8Array;
  private readonly seen: Uint32Array;
  private turn = 0;

  constructor(
    readonly f: StepFile,
    readonly st: Structure,
  ) {
    const ids = f.allIds();
    const n = (this.n = ids.length);
    this.kind = new Uint8Array(n);
    this.from = new Uint32Array(n + 1);
    this.mark = new Uint8Array(n);
    this.seen = new Uint32Array(n);
    const kinds = new Map<string, number>();
    for (let q = 0; q < n; q++) {
      const t = f.typeOf(ids[q]!);
      const names = t === 'COMPLEX' ? f.partNames(ids[q]!)! : [t];
      const key = names.join('+');
      let k = kinds.get(key);
      if (k === undefined) kinds.set(key, (k = kindOf(names)));
      this.kind[q] = k;
    }
    let refs = new Uint32Array(Math.max(1024, n * 4));
    let m = 0;
    for (let q = 0; q < n; q++) {
      this.from[q] = m;
      // 번호를 두 번 쓴 파일이면 읽는 쪽이 보는 것은 뒤의 것
      if (f.indexOf(ids[q]!) !== q) continue;
      this.scan(q, (id, loose) => {
        const x = f.indexOf(id);
        if (x < 0 && f.references.has(id)) this.outer.set(q, [...(this.outer.get(q) ?? []), id]);
        if (m === refs.length) {
          const more = new Uint32Array(m * 2);
          more.set(refs);
          refs = more;
        }
        // 양식 표현에 함께 든 배치는 묶음의 것으로
        refs[m++] = (x < 0 ? NONE : x) | (loose && !(x >= 0 && this.kind[x]! & POINTS) ? LOOSE : 0);
      });
    }
    this.from[n] = m;
    this.refs = refs.subarray(0, m);
    const sums = new Uint32Array(n + 1);
    for (const r of this.refs) if ((r & NONE) !== NONE) sums[(r & NONE) + 1]!++;
    for (let q = 0; q < n; q++) sums[q + 1]! += sums[q]!;
    this.backFrom = sums.slice();
    this.back = new Uint32Array(sums[n]!);
    for (let q = 0; q < n; q++)
      for (let i = this.from[q]!; i < this.from[q + 1]!; i++) {
        const r = this.refs[i]!;
        if ((r & NONE) !== NONE) this.back[sums[r & NONE]!++] = (q | (r & LOOSE)) >>> 0;
      }
    this.owner = this.owners();
  }

  /** 문장 하나의 #번호들(글 · 주석 밖). 묶음이면 안쪽 목록에 들었는지도 */
  private scan(q: number, put: (id: number, loose: boolean) => void): void {
    const b = this.f.bytes;
    const [s, e] = this.f.span(q);
    const bundle = (this.kind[q]! & BUNDLES) !== 0;
    // 복합 꼴은 바깥 괄호가 하나 더 있다
    const base = b[s] === 0x28 ? 2 : 1;
    let depth = 0;
    for (let i = s; i < e; i++) {
      const c = b[i]!;
      if (c === 0x23) {
        let id = 0;
        let j = i + 1;
        for (; j < e && b[j]! >= 0x30 && b[j]! <= 0x39; j++) id = id * 10 + b[j]! - 0x30;
        if (j > i + 1) put(id, bundle && depth > base);
        i = j - 1;
      } else if (c === 0x28) depth++;
      else if (c === 0x29) depth--;
      // 겹친 따옴표('')는 글 둘이 붙은 것으로 읽어도 같다
      else if (c === 0x27 || c === 0x22) for (i++; i < e && b[i] !== c; i++);
      else if (c === 0x2f && b[i + 1] === 0x2a) for (i += 2; i < e && !(b[i] === 0x2f && b[i - 1] === 0x2a); i++);
    }
  }

  /** 제품마다 제 표현에서 닿는 것에 이름표를 단다. 다른 제품의 표현과, 함께 쓰는 것(색 · 단위 · 점 …)에서 멈춘다 — 마침 한 부품만 먼저 쓴 색이 그 부품의 것이 되지 않게 */
  private owners(): Int32Array {
    const { f, st } = this;
    const out = new Int32Array(this.n);
    const repOf = new Map<number, number>();
    for (const [r, pd] of st.repOwner) repOf.set(f.indexOf(r), f.indexOf(pd));
    const own = new Set([...st.pdReps.keys(), ...st.children.keys(), ...st.isChild]);
    for (const t of ['PRODUCT_DEFINITION', 'PRODUCT_DEFINITION_WITH_ASSOCIATED_DOCUMENTS', 'COMPOSITE_ASSEMBLY_DEFINITION', 'COMPOSITE_ASSEMBLY_SEQUENCE_DEFINITION']) for (const id of f.idsOfType(t)) own.add(id);
    for (const id of own) {
      const pd = f.indexOf(id);
      if (pd < 0) continue;
      const stack = [pd, ...st.repsOfPd(id).map((r) => f.indexOf(r))];
      while (stack.length) {
        const x = stack.pop()!;
        if (x < 0 || out[x] === pd + 1 || out[x] === -1 || this.kind[x]! & (SHARES | POINTS)) continue;
        if (x !== pd && ((this.kind[x]! & DEFINES) !== 0 || (repOf.has(x) && repOf.get(x) !== pd))) continue;
        out[x] = out[x] ? -1 : pd + 1;
        for (let i = this.from[x]!; i < this.from[x + 1]!; i++) if ((this.refs[i]! & NONE) !== NONE) stack.push(this.refs[i]! & NONE);
      }
    }
    return out;
  }

  /** 고른 제품 정의들과 그 아래 제품들 */
  under(pds: readonly number[]): Set<number> {
    const out = new Set(pds);
    for (const pd of out) for (const u of this.st.children.get(pd) ?? []) out.add(u.child);
    return out;
  }

  /** 담을 개체들(파일 차례) */
  private choose(pds: readonly number[]): Uint32Array {
    const { f, st, refs, from, back, backFrom, kind, mark, owner } = this;
    mark.fill(0);
    const list: number[] = [];
    const chosen = this.under(pds);
    const mine = new Set([...chosen].map((pd) => f.indexOf(pd) + 1));
    const put = (q: number): void => {
      mark[q] = 1;
      list.push(q);
    };
    /** q에서 앞으로 닿는 것까지 담는다. 뺀 제품이나 그 형상에 닿으면 아무것도 담지 않고 false */
    const take = (q: number, sure = false): boolean => {
      if (mark[q]) return mark[q] === 1;
      const turn = ++this.turn;
      const got = [q];
      this.seen[q] = turn;
      for (let j = 0; j < got.length; j++) {
        const x = got[j]!;
        if (!sure && ((kind[x]! & DEFINES && !mine.has(x + 1)) || (owner[x]! > 0 && !mine.has(owner[x]!)) || mark[x] === 2)) {
          mark[q] = 2;
          return false;
        }
        for (let i = from[x]!; i < from[x + 1]!; i++) {
          const r = refs[i]!;
          if (r >= NONE || mark[r] === 1 || this.seen[r] === turn) continue;
          this.seen[r] = turn;
          got.push(r);
        }
      }
      for (const x of got) if (!mark[x] || mark[x] === 2) put(x);
      return true;
    };
    for (const pd of chosen) for (const id of [pd, ...st.repsOfPd(pd)]) if (f.has(id)) take(f.indexOf(id), true);
    const whole = new Set<number>();
    for (let at = 0; ; ) {
      for (; at < list.length; at++) {
        const t = list[at]!;
        const k = kind[t]!;
        for (let i = backFrom[t]!; i < backFrom[t + 1]!; i++) {
          const loose = back[i]! >= LOOSE;
          const x = back[i]! & NONE;
          if (mark[x]) continue;
          // 묶음은 목록에 든 것으로만 담는다(함께 쓰는 문맥이나 결재로는 아니고)
          if ((kind[x]! & BUNDLES) !== 0 && !loose) continue;
          if (k & SHARES && !(k & APPLICATION && kind[x]! & PROTOCOL)) continue;
          if (k & POINTS && !(kind[x]! & TELLS)) continue;
          take(x);
        }
      }
      // 이 부품만의 제도 모형이면 아무도 부르지 않은 주석과 보기까지 통째로. 다른 부품의 것도 든 모형이면 이 부품의 치수가 부른 것만
      const n = list.length;
      for (let j = 0; j < n; j++) {
        const q = list[j]!;
        if (!(kind[q]! & MODEL) || whole.has(q)) continue;
        const callers = [...back.subarray(backFrom[q], backFrom[q + 1])].filter((x) => x < LOOSE);
        if (!callers.length || !callers.every((x) => take(x))) continue;
        whole.add(q);
        for (let i = from[q]!; i < from[q + 1]!; i++) if (refs[i]! >= LOOSE && (refs[i]! & NONE) !== NONE) take(refs[i]! & NONE);
      }
      if (at === list.length) break;
    }
    return Uint32Array.from(list).sort((a, b) => a - b);
  }

  /** 고른 제품들만 담은 파일. seats가 없으면 부품마다 제 원점이 뿌리다 */
  pick(pds: readonly number[], head: Head, seats?: Seats): Extracted {
    const { f, mark } = this;
    const list = this.choose(pds);
    const ids = f.allIds();
    const out = new Pieces();
    out.text(this.header(head));
    if (f.anchors.size) {
      const own = [...f.anchors].filter(([, id]) => mark[f.indexOf(id)] === 1);
      if (own.length) out.text(`ANCHOR;\n${own.map(([name, id]) => `<${name}>=#${id};\n`).join('')}ENDSEC;\n`, true);
    }
    const far = new Set([...this.outer].flatMap(([q, l]) => (mark[q] === 1 ? l : [])));
    if (far.size) out.text(`REFERENCE;\n${[...far].map((id) => `#${id}=<${f.references.get(id)!}>;\n`).join('')}ENDSEC;\n`, true);
    out.text('DATA;\n');
    for (const q of list) {
      const id = ids[q]!;
      out.text(`#${id}=`);
      const cut = (this.kind[q]! & BUNDLES) !== 0 && this.cut(q);
      if (cut) out.text(cut);
      else {
        const [s, e] = f.span(q);
        out.bytes(f.bytes.subarray(s, e));
      }
      out.text(';\n');
    }
    if (seats) out.text(this.seat(seats));
    out.text('ENDSEC;\nEND-ISO-10303-21;\n');
    let repainted = 0;
    for (const id of f.idsOfType('CONTEXT_DEPENDENT_OVER_RIDING_STYLED_ITEM')) if (mark[f.indexOf(id)] !== 1 && mark[f.indexOf(refId(f.get(id)?.args[2]))] === 1) repainted++;
    return { bytes: out.done(), count: list.length, repainted };
  }

  /** 문장의 글(바이트 하나를 글자 하나로 — 다시 바이트로 적으면 그대로다) */
  private textOf(q: number): string {
    const [s, e] = this.f.span(q);
    return latin1(this.f.bytes, s, e);
  }

  /** 묶음의 글에서 담지 않은 것을 목록에서 뺀다. 뺄 것이 없으면 null */
  private cut(q: number): string | null {
    const { f, from, refs, mark } = this;
    let lost = false;
    for (let i = from[q]!; i < from[q + 1]!; i++) if (refs[i]! >= LOOSE && (refs[i]! & NONE) !== NONE && mark[refs[i]! & NONE] !== 1) lost = true;
    if (!lost) return null;
    const keep = (arg: string): boolean => {
      const m = /^\s*#(\d+)\s*$/.exec(arg.replace(/\/\*[^]*?\*\//g, ''));
      const x = m ? f.indexOf(Number(m[1])) : -1;
      return x < 0 || mark[x] === 1;
    };
    /** 인자마다: 목록이면 남은 것만 */
    const slim = (body: string): string => {
      const { args, open, close } = argsOf(body);
      return open + args.map((a) => (LIST.test(a) ? listOf(a, keep) : a)).join(',') + close;
    };
    const s = this.textOf(q);
    if (!s.startsWith('(')) return slim(s);
    return `(${partsOf(s.slice(1, s.lastIndexOf(')'))).map(slim).join('')})`;
  }

  /** 머리: 파일 이름 · 때 · 만든 프로그램만 새로 적고, 설명에 원본의 이름을 더한다. 스키마와 나머지는 원본의 글자 그대로 */
  private header({ name, source, stamp }: Head): string {
    const { f } = this;
    const b = f.bytes;
    let out = '';
    let inside = false;
    for (let i = 0; i < b.length; ) {
      const e = f.scanToSemicolon(i);
      const s = latin1(b, i, e).replace(/^(\s|\/\*[^]*?\*\/)+/, '');
      i = e + 1;
      if (/^HEADER\s*$/i.test(s)) inside = true;
      else if (/^ENDSEC\s*$/i.test(s) || /^DATA\b/i.test(s)) break;
      else if (inside) {
        const { open, args, close } = argsOf(s);
        if (/^FILE_NAME\b/i.test(s) && args.length === 7) {
          [args[0], args[1], args[4]] = [quoted(name), quoted(stamp), quoted('OpenCAD STEP')];
          out += `${open}${args.join(',')}${close};\n`;
        } else if (/^FILE_DESCRIPTION\b/i.test(s) && args.length === 2) {
          const l = argsOf(args[0]!);
          // 글 하나는 256자까지(ISO 10303-21 FILE_DESCRIPTION)
          const said = quoted([...`OpenCAD STEP: selected parts of ${source}`].slice(0, 256).join(''));
          out += `${open}${l.open}${[...l.args.filter((a) => !/^\s*(''\s*)?$/.test(a)), said].join(',')}${l.close},${args[1]}${close};\n`;
        } else out += `${s};\n`;
      }
    }
    return `ISO-10303-21;\nHEADER;\n${out}ENDSEC;\n`;
  }

  /** 새 뿌리 제품과, 그 아래에 원본의 부품들을 조립에서의 자리로 놓는 개체들. 표현이 없는 부품은 자리 없이 놓인다 */
  private seat({ title, mm, list }: Seats): string {
    const { f, st } = this;
    const geom = new Geometry(f);
    // 새 번호는 원본의 마지막 번호 뒤로(뺀 개체의 번호와도 겹치지 않는다). 한도에 닿는 번호를 쓰는 파일이면 빈 번호를 찾아 앞에서부터
    let last = 0;
    for (const id of f.allIds()) if (id > last) last = id;
    if (last > ID_LIMIT - 1e6) last = 0;
    const next = (): string => {
      while (f.has(++last));
      return `#${last}`;
    };
    const out: string[] = [];
    const add = (s: string): string => {
      const id = next();
      out.push(`${id}=${s};\n`);
      return id;
    };
    const ref = (x: number): string => (x ? `#${x}` : '$');
    const def = f.get(list[0]!.pd);
    const product = f.get(refId(f.get(refId(def?.args[2]))?.args[2]));
    /** 표현의 문맥 */
    const contextOf = (rep: number): number => {
      const e = f.get(rep);
      return refId((e?.parts ? partOf(e, 'REPRESENTATION') : e)?.args[2]);
    };
    const own = list.map(({ pd }) => {
      const reps = st.pdReps.get(pd) ?? [];
      // 배치가 든 표현을 먼저: 그 배치끼리 맞추는 꼴이 어느 CAD에서나 읽힌다
      const axis = (r: number): number => repItems(f, r).find((x) => f.typeOf(x) === 'AXIS2_PLACEMENT_3D' && geom.frame(x)) ?? 0;
      const rep = reps.find(axis) ?? reps[0] ?? 0;
      return { rep, axis: rep ? axis(rep) : 0, context: rep ? contextOf(rep) : 0 };
    });
    const context = own.find((x) => x.context)?.context ?? 0;
    const p = add(`PRODUCT(${quoted(title)},${quoted(title)},'',(${refList(product?.args[3]).map(ref).join(',')}))`);
    add(`PRODUCT_RELATED_PRODUCT_CATEGORY('part',$,(${p}))`);
    const root = add(`PRODUCT_DEFINITION('design','',${add(`PRODUCT_DEFINITION_FORMATION('','',${p})`)},${ref(refId(def?.args[3]))})`);
    const point = (v: readonly number[]): string => `(${v.map(real).join(',')})`;
    const axisAt = (m: M4, k: number): string =>
      add(`AXIS2_PLACEMENT_3D('',${add(`CARTESIAN_POINT('',${point([m[12]! / k, m[13]! / k, m[14]! / k])})`)},${add(`DIRECTION('',${point([m[8]!, m[9]!, m[10]!])})`)},${add(`DIRECTION('',${point([m[0]!, m[1]!, m[2]!])})`)})`);
    const scaleOf = (ctx: number): number => contextUnits(f, ctx).lengthMm / mm;
    const k = context ? scaleOf(context) : 1;
    const axes = [axisAt(identity(), k)];
    // 뿌리의 표현은 놓을 자리를 모두 정한 뒤에 적으므로 번호를 먼저 잡는다
    const body = context ? next() : '';
    list.forEach(({ pd, name, at }, i) => {
      const { rep, axis } = own[i]!;
      at.forEach((m0, j) => {
        const m = m0 ? Float64Array.from(m0) : identity();
        const use = add(`NEXT_ASSEMBLY_USAGE_OCCURRENCE('${i + 1}.${j + 1}',${quoted(name)},'',${root},#${pd},$)`);
        if (!rep || !body) return;
        const size = Math.hypot(m[0]!, m[1]!, m[2]!);
        const turn = m[0]! * (m[5]! * m[10]! - m[9]! * m[6]!) - m[4]! * (m[1]! * m[10]! - m[9]! * m[2]!) + m[8]! * (m[1]! * m[6]! - m[5]! * m[2]!);
        let way: string;
        if (axis && turn > 0 && Math.abs(size - 1) < 1e-9) {
          const g = geom.frame(axis)!;
          const c = scaleOf(own[i]!.context);
          const to = axisAt(mul(m, frameMatrix({ ...g, o: [g.o[0] * c, g.o[1] * c, g.o[2] * c] })), k);
          axes.push(to);
          way = add(`ITEM_DEFINED_TRANSFORMATION('','',#${axis},${to})`);
        } else {
          // 거울에 비치거나 배율이 든 자리는 배치로 적을 수 없다
          const dir = (a: number): string => add(`DIRECTION('',${point([m[a]! / size, m[a + 1]! / size, m[a + 2]! / size])})`);
          way = add(`CARTESIAN_TRANSFORMATION_OPERATOR_3D('','',$,${dir(0)},${dir(4)},${add(`CARTESIAN_POINT('',${point([m[12]! / k, m[13]! / k, m[14]! / k])})`)},${real(size)},${dir(8)})`);
        }
        const rel = add(`(REPRESENTATION_RELATIONSHIP('','',#${rep},${body})REPRESENTATION_RELATIONSHIP_WITH_TRANSFORMATION(${way})SHAPE_REPRESENTATION_RELATIONSHIP())`);
        add(`CONTEXT_DEPENDENT_SHAPE_REPRESENTATION(${rel},${add(`PRODUCT_DEFINITION_SHAPE('','',${use})`)})`);
      });
    });
    if (body) {
      out.push(`${body}=SHAPE_REPRESENTATION(${quoted(title)},(${axes.join(',')}),#${context});\n`);
      add(`SHAPE_DEFINITION_REPRESENTATION(${add(`PRODUCT_DEFINITION_SHAPE('','',${root})`)},${body})`);
    }
    return out.join('');
  }
}

/** 바이트를 모아 한 덩이로 */
class Pieces {
  private readonly parts: Uint8Array[] = [];
  private size = 0;
  private held = '';
  /** 아스키(원본에서 옮긴 머리는 Latin-1로 읽은 글자 그대로). wide면 UTF-8로 */
  text(s: string, wide = false): void {
    if (wide) this.bytes(new TextEncoder().encode(s));
    else this.held += s;
  }
  bytes(b: Uint8Array): void {
    this.flush();
    this.parts.push(b);
    this.size += b.length;
  }
  private flush(): void {
    if (!this.held) return;
    const b = new Uint8Array(this.held.length);
    for (let i = 0; i < b.length; i++) b[i] = this.held.charCodeAt(i);
    this.held = '';
    this.parts.push(b);
    this.size += b.length;
  }
  done(): Uint8Array {
    this.flush();
    const out = new Uint8Array(this.size);
    let at = 0;
    for (const p of this.parts) {
      out.set(p, at);
      at += p.length;
    }
    return out;
  }
}

/** 글자 번호: ( ) , ' " / * */
const [OPEN, CLOSE, COMMA, QUOTE, DOUBLE, SLASH, STAR] = [0x28, 0x29, 0x2c, 0x27, 0x22, 0x2f, 0x2a] as const;
/** 글 · 주석이 시작하는 자리면 그 끝 글자의 자리, 아니면 그대로 */
function skim(s: string, i: number): number {
  const c = s.charCodeAt(i);
  const word = c === QUOTE || c === DOUBLE;
  if (!word && !(c === SLASH && s.charCodeAt(i + 1) === STAR)) return i;
  const e = word ? s.indexOf(s[i]!, i + 1) : s.indexOf('*/', i + 2) + 1;
  return e > i ? e : s.length;
}
/** `이름(가,나,(다,라))` → 여는 데까지 · 맨 바깥 인자들 · 닫는 데부터 */
function argsOf(s: string): { open: string; args: string[]; close: string } {
  let depth = 0;
  let at = 0;
  let open = s;
  const args: string[] = [];
  for (let i = 0; i < s.length; i++) {
    i = skim(s, i);
    const c = s.charCodeAt(i);
    if (c === OPEN && !depth++) {
      open = s.slice(0, i + 1);
      at = i + 1;
    } else if (c === COMMA && depth === 1) {
      args.push(s.slice(at, i));
      at = i + 1;
    } else if (c === CLOSE && !--depth) {
      args.push(s.slice(at, i));
      return { open, args, close: s.slice(i) };
    }
  }
  return { open, args, close: '' };
}
/** 목록인 인자(앞에 주석이 낄 수 있다) */
const LIST = /^(\s|\/\*[^]*?\*\/)*\(/;
/** 목록에서 남길 것만. 안쪽 목록도 */
function listOf(s: string, keep: (arg: string) => boolean): string {
  const { open, args, close } = argsOf(s);
  return open + args.filter(keep).map((a) => (LIST.test(a) ? listOf(a, keep) : a)).join(',') + close;
}
/** 복합 꼴의 부분들: `가(…)나(…)` → [가(…), 나(…)] */
function partsOf(s: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let at = 0;
  for (let i = 0; i < s.length; i++) {
    i = skim(s, i);
    const c = s.charCodeAt(i);
    if (c === OPEN) depth++;
    else if (c === CLOSE && !--depth) {
      out.push(s.slice(at, i + 1));
      at = i + 1;
    }
  }
  return out;
}
