/**
 * 파일 이름·주소 인자 다루기(순수 함수).
 */
import { resolveOpenUrl, type OpenUrlRefusal } from 'opencad-site-kit/open-url';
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

/**
 * 352차(주소 열기 ①): 받은 파일 이름 — 서버가 준 이름(Content-Disposition의 filename*·filename) > 넘겨진 끝 주소 > 준 주소의 끝(% 풂).
 * 머리 값은 바이트가 latin1 글자로 오므로 날 UTF-8 filename은 다시 풀고(못 풀면 그대로), 경로 나눔 앞·제어 글자는 걷고,
 * 끝이 빈 주소(…/ — 전에는 호스트·폴더 이름이 문서 이름)는 다음 후보로. 다 비면 빈 글
 */
export function downloadName(disposition: string | null, ...urls: (string | undefined)[]): string {
  const ext = /filename\*\s*=\s*([^']*)'[^']*'([^;\s]+)/i.exec(disposition ?? '');
  const m = /filename\s*=\s*(?:"((?:[^"\\]|\\.)*)"|([^;]+))/i.exec(disposition ?? '');
  const raw = m?.[1]?.replace(/\\(.)/g, '$1') ?? m?.[2]?.trim();
  for (const n of [ext && extValue(ext[1]!, ext[2]!), raw && decoded(escape(raw), raw), ...urls.map((u) => (u && !/\/$/.test(u.split(/[?#]/)[0]!) ? baseName(u) : ''))]) {
    const v = n?.split(/[\\/]/).pop()!.replace(/[\x00-\x1f\x7f]/g, '').trim();
    if (v) return v;
  }
  return '';
}

/**
 * 531차: filename*(RFC 8187 ext-value — 문자 집합 ' 언어 ' %바이트)를 그 문자 집합 이름대로 푼다. 전에는 이름을 보지 않고 UTF-8로만 풀어 ISO-8859-1 이름(RFC 5987 3.2는 받는 쪽이
 * 반드시, 그것을 대신한 RFC 8187 3.2.2는 옛 코드와 맞추려고 권함)은 버리고 ISO-8859-1이라 적은 UTF-8 바이트는 UTF-8로 읽었다. 이름은 브라우저가 아는 문자 집합 이름
 * (TextDecoder — ISO-8859-1은 windows-1252)으로 읽고, 모르는 이름 · 문법 밖(따옴표로 싼 값 · 빈 이름) · 깨진 % · 못 푸는 바이트면 버린다(RFC 8187 3.2.1 — 버림도 받아들일 수 있는 처리)
 */
function extValue(charset: string, value: string): string {
  if (/%(?![0-9a-f]{2})|[^\x00-\xff]/i.test(value)) return '';
  try {
    return new TextDecoder(charset, { fatal: true }).decode(Uint8Array.from(unescape(value), (c) => c.charCodeAt(0)));
  } catch {
    return '';
  }
}

/** % 풀기(깨졌으면 bad) */
function decoded(s: string, bad: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return bad;
  }
}

/** STEP · 압축 STEP 확장자(끝 빈칸 · 보이지 않는 글자까지 — 판정 이름 archive.ts kindName이 빼는 글자). .stp.gz는 둘을 함께 */
const STEP_TAIL = /(?:\.(?:stp|step|p21)(?:\.gz)?|\.stpz|\.gz|\.zip)[\s\u00ad\u061c\u180e\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff]*$/i;

/**
 * 확장자 뺀 이름(그림 저장 · STL · OBJ · CSV · 분해 손질 파일 이름 — 문서 이름에서, STL 변환 쪽 저장 이름 convert/rules.ts outputName도).
 * 523차: 문서 이름은 파일 이름이라(주소로 연 문서도 downloadName이 이미 푼 끝 이름) 주소로 읽지 않는다 — 전에는 baseName이 「#」 · 「?」 뒤를 떼고 %를 풀어
 * 「Bracket#2.step」이 「Bracket.stl」, 「My%20Part.stp」가 「My Part.stl」로 나갔다(변환 쪽은 원래 이름 그대로). STEP · 압축 STEP 확장자는 함께 뗀다(「a.stp.gz」 → 「a」 —
 * 전에는 「a.stp.stl」). 경로 나눔(/ \) 앞은 뗀다
 */
export function stemName(name: string): string {
  const b = name.replace(/^.*[\\/]/, '');
  if (STEP_TAIL.test(b)) return b.replace(STEP_TAIL, '');
  const i = b.lastIndexOf('.');
  return i > 0 ? b.slice(0, i) : b;
}

export interface StartQuery {
  /** ?open=<주소> — 받아들인 절대 주소(opencad-site-kit/open-url resolveOpenUrl: 같은 사이트, 또는 다른 사이트의 https — GitHub 파일 쪽은 원본 파일 주소) */
  open: string | null;
  /** 다른 사이트 파일이면 그 사이트 이름(host — 받기 전에 확인 창으로 보인다), 같은 사이트면 null */
  openSite: string | null;
  /** 다른 사이트 파일이면 링크에 적힌 파일 주소(절대 — GitHub 파일 쪽 주소면 그 쪽): 받지 못했을 때 「원래 주소 열기」가 연다. 같은 사이트면 null */
  openPage: string | null;
  /** ?open 값이 있었지만 받아들이지 않은 이유(302차: 빈 값·빈칸도) */
  openError: string | null;
  /** ?sample — 예제 바로 열기 */
  sample: boolean;
  /** ?recent=<id> — 최근 문서(공유 받기로 넣은 파일) 바로 열기(302차: 빈 값이면 빈 글 — 없음이 아니다) */
  recent: string | null;
  /** ?recent=<id>를 여럿 — 556차: 공유 받기로 함께 넘긴 파일들(둘 이상일 때만 있음 — 조립과 부품 파일이면 잇는다) */
  recents?: string[];
  /** ?share-error=<까닭> — 공유 받기 실패(no-file·store, 302차: 빈 값이면 빈 글; too-big은 530차 앞 판 서비스 워커만 — 이제 크기로 거절하지 않음) */
  shareError: string | null;
  /** ?files=<수> — 530차: 공유 받기로 넘긴 파일 수(서비스 워커가 여럿이면 붙인다 — 둘 이상인 정수일 때만 있음) */
  files?: number;
}

/** 같은 사이트에서 시작한 ?open 주소가 다른 사이트로 넘겨졌을 때(app.ts openUrl — 넘겨진 끝 주소 검사 openUrlFinalAllowed) */
export const OPEN_SAME_SITE = '?open 주소는 이 페이지와 같은 사이트의 파일만 열 수 있습니다.';

/**
 * 파일 주소를 받지 않은 까닭 글(?open=과 시작 화면 「주소로 열기」가 같은 글 — 빈 값만 입구마다 다르다: ?open은 「비어 있습니다」, 주소로 열기는 「넣으십시오」).
 * 다른 사이트의 http 주소(insecure)는 https만, 주소 안 사용자 이름·암호(credentials)는 받지 않는다(opencad-site-kit/open-url)
 */
export const OPEN_REFUSED: Record<OpenUrlRefusal, string> = {
  empty: '파일 주소를 넣으십시오.',
  invalid: '파일 주소를 읽지 못했습니다.',
  scheme: 'http·https 주소의 파일만 열 수 있습니다.',
  insecure: '다른 사이트의 파일은 https 주소만 열 수 있습니다.',
  credentials: '사용자 이름·암호가 든 주소는 열 수 없습니다.',
};

/**
 * 시작 주소 인자 읽기. `?open=`은 opencad-site-kit/open-url 규칙(resolveOpenUrl): 같은 사이트 파일은 지금처럼 바로 열고, 다른 사이트의 https 파일은
 * openSite(사이트 이름)를 두어 앱이 받기 전에 확인 창으로 묻는다(사용자가 고른 뒤에만 받는다). `?sample`은 값과 관계없이 예제를 연다.
 * 302차: 알아본 이름(open·recent·share-error)은 빈 값도 있는 것으로 — 전에는 없음과 같아 링크가 알림 없이 아무 일도 하지 않았고 한 번 쓰는 인자는 주소에 남았다
 */
export function parseStartQuery(search: string, pageHref: string): StartQuery {
  const q = new URLSearchParams(search);
  const out: StartQuery = { open: null, openSite: null, openPage: null, openError: null, sample: q.has('sample'), recent: q.get('recent'), shareError: q.get('share-error') };
  const recents = q.getAll('recent');
  if (recents.length > 1) out.recents = recents;
  const files = Number(q.get('files'));
  if (Number.isSafeInteger(files) && files > 1) out.files = files;
  const raw = q.get('open');
  if (raw === null) return out;
  const t = resolveOpenUrl(raw, pageHref);
  if (t.ok) {
    out.open = t.url;
    if (t.crossOrigin) {
      out.openSite = t.host;
      out.openPage = new URL(raw.trim(), pageHref).href;
    }
  } else out.openError = t.reason === 'empty' ? '?open 주소가 비어 있습니다.' : OPEN_REFUSED[t.reason];
  return out;
}

/**
 * 한 번 쓰고 지울 시작 인자(?recent·?share-error, 530차 ?files)를 뺀 주소. names를 주면 그 인자들을 — 다른 사이트 파일 열기를 취소하면 ?open도 지운다
 * (새로 고쳐도 같은 확인 창이 다시 뜨지 않게, 앱의 한 번 쓰는 인자 규칙과 같은 길)
 */
export function withoutOnceParams(href: string, names: readonly string[] = ['recent', 'share-error', 'files']): string {
  const u = new URL(href);
  for (const n of names) u.searchParams.delete(n);
  return u.pathname + (u.searchParams.toString() ? `?${u.searchParams}` : '') + u.hash;
}
