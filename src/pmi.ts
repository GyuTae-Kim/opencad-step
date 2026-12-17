/**
 * PMI(제품 제조 정보) 읽기.
 *
 * 표현 PMI(그림): DRAUGHTING_MODEL(과 MECHANICAL_DESIGN_GEOMETRIC_PRESENTATION_REPRESENTATION)의 항목 가운데
 * 주석 자리(ANNOTATION_CURVE_OCCURRENCE·ANNOTATION_OCCURRENCE·TESSELLATED_ANNOTATION_OCCURRENCE·
 * ANNOTATION_FILL_AREA_OCCURRENCE 등 STYLED_ITEM 아형)를 모은다. ANNOTATION_PLANE의 elements와
 * DRAUGHTING_CALLOUT의 contents 안으로도 들어간다. 그림 자체(곡선·삼각형 글자)는 wire.ts가 선분으로 만든다.
 *
 * 의미 PMI(목록): 치수(DIMENSIONAL_SIZE·DIMENSIONAL_LOCATION과 아형 — 값은 DIMENSIONAL_CHARACTERISTIC_REPRESENTATION
 * → SHAPE_DIMENSION_REPRESENTATION, 공차는 PLUS_MINUS_TOLERANCE → TOLERANCE_VALUE·LIMITS_AND_FITS),
 * 기하 공차(GEOMETRIC_TOLERANCE 아형 — 크기와 데이텀 글자), 데이텀(DATUM).
 */
import { enumOf, isA, num, partOf, refId, refList, StepRef, StepTyped, text, type StepEntity, type StepFile, type StepValue } from './part21';
import { unitFactor } from './units';

/** 표현 PMI 주석 자리 하나 */
export interface AnnotationRef {
  /** 주석 자리 개체 번호 */
  id: number;
  /** 개체 이름(복합이면 주석 쪽 부분 이름) */
  type: string;
  name: string;
  /** 그림 항목(곡선·집합·삼각형 집합 등) */
  item: number;
  /** 양식 배정 번호들(선 색) */
  styles: number[];
  /** 담긴 주석 평면 이름 */
  plane?: string;
  /** 담긴 제도 모형(표현) 번호, 없으면 0 */
  model: number;
}

/** 의미 PMI 한 줄 */
export interface StepPmiSemantic {
  kind: 'dimension' | 'tolerance' | 'datum';
  /** STEP 개체 이름(예: DIMENSIONAL_SIZE, FLATNESS_TOLERANCE, DATUM) */
  type: string;
  /** 이름(예: diameter, 'linear distance', 데이텀 이름) */
  name: string;
  /** 값 글(예: "25 mm +0.1/-0.05", "0.05 mm | A|B", 데이텀 글자) */
  value: string;
  /** STEP 인스턴스 번호 */
  stepId: number;
  /** 이 PMI가 가리키는 B-rep 면(ADVANCED_FACE 등)의 STEP 번호 — 모양 측면·GEOMETRIC_ITEM_SPECIFIC_USAGE를 따라간다 */
  faces?: number[];
}

const ANNOTATION_TYPES = [
  'ANNOTATION_OCCURRENCE',
  'ANNOTATION_CURVE_OCCURRENCE',
  'ANNOTATION_FILL_AREA_OCCURRENCE',
  'DRAUGHTING_ANNOTATION_OCCURRENCE',
  'TESSELLATED_ANNOTATION_OCCURRENCE',
  'ANNOTATION_PLACEHOLDER_OCCURRENCE',
  'ANNOTATION_SYMBOL_OCCURRENCE',
  'ANNOTATION_TEXT_OCCURRENCE',
  'ANNOTATION_POINT_OCCURRENCE',
];
const ANNOTATION_SET = new Set(ANNOTATION_TYPES);
const MODEL_TYPES = ['DRAUGHTING_MODEL', 'MECHANICAL_DESIGN_GEOMETRIC_PRESENTATION_REPRESENTATION'];

