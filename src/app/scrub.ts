/**
 * 정보를 지운 STEP(625차 — 순수, DOM 없음. 견주기 워커): 담을 부품의 형상만 원본에서 옮기고, 나머지는 새로 적는다.
 *
 * 지울 것을 골라 지우지 않는다. 옮길 것만 옮긴다:
 * - 부품의 표현에 든 입체 · 면 · 사상 항목에서 앞으로 닿는 형상과 그 문맥(단위), 켰으면 거기 입힌 색. 숨긴 형상(INVISIBILITY)과 선 형상, 다른 제품의 표현을 비춘 사상은 옮기지 않는다
 * - 옮긴 문장의 글은 규격이 정한 낱말(단위 · 미리 정한 색 · 불확실도의 이름)만 두고 모두 비운다. 주석은 버리고 번호는 1부터 새로 매긴다: 빠진 번호가 무엇이 얼마나 빠졌는지를 말하지 않게
 * - 제품 · 조립 · 파일의 머리는 새로 적는다. 부품은 놓인 자리 그대로 새 조립 하나의 아래에 한 층으로 놓인다(윗조립의 이름과 짜임새도 정보다)
 * - 형상이 제품이나 사람 · 결재 같은 것을 가리키거나 이진 글 · 사용자 개체가 들었으면 그 파일은 만들지 않는다
 * 다 적은 뒤에는 textsOf로 글을 처음부터 다시 읽어 남은 글자를 모두 센다(scrubjob.ts). 적는 쪽의 표를 쓰지 않는다.
 *
 * 일의 양: 옮기는 개체와 그 글의 길이에 비례
 */
import { boundedSurfaces, isMeshableType, isTessellatedType } from '../brep';
import { identity, type M4 } from '../math';
import { decodeStepString, latin1, partOf, refId, type StepFile } from '../part21';
import { hasGeometricLink } from '../scene';
import { repItems, type Structure } from '../structure';
import { readStyles } from '../styles';
import { contextUnits } from '../units';
import { r as real, stepString } from './stepText';

/** 담을 부품 하나: 표현이 든 파일과 번호, 새로 적을 번호와 이름, 놓인 자리들(장면 단위의 4×4, 열 우선) */
export interface ScrubPart {
  reps: readonly { file: number; rep: number }[];
  id: string;
  name: string;
  at: readonly (readonly number[] | undefined)[];
  /** 바디 일부만 담을 때(627차): 담을 바디의 면 하나와, 그 면을 가진 바디 가운데 몇째인지 */
  keep?: readonly { file: number; id: number; nth: number }[];
}
export interface ScrubSheet {
  f: StepFile;
  st: Structure;
}
export interface ScrubPlan {
  parts: readonly ScrubPart[];
  /** 새 조립의 이름과 파일 이름, 만든 때(ISO 8601) */
  title: string;
  name: string;
  stamp: string;
  /** 장면 단위 1 = 몇 mm */
  mm: number;
  colors: boolean;
}
export interface Scrubbed {
  bytes: Uint8Array;
  /** 옮기지 않은 것: 파일이 숨긴 형상 · 선 형상과 글 · 다른 제품을 비춘 사상 · 담지 못한 색 · 바디 일부만 담은 부품에서 화면에 그리지 않은 형상 */
  hidden: number;
  wires: number;
  foreign: number;
  styles: number;
  unread: number;
}

// ───────────────────────── 남겨도 되는 글 ─────────────────────────

