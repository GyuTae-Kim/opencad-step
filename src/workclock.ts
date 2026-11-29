/**
 * 264차: 일한 시간만 세는 시계 — 워커 계산의 시간 한도(질량 속성 적분 propsjob.ts MassPropsJob·겹친 부피 app/overlap.ts overlapVolumes).
 * 잠자기·다른 앱으로 떠나 프로세스가 멈춘 동안에도 performance.now가 가는 브라우저가 있어(iOS 등 — 탭만 숨기면 워커는 그대로 돈다),
 * 한 걸음(면 하나·쌍 하나) 사이에 멈춘 틈이 들면 그 틈이 한도를 다 써 남은 일을 「시간 한도」로 끝냈다(남은 입체는 삼각형 값, 남은 쌍은 부피 없음 — 화면에 그렇다고 알림).
 * 잇단 두 읽기 사이를 0~WORK_STEP_MAX_MS로 잘라 더한다 — 한 걸음은 보통 ms 단위라 센 시간이 전과 같고, 그보다 오래 걸리는 무거운 걸음도 그만큼은 세어
 * 한도는 그대로 일을 끊는다. 거꾸로 가는 시계(performance가 없을 때의 Date.now 대체 — 사용자가 시계를 돌림)는 0으로
 */
export const WORK_STEP_MAX_MS = 1000;

/** 바탕 시계 base(ms)를 감싼 시계: 부를 때마다 앞 부름 뒤 걸린 시간을 0~WORK_STEP_MAX_MS로 잘라 더한 값(차이만 쓴다) */
export function workClock(base: () => number): () => number {
  let last = base();
  let t = 0;
  return () => {
    const n = base();
    t += Math.min(Math.max(n - last, 0), WORK_STEP_MAX_MS);
    last = n;
    return t;
  };
}
