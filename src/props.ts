/**
 * 제품 속성: 제품 설명·판(formation)·정의 설명, 재질 이름·밀도, 사용자 속성(PROPERTY_DEFINITION → PROPERTY_DEFINITION_REPRESENTATION
 * → REPRESENTATION의 DESCRIPTIVE·MEASURE·VALUE·INTEGER·REAL·BOOLEAN 표현 항목), MATERIAL_DESIGNATION.
 *
 * 밀도는 단위(DERIVED_UNIT: 질량¹·길이⁻³, 또는 질량·길이 이름 있는 단위)를 따라 kg/m³로 바꾼다. 단위가 없으면
 * 값 크기로 짐작한다(30보다 작으면 g/cm³, 아니면 kg/m³). 형상 측면(SHAPE_ASPECT)에 붙은 속성(PMI·검증)은 제품 속성으로 치지 않는다.
 */
import { contextUnits } from './units';
import { enumOf, isA, num, partOf, refId, refList, StepTyped, text, type StepEntity, type StepFile, type StepValue } from './part21';

/** 제품 정의 하나의 속성(화면 패널용) */
export interface StepProductProps {
  /** PRODUCT.description */
  description?: string;
  /** 판(PRODUCT_DEFINITION_FORMATION.id) */
  version?: string;
  /** PRODUCT_DEFINITION.description(설명과 다를 때) */
  definition?: string;
  /** 재질 이름 */
  material?: string;
  /** 밀도(kg/m³) */
  density?: number;
  /** 파일에 적힌 밀도 글(값과 단위) */
  densityText?: string;
  /** 그 밖의 속성(이름, 값 글). 파일에 이름·설명이 없으면 이름은 빈 글(208차 — 화면이 자리 이름을 넣는다) */
  items?: [string, string][];
  /** 555차: 파일이 적은 형상 검증 값(geometric validation property) — 미터로 바꾼 부피 · 겉넓이와 제품 좌표의 무게중심. 사용자 속성 줄(items)에는 전처럼 파일 글로도 있다 */
  check?: ShapeCheck;
}

export interface ShapeCheck {
  volume?: number;
  area?: number;
  center?: [number, number, number];
}

const PREFIX: Record<string, number> = {
  EXA: 1e18,
  PETA: 1e15,
  TERA: 1e12,
  GIGA: 1e9,
  MEGA: 1e6,
  KILO: 1e3,
  HECTO: 1e2,
  DECA: 1e1,
  DECI: 1e-1,
  CENTI: 1e-2,
  MILLI: 1e-3,
  MICRO: 1e-6,
  NANO: 1e-9,
  PICO: 1e-12,
  FEMTO: 1e-15,
  ATTO: 1e-18,
};

/** 단위 → SI 기본 단위(kg·m) 배율과 질량·길이 차원 */
interface SiUnit {
  factor: number;
  mass: number;
  length: number;
  symbol: string;
}

const SYM: Record<string, string> = { METRE: 'm', GRAM: 'g', SECOND: 's', KELVIN: 'K', NEWTON: 'N', PASCAL: 'Pa' };
const PSYM: Record<string, string> = { KILO: 'k', MILLI: 'm', CENTI: 'c', MICRO: 'µ', MEGA: 'M', DECI: 'd' };

