/**
 * 그래픽 문맥 잃음·되찾음 안내(코어 0.25.0 onContextLost·onContextRestore — viewerkit.ts 조각에 든다, 첫 화면 JS 밖).
 *
 * GPU나 그 드라이버가 다시 시작되거나 휴대폰에서 탭을 오래 숨겼다 돌아오면 브라우저가 3D 보기의 그래픽 문맥을 거둔다.
 * 그동안 코어는 화면을 다시 그리지 않으므로(멈춘 그림 또는 빈 화면) 잃으면 되찾을 때까지 남는 안내를 띄우고,
 * 되찾으면(코어가 장면·덧그림·단면 테두리를 스스로 다시 올린 뒤) 그 안내를 거두고 짧게 알린다.
 * 앱은 코어의 놓기 선택(setScene의 release)을 쓰지 않으므로 되찾을 때 다시 줄 배열이 없다(need는 늘 빈 목록).
 */
import type { Viewer3d } from 'opencad-viewer3d';

/** 알림을 띄우고 닫는 함수를 돌려주는 곳(앱의 toast — keep이면 알림 칸 한도에 밀리지 않음, 144차) */
export type ContextToast = (msg: string, kind: 'info' | 'warn', ms: number, keep?: boolean) => () => void;

/** 잃은 동안 남겨 두는 안내의 시간(ms) — 되찾으면 거둔다. setTimeout 한도(약 24.8일) 안 */
const LOST_MS = 24 * 60 * 60 * 1000;
/** 잃은 뒤 이 시간(ms) 안에 되찾지 못하면 할 일 안내를 더한다(491차 — SKP 480과 같은 10초) */
const STUCK_MS = 10 * 1000;

export const CONTEXT_LOST_MESSAGE = '그래픽 장치가 다시 시작되어 3D 화면을 잠시 그리지 못합니다 — 되찾으면 바로 다시 그립니다.';
export const CONTEXT_RESTORED_MESSAGE = '3D 화면을 다시 그렸습니다.';
export const CONTEXT_STUCK_MESSAGE = '3D 화면을 아직 되찾지 못했습니다 — 계속 이대로면 페이지를 새로 고친 뒤 파일을 다시 여십시오.';

/**
 * 뷰어의 문맥 잃음·되찾음에 안내를 단다. 잃음이 거듭 와도 안내는 하나이고, 되찾음 알림은 잃음 안내를 띄운 뒤에만 띄운다.
 * 297차: 떠 있는 안내(잃음이든 되찾음이든)는 늘 하나 — 새 안내 전에 앞 것을 닫는다. 전에는 되찾음 알림을 쥐지 않아 잃고 되찾기가 빠르게 되풀이되면
 * 「다시 그렸습니다」가 쌓여(알림 칸 한도 셋을 채워 읽던 알림을 밀어내고 거듭 읽힘) 다시 잃은 동안에도 남았다.
 * 491차: WebGL 규격의 되돌림 단계(「Await a restorable drawing buffer」)에는 기한이 없어 되찾음이 끝내 오지 않을 수 있다 — 잃은 뒤 10초 안에
 * 되찾지 못하면 할 일 안내(info — 잃음 경고는 그대로 둠)를 더하고, 잃을 때마다 새 시계·되찾거나 듣기를 풀면 시계와 안내를 거둔다.
 * 전에는 되찾음이 오지 않으면 「되찾으면 바로 다시 그립니다」만 남아 할 일을 알 수 없었다.
 * 돌려준 함수는 듣기를 풀고 남은 안내를 닫는다(뷰어를 없애면 코어가 알림을 모두 푼다)
 */
export function watchGraphicsContext(v: Pick<Viewer3d, 'onContextLost' | 'onContextRestore'>, toast: ContextToast): () => void {
  let close: (() => void) | null = null;
  /** 할 일 안내 닫기와 그 10초 시계(491차) */
  let closeHint: (() => void) | null = null;
  let hintTimer: ReturnType<typeof setTimeout> | undefined;
  const dropHint = (): void => {
    clearTimeout(hintTimer);
    hintTimer = undefined;
    closeHint?.();
    closeHint = null;
  };
  /** 잃음 안내를 띄운 뒤 되찾기 전 */
  let lost = false;
  const offLost = v.onContextLost(() => {
    close?.();
    dropHint();
    lost = true;
    // 되찾을 때까지 남기는 안내라 잃은 동안 다른 알림(저장 오류 등)이 쌓여도 한도로 빼지 않는다(144차)
    close = toast(CONTEXT_LOST_MESSAGE, 'warn', LOST_MS, true);
    hintTimer = setTimeout(() => {
      hintTimer = undefined;
      if (lost) closeHint = toast(CONTEXT_STUCK_MESSAGE, 'info', LOST_MS, true);
    }, STUCK_MS);
  });
  const offRestore = v.onContextRestore(() => {
    if (!lost) return;
    lost = false;
    dropHint();
    close?.();
    close = toast(CONTEXT_RESTORED_MESSAGE, 'info', 3500);
  });
  return () => {
    offLost();
    offRestore();
    dropHint();
    close?.();
    close = null;
  };
}
