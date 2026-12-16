/**
 * 보이기 상태(순수, DOM 없음): 나무의 눈 단추(사용자가 숨긴 항목)·레이어 켜고 끄기·PMI 켜고 끄기를 함께 따져
 * 항목(그물·선 묶음) 하나가 보이는지 정한다. 격리(이것만 보기)는 그 밖의 항목을 모두 숨긴다. 뷰어에는 결과만 setItemVisible로 넘긴다
 * 513차: 한 항목이 여러 레이어에 들 수 있다(ISO 10303-46) — 든 레이어가 모두 켜져야 보인다(하나라도 끄면 숨김: 같은 규격 invisibility 「elements assigned to a layer … shall not be
 * presented」, Creo 「even if they are also on the displayed layers」). 전에는 처음 배정된 레이어 하나로만 켜고 꺼져 다른 레이어 상자는 아무 일도 하지 않았다
 * 512차: "부품별 보이기"도 여기서 — 같은 이름 부품의 눈을 한꺼번에 켜고 끄는 것과 같다(전에는 뷰어의 묶음(group) 보이기라 눈으로 켜도 보이지 않았다).
 */

/** 레이어에 들지 않은 항목의 가짜 레이어 번호("레이어 없음") */
export const NO_LAYER = -1;
const LOOSE: readonly number[] = [NO_LAYER];

export class Visibility {
  /** 나무 눈 단추로 숨긴 항목 */
  readonly userHidden = new Set<string>();
  /** 끈 레이어 번호(NO_LAYER = 레이어 없음) */
  readonly layerHidden = new Set<number>();
  /** 하나씩 끈 PMI 선 묶음 */
  readonly pmiHidden = new Set<string>();
  /** PMI 모두 끄기 */
  pmiOff = false;
  /** 격리(이것만 보기): 있으면 이 항목들만 보인다(다른 켜고 끄기와 함께 따진다) */
  isolated: Set<string> | null = null;

  constructor(
    /** 항목 → 든 레이어 번호들 */
    readonly layersOf: ReadonlyMap<string, readonly number[]>,
    /** PMI 선 묶음 id */
    readonly pmiIds: ReadonlySet<string>,
    /** 레이어가 있는 문서인지(없으면 레이어 끄기를 따지지 않는다) */
    readonly hasLayers: boolean,
  ) {}

  /** 항목이 든 레이어 번호들(없으면 NO_LAYER 하나) */
  layers(id: string): readonly number[] {
    return this.layersOf.get(id) ?? LOOSE;
  }

  /** 든 레이어 가운데 꺼진 것이 있는지 */
  private layerOff(id: string): boolean {
    return this.hasLayers && this.layerHidden.size > 0 && this.layers(id).some((l) => this.layerHidden.has(l));
  }

  /** 항목이 보이는지(눈 단추·레이어·PMI 모두) */
  visible(id: string): boolean {
    if (this.isolated && !this.isolated.has(id)) return false;
    if (this.userHidden.has(id)) return false;
    if (this.layerOff(id)) return false;
    if (this.pmiIds.has(id) && (this.pmiOff || this.pmiHidden.has(id))) return false;
    return true;
  }

  /** 보이지 않는 까닭(보이면 null): 'user' | 'layer' | 'pmi' */
  hiddenBy(id: string): 'user' | 'layer' | 'pmi' | 'isolate' | null {
    if (this.isolated && !this.isolated.has(id)) return 'isolate';
    if (this.userHidden.has(id)) return 'user';
    if (this.layerOff(id)) return 'layer';
    if (this.pmiIds.has(id) && (this.pmiOff || this.pmiHidden.has(id))) return 'pmi';
    return null;
  }

  /** 레이어 켜고 끄기 */
  setLayer(layer: number, on: boolean): void {
    if (on) this.layerHidden.delete(layer);
    else this.layerHidden.add(layer);
  }

  layerOn(layer: number): boolean {
    return !this.layerHidden.has(layer);
  }

  /** 사용자 숨김(눈 단추) */
  setUser(ids: readonly string[], on: boolean): void {
    for (const id of ids) {
      if (on) this.userHidden.delete(id);
      else this.userHidden.add(id);
    }
  }

  /**
   * 항목 하나가 켜져 있는지(PMI 탭·부품별 보이기 상자 — 511차: 「숨기기」(H·작업 메뉴)로 숨긴 것도 꺼짐. 전에는 상자가 켜진 채 보이지 않았다).
   * 512차: 격리 중이면 격리에 든 것만 켜짐. 레이어·PMI 모두 끄기는 제 칸이 따로 있어 보지 않는다
   */
  on(id: string): boolean {
    return !this.userHidden.has(id) && !this.pmiHidden.has(id) && (!this.isolated || this.isolated.has(id));
  }

  /**
   * 512차: 사용자가 켠 것(눈·부품별·PMI 상자·저장된 보기·숨긴 것의 격리)을 보이게 한다 — 숨김과 PMI 끔을 풀고, 격리 중이면 격리에 더한다(격리가 늘었으면 true).
   * any(모델 트리 눈 — 마디는 하나라도 보이면 켜짐): 하나라도 격리에 들었으면 더하지 않는다(조립 줄의 눈을 껐다 켜도 격리는 그대로). 끈 레이어는 그대로(알림)
   */
  show(ids: readonly string[], any = false): boolean {
    for (const id of ids) {
      this.userHidden.delete(id);
      this.pmiHidden.delete(id);
    }
    const iso = this.isolated;
    if (!iso || (any && ids.some((id) => iso.has(id)))) return false;
    const n = iso.size;
    for (const id of ids) iso.add(id);
    return iso.size > n;
  }

  /** PMI 하나 켜고 끄기(511차: 켜면 「숨기기」로 숨긴 것도 푼다 — 전에는 상자·「표현 PMI 보이기」·저장된 보기로 되돌릴 수 없었다) */
  setPmi(id: string, on: boolean): void {
    if (on) this.show([id]);
    else this.pmiHidden.add(id);
  }
}
