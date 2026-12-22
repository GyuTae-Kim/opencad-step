/** 같은 float32 점에 같은 번호를 주는 표(모서리 꺾은선과 면 삼각형은 같은 점을 나눠 쓴다) */
export class Points {
  private slot: Int32Array;
  private f = new Float32Array(3);
  private u = new Uint32Array(this.f.buffer);
  private at: Uint32Array;
  n = 0;
  constructor(max: number) {
    let c = 16;
    while (c < max * 2) c *= 2;
    this.slot = new Int32Array(c).fill(-1);
    this.at = new Uint32Array(max * 3);
  }
  /** 점 번호. add가 아니고 없으면 -1 */
  id(p: Float32Array, i: number, add = false): number {
    const { f, u, slot, at } = this;
    // -0과 0은 같은 점
    for (let k = 0; k < 3; k++) f[k] = p[i + k]! + 0;
    const m = slot.length - 1;
    let h = Math.imul(u[0]!, 0x9e3779b1) ^ Math.imul(u[1]!, 0x85ebca6b) ^ Math.imul(u[2]!, 0xc2b2ae35);
    h ^= h >>> 15;
    for (let s = h & m; ; s = (s + 1) & m) {
      const q = slot[s]!;
      if (q < 0) {
        if (!add) return -1;
        at.set(u, this.n * 3);
        return (slot[s] = this.n++);
      }
      if (at[q * 3] === u[0] && at[q * 3 + 1] === u[1] && at[q * 3 + 2] === u[2]) return q;
    }
  }
}
