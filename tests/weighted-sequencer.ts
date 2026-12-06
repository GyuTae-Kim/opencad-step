import { readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { BaseSequencer, type TestSpecification } from 'vitest/node';

/**
 * CI 8차(시험 조각 고르게 — DWG·DXF CI 2차와 같은 꼴): CI 시험 작업이 `vitest run --shard=i/n`으로 시험 파일을 러너 여럿에 나눠 돈다.
 * 기본 나눔은 파일 경로 해시로 같은 수씩이라 무거운 파일이 한 조각에 몰릴 수 있어,
 * 앞 CI 실행에서 잰 파일 시간(`tests/shard-weights.json`, ms)에 파일마다 여는 비용(PER_FILE_MS — transform·import 어림)을 더해
 * 무거운 파일부터 지금 가장 가벼운 조각에 넣는다. 모든 조각이 같은 표·같은 파일 목록으로 같은 나눔을 셈하므로 겹치거나 빠지는 파일이 없다.
 * 표에 없는 새 파일은 표의 가운데 값으로 본다. 조각을 쓰지 않는 실행(`npm test`·`npx vitest run`)에는 닿지 않는다.
 * 표를 새로 만들 때: CI 시험 조각 기록의 「✓ tests/… (N tests) Xms」 줄에서 파일·ms를 모은다.
 */
const PER_FILE_MS = 600;

export class WeightedSequencer extends BaseSequencer {
  override async shard(files: TestSpecification[]): Promise<TestSpecification[]> {
    const shard = this.ctx.config.shard;
    if (!shard) return files;
    const load = new Array<number>(shard.count).fill(0);
    const out: TestSpecification[] = [];
    for (const item of this.heavyFirst(files)) {
      let k = 0;
      for (let i = 1; i < load.length; i++) if (load[i]! < load[k]!) k = i;
      load[k] = load[k]! + item.w;
      if (k === shard.index - 1) out.push(item.spec);
    }
    return out;
  }

  /**
   * 369차(SKP 372차 꼴 — 조각 안 차례): 조각을 쓰는 실행에서 조각 안 차례도 나눔과 같은 무게 큰 것부터. 결과 캐시가 없는 CI에서 vitest 기본 차례(BaseSequencer.sort)는
   * 파일 바이트 큰 것부터라, 바이트는 작고 느린 파일이 조각 맨 끝에 돌았다 — #410~#412 PR 실행 셋의 가장 늦은 조각 가운데 #412(3/5)는 fuzz(CI 4.7초)가 맨 끝에
   * 혼자 1.8초, #411(4/5)은 merging(7.8초)·polecap(3.7초)이 맨 끝 넷 안(혼자 돈 꼬리는 0.04초), #410(5/5)은 꼬리 없음. 그 조각 파일 시간으로 흉내 낸 조각 창
   * (일꾼 3·파일마다 여는 비용 150 ms)은 −2.0 · −1.7 · +0.0초. 나눔(어느 파일이 어느 조각)은 그대로. 조각을 쓰지 않는 실행(npm test·로컬 vitest — 결과 캐시로
   * 실패한 것·느린 것부터)은 vitest 기본 차례 그대로. tests/order369가 본다
   */
  override async sort(files: TestSpecification[]): Promise<TestSpecification[]> {
    if (!this.ctx.config.shard) return super.sort(files);
    return this.heavyFirst(files).map((item) => item.spec);
  }

  /** 파일마다 무게(표 값 — 표에 없으면 표의 가운데 값) + PER_FILE_MS, 무거운 것부터(같으면 경로 사전 차례) */
  private heavyFirst(files: TestSpecification[]): { spec: TestSpecification; key: string; w: number }[] {
    const root = this.ctx.config.root;
    const weights = JSON.parse(readFileSync(join(root, 'tests', 'shard-weights.json'), 'utf8')) as Record<string, number>;
    const known = Object.values(weights).sort((a, b) => a - b);
    const fallback = known.length ? known[Math.floor(known.length / 2)]! : 0;
    return files
      .map((spec) => {
        const key = relative(root, spec.moduleId).split('\\').join('/');
        return { spec, key, w: (weights[key] ?? fallback) + PER_FILE_MS };
      })
      .sort((a, b) => b.w - a.w || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  }
}