/** 주석 자리 개체인지(평면 제외) */
function annotationType(e: StepEntity): string | null {
  if (isA(e, 'ANNOTATION_PLANE')) return null;
  if (!e.parts) return ANNOTATION_SET.has(e.type) ? e.type : null;
  // 복합: 가장 구체적인(목록 뒤쪽이 아닌 첫) 주석 부분
  let best: string | null = null;
  for (const p of e.parts) if (ANNOTATION_SET.has(p.type) && (best === null || best === 'ANNOTATION_OCCURRENCE')) best = p.type;
  return best;
}

/** STYLED_ITEM 아형의 (이름, 양식들, 항목) — 단순·복합 */
function styledArgs(e: StepEntity): { name: string; styles: number[]; item: number } {
  if (e.parts) {
    const st = partOf(e, 'STYLED_ITEM');
    return { name: text(partOf(e, 'REPRESENTATION_ITEM')?.args[0]), styles: refList(st?.args[0]), item: refId(st?.args[1]) };
  }
  return { name: text(e.args[0]), styles: refList(e.args[1]), item: refId(e.args[2]) };
}

/** 주석 평면: 이름과 elements */
function planeArgs(e: StepEntity): { name: string; elements: number[] } {
  if (e.parts) return { name: text(partOf(e, 'REPRESENTATION_ITEM')?.args[0]), elements: refList(partOf(e, 'ANNOTATION_PLANE')?.args[0]) };
  return { name: text(e.args[0]), elements: refList(e.args[3]) };
}

/** 제도 설명선 묶음(DRAUGHTING_CALLOUT과 아형)의 contents */
function calloutContents(e: StepEntity): number[] | null {
  if (e.parts) {
    const p = partOf(e, 'DRAUGHTING_CALLOUT');
    return p ? refList(p.args[0]) : null;
  }
  if (e.type.endsWith('CALLOUT') || e.type.endsWith('_DIMENSION') || e.type === 'DRAUGHTING_CALLOUT') return refList(e.args[1]);
  return null;
}

/**
 * 표현 PMI 주석 자리들. 제도 모형에 담긴 것을 먼저(모형 번호와 함께), 어느 모형에도 없는 것은 model 0으로.
 * rep(id)는 표현의 항목 목록(scene.ts의 표현 읽기)을 돌려준다.
 */
export function findAnnotations(f: StepFile, repItems: (id: number) => number[] | null): AnnotationRef[] {
  const all = new Set<number>();
  for (const t of ANNOTATION_TYPES) for (const id of f.idsOfType(t)) all.add(id);
  if (!all.size) return [];
  const out: AnnotationRef[] = [];
  const done = new Set<number>();
  const visit = (id: number, model: number, plane: string | undefined, depth: number) => {
    if (depth > 6 || done.has(id)) return;
    const e = f.get(id);
    if (!e) return;
    if (isA(e, 'ANNOTATION_PLANE')) {
      done.add(id);
      const p = planeArgs(e);
      for (const el of p.elements) visit(el, model, p.name || plane, depth + 1);
      return;
    }
    const at = annotationType(e);
    if (at) {
      done.add(id);
      const s = styledArgs(e);
      const a: AnnotationRef = { id, type: at, name: s.name, item: s.item, styles: s.styles, model };
      if (plane) a.plane = plane;
      out.push(a);
      return;
    }
    const contents = calloutContents(e);
    if (contents) {
      done.add(id);
      for (const c of contents) visit(c, model, plane, depth + 1);
    }
  };
  for (const t of MODEL_TYPES)
    for (const m of f.idsOfType(t)) {
      const items = repItems(m);
      if (items) for (const it of items) visit(it, m, undefined, 0);
    }
  for (const id of all) if (!done.has(id)) visit(id, 0, undefined, 0);
  return out;
}

// ───────────────────────── 의미 PMI ─────────────────────────

const PREFIX_SYM: Record<string, string> = { MILLI: 'm', CENTI: 'c', MICRO: 'µ', KILO: 'k', DECI: 'd', NANO: 'n' };

