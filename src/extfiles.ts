/**
 * 554차: 형상이 다른 파일에 있는 부품(외부 참조) — 조립 하나를 「조립 파일 + 부품 파일 여럿」으로 낸 파일에서 어느 부품의 형상이 어느 파일에 있는지 읽는다.
 * 파일 이름만 알린다 — 그 파일을 찾거나 파일이 가리킨 주소로 요청을 보내지 않는다.
 *
 * 읽는 꼴(근거: OCCT STEPConstruct_ExternRefs.cxx와 ISO 10303-21 셋째 판의 REFERENCE 절을 읽음 — MBx-IF 외부 참조 권고는 PDF라 읽지 못했다):
 * - (가) 표현의 외부 정의: PROPERTY_DEFINITION(…, #문서 파일) ← PROPERTY_DEFINITION_REPRESENTATION(…, #부품의 표현)
 * - (나) 부품에 붙인 문서: APPLIED_DOCUMENT_REFERENCE · CC_DESIGN_SPECIFICATION_REFERENCE(#문서, …, (#제품 정의)). 문서가 DOCUMENT이면 DOCUMENT_PRODUCT_EQUIVALENCE로
 *   이은 판의 PRODUCT_DEFINITION_WITH_ASSOCIATED_DOCUMENTS가 든 문서 파일
 * - (다) 부품의 정의가 스스로 문서를 듦: PRODUCT_DEFINITION_WITH_ASSOCIATED_DOCUMENTS(AP203 — DOCUMENT_TYPE 'cad_filename')
 * - (라) 셋째 판: 부품의 제품 정의가 REFERENCE 절의 바깥 개체(#n=<파일#조각>;)
 * (나) · (다)는 도면 · 사양서에도 쓰므로 3D 형상 파일로 보이는 것(확장자 · 적힌 형식 · 'cad_filename')만 센다.
 */
import { bidiEdges } from './archive';
import { OUTSIDE } from './messages';
import { isA, partOf, refId, refList, StepTyped, text, type StepEntity, type StepFile, type StepValue } from './part21';

/** 부품의 형상이 든 파일 */
export interface ExternalFile {
  /** 파일 이름(경로는 뺀 것) */
  name: string;
  /** 파일에 적힌 위치(경로 · 주소) — 이름과 다를 때만 */
  at?: string;
}

/** 3D 형상 파일 확장자(STEP · 다른 중립 형식 · CAD 원본, Creo의 「.prt.3」 꼴도) */
const SHAPE_FILE =
  /\.(stp|step|p21|stpz|stpx|stpxz|ifc|igs|iges|jt|sat|sab|x_t|x_b|xmt_txt|xmt_bin|prt|asm|par|psm|sldprt|sldasm|ipt|iam|catpart|catproduct|cgr|3dxml|model|3dm|3ds|dwg|dxf|skp|f3d|fcstd|brep|brp|stl|obj|3mf|ply|wrl|vrml|prc)(\.gz|\.\d+)?$/i;

const str = (v: StepValue | undefined): string => (v instanceof StepTyped ? str(v.value) : text(v)).trim();
const baseName = (s: string): string => s.replace(/[\\/]+$/, '').replace(/^.*[\\/]/, '');

/** 이름과 위치 → 파일. 이름 칸에 경로가 들었으면 경로는 위치로 */
function fileOf(name: string, where: string): ExternalFile | null {
  const n = baseName(name) || baseName(where);
  if (!n) return null;
  const at = [where, name].find((s) => s && s !== n && !/^[.\\/]+$/.test(s));
  return at ? { name: n, at } : { name: n };
}

