/**
 * 레이어: PRESENTATION_LAYER_ASSIGNMENT(name, description, assigned_items)와 레이어를 가리키는 INVISIBILITY.
 * 이름이 같은 배정은 한 레이어로 합친다. 배정된 것이 양식 항목(STYLED_ITEM)이면 그 대상도 레이어에 넣는다.
 */
import { refId, refList, text, type StepFile } from './part21';

export interface LayerDef {
  name: string;
  description: string;
  /** INVISIBILITY가 레이어를 가리키면 false */
  visible: boolean;
}

export interface LayerIndex {
  layers: LayerDef[];
  /** 개체(형상 항목·표현·사상 항목·양식 대상) → 그 개체가 든 레이어 번호들(파일 차례 — 513차: 한 개체가 여러 레이어에 들 수 있다, 전에는 처음 배정된 것 하나) */
  layerOf: Map<number, number[]>;
}

const STYLED = new Set(['STYLED_ITEM', 'OVER_RIDING_STYLED_ITEM', 'CONTEXT_DEPENDENT_OVER_RIDING_STYLED_ITEM']);

export function readLayers(f: StepFile): LayerIndex {
  const layers: LayerDef[] = [];
  const layerOf = new Map<number, number[]>();
  const put = (it: number, li: number): void => {
    const own = layerOf.get(it);
    if (own) own.push(li);
    else layerOf.set(it, [li]);
  };
  const ids = f.idsOfType('PRESENTATION_LAYER_ASSIGNMENT');
  if (!ids.length) return { layers, layerOf };
  const byName = new Map<string, number>();
  const assignmentLayer = new Map<number, number>();
  for (const id of ids) {
    const e = f.get(id);
    if (!e || e.parts) continue;
    // 이름 없는 배정은 STEP 번호(#n — 화면 언어와 상관없는 파일 글, 저장된 보기 꼴). 209차: 전에는 앱 낱말 「레이어 #n」이 파일 글 칸에 들어가 다른 언어에서 한국어로 남았다
    const name = text(e.args[0]) || `#${id}`;
    let li = byName.get(name);
    if (li === undefined) {
      li = layers.length;
      byName.set(name, li);
      layers.push({ name, description: text(e.args[1]), visible: true });
    } else if (!layers[li]!.description) layers[li]!.description = text(e.args[1]);
    assignmentLayer.set(id, li);
    for (const it of refList(e.args[2])) {
      put(it, li);
      const t = f.typeOf(it);
      if (STYLED.has(t)) {
        const target = refId(f.get(it)?.args[2]);
        if (target) put(target, li);
      }
    }
  }
  // 양식 항목과 그 대상이 함께 들거나 이름이 같은 배정 둘에 들면 같은 레이어가 겹친다
  for (const [it, own] of layerOf) if (own.length > 1) layerOf.set(it, [...new Set(own)]);
  for (const id of f.idsOfType('INVISIBILITY')) {
    const e = f.get(id);
    if (!e) continue;
    for (const r of refList(e.args[0])) {
      const li = assignmentLayer.get(r);
      if (li !== undefined) layers[li]!.visible = false;
    }
  }
  return { layers, layerOf };
}