/** 단위 개체 → 짧은 기호(mm, in, °, rad …) */
function unitSymbol(f: StepFile, id: number, depth = 0): string {
  const e = f.get(id);
  if (!e || depth > 4) return '';
  const si = e.parts ? partOf(e, 'SI_UNIT') : e.type === 'SI_UNIT' ? { args: e.args } : undefined;
  if (si) {
    const n = si.args.length;
    const pv = enumOf(si.args[n - 2]);
    const nv = enumOf(si.args[n - 1]);
    const base = nv === 'METRE' ? 'm' : nv === 'RADIAN' ? 'rad' : nv === 'STERADIAN' ? 'sr' : nv.toLowerCase();
    return (PREFIX_SYM[pv] ?? '') + base;
  }
  const cb = e.parts ? partOf(e, 'CONVERSION_BASED_UNIT') : e.type === 'CONVERSION_BASED_UNIT' ? { args: e.args.slice(-2) } : undefined;
  if (cb) {
    const nm = text(cb.args[0]).toUpperCase();
    if (nm.startsWith('INCH')) return 'in';
    if (nm.startsWith('DEGREE')) return '°';
    if (nm.startsWith('FOOT')) return 'ft';
    return text(cb.args[0]).toLowerCase();
  }
  return '';
}

function fmt(v: number): string {
  if (!Number.isFinite(v)) return '?';
  return String(Number(v.toPrecision(10)));
}

/** 측정값(…_MEASURE_WITH_UNIT, MEASURE_REPRESENTATION_ITEM — 단순·복합) → { 값, 단위, 이름 } */
function measure(f: StepFile, id: number): { value: number; unit: string; name: string; uid: number } | null {
  const e = f.get(id);
  if (!e) return null;
  let args: StepValue[] | undefined;
  let name = '';
  if (e.parts) {
    args = partOf(e, 'MEASURE_WITH_UNIT')?.args;
    name = text(partOf(e, 'REPRESENTATION_ITEM')?.args[0]);
  } else if (e.type === 'MEASURE_REPRESENTATION_ITEM') {
    name = text(e.args[0]);
    args = e.args.slice(1);
  } else if (e.type.endsWith('MEASURE_WITH_UNIT')) args = e.args;
  if (!args) return null;
  const v = args[0];
  const value = v instanceof StepTyped ? num(v.value) : num(v);
  return { value, unit: unitSymbol(f, refId(args[1])), name, uid: refId(args[1]) };
}

function measureText(f: StepFile, id: number): string {
  const m = measure(f, id);
  if (!m) return '';
  return `${fmt(m.value)}${m.unit ? (m.unit === '°' ? '°' : ` ${m.unit}`) : ''}`;
}

const DIM_TYPES = [
  'DIMENSIONAL_SIZE',
  'DIMENSIONAL_LOCATION',
  'ANGULAR_SIZE',
  'ANGULAR_LOCATION',
  'DIMENSIONAL_SIZE_WITH_PATH',
  'DIMENSIONAL_LOCATION_WITH_PATH',
  'DIMENSIONAL_SIZE_WITH_DATUM_FEATURE',
  'DIRECTED_DIMENSIONAL_LOCATION',
];

const GT_TYPES = [
  'FLATNESS_TOLERANCE',
  'STRAIGHTNESS_TOLERANCE',
  'ROUNDNESS_TOLERANCE',
  'CYLINDRICITY_TOLERANCE',
  'LINE_PROFILE_TOLERANCE',
  'SURFACE_PROFILE_TOLERANCE',
  'ANGULARITY_TOLERANCE',
  'PARALLELISM_TOLERANCE',
  'PERPENDICULARITY_TOLERANCE',
  'POSITION_TOLERANCE',
  'CONCENTRICITY_TOLERANCE',
  'COAXIALITY_TOLERANCE',
  'SYMMETRY_TOLERANCE',
  'CIRCULAR_RUNOUT_TOLERANCE',
  'TOTAL_RUNOUT_TOLERANCE',
  'GEOMETRIC_TOLERANCE',
];