/** 셋째 판 REFERENCE 절의 주소 → 파일(같은 파일의 조각 「#이름」이면 null). 이름은 %20 등을 푼다 */
export function uriFile(uri: string): ExternalFile | null {
  const path = uri.replace(/#.*$/s, '').replace(/\?.*$/s, '');
  let name = baseName(path);
  try {
    name = decodeURIComponent(name);
  } catch {
    /* 깨진 % 꼴은 적힌 대로 */
  }
  return name ? (path === baseName(path) ? { name } : { name, at: uri }) : null;
}

/** 문서 개체를 읽는 것들(문서가 없는 파일이면 null — 대개의 파일) */
function documents(f: StepFile) {
  const ids = ['DOCUMENT_FILE', 'DOCUMENT', 'DOCUMENT_WITH_CLASS'].flatMap((t) => f.idsOfType(t));
  if (!ids.length) return null;
  /** 문서 → 딸린 외부 식별(이름 · 위치) */
  const named = new Map<number, [string, string]>();
  for (const t of ['APPLIED_EXTERNAL_IDENTIFICATION_ASSIGNMENT', 'CC_DESIGN_EXTERNAL_IDENTIFICATION_ASSIGNMENT'])
    for (const id of f.idsOfType(t)) {
      const e = f.get(id);
      if (!e || e.parts) continue;
      // assigned_id가 비었거나 「#」로 시작하면 EXTERNAL_SOURCE의 글이 이름(OCCT와 같은 차례)
      const src = str(f.get(refId(e.args[2]))?.args[0]);
      const own = str(e.args[0]);
      for (const x of refList(e.args[3])) if (!named.has(x)) named.set(x, [!own || own.startsWith('#') ? src : own, src.startsWith('#') ? '' : src]);
    }
  /** 문서에 적힌 형식 글(「document format」 표현의 값들) */
  const format = (doc: number): string => {
    let out = '';
    for (const p of propsOf.get(doc) ?? []) for (const r of repsOf.get(p) ?? []) for (const it of refList(f.get(r)?.args[1])) out += ` ${str(f.get(it)?.args[1])}`;
    return out;
  };
  const propsOf = new Map<number, number[]>();
  const repsOf = new Map<number, number[]>();
  const push = (m: Map<number, number[]>, k: number, v: number) => {
    const l = m.get(k);
    if (l) l.push(v);
    else m.set(k, [v]);
  };
  const isDoc = new Set(ids);
  for (const id of f.idsOfType('PROPERTY_DEFINITION')) {
    const d = refId(f.get(id)?.args[2]);
    if (isDoc.has(d)) push(propsOf, d, id);
  }
  const wanted = new Set([...propsOf.values()].flat());
  for (const t of ['PROPERTY_DEFINITION_REPRESENTATION', 'SHAPE_DEFINITION_REPRESENTATION'])
    for (const id of f.idsOfType(t)) {
      const e = f.get(id);
      if (e && wanted.has(refId(e.args[0]))) push(repsOf, refId(e.args[0]), refId(e.args[1]));
    }
  /** 문서 하나 → 파일(sure: 형상이 든 것이 분명하면 확장자를 보지 않는다) */
  const read = (doc: number, sure: boolean): ExternalFile | null => {
    const e: StepEntity | undefined = f.get(doc);
    if (!e || !(isA(e, 'DOCUMENT_FILE') || isA(e, 'DOCUMENT') || isA(e, 'DOCUMENT_WITH_CLASS'))) return null;
    const a = e.parts ? (partOf(e, 'DOCUMENT')?.args ?? []) : e.args;
    const [n, where] = named.get(doc) ?? ['', ''];
    const kind = str(f.get(refId(a[3]))?.args[0]);
    const file = fileOf(n || str(a[0]) || str(a[1]), where);
    if (!file) return null;
    return sure || SHAPE_FILE.test(file.name) || /^cad_filename$/i.test(kind) || /\b(STEP|ISO[ -]?10303)/i.test(format(doc)) ? file : null;
  };
  return { ids, propsOf, repsOf, read, push };
}

/** 파일이 가리키는 문서 파일 이름 모두(ZIP 안에서 조립 파일을 가리는 데 쓴다 — job.ts) */
export function documentFileNames(f: StepFile): string[] {
  const d = documents(f);
  const out = new Set<string>();
  for (const id of d?.ids ?? []) {
    const x = d!.read(id, true);
    if (x) out.add(x.name);
  }
  for (const uri of f.references.values()) {
    const x = uriFile(uri);
    if (x) out.add(x.name);
  }
  return [...out];
}

/** 제품 정의 → 형상이 든 파일들. ownerOf는 표현이 어느 제품 정의의 것인지(같은 좌표로 이은 표현도) */
export function readExternalFiles(f: StepFile, ownerOf: (rep: number) => number | undefined): Map<number, ExternalFile[]> {
  const out = new Map<number, ExternalFile[]>();
  const add = (pd: number | undefined, x: ExternalFile | null) => {
    if (!pd || !x) return;
    const l = out.get(pd);
    if (!l) out.set(pd, [x]);
    else if (!l.some((o) => o.name === x.name)) l.push(x);
  };
  for (const [id, uri] of f.references) add(id, uriFile(uri));
  const d = documents(f);
  if (!d) return out;
  // (가)
  for (const [doc, props] of d.propsOf) for (const p of props) for (const r of d.repsOf.get(p) ?? []) add(ownerOf(r), d.read(doc, true));
  const associated = f.idsOfType('PRODUCT_DEFINITION_WITH_ASSOCIATED_DOCUMENTS');
  const docsOf = (pd: number): number[] => refList(f.get(pd)?.args[4]);
  /** 판 → 문서를 든 제품 정의 */
  const byForm = new Map<number, number[]>();
  for (const pd of associated) d.push(byForm, refId(f.get(pd)?.args[2]), pd);
  // (나)
  /** 문서 → 그 문서를 나타내는 제품의 판 */
  const formation = new Map<number, number[]>();
  for (const id of f.idsOfType('DOCUMENT_PRODUCT_EQUIVALENCE')) {
    const e = f.get(id);
    if (e) d.push(formation, refId(e.args[2]), refId(e.args[3]));
  }
  for (const t of ['APPLIED_DOCUMENT_REFERENCE', 'CC_DESIGN_SPECIFICATION_REFERENCE'])
    for (const id of f.idsOfType(t)) {
      const e = f.get(id);
      if (!e || e.parts) continue;
      const doc = refId(e.args[0]);
      const via = (formation.get(doc) ?? []).flatMap((form) => (byForm.get(form) ?? []).flatMap(docsOf));
      const files = (via.length ? via : [doc]).map((x) => d.read(x, false));
      for (const x of refList(e.args[2])) if (f.typeOf(x).startsWith('PRODUCT_DEFINITION')) for (const file of files) add(x, file);
    }
  // (다)
  for (const pd of associated) for (const x of docsOf(pd)) add(pd, d.read(x, false));
  return out;
}

const isolated = (s: string): string => `\u2068${bidiEdges(s)}\u2069`;

/** 부품마다 파일 이름 → 경고 한 줄(이름은 모두 — 정보 탭이 길면 「전체 값 보기」로) */
export function outsideWarning(parts: readonly { name: string; files: readonly ExternalFile[] }[]): string {
  return `${OUTSIDE}${parts.length}종은 그리지 못했습니다 — 그 파일을 따로 여십시오. 부품 → 파일: ${parts.map((p) => `${isolated(p.name)} → ${p.files.map((x) => isolated(x.name)).join(' · ')}`).join(', ')}`;
}