export function siUnit(f: StepFile, id: number, depth = 0): SiUnit | null {
  const e = f.get(id);
  if (!e || depth > 8) return null;
  const si = e.parts ? partOf(e, 'SI_UNIT') : e.type === 'SI_UNIT' ? { type: 'SI_UNIT', args: e.args } : undefined;
  if (si) {
    const n = si.args.length;
    const prefix = enumOf(si.args[n - 2]);
    const name = enumOf(si.args[n - 1]);
    const p = prefix ? (PREFIX[prefix] ?? 1) : 1;
    const sym = `${PSYM[prefix] ?? ''}${SYM[name] ?? name.toLowerCase()}`;
    if (name === 'GRAM') return { factor: p * 1e-3, mass: 1, length: 0, symbol: sym };
    if (name === 'METRE') return { factor: p, mass: 0, length: 1, symbol: sym };
    return { factor: p, mass: 0, length: 0, symbol: sym };
  }
  const cb = e.parts ? partOf(e, 'CONVERSION_BASED_UNIT') : e.type === 'CONVERSION_BASED_UNIT' ? { type: e.type, args: e.args.slice(-2) } : undefined;
  if (cb) {
    const m = f.get(refId(cb.args[1]));
    if (!m) return null;
    const args = m.parts ? (partOf(m, 'MEASURE_WITH_UNIT')?.args ?? []) : m.args;
    const v = args[0];
    const value = v instanceof StepTyped ? num(v.value, 1) : num(v, 1);
    const base = siUnit(f, refId(args[1]), depth + 1);
    if (!base) return null;
    return { ...base, factor: base.factor * value, symbol: text(cb.args[0]).toLowerCase() || base.symbol };
  }
  // 555차: 넓이 · 부피 단위로 적은 것(AREA_UNIT · VOLUME_UNIT — DERIVED_UNIT의 하위 형, 여러 갈래로도)도 — 전에는 단위를 몰라 수만 보였다
  const du = e.parts ? partOf(e, 'DERIVED_UNIT') : /^(DERIVED|AREA|VOLUME)_UNIT$/.test(e.type) ? e : undefined;
  if (du) {
    let factor = 1;
    let mass = 0;
    let length = 0;
    const sym: string[] = [];
    for (const el of refList(du.args[0])) {
      const de = f.get(el);
      if (!de || de.type !== 'DERIVED_UNIT_ELEMENT') return null;
      const u = siUnit(f, refId(de.args[0]), depth + 1);
      const k = num(de.args[1], 1);
      if (!u) return null;
      factor *= u.factor ** k;
      mass += u.mass * k;
      length += u.length * k;
      sym.push(k === 1 ? u.symbol : `${u.symbol}^${k}`);
    }
    return { factor, mass, length, symbol: sym.join('·') };
  }
  return null;
}

function fmt(v: number): string {
  return Number.isFinite(v) ? String(Number(v.toPrecision(10))) : '?';
}

/** 표현 항목 하나 → (이름, 값 글, 측정값·단위) */
function itemValue(f: StepFile, id: number): { name: string; value: string; measure?: { value: number; unit: number } } | null {
  const e = f.get(id);
  if (!e) return null;
  const nameOf = (x: StepEntity) => text((x.parts ? partOf(x, 'REPRESENTATION_ITEM') : x)?.args[0]);
  if (isA(e, 'DESCRIPTIVE_REPRESENTATION_ITEM')) {
    const p = e.parts ? partOf(e, 'DESCRIPTIVE_REPRESENTATION_ITEM') : e;
    const name = e.parts ? nameOf(e) : text(e.args[0]);
    const desc = e.parts ? text(p?.args[0]) : text(e.args[1]);
    return { name, value: desc || name };
  }
  if (isA(e, 'MEASURE_REPRESENTATION_ITEM') || e.type.endsWith('MEASURE_WITH_UNIT')) {
    let args: StepValue[] | undefined;
    let name = '';
    if (e.parts) {
      args = partOf(e, 'MEASURE_WITH_UNIT')?.args;
      name = nameOf(e);
    } else if (e.type === 'MEASURE_REPRESENTATION_ITEM') {
      name = text(e.args[0]);
      args = e.args.slice(1);
    } else args = e.args;
    if (!args) return null;
    const v = args[0];
    const value = v instanceof StepTyped ? num(v.value) : num(v);
    const unit = refId(args[1]);
    const u = unit ? siUnit(f, unit) : null;
    return { name, value: `${fmt(value)}${u?.symbol ? ` ${u.symbol}` : ''}`, measure: { value, unit } };
  }
  if (isA(e, 'VALUE_REPRESENTATION_ITEM')) {
    const p = e.parts ? partOf(e, 'VALUE_REPRESENTATION_ITEM') : null;
    const v = p ? p.args[0] : e.args[1];
    const name = e.parts ? nameOf(e) : text(e.args[0]);
    const val = v instanceof StepTyped ? v.value : v;
    return { name, value: typeof val === 'string' ? val : typeof val === 'number' ? fmt(val) : '' };
  }
  // 552차: 정수 · 실수 · 참거짓 값(representation_item + int_literal · real_literal · boolean_literal — 값은 the_value, 여러 갈래로 적으면 literal_number · boolean_literal 칸).
  // 전에는 읽지 않아 그 속성이 말없이 빠졌다
  if (['INTEGER_REPRESENTATION_ITEM', 'REAL_REPRESENTATION_ITEM', 'BOOLEAN_REPRESENTATION_ITEM'].some((t) => isA(e, t))) {
    const v = e.parts ? e.parts.find((p) => p.args.length && /^(LITERAL_NUMBER|INT_LITERAL|REAL_LITERAL|BOOLEAN_LITERAL|(INTEGER|REAL|BOOLEAN)_REPRESENTATION_ITEM)$/.test(p.type))?.args[0] : e.args[1];
    const b = enumOf(v);
    return { name: e.parts ? nameOf(e) : text(e.args[0]), value: b === 'T' ? 'TRUE' : b === 'F' ? 'FALSE' : typeof v === 'number' ? fmt(v) : '' };
  }
  return null;
}

