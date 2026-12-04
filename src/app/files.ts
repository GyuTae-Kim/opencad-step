/**
 * 파일 이름·주소 인자 다루기(순수 함수).
 */
import { kindName } from '../archive';

/** 예제 모형 파일 이름(예제 본문 sample.ts는 누를 때 받으므로 이름만 여기) */
export const SAMPLE_NAME = 'opencad-sample.stp';

/** 여는 확장자(소문자) */
export const STEP_EXTENSIONS = ['.stp', '.step', '.p21'] as const;

/** 열기 상자 accept(대소문자 모두 — 일부 휴대폰 브라우저는 대소문자를 가린다) */
export const STEP_ACCEPT = [...STEP_EXTENSIONS, ...STEP_EXTENSIONS.map((e) => e.toUpperCase())].join(',');

/** 압축 STEP 확장자(소문자): gzip(.stp.gz·.stpz) — 그리고 안에 STEP이 든 ZIP */
export const PACKED_EXTENSIONS = ['.stpz', '.gz', '.zip'] as const;

/** 열기 상자 accept(STEP과 압축 STEP, 대소문자 모두). .stp.gz는 끝 확장자 .gz로 고른다 */
export const OPEN_ACCEPT = [...STEP_EXTENSIONS, ...PACKED_EXTENSIONS].flatMap((e) => [e, e.toUpperCase()]).join(',');

/** 다른 웹페이지에 넣은 화면(iframe)이 부모 페이지에게서 받는 확장자(소문자) — 앱 정보 file_handlers와 같다. .stp.gz는 끝 확장자 .gz로 고른다 */
export const EMBED_ACCEPT: readonly string[] = [...STEP_EXTENSIONS, ...PACKED_EXTENSIONS];

/** 압축 STEP일 수 있는 이름인지(.stpz·.stp.gz·.zip 등, 대소문자 무시 — 340차: 보이지 않는 글자·끝 빈칸을 뺀 판정 이름 archive.ts kindName으로) */
export function isPackedStepName(name: string): boolean {
  const n = kindName(name).toLowerCase();
  return PACKED_EXTENSIONS.some((e) => n.endsWith(e));
}

/** 이 앱이 이름만 보고 열어 볼 파일인지(STEP·압축 STEP) */
export function isOpenableName(name: string): boolean {
  return isStepName(name) || isPackedStepName(name);
}

/** 확장자가 STEP인지(대소문자 무시 — 340차: 판정 이름 kindName으로, 여럿 가운데 고르기 firstFile이 쓴다) */
export function isStepName(name: string): boolean {
  const n = kindName(name).toLowerCase();
  return STEP_EXTENSIONS.some((e) => n.endsWith(e));
}

/** 경로·주소의 마지막 이름(쿼리·해시 뺌, % 풀기) */
export function baseName(path: string): string {
  const clean = path.split(/[?#]/)[0] ?? '';
  const last = clean.split(/[\\/]/).filter(Boolean).pop() ?? '';
  try {
    return decodeURIComponent(last);
  } catch {
    return last;
  }
}

/** 확장자 뺀 이름(그림 저장 이름 등) */
export function stemName(name: string): string {
  const b = baseName(name) || name;
  const i = b.lastIndexOf('.');
  return i > 0 ? b.slice(0, i) : b;
}

export interface StartQuery {
  /** ?open=<주소>(같은 출처만) — 풀어 둔 절대 주소 */
  open: string | null;
  /** ?open 값이 있었지만 받아들이지 않은 이유(302차: 빈 값·빈칸도) */
  openError: string | null;
  /** ?sample — 예제 바로 열기 */
  sample: boolean;
  /** ?recent=<id> — 최근 문서(공유 받기로 넣은 파일) 바로 열기(302차: 빈 값이면 빈 글 — 없음이 아니다) */
  recent: string | null;
  /** ?share-error=<까닭> — 공유 받기 실패(no-file·too-big·store, 302차: 빈 값이면 빈 글) */
  shareError: string | null;
}

/** ?open 주소가 다른 사이트일 때(넘겨진 끝 주소도 — app.ts openUrl) */
export const OPEN_SAME_SITE = '?open 주소는 이 페이지와 같은 사이트의 파일만 열 수 있습니다.';

/**
 * 시작 주소 인자 읽기. `?open=`은 이 페이지와 같은 출처(http·https)의 주소만 받는다
 * (다른 사이트 파일을 몰래 받아 오지 않게). `?sample`은 값과 관계없이 예제를 연다.
 * 302차: 알아본 이름(open·recent·share-error)은 빈 값도 있는 것으로 — 전에는 없음과 같아 링크가 알림 없이 아무 일도 하지 않았고 한 번 쓰는 인자는 주소에 남았다
 */
export function parseStartQuery(search: string, pageHref: string): StartQuery {
  const q = new URLSearchParams(search);
  const out: StartQuery = { open: null, openError: null, sample: q.has('sample'), recent: q.get('recent'), shareError: q.get('share-error') };
  const raw = q.get('open')?.trim();
  if (raw === '') out.openError = '?open 주소가 비어 있습니다.';
  else if (raw) {
    const url = sameOriginUrl(raw, pageHref);
    if (url) out.open = url;
    else out.openError = OPEN_SAME_SITE;
  }
  return out;
}

/** 상대·절대 주소를 풀어 같은 출처(http·https)면 절대 주소, 아니면 null */
export function sameOriginUrl(raw: string, pageHref: string): string | null {
  let page: URL;
  let url: URL;
  try {
    page = new URL(pageHref);
    url = new URL(raw, page);
  } catch {
    return null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  if (url.origin !== page.origin) return null;
  return url.href;
}

/** 한 번 쓰고 지울 시작 인자(?recent·?share-error)를 뺀 주소 */
export function withoutOnceParams(href: string): string {
  const u = new URL(href);
  u.searchParams.delete('recent');
  u.searchParams.delete('share-error');
  return u.pathname + (u.searchParams.toString() ? `?${u.searchParams}` : '') + u.hash;
}
