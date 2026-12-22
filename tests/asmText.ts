/** 형상이 다른 파일에 있는 부품을 놓은 조립과 그 부품 파일의 합성 STEP 글(555차 join555에서 옮김 — 556차 공유 받기 · 부품 파일 더하기 시험과 함께 쓴다) */
import { cube, StepText } from './stepText';

export type Part = { pd: number; rep: number; origin: number };
export type V3 = [number, number, number];
const SR = 'SHAPE_REPRESENTATION';

/** 부품 하나짜리 파일 */
export const part = (name: string, size: number, unit: 'mm' | 'inch' = 'mm', touch: (w: StepText, p: Part, ctx: number) => void = () => {}): StepText => {
  const w = new StepText();
  const c = w.context(unit);
  touch(w, w.product(name, [cube(w, size).solid], c), c);
  return w;
};
/** 형상 없이 파일만 가리키는 부품 */
export const away = (w: StepText, ctx: number, name: string, file: string, at = file): Part => {
  const p = w.product(name, [], ctx, SR);
  const doc = w.add('DOCUMENT_FILE', `'${file}','','',#${w.add('DOCUMENT_TYPE', `''`)},'',$`);
  w.add('APPLIED_EXTERNAL_IDENTIFICATION_ASSIGNMENT', `'${file}',#${w.add('IDENTIFICATION_ROLE', `'external document id and location',$`)},#${w.add('EXTERNAL_SOURCE', `IDENTIFIER('${at}')`)},(#${doc})`);
  w.add('PROPERTY_DEFINITION_REPRESENTATION', `#${w.add('PROPERTY_DEFINITION', `'external definition','',#${doc}`)},#${p.rep}`);
  w.add('APPLIED_DOCUMENT_REFERENCE', `#${doc},'',(#${p.pd})`);
  return p;
};
/** 부품들을 자리에 놓은 조립. 자리는 원점과 x축(z는 위) */
export const assembly = (w: StepText, ctx: number, name: string, parts: readonly [Part, V3, V3?][]): Part => {
  const at = parts.map(([, o, x]) => (x ? w.add('AXIS2_PLACEMENT_3D', `'',#${w.pt(o)},#${w.dir([0, 0, 1])},#${w.dir(x)}`) : w.ax2(o)));
  const root = w.product(name, at, ctx, SR);
  parts.forEach(([p], i) => w.place(root, p, at[i]!, `${name}-${i + 1}`));
  return { ...root, origin: w.ax2([0, 0, 0]) };
};
export const asm = (name: string, make: (w: StepText, ctx: number) => readonly [Part, V3, V3?][], unit: 'mm' | 'inch' = 'mm'): StepText => {
  const w = new StepText();
  const c = w.context(unit);
  assembly(w, c, name, make(w, c));
  return w;
};