/** 속성 이름이 아니라 「사용자 속성」이라는 갈래 이름(CAx-IF 사용자 속성 권장 관행) — 이름은 다른 칸에 있다 */
const generic = (s: string): boolean => /^user[ _-]*defined([ _-]*(attribute|property))?s?$/i.test(s);

/** 밀도 측정값 → kg/m³(단위가 질량·길이⁻³이 아니면 null, 단위가 없으면 값 크기로 짐작) */
export function densityKgM3(f: StepFile, value: number, unit: number): number | null {
  if (!(value > 0)) return null;
  if (!unit) return value < 30 ? value * 1000 : value;
  const u = siUnit(f, unit);
  if (!u) return value < 30 ? value * 1000 : value;
  if (u.mass === 1 && u.length === -3) return value * u.factor;
  // 차원 없는 비(POSITIVE_RATIO 등)로 적은 파일: 값 크기로 짐작
  if (u.mass === 0 && u.length === 0) return value < 30 ? value * 1000 : value;
  return null;
}

/** 속성 정의가 붙은 제품 정의(PRODUCT_DEFINITION 또는 PRODUCT_DEFINITION_SHAPE를 거쳐), 아니면 0 */
function definitionPd(f: StepFile, id: number): number {
  const e = f.get(id);
  if (!e) return 0;
  if (e.type === 'PRODUCT_DEFINITION_SHAPE') return definitionPd(f, refId(e.args[2]));
  return e.type.startsWith('PRODUCT_DEFINITION') && !e.type.startsWith('PRODUCT_DEFINITION_SHAPE') && !e.type.startsWith('PRODUCT_DEFINITION_FORMATION') ? id : 0;
}

/** 552차: 속성 정의가 붙은 조립 자리(NEXT_ASSEMBLY_USAGE_OCCURRENCE — 바로 또는 그 PRODUCT_DEFINITION_SHAPE를 거쳐), 아니면 0. 전에는 자리에 붙은 속성을 말없이 버렸다 */
function occurrence(f: StepFile, id: number): number {
  const e = f.get(id);
  if (e?.type === 'PRODUCT_DEFINITION_SHAPE') return f.typeOf(refId(e.args[2])) === 'NEXT_ASSEMBLY_USAGE_OCCURRENCE' ? refId(e.args[2]) : 0;
  return e?.type === 'NEXT_ASSEMBLY_USAGE_OCCURRENCE' ? id : 0;
}

/**
 * 555차: 검증 속성 정의 하나의 값들 → 부피 · 겉넓이 · 무게중심(미터). 갈래는 이름 글이 아니라 단위의 차원(길이³ · 길이²)과 CARTESIAN_POINT로 가린다.
 * 제품 전체의 값이 아닌 것(따로 놓인 곡선 · 점 묶음, 젖는 넓이 등)과 단위를 모르는 값은 읽지 않는다(사용자 속성 줄에는 그대로 남는다)
 */
function shapeCheck(f: StepFile, label: string, reps: readonly number[]): ShapeCheck {
  const out: ShapeCheck = {};
  const whole = (s: string): boolean => !/curve|point set|cloud|independent|wetted|notional/i.test(s);
  if (!whole(label)) return out;
  for (const rid of reps) {
    const r = f.get(rid);
    const args = r?.parts ? r.parts.find((p) => p.args.length >= 3)?.args : r?.args;
    if (!args || !whole(text(args[0]))) continue;
    for (const id of refList(args[1])) {
      const e = f.get(id);
      if (e?.type === 'CARTESIAN_POINT' && whole(text(e.args[0]))) {
        const u = contextUnits(f, refId(args[2]));
        const p = Array.isArray(e.args[1]) ? e.args[1].map((x) => (num(x, NaN) * u.lengthMm) / 1000) : [];
        if (u.known && p.length === 3 && p.every(Number.isFinite)) out.center = p as [number, number, number];
        continue;
      }
      const v = itemValue(f, id);
      const m = v?.measure;
      const u = m?.unit ? siUnit(f, m.unit) : null;
      if (!m || !u || u.mass || !(m.value > 0) || !whole(v.name)) continue;
      if (u.length === 3) out.volume = m.value * u.factor;
      else if (u.length === 2) out.area = m.value * u.factor;
    }
  }
  return out;
}