const UNITS = /^(inch|inches|foot|feet|yard|mile|mil|thou|microinch|millimetre|millimeter|centimetre|centimeter|metre|meter|micrometre|micrometer|degree|degrees|deg|radian|grad|gon|steradian)$/i;
const COLOURS = /^(red|green|blue|yellow|magenta|cyan|black|white)$/i;
const FONTS = /^(continuous|chain|chain double dash|dashed|dotted)$/i;
const MARKS = /^(asterisk|circle|dot|plus|square|triangle|x)$/i;
/** 개체의 이름 → 거기 그대로 두어도 되는 글 */
const KEEP: readonly [RegExp, RegExp][] = [
  [/^CONVERSION_BASED_UNIT$/, UNITS],
  [/^UNCERTAINTY_MEASURE_WITH_UNIT$/, /^distance_accuracy_value$/i],
  [/PRE_DEFINED_COLOUR$/, COLOURS],
  [/PRE_DEFINED_CURVE_FONT$/, FONTS],
  [/PRE_DEFINED_(MARKER|POINT_MARKER_SYMBOL)$/, MARKS],
];
/** 규격이 정한 낱말인지: 부품이나 사람에 대해 아무것도 말하지 않는다 */
export const isStandard = (s: string): boolean => KEEP.some(([, words]) => words.test(s)) || NEW_WORDS.has(s);
const SCHEMA = { 214: 'AUTOMOTIVE_DESIGN { 1 0 10303 214 3 1 1 1 }', 242: 'AP242_MANAGED_MODEL_BASED_3D_ENGINEERING_MIM_LF { 1 0 10303 442 1 1 4 }' } as const;
const PROTOCOL = { 214: ['automotive design', 'automotive_design'], 242: ['managed model based 3d engineering', 'ap242_managed_model_based_3d_engineering'] } as const;
/** 파일의 머리에 적는 만든 프로그램 */
export const MAKER = 'OpenCAD STEP';
/** 새로 적는 정해진 글 */
const NEW_WORDS: ReadonlySet<string> = new Set(['2;1', 'international standard', 'mechanical', 'part definition', 'design', 'part', '3D', ...Object.values(SCHEMA), ...Object.values(PROTOCOL).flat()]);

// ───────────────────────── 고르기 ─────────────────────────

/** 형상이 가리키면 안 되는 것: 제품 · 사람 · 결재 · 문서 · 속성 · PMI · 보기 */
const BARRED =
  /^(PRODUCT|DOCUMENT|PERSON|ORGANIZATION|ADDRESS|APPROVAL|DATE|CALENDAR|LOCAL_TIME|COORDINATED_|SECURITY|CONTRACT|CERTIFICATION|ACTION|VERSIONED|PROPERTY|GENERAL_PROPERTY|MATERIAL|SHAPE_ASPECT|SHAPE_DEFINITION|DIMENSION_|DIMENSIONAL_(?!EXPONENTS)|DATUM|ANNOTATION|DRAUGHTING_(CALLOUT|MODEL|ANNOTATION)|LEADER|EXTERNAL|APPLIED_|CC_DESIGN|EFFECTIVITY|GROUP|NEXT_ASSEMBLY|CONTEXT_DEPENDENT|CHARACTERIZED|DESCRIPTIVE|TEXT_|COMPOSITE_TEXT|NAME_|ID_ATTRIBUTE|DESCRIPTION_|ROLE_|OBJECT_ROLE|CONFIGURATION|PRESENTATION|CAMERA|INVISIBILITY|MEASURE_REPRESENTATION|APPLICATION)/;
const STYLES_OK: ReadonlySet<string> = new Set(
  'PRESENTATION_STYLE_ASSIGNMENT SURFACE_SIDE_STYLE FILL_AREA_STYLE FILL_AREA_STYLE_COLOUR CURVE_STYLE CURVE_STYLE_RENDERING CURVE_STYLE_FONT CURVE_STYLE_FONT_PATTERN POINT_STYLE COLOUR COLOUR_RGB COLOUR_SPECIFICATION PRE_DEFINED_COLOUR PRE_DEFINED_CURVE_FONT PRE_DEFINED_MARKER PRE_DEFINED_POINT_MARKER_SYMBOL DRAUGHTING_PRE_DEFINED_COLOUR DRAUGHTING_PRE_DEFINED_CURVE_FONT STYLED_ITEM OVER_RIDING_STYLED_ITEM'.split(' '),
);
const SHAPE_REP = /^(\w+_)?SHAPE_REPRESENTATION$/;
/** 삼각형으로 적은 형상과, 그것을 이루는 것 */
const MESHED = /TESSELLATED|TRIANGULATED/;
const MESH_PARTS: ReadonlySet<string> = new Set(['COORDINATES_LIST', 'AXIS2_PLACEMENT_3D', 'CARTESIAN_POINT', 'DIRECTION']);
/** 두 면의 곡선을 적는 2차원 표현(면의 PCURVE) */
const FLAT = 'DEFINITIONAL_REPRESENTATION';

const PLAIN = 1;
const STYLES = 2;
const REP = 3;
const SET = 4;
const MAP = 5;
const BAD = 6;
function kindOf(names: readonly string[]): number {
  if (names.every((n) => STYLES_OK.has(n) || n.startsWith('SURFACE_STYLE_'))) return STYLES;
  if (names.some((n) => n.startsWith('!') || n.includes('TOLERANCE') || BARRED.test(n))) return BAD;
  if (names.includes('REPRESENTATION_MAP')) return MAP;
  if (names.includes('GEOMETRIC_SET')) return SET;
  return names.some((n) => n.endsWith('REPRESENTATION')) && !names.includes(FLAT) ? REP : PLAIN;
}