/** 데이텀 글자(데이텀 체계·참조 칸·참조 요소·데이텀 참조를 따라간다) */
function datumLetters(f: StepFile, id: number, depth = 0): string {
  if (depth > 5) return '';
  const e = f.get(id);
  if (!e) return '';
  if (isA(e, 'DATUM')) {
    const d = e.parts ? partOf(e, 'DATUM') : e;
    return text(d?.args[4]) || text(d?.args[0]);
  }
  if (e.type === 'DATUM_REFERENCE') return datumLetters(f, refId(e.args[1]), depth + 1);
  if (e.type === 'DATUM_SYSTEM') return refList(e.args[4]).map((c) => datumLetters(f, c, depth + 1)).filter(Boolean).join('|');
  if (e.type === 'DATUM_REFERENCE_COMPARTMENT' || e.type === 'DATUM_REFERENCE_ELEMENT' || e.type === 'GENERAL_DATUM_REFERENCE') {
    const base = e.args[4];
    if (base instanceof StepRef) return datumLetters(f, base.id, depth + 1);
    if (Array.isArray(base)) return refList(base).map((c) => datumLetters(f, c, depth + 1)).filter(Boolean).join('-');
  }
  return '';
}

/**
 * 모양 측면(SHAPE_ASPECT과 아형·데이텀·데이텀 형체) → 면 STEP 번호들.
 * GEOMETRIC_ITEM_SPECIFIC_USAGE(name, description, definition = 모양 측면, used_representation, identified_item)가 측면과 형상 항목을 잇고,
 * 복합 측면(COMPOSITE_SHAPE_ASPECT·ALL_AROUND·COMPOSITE_GROUP 등)과 데이텀 ↔ 데이텀 형체는 SHAPE_ASPECT_RELATIONSHIP으로 잇는다.
 */
export function aspectFaces(f: StepFile): (aspect: number) => number[] {
  const direct = new Map<number, number[]>();
  for (const id of f.idsOfType('GEOMETRIC_ITEM_SPECIFIC_USAGE')) {
    const e = f.get(id);
    if (!e) continue;
    const args = e.parts ? (partOf(e, 'ITEM_IDENTIFIED_REPRESENTATION_USAGE')?.args ?? e.parts.flatMap((p) => p.args)) : e.args;
    const def = refId(args[2]);
    const items = args[4] instanceof StepRef ? [refId(args[4])] : refList(args[4]);
    if (!def) continue;
    let l = direct.get(def);
    if (!l) direct.set(def, (l = []));
    for (const it of items) if (it) l.push(it);
  }
  const fwd = new Map<number, number[]>();
  const back = new Map<number, number[]>();
  for (const t of ['SHAPE_ASPECT_RELATIONSHIP', 'SHAPE_ASPECT_DERIVING_RELATIONSHIP']) {
    for (const id of f.idsOfType(t)) {
      const e = f.get(id);
      if (!e) continue;
      const a = refId(e.args[2]);
      const b = refId(e.args[3]);
      if (!a || !b) continue;
      (fwd.get(a) ?? fwd.set(a, []).get(a)!).push(b);
      (back.get(b) ?? back.set(b, []).get(b)!).push(a);
    }
  }
  const isFace = (id: number) => {
    const t = f.typeOf(id);
    return t === 'ADVANCED_FACE' || t === 'FACE_SURFACE' || t === 'FACE' || t === 'ORIENTED_FACE' || t.endsWith('TRIANGULATED_FACE');
  };
  const cache = new Map<number, number[]>();
  return (aspect: number): number[] => {
    const hit = cache.get(aspect);
    if (hit) return hit;
    const out = new Set<number>();
    const seen = new Set<number>([aspect]);
    const queue = [aspect];
    // 518차: 들른 측면 수로 멈추지 않는다 — 전에는 256개에서 멈춰 구성 측면이 255개 넘는 복합 측면(구멍 무리 등)은 첫 걸음에서 멈춰 면을 하나도 잇지 못했다
    // (이름 단추 · 이어진 면 수가 없음). 들른 것은 seen으로 한 번만, 같은 측면은 cache로 한 번만이라 그 측면에서 닿는 측면 수에 비례(앞에서 빼는 shift 대신 차례 번호)
    for (let qi = 0; qi < queue.length; qi++) {
      const x = queue[qi]!;
      for (const it of direct.get(x) ?? []) if (isFace(it)) out.add(it);
      // 복합 측면 → 구성 측면, 데이텀 → 데이텀 형체(데이텀을 가리키는 관계의 반대쪽)
      const xe = f.get(x);
      const next = [...(fwd.get(x) ?? []), ...(xe && isA(xe, 'DATUM') ? (back.get(x) ?? []) : [])];
      for (const n of next)
        if (!seen.has(n)) {
          seen.add(n);
          queue.push(n);
        }
    }
    const l = [...out];
    cache.set(aspect, l);
    return l;
  };
}

