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
import { enumOf, isA, list, num, partOf, refId, refList, StepRef, StepTyped, text, type StepEntity, type StepFile, type StepValue } from './part21';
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
  /** 555차(화면): 이은 문서면 그 번호의 파일 */
  file?: string;
  /** 이 PMI가 가리키는 B-rep 면(ADVANCED_FACE 등)의 STEP 번호 — 모양 측면·GEOMETRIC_ITEM_SPECIFIC_USAGE를 따라간다 */
  faces?: number[];
  /** 568차(두 파일 견주기만 — semanticPmi의 split): 값 글을 몫마다 가른 것 */
  split?: PmiSplit;
  /** 598차: 값 글과 같은 데서 읽은 수(검사표 — 데이텀에는 없다) */
  spec?: PmiSpec;
}

/** 598차: 검사표가 견줄 수들. 수는 모두 화면 글과 같은 유효 숫자 10자리의 글이고(다시 읽어도 같은 수), 파일에 없는 것은 없다 */
export interface PmiSpec {
  /** 공칭(기하 공차면 그 크기) */
  nominal?: string;
  /** 파일이 적은 한계 */
  lower?: string;
  upper?: string;
  /** ± 공차의 아래 · 위 허용차(부호까지). 공칭의 단위로 옮긴 것 */
  minus?: string;
  plus?: string;
  /** 단위 기호 */
  unit: string;
  /** 파일이 값마다 정해 둔 소수 자리(VALUE_FORMAT_TYPE_QUALIFIER의 NR2) */
  places?: number;
  /** 한계 없이 기호만 있는 끼움(H7) */
  fit?: string;
  /** 치수의 뜻을 적은 글(이론 · 참고) */
  note?: string;
  /** 기하 공차: 공차역의 ⌀, 수정자들과 데이텀 차례 */
  sign?: string;
  mods?: string;
  datums?: string;
}