/** 파일 하나에서 옮길 것 */
class Sheet {
  readonly f: StepFile;
  readonly st: Structure;
  readonly ids: Uint32Array;
  readonly mark: Uint8Array;
  /** 옮긴 개체의 새 번호 */
  readonly num: Uint32Array;
  /** 글을 옮기지 않고 새로 적을 개체: 표현과 묶음 */
  readonly over = new Map<number, { type: string; items: number[]; ctx?: number }>();
  readonly styled: number[] = [];
  private readonly kinds = new Map<string, number>();
  private readonly hidden: ReadonlySet<number>;
  constructor({ f, st }: ScrubSheet, private readonly lost: Omit<Scrubbed, 'bytes'>) {
    [this.f, this.st, this.ids] = [f, st, f.allIds()];
    this.mark = new Uint8Array(this.ids.length);
    this.num = new Uint32Array(this.ids.length);
    this.hidden = readStyles(f).hidden;
  }
  private kind(q: number): number {
    const id = this.ids[q]!;
    const t = this.f.typeOf(id);
    const names = t === 'COMPLEX' ? this.f.partNames(id)! : [t];
    const key = names.join('+');
    let k = this.kinds.get(key);
    if (k === undefined) this.kinds.set(key, (k = kindOf(names)));
    return k;
  }
  /** 표현에 든 것 가운데 담을 것: 숨기지 않은 입체 · 면 · 제 사상. 입체와 함께 적힌 그 입체의 삼각형은 그 입체를 담을 때만(627차 — 숨긴 입체의 삼각형이 남지 않게) */
  bodies(rep: number, own: ReadonlySet<number>): number[] {
    const items = this.solids(rep, own);
    const shown = new Set(this.drawn(rep, items));
    return items.filter((x) => shown.has(x) || items.some((y) => y !== x && this.pointsAt(x, y)));
  }
  private pointsAt(x: number, y: number): boolean {
    let hit = false;
    const to = this.f.indexOf(y);
    this.each(this.f.indexOf(x), (q) => void (hit ||= q === to));
    return hit;
  }
  private solids(rep: number, own: ReadonlySet<number>): number[] {
    const { f, st, lost } = this;
    const all = this.hidden.has(rep);
    return repItems(f, rep).filter((x) => {
      const t = f.typeOf(x);
      const mapped = t === 'MAPPED_ITEM';
      if (!mapped && !isMeshableType(t) && !boundedSurfaces(f, x).length) {
        if (!/^(AXIS\d_PLACEMENT|CARTESIAN_TRANSFORMATION)/.test(t)) lost.wires++;
        return false;
      }
      if (all || this.hidden.has(x)) {
        lost.hidden++;
        return false;
      }
      const owner = mapped ? st.repOwner.get(refId(f.get(refId(f.get(x)?.args[1]))?.args[1])) : undefined;
      if (owner !== undefined && !own.has(owner)) {
        lost.foreign++;
        return false;
      }
      return true;
    });
  }
  /** 항목 하나가 화면에 그리는 바디들(그리는 차례 — scene.ts visitRep과 같게) */
  private leaves(x: number, deep = 0): number[] {
    const { f, st } = this;
    if (f.typeOf(x) !== 'MAPPED_ITEM') return [x];
    const rep = refId(f.get(refId(f.get(x)?.args[1]))?.args[1]);
    return deep > 32 ? [] : st.linkedReps([rep], st.repOwner.get(rep)).flatMap((r) => this.drawn(r, repItems(f, r)).flatMap((y) => this.leaves(y, deep + 1)));
  }
  /** 표현의 항목 가운데 그리는 것: 입체와 함께 적힌 그 입체의 삼각형은 그리지 않는다 */
  private drawn(rep: number, items: readonly number[]): number[] {
    const { f } = this;
    const solid = repItems(f, rep).some((x) => isMeshableType(f.typeOf(x)) && !isTessellatedType(f.typeOf(x)));
    return items.filter((x) => { const t = f.typeOf(x); return !this.hidden.has(x) && (t === 'MAPPED_ITEM' || (isMeshableType(t) ? !(solid && isTessellatedType(t) && hasGeometricLink(f, x)) : boundedSurfaces(f, x).length > 0)); });
  }
  /**
   * 담을 바디가 든 항목만(627차). 바디는 그 면 하나로 알아본다. 담을지 모르는 것(화면에 그리지 못한 것 · 입체와 함께 적힌 삼각형)은 뺀 바디의 모양일 수 있으므로 담지 않고 센다.
   * 한 항목으로 함께 놓인 바디 가운데 일부만 담으라고 하면 null. counts는 표현들을 지나며 면마다 센 것. 일의 양은 항목들이 닿는 개체의 수
   */
  only(rep: number, items: readonly number[], keep: NonNullable<ScrubPart['keep']>, counts: Map<number, number>): number[] | null {
    const { f } = this;
    const want = new Map(keep.map((k) => [f.indexOf(k.id), k.id]));
    const out: number[] = [];
    const list = this.drawn(rep, items);
    this.lost.unread += items.length - list.length;
    for (const x of list) {
      const all = this.leaves(x);
      const on = all.filter((leaf) => {
        const seen = new Set([f.indexOf(leaf)]);
        for (const q of seen) {
          const id = want.get(q);
          if (id !== undefined) {
            const nth = counts.get(id) ?? 0;
            counts.set(id, nth + 1);
            return keep.some((k) => k.id === id && k.nth === nth);
          }
          this.shape(q, (y) => {
            seen.add(y);
          });
        }
        return false;
      }).length;
      if (on && on < all.length) return null;
      if (on) out.push(x);
    }
    return out;
  }
  /** 그 개체들과 거기서 앞으로 닿는 것 모두 */
  take(start: readonly number[], own: ReadonlySet<number>): void {
    const { f, ids, mark, over } = this;
    const stack = start.map((id) => f.indexOf(id));
    while (stack.length) {
      const q = stack.pop()!;
      if (q < 0 || mark[q]) continue;
      const id = ids[q]!;
      const k = this.kind(q);
      if (k === BAD || k === STYLES) throw new Error(`형상이 제품이나 사람에 대한 개체를 가리켜 정보를 가려낼 수 없습니다: ${f.typeOf(id)}`);
      mark[q] = 1;
      if (k === REP) {
        const e = f.get(id);
        const items = this.bodies(id, own);
        const ctx = refId((e?.parts ? partOf(e, 'REPRESENTATION') : e)?.args[2]);
        over.set(q, { type: this.repType(id), items, ctx });
        for (const x of [...items, ctx]) stack.push(f.indexOf(x));
        continue;
      }
      if (k === SET) {
        const items = boundedSurfaces(f, id);
        over.set(q, { type: 'GEOMETRIC_SET', items });
        for (const x of items) stack.push(f.indexOf(x));
        continue;
      }
      this.shape(q, (x) => {
        stack.push(x);
      });
      if (k === MAP) {
        // 비추는 자리는 비춘 표현의 항목이어야 한다
        const [origin, rep] = [0, 1].map((i) => refId(f.get(id)?.args[i])) as [number, number];
        this.origins.push([f.indexOf(rep), origin]);
      }
    }
  }
  private readonly origins: [rep: number, origin: number][] = [];
  /** 다 고른 뒤: 사상의 자리를 표현에 넣는다 */
  settle(): void {
    for (const [q, origin] of this.origins) {
      const x = this.over.get(q);
      if (x && !x.items.includes(origin)) x.items.unshift(origin);
    }
  }
  repType(id: number): string {
    const t = this.f.typeOf(id);
    return SHAPE_REP.test(t) ? t : 'SHAPE_REPRESENTATION';
  }
  /** 담은 형상에 입힌 색. 색이 아닌 것에 닿으면 담지 않는다 */
  paint(): void {
    const { f, mark, ids } = this;
    for (const t of ['STYLED_ITEM', 'OVER_RIDING_STYLED_ITEM'])
      for (const id of f.idsOfType(t)) {
        const q = f.indexOf(id);
        const item = refId(f.get(id)?.args[2]);
        const x = f.indexOf(item);
        if (mark[q] || x < 0 || !mark[x] || this.hidden.has(item)) continue;
        const got = new Set([q]);
        let clean = true;
        for (const y of got) {
          if (this.kind(y) !== STYLES || this.hidden.has(ids[y]!)) clean = false;
          else this.each(y, (z) => void (mark[z] || got.add(z)));
          if (!clean) break;
        }
        if (!clean) {
          this.lost.styles++;
          continue;
        }
        for (const y of got) mark[y] = 1;
        this.styled.push(q);
      }
    // 자리마다 덧입힌 색은 조립의 것이라 담지 않는다
    for (const id of f.idsOfType('CONTEXT_DEPENDENT_OVER_RIDING_STYLED_ITEM')) if (mark[f.indexOf(refId(f.get(id)?.args[2]))]) this.lost.styles++;
    // 다른 색에 딸려 온 것도 묶음에 든다
    const all = new Set(this.styled);
    for (const t of ['STYLED_ITEM', 'OVER_RIDING_STYLED_ITEM']) for (const id of f.idsOfType(t)) if (mark[f.indexOf(id)]) all.add(f.indexOf(id));
    this.styled.splice(0, Infinity, ...all);
  }
  /** 그 개체의 모양을 이루는 개체들: 삼각형으로 적은 형상이 「이 입체를 나눈 것」이라고 가리키는 본래의 입체 · 면은 뺀다. 그 입체가 담는 것이 아니면 숨기거나 뺀 모양이 거기 딸려 간다(627차) */
  private shape(q: number, put: (q: number) => void): void {
    const mesh = (x: number): string[] => { const id = this.ids[x]!; const t = this.f.typeOf(id); return t === 'COMPLEX' ? this.f.partNames(id)! : [t]; };
    if (!mesh(q).some((t) => MESHED.test(t))) return this.each(q, put);
    this.each(q, (x) => mesh(x).some((t) => MESHED.test(t) || MESH_PARTS.has(t)) && put(x));
  }
  /** 문장이 가리키는 개체들(글과 주석 밖) */
  private each(q: number, put: (q: number) => void): void {
    const b = this.f.bytes;
    const [s, e] = this.f.span(q);
    for (let i = s; i < e; i++) {
      const c = b[i]!;
      if (c === 0x27 || c === 0x22) for (i++; i < e && b[i] !== c; i++);
      else if (c === 0x2f && b[i + 1] === 0x2a) for (i += 3; i < e && !(b[i] === 0x2f && b[i - 1] === 0x2a); i++);
      else if (c === 0x23) {
        let id = 0;
        for (; i + 1 < e && b[i + 1]! >= 0x30 && b[i + 1]! <= 0x39; i++) id = id * 10 + b[i + 1]! - 0x30;
        const x = this.f.indexOf(id);
        if (x >= 0) put(x);
        else if (this.f.references.has(id)) throw new Error('형상이 다른 파일에 있는 부품이 있어 만들지 못했습니다.');
      }
    }
  }
}