/**
 * 의미 PMI 목록(limit을 주면 그 수까지 — 앱은 주지 않아 모두).
 * 518차: 기본 한도 2,000을 뺐다 — 치수가 2,000개를 넘으면 나머지 치수와 공차 · 데이텀이 통째로 빠져 PMI 탭 · 정보 탭 수 · PMI 표 CSV에 말없이 없었다
 * (PMI 탭은 보이는 줄만 그린다 — 54차).
 * 417차: 규격 밖 값 — 수가 아닌 측정값(`1.E400`·`$` — 전: 「?」로 말없이), 위가 아래보다 작은 ± 공차(tolerance_value WR1 밖 — 전: 「-0.05/+0.1」),
 * 음수 기하 공차 크기(geometric_tolerance WR1 밖 — 전: 「-0.05 mm」)는 그 값만 빼고(행·이름·면은 둠) onBad로 「읽지 못해 뺀 부분」에 센다.
 */
export function semanticPmi(f: StepFile, limit = Infinity, onBad: () => void = () => {}): StepPmiSemantic[] {
  const out: StepPmiSemantic[] = [];
  const facesOf = aspectFaces(f);
  /** 측면들 → 면(빈 것은 빼고) */
  const faces = (...aspects: number[]) => {
    const s = new Set<number>();
    for (const a of aspects) if (a) for (const x of facesOf(a)) s.add(x);
    return s.size ? [...s] : undefined;
  };
  // 치수 → 값(공칭·위아래 한계), 공차
  const dimValue = new Map<number, string>();
  /** 치수 → 화면 값의 단위 기호(공칭, 없으면 한계) — 단위가 다른 ± 공차 한계에 단위를 붙이는 데 씀(418차) */
  const dimUnit = new Map<number, string>();
  for (const id of f.idsOfType('DIMENSIONAL_CHARACTERISTIC_REPRESENTATION')) {
    const e = f.get(id);
    if (!e) continue;
    const rep = f.get(refId(e.args[1]));
    if (!rep) continue;
    const items = rep.parts ? refList(rep.parts.find((p) => p.args.length >= 3)?.args[1]) : refList(rep.args[1]);
    let nominal = '';
    let lower = '';
    let upper = '';
    let unit = '';
    let lostLimit = false;
    for (const it of items) {
      const m = measure(f, it);
      if (!m) continue;
      const n = m.name.toLowerCase();
      if (!Number.isFinite(m.value)) {
        onBad();
        // 한계 하나만 빼면 남은 하나가 공칭 값처럼 보이므로 한계는 둘 다 뺀다(417차)
        if (n.includes('lower') || n.includes('upper')) lostLimit = true;
        continue;
      }
      const t = `${fmt(m.value)}${m.unit ? (m.unit === '°' ? '°' : ` ${m.unit}`) : ''}`;
      if (n.includes('lower') || n.includes('upper')) {
        if (n.includes('lower')) lower = t;
        else upper = t;
        // 화면 값의 단위(418차): 공칭이 없으면 한계의 단위 — 두 한계 단위가 다르면 견줄 단위 없음
        if (!nominal) unit = lower && upper && unit !== m.unit ? '' : m.unit;
      } else if (!nominal) {
        nominal = t;
        unit = m.unit;
      }
    }
    const v = nominal || (lostLimit ? '' : lower && upper ? `${lower} ~ ${upper}` : lower || upper);
    if (v) dimValue.set(refId(e.args[0]), v);
    if (v && unit) dimUnit.set(refId(e.args[0]), unit);
  }
  const dimTol = new Map<number, string>();
  for (const id of f.idsOfType('PLUS_MINUS_TOLERANCE')) {
    const e = f.get(id);
    if (!e) continue;
    const range = f.get(refId(e.args[0]));
    const dim = refId(e.args[1]);
    if (!range || !dim) continue;
    if (range.type === 'TOLERANCE_VALUE') {
      const lo = measure(f, refId(range.args[0]));
      const hi = measure(f, refId(range.args[1]));
      if (lo && hi) {
        // 418차: 두 한계 단위가 서로 다르거나(tolerance_value WR2 밖) 치수 값의 단위와 다르면 한계마다 단위를 붙인다(값은 적힌 그대로 —
        // 환산 없음). 전에는 수만 보여 인치·µm·rad 공차가 공칭 단위로 읽혔고, 단위가 다른 「+0.1 mm/-0.1 in」도 「±0.1」로 묶었다.
        const ctx = dimUnit.get(dim) ?? '';
        const mixed = !!lo.unit && !!hi.unit && lo.unit !== hi.unit;
        const tag = mixed || (!!ctx && [lo.unit, hi.unit].some((u) => u && u !== ctx));
        const withUnit = (s: string, u: string) => (tag && u ? (u === '°' ? `${s}°` : `${s} ${u}`) : s);
        const sign = (m: { value: number; unit: string }) => withUnit(m.value > 0 ? `+${fmt(m.value)}` : m.value === 0 ? '0' : fmt(m.value), m.unit);
        // 수가 아닌 한계·위 ≤ 아래(WR1 `ubvc > lbvc` 밖)는 공차를 빼고 센다(417차 — 489차: 위 = 아래(폭 0)도 WR1이 엄밀히 큼이라 뺀다;
        // 전에는 「+0.1/+0.1」·「0/0」을 적힌 그대로 보였다).
        // 419차: 두 한계 단위가 다르면 수를 견주지 않는다(「위 +0.001 in · 아래 +0.01 mm」은 실제로 위가 크다) — 환산 없이 부호로 확실한
        // 위 ≤ 아래(위 ≤ 0 ≤ 아래 — 둘 다 0도, 489차)만 빼고, 부호가 같으면 적힌 그대로(한계마다 단위)
        // 490차: 두 한계 단위가 다르면 conversion_factor로 같은 바탕 단위에 옮겨 견준다(ISO 10303-41 conversion_based_unit — 전에는
        // 「위 +0.01 mm · 아래 +0.001 in」(위 < 아래)을 적힌 그대로 보였다). 배율을 모르거나 종류(길이 · 각)가 다르면 위 419차 부호 길 그대로
        const sh = mixed ? unitFactor(f, hi.uid) : null;
        const sl = mixed ? unitFactor(f, lo.uid) : null;
        const both = sh && sl && sh.kind === sl.kind && sh.kind !== 'other' && sh.factor > 0 && sl.factor > 0 ? [hi.value * sh.factor, lo.value * sl.factor] : null;
        const reversed = !mixed
          ? hi.value <= lo.value
          : both
            ? both[0]! - both[1]! <= 1e-9 * (Math.abs(both[0]!) + Math.abs(both[1]!))
            : hi.value <= 0 && lo.value >= 0;
        if (!Number.isFinite(lo.value) || !Number.isFinite(hi.value) || reversed) onBad();
        else
          dimTol.set(
            dim,
            !mixed && hi.value > 0 && Math.abs(hi.value + lo.value) < 1e-12 ? `±${withUnit(fmt(hi.value), hi.unit || lo.unit)}` : `${sign(hi)}/${sign(lo)}`,
          );
      }
    } else if (range.type === 'LIMITS_AND_FITS') dimTol.set(dim, `${text(range.args[1])}${text(range.args[2])}`.trim() || text(range.args[0]));
  }
  const seen = new Set<number>();
  for (const t of DIM_TYPES)
    for (const id of f.idsOfType(t)) {
      if (seen.has(id) || out.length >= limit) continue;
      seen.add(id);
      const e = f.get(id);
      if (!e) continue;
      const part = e.parts ? (e.parts.find((p) => DIM_TYPES.includes(p.type)) ?? e.parts[0]!) : { type: e.type, args: e.args };
      // DIMENSIONAL_SIZE(applies_to, name) · DIMENSIONAL_LOCATION(name, description, relating, related)
      const isSize = part.type.includes('SIZE');
      const name = isSize ? text(part.args[1]) : text(part.args[0]);
      const tol = dimTol.get(id);
      const value = [dimValue.get(id) ?? '', tol ?? ''].filter(Boolean).join(' ');
      const row: StepPmiSemantic = { kind: 'dimension', type: part.type, name, value, stepId: id };
      const fc = isSize ? faces(refId(part.args[0])) : faces(refId(part.args[2]), refId(part.args[3]));
      if (fc) row.faces = fc;
      out.push(row);
    }
  for (const t of GT_TYPES)
    for (const id of f.idsOfType(t)) {
      if (seen.has(id) || out.length >= limit) continue;
      seen.add(id);
      const e = f.get(id);
      if (!e) continue;
      let type = e.type;
      let gt: StepValue[] = e.args;
      let datums: number[] = [];
      if (e.parts) {
        type = e.parts.find((p) => GT_TYPES.includes(p.type) && p.type !== 'GEOMETRIC_TOLERANCE')?.type ?? 'GEOMETRIC_TOLERANCE';
        gt = partOf(e, 'GEOMETRIC_TOLERANCE')?.args ?? [];
        datums = refList(partOf(e, 'GEOMETRIC_TOLERANCE_WITH_DATUM_REFERENCE')?.args[0]);
      } else if (e.args.length >= 5) datums = refList(e.args[4]);
      // 417차: 수가 아닌·음수 크기(geometric_tolerance WR1 밖)는 크기만 빼고 센다 — 크기 없음(`$`)은 옛 동작
      const gm = measure(f, refId(gt[2]));
      const okMag = !!gm && Number.isFinite(gm.value) && gm.value >= 0;
      if (gm && !okMag) onBad();
      const mag = okMag ? measureText(f, refId(gt[2])) : '';
      const letters = datums.map((d) => datumLetters(f, d)).filter(Boolean);
      const value = [mag, ...letters].filter(Boolean).join(' | ');
      const row: StepPmiSemantic = { kind: 'tolerance', type, name: text(gt[0]), value, stepId: id };
      // 공차 대상(toleranced_shape_aspect): 모양 측면, 또는 치수(그 치수가 가리키는 측면)
      const target = refId(gt[3]);
      const te = target ? f.get(target) : undefined;
      const tp = te ? (te.parts?.find((p) => DIM_TYPES.includes(p.type)) ?? (DIM_TYPES.includes(te.type) ? { type: te.type, args: te.args } : null)) : null;
      const fc = tp ? (tp.type.includes('SIZE') ? faces(refId(tp.args[0])) : faces(refId(tp.args[2]), refId(tp.args[3]))) : faces(target);
      if (fc) row.faces = fc;
      out.push(row);
    }
  for (const t of ['DATUM', 'COMMON_DATUM'])
    for (const id of f.idsOfType(t)) {
      if (seen.has(id) || out.length >= limit) continue;
      seen.add(id);
      const e = f.get(id);
      if (!e) continue;
      const d = e.parts ? partOf(e, 'DATUM') : e;
      const row: StepPmiSemantic = { kind: 'datum', type: t, name: text(d?.args[0]), value: text(d?.args[4]), stepId: id };
      const fc = faces(id);
      if (fc) row.faces = fc;
      out.push(row);
    }
  return out;
}

/**
 * 제도 모형(또는 주석이 가리키는 모양 측면)에서 PRODUCT_DEFINITION_SHAPE를 찾아 그 제품 정의 번호를 돌려준다.
 * 인자 참조를 너비 우선으로 몇 단계만 따라간다(없으면 0).
 */
export function productDefinitionOf(f: StepFile, start: number, maxNodes = 40): number {
  const queue = [start];
  const seen = new Set<number>(queue);
  while (queue.length && seen.size <= maxNodes) {
    const id = queue.shift()!;
    const e = f.get(id);
    if (!e) continue;
    if (e.type === 'PRODUCT_DEFINITION_SHAPE') {
      const def = refId(e.args[2]);
      const t = f.typeOf(def);
      return t.startsWith('PRODUCT_DEFINITION') && !t.startsWith('PRODUCT_DEFINITION_SHAPE') ? def : 0;
    }
    const args = e.parts ? e.parts.flatMap((p) => p.args) : e.args;
    const push = (v: StepValue) => {
      if (v instanceof StepRef && !seen.has(v.id)) {
        seen.add(v.id);
        queue.push(v.id);
      } else if (Array.isArray(v)) for (const x of v) push(x);
    };
    for (const a of args) push(a);
  }
  return 0;
}