/** 제품 정의 번호 → 속성. 조립 자리 번호(NEXT_ASSEMBLY_USAGE_OCCURRENCE)에는 그 자리에 붙은 속성만(553차 — 재질 · 밀도도. 부품 속성과는 atPlace가 합친다) */
export function readProductProps(f: StepFile): Map<number, StepProductProps> {
  const out = new Map<number, StepProductProps>();
  const get = (pd: number) => {
    let p = out.get(pd);
    if (!p) out.set(pd, (p = {}));
    return p;
  };
  // 제품·판·정의 설명
  const pdIds = f.idsOfType('PRODUCT_DEFINITION').concat(f.idsOfType('PRODUCT_DEFINITION_WITH_ASSOCIATED_DOCUMENTS'));
  for (const pd of pdIds) {
    const e = f.get(pd);
    if (!e) continue;
    const form = f.get(refId(e.args[2]));
    const prod = form ? f.get(refId(form.args[2])) : undefined;
    const desc = prod ? text(prod.args[2]) : '';
    const ver = form ? text(form.args[0]) : '';
    const def = text(e.args[1]);
    const name = prod ? text(prod.args[1]) || text(prod.args[0]) : '';
    if (desc && desc !== name) get(pd).description = desc;
    if (ver && ver !== '1' && ver !== name && ver.toLowerCase() !== 'none') get(pd).version = ver;
    if (def && def !== desc && def !== name && def.toLowerCase() !== 'design' && def.toLowerCase() !== 'part definition') get(pd).definition = def;
  }
  // 속성 정의 → 표현
  const reps = new Map<number, number[]>();
  for (const id of f.idsOfType('PROPERTY_DEFINITION_REPRESENTATION')) {
    const e = f.get(id);
    if (!e) continue;
    const pdef = refId(e.args[0]);
    const rep = refId(e.args[1]);
    if (!pdef || !rep) continue;
    let l = reps.get(pdef);
    if (!l) reps.set(pdef, (l = []));
    l.push(rep);
  }
  /** 555차: 한 제품에 다른 값이 둘 적힌 갈래(입체마다 적은 것 등)는 제품 전체와 견줄 수 없어 뺀다 */
  const unclear = new Set<string>();
  for (const id of f.idsOfType('PROPERTY_DEFINITION')) {
    const e = f.get(id);
    if (!e) continue;
    const own = definitionPd(f, refId(e.args[2]));
    const pd = own || occurrence(f, refId(e.args[2]));
    if (!pd) continue;
    const pname = text(e.args[0]);
    const pdesc = text(e.args[1]);
    if (own && /geometric[ _-]*validation/i.test(`${pname} ${pdesc}`)) {
      const got = shapeCheck(f, `${pname} ${pdesc}`, reps.get(id) ?? []);
      const have = (get(pd).check ??= {});
      for (const k of ['volume', 'area', 'center'] as const) {
        const v = got[k];
        if (v === undefined || unclear.has(`${pd} ${k}`)) continue;
        if (have[k] === undefined) Object.assign(have, { [k]: v });
        else if (String(have[k]) !== String(v)) {
          delete have[k];
          unclear.add(`${pd} ${k}`);
        }
      }
      if (!Object.keys(have).length) delete get(pd).check;
    }
    // 552차: 갈래 이름은 이름으로 쓰지 않는다 — 전에는 설명 칸이 「user defined attribute」이면 그 글이 모든 속성의 이름이 되고 진짜 이름(PROPERTY_DEFINITION.name)은 버려졌다
    const label = [pdesc, pname].map((s) => s.trim()).find((s) => s && !generic(s)) ?? '';
    const values: string[] = [];
    const names: string[] = [];
    let measure: { value: number; unit: number } | undefined;
    for (const rid of reps.get(id) ?? []) {
      const r = f.get(rid);
      if (!r) continue;
      const items = r.parts ? refList(r.parts.find((p) => p.args.length >= 3)?.args[1]) : refList(r.args[1]);
      for (const it of items) {
        const v = itemValue(f, it);
        if (!v || !v.value) continue;
        values.push(v.value);
        // 값의 이름(표현 항목의 name). 설명이 빈 항목은 이름이 곧 값이라 이름으로 치지 않는다
        const nm = v.name.trim();
        names.push(nm === v.value || generic(nm) ? '' : nm);
        if (v.measure && !measure) measure = v.measure;
      }
    }
    if (!values.length) continue;
    const p = get(pd);
    const key = `${pname} ${pdesc}`.toLowerCase();
    // 553차: 밀도로 읽지 못한 값(단위가 밀도가 아님 등)은 버리지 않고 아래 사용자 속성 줄로
    const rho = key.includes('density') && measure ? densityKgM3(f, measure.value, measure.unit) : null;
    if (key.includes('material') && key.includes('name')) p.material = values.join(', ');
    else if (rho) {
      p.density = rho;
      p.densityText = values[0];
    } else {
      // 552차: 정의에 이름이 없으면 값의 이름을, 한 정의에 이름이 다른 값이 여럿이면 값마다 한 줄로 「정의 · 값 이름」 — 전에는 값의 이름을 버려
      // 이름 없는 속성이 「user defined attribute」 줄로 겹치거나 뜻 모를 「10 mm, 20 mm」가 되었다
      const list = (p.items ??= []);
      const split = values.length > 1 && new Set(names).size === values.length && !names.includes('');
      if (split) values.forEach((v, i) => list.push([label && label !== names[i] ? `${label} · ${names[i]}` : names[i]!, v]));
      else list.push([label || (new Set(names).size === 1 ? names[0]! : '') || (pdesc || pname).trim(), values.join(', ')]);
    }
  }
  // AP214 재질 지정
  for (const id of f.idsOfType('MATERIAL_DESIGNATION')) {
    const e = f.get(id);
    if (!e) continue;
    const name = text(e.args[0]);
    if (!name) continue;
    for (const d of refList(e.args[1])) {
      const pd = definitionPd(f, d) || occurrence(f, d);
      if (pd && !get(pd).material) get(pd).material = name;
    }
  }
  for (const [pd, p] of out) if (!Object.keys(p).length) out.delete(pd);
  return out;
}