// ───────────────────────── 적기 ─────────────────────────

/** 아스키 바이트를 모은다 */
class Out {
  private b = new Uint8Array(1 << 16);
  private n = 0;
  byte(c: number): void {
    if (this.n === this.b.length) this.grow(1);
    this.b[this.n++] = c;
  }
  text(s: string): void {
    if (this.n + s.length > this.b.length) this.grow(s.length);
    for (let i = 0; i < s.length; i++) this.b[this.n++] = s.charCodeAt(i);
  }
  private grow(more: number): void {
    const b = new Uint8Array(Math.max(this.b.length * 2, this.n + more));
    b.set(this.b.subarray(0, this.n));
    this.b = b;
  }
  done(): Uint8Array {
    return this.b.slice(0, this.n);
  }
}
const isWord = (c: number): boolean => (c >= 0x41 && c <= 0x5a) || (c >= 0x61 && c <= 0x7a) || c === 0x5f || (c >= 0x30 && c <= 0x39);
const quoted = (s: string): string => `'${stepString(s)}'`;

/** 문장 하나를 옮긴다: 번호는 새것으로, 글은 정해진 낱말만, 주석과 빈칸은 버린다 */
function copy(out: Out, s: Sheet, q: number): void {
  const b = s.f.bytes;
  const [from, e] = s.f.span(q);
  /** 괄호마다 그것을 연 이름 */
  const open: string[] = [];
  let word = '';
  for (let i = from; i < e; i++) {
    const c = b[i]!;
    if (c === 0x27) {
      let j = i + 1;
      while (j < e && (b[j] !== 0x27 || b[j + 1] === 0x27)) j += b[j] === 0x27 ? 2 : 1;
      const said = latin1(b, i + 1, j);
      const by = open[open.length - 1] ?? '';
      out.text(KEEP.some(([t, words]) => t.test(by) && words.test(said)) ? `'${said}'` : "''");
      i = j;
    } else if (c === 0x23) {
      let id = 0;
      for (; i + 1 < e && b[i + 1]! >= 0x30 && b[i + 1]! <= 0x39; i++) id = id * 10 + b[i + 1]! - 0x30;
      const x = s.f.indexOf(id);
      // 파일에 없는 번호는 비운다
      out.text(x >= 0 && s.num[x] ? `#${s.num[x]}` : '$');
    } else if (c === 0x2f && b[i + 1] === 0x2a) for (i += 3; i < e && !(b[i] === 0x2f && b[i - 1] === 0x2a); i++);
    else if (c === 0x22 || c === 0x21) throw new Error('형상에 글로 읽을 수 없는 자료가 들어 있어 정보를 가려낼 수 없습니다.');
    else if (c <= 0x20) continue;
    else if (isWord(c)) {
      let j = i;
      while (j < e && isWord(b[j]!)) j++;
      word = latin1(b, i, j);
      out.text(word);
      word = word.toUpperCase();
      i = j - 1;
      continue;
    } else {
      if (c === 0x28) open.push(word || (open[open.length - 1] ?? ''));
      else if (c === 0x29) open.pop();
      out.byte(c);
    }
    word = '';
  }
}