/** 568차: 의미 PMI 값의 몫 — value 공칭 값(공칭이 없으면 한계 · 기하 공차의 크기 · 데이텀 글자), tol 치수의 한계와 공차, datums 기하 공차의 데이텀 차례 */
export interface PmiSplit {
  value: string;
  tol: string;
  datums: string;
  /** tol에 적지 않은 단위(치수 값의 단위 기호) */
  unit: string;
  /** 딸린 제품 정의 번호(모르면 0) */
  owner: number;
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

/**
 * 550차: 기하 공차 · 데이텀에 붙는 수정자(ISO 10303-47 geometric_tolerance_modifier · simple_datum_reference_modifier · limit_condition) → 공차 기입틀의 기호.
 * 표에 없는 것은 파일이 적은 낱말(소문자, 밑줄은 빈칸)을 [ ]에 넣는다. 전에는 하나도 읽지 않아 최대 실체 조건(Ⓜ) 공차가 그냥 공차로 보였다
 */
const MODIFIER_SYM: Record<string, string> = {
  MAXIMUM_MATERIAL_REQUIREMENT: 'Ⓜ',
  MAXIMUM_MATERIAL_CONDITION: 'Ⓜ',
  LEAST_MATERIAL_REQUIREMENT: 'Ⓛ',
  LEAST_MATERIAL_CONDITION: 'Ⓛ',
  REGARDLESS_OF_FEATURE_SIZE: 'Ⓢ',
  RECIPROCITY_REQUIREMENT: 'Ⓡ',
  FREE_STATE: 'Ⓕ',
  TANGENT_PLANE: 'Ⓣ',
  CIRCLE_A: 'Ⓐ',
  COMMON_ZONE: 'CZ',
  UNITED_FEATURE: 'UF',
  LINE_ELEMENT: 'LE',
  NOT_CONVEX: 'NC',
  ANY_CROSS_SECTION: 'ACS',
  MAJOR_DIAMETER: 'MD',
  MINOR_DIAMETER: 'LD',
  PITCH_DIAMETER: 'PD',
};
const modifier = (v: StepValue | undefined): string => {
  const e = enumOf(v instanceof StepTyped ? v.value : v).toUpperCase();
  return e && (MODIFIER_SYM[e] ?? `[${e.toLowerCase().replaceAll('_', ' ')}]`);
};

/** 덧붙는 크기 글 — 수가 아니면 그 값만 빼고 센다(417차 규칙) */
function sizeText(f: StepFile, v: StepValue | undefined, onBad: () => void): string {
  const id = refId(v);
  const m = measure(f, id);
  if (m && !Number.isFinite(m.value)) onBad();
  return m && Number.isFinite(m.value) ? measureText(f, id) : '';
}

/** 데이텀 참조의 수정자들(general_datum_reference.modifiers) → 데이텀 글자 바로 뒤에 붙일 글 */
function datumModifiers(f: StepFile, v: StepValue | undefined, onBad: () => void): string {
  return list(v)
    .map((m) => {
      // 글자로만 된 기호(MD · ACS)는 데이텀 글자와 붙어 읽히지 않게 [ ]에
      if (!(m instanceof StepRef)) return modifier(m).replace(/^\w+$/, '[$&]');
      // DATUM_REFERENCE_MODIFIER_WITH_VALUE(modifier_type, modifier_value)
      const e = f.get(m.id);
      const t = enumOf(e?.args[0]);
      const size = sizeText(f, e?.args[1], onBad);
      return size && (t === 'PROJECTED' ? `Ⓟ${size}` : `[${t === 'SPHERICAL' ? 'S⌀' : t.startsWith('CIRCULAR') ? '⌀' : ''}${size}]`);
    })
    .join('');
}

/** 데이텀 글자와 수정자(데이텀 체계·참조 칸·참조 요소·데이텀 참조를 따라간다) */
function datumLetters(f: StepFile, id: number, onBad: () => void, depth = 0): string {
  if (depth > 5) return '';
  const e = f.get(id);
  if (!e) return '';
  if (isA(e, 'DATUM') || e.type === 'COMMON_DATUM') return datumOf(e).letter;
  const next = (ids: number[], sep: string) => ids.map((c) => datumLetters(f, c, onBad, depth + 1)).filter(Boolean).join(sep);
  if (e.type === 'DATUM_REFERENCE') return next([refId(e.args[1])], '');
  // 550차: 재료 조건이 붙은 옛 데이텀 참조(precedence, referenced_datum, modifier) — 전에는 모르는 개체라 그 데이텀이 통째로 빠졌다
  if (e.type === 'REFERENCED_MODIFIED_DATUM') {
    const l = next([refId(e.args[1])], '');
    return l && l + modifier(e.args[2]);
  }
  if (e.type === 'DATUM_SYSTEM') return next(refList(e.args[4]), '|');
  if (e.type === 'DATUM_REFERENCE_COMPARTMENT' || e.type === 'DATUM_REFERENCE_ELEMENT' || e.type === 'GENERAL_DATUM_REFERENCE') {
    // 550차: 공통 데이텀(A-B)은 SELECT 안의 이름 붙은 형이라 `COMMON_DATUM_LIST((#1,#2))` 꼴로 적힌다 — 전에는 괄호만 있는 꼴만 읽어 데이텀이 빠졌다
    const base = e.args[4] instanceof StepTyped ? e.args[4].value : e.args[4];
    const l = base instanceof StepRef ? next([base.id], '') : next(refList(base), '-');
    const m = l && datumModifiers(f, e.args[5], onBad);
    // 공통 데이텀 전체에 붙은 수정자는 괄호로 묶어 끝 데이텀의 것과 가른다
    return m && Array.isArray(base) ? `(${l})${m}` : l + m;
  }
  return '';
}

/** DATUM 아형의 이름 · 글자(단순: shape_aspect 넷 뒤 identification, 복합: DATUM 부분의 하나뿐인 인자) */
function datumOf(e: StepEntity): { name: string; letter: string } {
  const d = partOf(e, 'DATUM')?.args;
  return e.parts ? { name: text(partOf(e, 'SHAPE_ASPECT')?.args[0]), letter: text(d?.[4]) || text(d?.[0]) } : { name: text(e.args[0]), letter: text(e.args[4]) || text(e.args[0]) };
}

/** 옛 데이텀 참조(DATUM_REFERENCE 꼴)의 차례 — 집합(SET)이라 적힌 차례가 아니라 precedence가 1차 · 2차 · 3차를 정한다(550차) */
const precedence = (f: StepFile, id: number): number => {
  const e = f.get(id);
  return e && (e.type === 'DATUM_REFERENCE' || e.type === 'REFERENCED_MODIFIED_DATUM') ? num(e.args[0]) : 0;
};

/**
 * 550차: 기하 공차 → 공차역 모양 기호와 크기 뒤에 붙일 글. 공차역(TOLERANCE_ZONE — defining_tolerance, form)의 모양 이름이 원 · 원기둥이면 ⌀, 구면 S⌀
 * (「between two …」 꼴은 폭이라 기호 없음), 돌출 공차역(PROJECTED_ZONE_DEFINITION)은 Ⓟ와 길이
 */
function zones(f: StepFile, onBad: () => void): Map<number, { sign: string; projected: string }> {
  const out = new Map<number, { sign: string; projected: string }>();
  const targets = (zone: number): number[] => {
    const e = f.get(zone);
    return e ? refList(e.parts ? partOf(e, 'TOLERANCE_ZONE')?.args[0] : e.args[4]) : [];
  };
  const at = (gt: number) => out.get(gt) ?? out.set(gt, { sign: '', projected: '' }).get(gt)!;
  for (const id of f.idsOfType('TOLERANCE_ZONE')) {
    const e = f.get(id);
    const form = text(f.get(refId(e?.parts ? partOf(e, 'TOLERANCE_ZONE')?.args[1] : e?.args[5]))?.args[0]).toLowerCase();
    const sign = form.includes('between') ? '' : form.includes('spher') ? 'S⌀' : /circ|cylind/.test(form) ? '⌀' : '';
    if (sign) for (const gt of targets(id)) at(gt).sign = sign;
  }
  for (const id of f.idsOfType('PROJECTED_ZONE_DEFINITION')) {
    const e = f.get(id);
    const len = sizeText(f, e?.args[3], onBad);
    if (e && len) for (const gt of targets(refId(e.args[0]))) at(gt).projected = ` Ⓟ${len}`;
  }
  return out;
}

/**
 * 550차: 기하 공차 크기 뒤에 붙는 것 — 단위 길이 · 넓이마다(「/ 25 mm」), 비대칭 배치 Ⓤ와 치우침, 수정자(Ⓜ · Ⓛ · CZ 등), 늘어날 수 있는 끝(MAX)
 */
function toleranceExtras(f: StepFile, e: StepEntity, onBad: () => void): string {
  const arg = (t: string, i = 0) => partOf(e, t)?.args[i];
  const size = (v: StepValue | undefined) => sizeText(f, v, onBad);
  let s = '';
  const per = size(arg('GEOMETRIC_TOLERANCE_WITH_DEFINED_UNIT'));
  if (per) {
    const area = enumOf(arg('GEOMETRIC_TOLERANCE_WITH_DEFINED_AREA_UNIT'));
    const second = size(arg('GEOMETRIC_TOLERANCE_WITH_DEFINED_AREA_UNIT', 1)) || (area === 'SQUARE' ? per : '');
    s += ` / ${area === 'CIRCULAR' ? '⌀' : ''}${per}${second ? ` × ${second}` : ''}`;
  }
  const shift = size(arg('UNEQUALLY_DISPOSED_GEOMETRIC_TOLERANCE'));
  if (shift) s += ` Ⓤ${shift}`;
  const mods: (StepValue | undefined)[] = [...list(arg('GEOMETRIC_TOLERANCE_WITH_MODIFIERS')), arg('MODIFIED_GEOMETRIC_TOLERANCE')];
  for (const m of mods) {
    const t = modifier(m);
    if (t) s += ` ${t}`;
  }
  const max = size(arg('GEOMETRIC_TOLERANCE_WITH_MAXIMUM_TOLERANCE'));
  return max ? `${s} MAX ${max}` : s;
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
 * split이면 줄마다 값의 몫과 주인 제품을 함께 낸다(568차 — 두 파일 견주기).
 */
export function semanticPmi(f: StepFile, limit = Infinity, onBad: () => void = () => {}, split = false): StepPmiSemantic[] {
  const out: StepPmiSemantic[] = [];
  const parted = (row: StepPmiSemantic, value: string, tol = '', datums = '', unit = ''): void => {
    if (split) row.split = { value, tol, datums, unit, owner: productDefinitionOf(f, row.stepId) };
  };
  const facesOf = aspectFaces(f);
  /** 측면들 → 면(빈 것은 빼고) */
  const faces = (...aspects: number[]) => {
    const s = new Set<number>();
    for (const a of aspects) if (a) for (const x of facesOf(a)) s.add(x);
    return s.size ? [...s] : undefined;
  };
  // 치수 → 값(공칭·위아래 한계), 공차
  const dimValue = new Map<number, string>();
  /** 치수 → [공칭과 덧붙은 글, 한계](split일 때만 쓴다) */
  const dimParts = new Map<number, [string, string]>();
  /** 치수 → 검사표가 견줄 수들과, 그 단위 개체(허용차를 옮길 때) */
  const dimSpec = new Map<number, PmiSpec & { uid: number }>();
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
    const spec: PmiSpec & { uid: number } = { unit: '', uid: 0 };
    let mixed = false;
    // 550차: 값 옆에 적힌 글 — 치수의 뜻을 적은 글 항목(이론 치수 theoretical · 참고 치수 auxiliary 등)과 값의 종류(TYPE_QUALIFIER — maximum · minimum)를 적힌 그대로 괄호에
    const said: string[] = [];
    for (const it of items) {
      const ie = f.get(it);
      if (ie?.type === 'DESCRIPTIVE_REPRESENTATION_ITEM') said.push(text(ie.args[1]));
      if (ie?.parts) for (const q of refList(partOf(ie, 'QUALIFIED_REPRESENTATION_ITEM')?.args[0])) {
        if (f.typeOf(q) === 'TYPE_QUALIFIER') said.push(text(f.get(q)?.args[0]));
        const places = f.typeOf(q) === 'VALUE_FORMAT_TYPE_QUALIFIER' ? /^NR2\s+\d*\.(\d+)/i.exec(text(f.get(q)?.args[0]).trim())?.[1] : undefined;
        if (places) spec.places = Math.max(spec.places ?? 0, Math.min(9, Number(places)));
      }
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
      const which = n.includes('lower') ? 'lower' : n.includes('upper') ? 'upper' : 'nominal';
      if (!spec[which]) {
        // 단위가 서로 다른 값은 한 줄의 수로 견줄 수 없다
        if (spec.uid && spec.unit !== m.unit) mixed = true;
        else [spec.unit, spec.uid] = [m.unit, spec.uid || m.uid];
        spec[which] = fmt(m.value);
      }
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
    // 550차: 공칭과 함께 적힌 한계도 보인다(전에는 공칭만). 공칭과 단위가 같으면 단위를 되풀이하지 않고(「25 mm (24.9 ~ 25.1)」 — 좁은 표 칸에 들게), 하나뿐이면 공칭 값처럼 읽히지 않게 ≥ · ≤
    const own = /[ °].*$/.exec(nominal)?.[0];
    const [lo, hi] = [lower, upper].map((x) => (own && x.endsWith(own) ? x.slice(0, -own.length) : x)) as [string, string];
    const range = lostLimit ? '' : lo && hi ? `${lo} ~ ${hi}` : lo ? `≥ ${lo}` : hi && `≤ ${hi}`;
    let v = nominal && range ? `${nominal} (${range})` : nominal || range;
    const note = said.map((x) => x.trim()).filter(Boolean).join(', ');
    if (note) v += v ? ` (${note})` : note;
    if (lostLimit) delete spec.lower, delete spec.upper;
    if (note) spec.note = note;
    if (!mixed) dimSpec.set(refId(e.args[0]), spec);
    if (v) dimValue.set(refId(e.args[0]), v);
    dimParts.set(refId(e.args[0]), [[nominal || range, note && `(${note})`].filter(Boolean).join(' '), nominal && range]);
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
        const own = dimSpec.get(dim);
        if (!Number.isFinite(lo.value) || !Number.isFinite(hi.value) || reversed) onBad();
        else {
          // 598차: 검사표의 허용차는 공칭의 단위로(배율을 모르면 넣지 않는다)
          const into = (m: { value: number; unit: string; uid: number }): string | undefined => {
            if (!own?.unit || m.unit === own.unit || !m.unit) return fmt(m.value);
            const [a, b] = [unitFactor(f, m.uid), unitFactor(f, own.uid)];
            return a && b && a.kind === b.kind && a.factor > 0 && b.factor > 0 ? fmt((m.value * a.factor) / b.factor) : undefined;
          };
          const [minus, plus] = [into(lo), into(hi)];
          if (own && minus !== undefined && plus !== undefined) Object.assign(own, { minus, plus });
          dimTol.set(
            dim,
            !mixed && hi.value > 0 && Math.abs(hi.value + lo.value) < 1e-12 ? `±${withUnit(fmt(hi.value), hi.unit || lo.unit)}` : `${sign(hi)}/${sign(lo)}`,
          );
        }
      }
    } else if (range.type === 'LIMITS_AND_FITS') {
      // 550차: 끼움 기호 = 기초 치수 허용차 글자(form_variance 「H」) + 등급(grade 「IT7」 · 「7」). zone_variance는 원기둥인지 나란한 두 평면인지라 기호가 아니다 —
      // 전에는 그것과 등급을 이어 「H7」이 「cylinderIT7」(비었으면 「IT7」)이었다
      const [form, zone, grade] = [0, 1, 2].map((i) => text(range.args[i]).trim()) as [string, string, string];
      const letter = [form, zone].find((x) => /^[a-z]{1,2}$/i.test(x));
      const fit = letter ? letter + grade.replace(/^IT\s*/i, '') : zone + grade || form;
      dimTol.set(dim, fit);
      const own = dimSpec.get(dim);
      if (own && fit) own.fit = fit;
    }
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
      const own = dimSpec.get(id);
      if (own) {
        const { uid: _, ...spec } = own;
        row.spec = spec;
      }
      const [said, limits] = dimParts.get(id) ?? ['', ''];
      parted(row, said, [limits, tol].filter(Boolean).join(' '), '', dimUnit.get(id));
      out.push(row);
    }
  const zoneOf = zones(f, onBad);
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
      const zone = zoneOf.get(id);
      const extras = `${toleranceExtras(f, e, onBad)}${zone?.projected ?? ''}`;
      const mag = `${okMag ? (zone?.sign ?? '') + measureText(f, refId(gt[2])) : ''}${extras}`.trim();
      const letters = datums
        .sort((a, b) => precedence(f, a) - precedence(f, b))
        .map((d) => datumLetters(f, d, onBad))
        .filter(Boolean);
      const value = [mag, ...letters].filter(Boolean).join(' | ');
      const row: StepPmiSemantic = { kind: 'tolerance', type, name: text(gt[0]), value, stepId: id };
      if (okMag) row.spec = { nominal: fmt(gm.value), unit: gm.unit, ...(zone?.sign ? { sign: zone.sign } : {}), ...(extras.trim() ? { mods: extras.trim() } : {}), ...(letters.length ? { datums: letters.join('|') } : {}) };
      parted(row, mag, '', letters.join('|'));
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
      const d = datumOf(e);
      const row: StepPmiSemantic = { kind: 'datum', type: t, name: d.name, value: e.parts ? d.letter : text(e.args[4]), stepId: id };
      parted(row, row.value);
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