/**
 * 555차: 이은 문서(join.ts)의 부품 자리 속성 — 조립 파일이 적은 것에 부품 파일의 제품 속성을 합친다. 설명 · 판 · 정의는 조립에 적힌 것이 앞서고(부품 이름과 같은 차례),
 * 재질 · 밀도는 형상과 함께 온 부품 파일 것이 앞선다(둘을 섞지 않는다 — 다른 재질의 밀도가 되지 않게). 사용자 속성은 두 파일에 같은 줄이 있으면 한 번만
 */
export function joinProps(f: StepFile, props: Map<number, StepProductProps>): Map<number, StepProductProps> {
  for (const [a, { pd }] of f.joined?.stands ?? []) {
    const part = pd ? props.get(pd) : undefined;
    if (!part) continue;
    const { material, density, densityText, items, ...rest } = props.get(a) ?? {};
    const own = part.material || part.density ? {} : { ...(material ? { material } : {}), ...(density ? { density } : {}), ...(densityText ? { densityText } : {}) };
    const p: StepProductProps = { ...part, ...own, ...rest };
    if (items) {
      const has = new Set(part.items?.map((x) => x.join('\n')));
      p.items = [...(part.items ?? []), ...items.filter((x) => !has.has(x.join('\n')))];
    }
    props.set(a, p);
  }
  return props;
}

/**
 * 553차: 자리(조립 쓰임)에 붙은 속성을 부품 속성에 합친다 — 그 자리를 가장 좁게 가리킨 재질 · 밀도가 부품 것보다 앞서고(자리별 색 덮어쓰기와 같은 차례), 사용자 속성은 부품 것 뒤에.
 * 자리의 재질이 부품과 다른데 밀도가 없으면 부품 밀도를 쓰지 않는다(다른 재질의 밀도라 질량이 틀린다 — 모르는 것으로 두고 화면이 재질을 고르게 한다).
 * 전에는 자리의 재질 · 밀도가 사용자 속성 줄로만 보이고, 질량은 부품 밀도로 세거나 「파일에 밀도가 없습니다」였다
 */
export function atPlace(part: StepProductProps | undefined, at: StepProductProps | undefined): StepProductProps | undefined {
  if (!at) return part;
  const p: StepProductProps = { ...part, ...at };
  if (part?.items && at.items) p.items = [...part.items, ...at.items];
  if (at.density) {
    if (!at.densityText) delete p.densityText;
  } else if (at.material && at.material !== part?.material) {
    delete p.density;
    delete p.densityText;
  }
  return p;
}