export function scrub(files: readonly ScrubSheet[], { parts, title, name, stamp, mm, colors }: ScrubPlan): Scrubbed {
  const lost = { hidden: 0, wires: 0, foreign: 0, styles: 0, unread: 0 };
  const sheets = files.map((x) => new Sheet(x, lost));
  /** 부품마다 담을 표현들 */
  const made = parts.map((p) => {
    const counts = new Map<number, number>();
    return p.reps.flatMap(({ file, rep }) => {
      const s = sheets[file]!;
      const own = new Set(p.reps.filter((x) => x.file === file).flatMap((x) => s.st.repOwner.get(x.rep) ?? []));
      const all = s.bodies(rep, own);
      const items = p.keep ? s.only(rep, all, p.keep.filter((k) => k.file === file), counts) : all;
      if (!items) throw new Error(`한 묶음으로 놓인 바디라 하나만 뺄 수 없습니다. 부품째 빼거나 모두 담으십시오: ${p.name}`);
      if (!items.length) return [];
      const e = s.f.get(rep);
      const ctx = refId((e?.parts ? partOf(e, 'REPRESENTATION') : e)?.args[2]);
      s.take([...items, ...(s.f.has(ctx) ? [ctx] : [])], own);
      return [{ s, type: s.repType(rep), items, ctx: s.f.has(ctx) ? ctx : 0 }];
    });
  });
  let n = 0;
  const out = new Out();
  let managed = files.some(({ f }) => f.header.schemas.some((x) => /AP242|MANAGED_MODEL/i.test(x)));
  for (const s of sheets) {
    if (colors) s.paint();
    s.settle();
    for (let q = 0; q < s.ids.length; q++) if (s.mark[q]) {
      s.num[q] = ++n;
      if (/^TESSELLATED_|^COORDINATES_LIST$/.test(s.f.typeOf(s.ids[q]!))) managed = true;
    }
  }
  const ap = managed ? 242 : 214;
  out.text(`ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION((''),'2;1');\nFILE_NAME(${quoted(name)},${quoted(stamp)},(''),(''),'',${quoted(MAKER)},'');\nFILE_SCHEMA((${quoted(SCHEMA[ap])}));\nENDSEC;\nDATA;\n`);
  const ref = (s: Sheet, id: number): string => `#${s.num[s.f.indexOf(id)]!}`;
  for (const s of sheets)
    for (let q = 0; q < s.ids.length; q++) {
      if (!s.num[q]) continue;
      out.text(`#${s.num[q]}=`);
      const x = s.over.get(q);
      if (x) out.text(`${x.type}('',(${x.items.map((id) => ref(s, id)).join(',')})${x.ctx === undefined ? '' : `,${x.ctx ? ref(s, x.ctx) : '$'}`})`);
      else copy(out, s, q);
      out.text(';\n');
    }
  const add = (s: string): string => {
    out.text(`#${++n}=${s};\n`);
    return `#${n}`;
  };
  const point = (v: readonly number[]): string => `(${v.map(real).join(',')})`;
  const dir = (v: readonly number[]): string => add(`DIRECTION('',${point(v)})`);
  const spot = (v: readonly number[]): string => add(`CARTESIAN_POINT('',${point(v)})`);
  const axis = (m: M4, k: number): string => add(`AXIS2_PLACEMENT_3D('',${spot([m[12]! / k, m[13]! / k, m[14]! / k])},${dir([m[8]!, m[9]!, m[10]!])},${dir([m[0]!, m[1]!, m[2]!])})`);
  /** 문맥이 없는 표현에: 읽는 쪽이 밀리미터로 보던 대로 */
  let bare = '';
  const plain = (): string => (bare ||= ((l: string, a: string, s: string): string => add(`(GEOMETRIC_REPRESENTATION_CONTEXT(3)GLOBAL_UNIT_ASSIGNED_CONTEXT((${l},${a},${s}))REPRESENTATION_CONTEXT('','3D'))`))(add('(LENGTH_UNIT()NAMED_UNIT(*)SI_UNIT(.MILLI.,.METRE.))'), add('(NAMED_UNIT(*)PLANE_ANGLE_UNIT()SI_UNIT($,.RADIAN.))'), add('(NAMED_UNIT(*)SI_UNIT($,.STERADIAN.)SOLID_ANGLE_UNIT())')));
  const app = add(`APPLICATION_CONTEXT(${quoted(PROTOCOL[ap][0])})`);
  add(`APPLICATION_PROTOCOL_DEFINITION('international standard',${quoted(PROTOCOL[ap][1])},${ap === 242 ? 2014 : 2000},${app})`);
  const about = add(`PRODUCT_CONTEXT('',${app},'mechanical')`);
  const scope = add(`PRODUCT_DEFINITION_CONTEXT('part definition',${app},'design')`);
  /** 제품 하나: 정의와 그 모양 */
  const product = (id: string, said: string): { pd: string; shape: string } => {
    const p = add(`PRODUCT(${quoted(id)},${quoted(said)},'',(${about}))`);
    add(`PRODUCT_RELATED_PRODUCT_CATEGORY('part',$,(${p}))`);
    const pd = add(`PRODUCT_DEFINITION('design','',${add(`PRODUCT_DEFINITION_FORMATION('','',${p})`)},${scope})`);
    return { pd, shape: add(`PRODUCT_DEFINITION_SHAPE('','',${pd})`) };
  };
  const scaleOf = (s: Sheet, ctx: number): number => (ctx ? contextUnits(s.f, ctx).lengthMm / mm : 1 / mm);
  const placed = parts.map((p, i) => {
    const reps = made[i]!;
    const { pd, shape } = product(p.id, p.name);
    const origin = axis(identity(), 1);
    // 첫 표현에 원점을 두고, 문맥이 다른 나머지는 같은 좌표로 잇는다
    const all = reps.map(({ s, type, items, ctx }, k) => add(`${type}('',(${[...(k ? [] : [origin]), ...items.map((id) => ref(s, id))].join(',')}),${ctx ? ref(s, ctx) : plain()})`));
    if (all.length) add(`SHAPE_DEFINITION_REPRESENTATION(${shape},${all[0]})`);
    for (const r of all.slice(1)) add(`SHAPE_REPRESENTATION_RELATIONSHIP('','',${all[0]},${r})`);
    const first = reps[0];
    return { pd, origin, rep: all[0] ?? '', ctx: first ? (first.ctx ? ref(first.s, first.ctx) : plain()) : '', k: first ? scaleOf(first.s, first.ctx) : 1 };
  });
  const rest = identity();
  const still = (m: readonly number[] | undefined): boolean => !m || rest.every((v, k) => Math.abs(v - m[k]!) < 1e-12);
  // 제자리에 하나뿐이면 조립을 두르지 않는다
  if (!(parts.length === 1 && parts[0]!.at.length === 1 && still(parts[0]!.at[0]))) {
    const { pd: root, shape } = product(title, title);
    // 단위가 다른 부품이 섞였으면 화면에 연 원본의 단위로: 읽는 쪽은 뿌리의 단위로 보인다
    const { ctx, k } = placed.find((x) => x.ctx && Math.abs(x.k - 1) < 1e-9) ?? placed.find((x) => x.ctx) ?? { ctx: plain(), k: 1 / mm };
    const axes = [axis(identity(), k)];
    // 뿌리의 표현은 자리를 모두 적은 뒤에 적으므로 번호를 먼저 잡는다
    const body = ++n;
    parts.forEach((p, i) => {
      const own = placed[i]!;
      p.at.forEach((m0, j) => {
        const m = m0 ? Float64Array.from(m0) : identity();
        const use = add(`NEXT_ASSEMBLY_USAGE_OCCURRENCE('${i + 1}.${j + 1}','','',${root},${own.pd},$)`);
        if (!own.rep) return;
        const size = Math.hypot(m[0]!, m[1]!, m[2]!);
        const turn = m[0]! * (m[5]! * m[10]! - m[9]! * m[6]!) - m[4]! * (m[1]! * m[10]! - m[9]! * m[2]!) + m[8]! * (m[1]! * m[6]! - m[5]! * m[2]!);
        let way: string;
        if (turn > 0 && Math.abs(size - 1) < 1e-9) {
          const to = axis(m, k);
          axes.push(to);
          way = add(`ITEM_DEFINED_TRANSFORMATION('','',${own.origin},${to})`);
        } else {
          // 거울에 비치거나 배율이 든 자리는 배치로 적을 수 없다
          const way3 = (a: number): string => dir([m[a]! / size, m[a + 1]! / size, m[a + 2]! / size]);
          const [x, y, o, z] = [way3(0), way3(4), spot([m[12]! / k, m[13]! / k, m[14]! / k]), way3(8)];
          way = add(`CARTESIAN_TRANSFORMATION_OPERATOR_3D('','',$,${x},${y},${o},${real(size)},${z})`);
        }
        const rel = add(`(REPRESENTATION_RELATIONSHIP('','',${own.rep},#${body})REPRESENTATION_RELATIONSHIP_WITH_TRANSFORMATION(${way})SHAPE_REPRESENTATION_RELATIONSHIP())`);
        add(`CONTEXT_DEPENDENT_SHAPE_REPRESENTATION(${rel},${add(`PRODUCT_DEFINITION_SHAPE('','',${use})`)})`);
      });
    });
    out.text(`#${body}=SHAPE_REPRESENTATION('',(${axes.join(',')}),${ctx});\n`);
    add(`SHAPE_DEFINITION_REPRESENTATION(${shape},#${body})`);
  }
  for (const s of sheets) {
    const ctx = made.flat().find((x) => x.s === s && x.ctx)?.ctx;
    if (s.styled.length) add(`MECHANICAL_DESIGN_GEOMETRIC_PRESENTATION_REPRESENTATION('',(${s.styled.map((q) => `#${s.num[q]}`).join(',')}),${ctx ? ref(s, ctx) : plain()})`);
  }
  out.text('ENDSEC;\nEND-ISO-10303-21;\n');
  return { bytes: out.done(), ...lost };
}

// ───────────────────────── 남은 글 세기 ─────────────────────────

export interface Texts {
  /** 글 → 몇 번(빈 글은 빼고) */
  list: Map<string, number>;
  comments: number;
  /** 글로 읽을 수 없는 것: 이진 글과 사용자 개체 · 아스키가 아닌 바이트 */
  dark: number;
  /** 구역의 이름들(HEADER · DATA …) */
  sections: string[];
}
/** 파일의 모든 글자를 처음부터 훑어 따옴표 속의 글과 주석을 모은다. 문장을 해석하지 않는다 */
export function textsOf(b: Uint8Array): Texts {
  const list = new Map<string, number>();
  const sections: string[] = [];
  let [comments, dark, last] = [0, 0, 0];
  for (let i = 0; i < b.length; i++) {
    const c = b[i]!;
    if (c === 0x27) {
      let j = i + 1;
      while (j < b.length && (b[j] !== 0x27 || b[j + 1] === 0x27)) j += b[j] === 0x27 ? 2 : 1;
      if (j > i + 1) {
        const s = decodeStepString(b, i + 1, j);
        list.set(s, (list.get(s) ?? 0) + 1);
      }
      i = j;
    } else if (c === 0x2f && b[i + 1] === 0x2a) {
      comments++;
      for (i += 3; i < b.length && !(b[i] === 0x2f && b[i - 1] === 0x2a); i++);
    } else if (c === 0x3b) {
      if (i - last < 24) {
        const s = latin1(b, last, i).trim();
        if (/^[A-Z]+$/.test(s) && s !== 'ENDSEC') sections.push(s);
      }
      last = i + 1;
    } else if (c === 0x22 || c === 0x21 || c > 0x7e) dark++;
  }
  return { list, comments, dark, sections };
}
