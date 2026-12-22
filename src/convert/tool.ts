/**
 * STEP STL 변환 쪽 화면의 몸(DWG 앱 도구 쪽 convert/tool.ts와 같은 꼴): 쪽 HTML의 정적 틀(설정 고르기·끌어 놓기·결과 칸)에 붙어 결과 목록과 상태 글만 만든다.
 * 제목·안내·자주 묻는 질문은 HTML에 그대로 있다(검색에 잡히게 — 스크립트로 그리지 않는다). 설정·결과 줄의 요약은 ToolSpec이 준다.
 *
 * - 설정 고르기: 목록이 있는 동안 다른 설정을 고르면 「다시 …」 단추(#cv-rerun)가 보인다(화살표 키로 고르기만 바꿔도 다시 처리하지 않게 — 누를 때만).
 * - 파일 넣기: 고르기 단추·끌어 놓기(쪽 어디든). 차례로 처리한다(queue.ts). 목록 하나는 설정 하나(queue.target) — 처음 넣을 때 고른 설정.
 * - 결과: 파일마다 진행·완료·실패(앱 열기 오류와 같은 안내 — rules.ts), 내려받기. 「모두 ZIP으로 받기」는 다 끝난 뒤에(같은 이름은 「이름(2)」).
 * - 화면 글은 한국어 원문이고 번역층(app/i18n.ts)이 화면 언어로 옮긴다. 파일 이름·크기는 translate="no" 마디에 따로 둔다.
 * - 알림: 상태 칸(role=status, 처음부터 빈 채 붙어 있음)은 시작과 끝만 알린다(파일마다 알리지 않는다). 오류 칸(role=alert)은 ZIP 실패만.
 */
import { beginOpen, type ExportFormat, trackExport } from 'opencad-site-kit/analytics';
import { h } from '../app/dom';
import { formatBytes } from '../app/format';
import { failReason, MEMORY_ANY } from '../app/protocol';
import { warningNodes } from '../app/warnparts';
import type { FileAdmit, FileQueue, Job, QueueHooks } from './queue';
import { BIG_FILE_BYTES, type Failure, zipEntryNames } from './rules';
import { buildZip, ZIP_TOO_LARGE } from './zip';

/** 결과: 내려받을 Blob과 저장 이름 */
export interface ToolResult {
  blob: Blob;
  name: string;
}

/** 쪽마다 다른 것 */
export interface ToolSpec<T, R extends ToolResult> {
  /** 쪽 이름(쪽 HTML과 어긋난 개발 오류 글) */
  page: string;
  /** 차례 만들기 — 화면이 고리(그리기·방문 통계)를 준다 */
  queue(hooks: QueueHooks<R>, admit?: FileAdmit): FileQueue<T, R>;
  /** 읽기 전 거르기(앞부분만 보고 STEP이 아닌 파일) */
  admit?: FileAdmit;
  /** 지금 고른 설정 */
  selected(): T;
  /** 두 설정이 같은가(목록의 설정과 다르면 「다시 …」 단추) */
  same(a: T, b: T): boolean;
  /** 설정 칸의 입력(바뀌면 「다시 …」 단추를 다시 본다). 「설정 바꾸기」가 고른 것으로 초점을 옮긴다 */
  inputs: readonly HTMLInputElement[];
  /** 결과 칸 제목(글 조각 — 옮길 낱말은 마디를 나눈다) */
  title(target: T): (string | Node)[];
  /** 결과 줄의 옮기는 요약(「삼각형 1,234 · 단위 mm」 — 화면 언어 꼴 수라 언어를 바꾸면 다시 쓴다) */
  summary?(result: R): string;
  /** 결과 줄의 옮기지 않는 글(크기 — 화면 언어 꼴이라 언어를 바꾸면 다시 쓴다) */
  meta(result: R): string;
  /** 523차: 결과 줄 밑 알림(옮기는 글 — 줄마다 안내 마디 하나, 자르지 않는다). 없으면 빈 배열. 524차: 해석기 경고 줄이면 까닭 목록을 조각마다 마디로(정보 탭과 같은 warningNodes) */
  notes?(result: R): readonly string[];
  /** 「모두 ZIP으로 받기」 파일 이름 */
  zipName(target: T): string;
  /** 방문 통계의 내보낸 형식(통계에 갈래가 없는 형식이면 null — 남기지 않는다) */
  format(target: T): ExportFormat | null;
  /** 다시 처리·목록 비우기로 돌던 일을 버릴 때(워커의 해석을 멈춘다 — 결과는 차례가 이미 버린다) */
  abort?(): void;
  /** 기다리는 파일을 다 돌았을 때(워커를 놓는다) */
  idle?(): void;
}

export interface FileTool<T, R extends ToolResult> {
  readonly queue: FileQueue<T, R>;
  dispose(): void;
}

interface Row {
  li: HTMLLIElement;
  nameId: string;
  /** 요약(옮김)·글(옮기지 않음) */
  sum: HTMLElement;
  sep: HTMLElement;
  meta: HTMLElement;
  state: HTMLElement;
  action: HTMLElement;
  extra: HTMLElement;
  /** 그린 상태(바뀔 때만 칸을 다시 만든다 — 진행은 막대 값만) */
  shown?: Job<unknown>['state'];
  bar?: HTMLProgressElement;
  /** 큰 파일 안내(크기 글 — 화면 언어를 바꾸면 다시 쓴다) */
  note?: HTMLElement;
}

/** 마지막으로 쓴 원문(번역층이 옮긴 뒤의 보이는 글과 견주지 않는다) */
const written = new WeakMap<HTMLElement, string>();
/** 원문이 바뀔 때만 쓴다(진행마다 같은 글을 다시 넣어 번역층·화면 낭독기를 깨우지 않게) */
function setText(el: HTMLElement, text: string): void {
  if (written.get(el) === text) return;
  written.set(el, text);
  el.textContent = text;
}

/** 쪽 HTML의 칸(없으면 쪽 HTML과 어긋난 개발 오류 — 화면 글이 아니다) */
export function need<T extends Element>(root: ParentNode, selector: string, page: string): T {
  const el = root.querySelector<T>(selector);
  if (!el) throw new Error(`${page}: missing ${selector}`);
  return el;
}

/** 내려받기(숨은 링크 — 앱 내보내기 app.ts deliver와 같은 길. 글 없는 링크가 화면 낭독기 목록에 남지 않게 숨긴다) */
function saveBlob(blob: Blob, name: string): void {
  const a = h('a', { href: URL.createObjectURL(blob), download: name, hidden: true });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

/** 파일 끝 확장자(방문 통계 file_format — 이름 자체는 보내지 않는다) */
const extOf = (name: string): string => name.split('.').pop() ?? 'other';

/** 엔진·브라우저의 날 글(한글 없음 — 영어 예외 글)은 원문 언어 마디로(번역층이 건드리지 않고 화면 낭독기가 영어로 읽게) */
const raw = (text: string): Record<string, string> => (/[가-힣]/.test(text) ? {} : { lang: 'en', translate: 'no' });

export function mountFileTool<T, R extends ToolResult>(root: HTMLElement, spec: ToolSpec<T, R>): FileTool<T, R> {
  const get = <E extends Element>(selector: string) => need<E>(root, selector, spec.page);
  const rerunBox = get<HTMLElement>('#cv-rerun-box');
  const rerun = get<HTMLButtonElement>('#cv-rerun');
  const drop = get<HTMLElement>('#cv-drop');
  const pick = get<HTMLButtonElement>('#cv-pick');
  const input = get<HTMLInputElement>('#cv-input');
  const status = get<HTMLElement>('#cv-status');
  const results = get<HTMLElement>('#cv-results');
  const title = get<HTMLElement>('#cv-results-title');
  const change = get<HTMLButtonElement>('#cv-change');
  const list = get<HTMLUListElement>('#cv-files');
  const alert = get<HTMLElement>('#cv-alert');
  const zip = get<HTMLButtonElement>('#cv-zip');
  const more = get<HTMLButtonElement>('#cv-more');
  const clear = get<HTMLButtonElement>('#cv-clear');
  const rows = new Map<number, Row>();
  let zipping = false;

  const announce = (text: string) => {
    status.textContent = text;
  };

  const queue = spec.queue(
    {
      // 파일 하나가 열기 하나(방문 통계) — 해석은 됐지만 바꿀 면이 없는 것은 열기는 됐다
      begin: (job) => {
        const attempt = beginOpen('local', extOf(job.file.name));
        return (failure?: Failure) => (failure && !failure.opened ? attempt.error(failure.kind) : attempt.success());
      },
      change: (job) => (job ? paint(job) : paintAll()),
      idle: () => {
        paintActions();
        spec.idle?.();
        const n = queue.jobs.length;
        if (!n) return;
        const done = queue.jobs.filter((j) => j.state === 'done').length;
        if (done === n) announce(`파일 ${n}개를 모두 변환했습니다.`);
        else if (!done) announce(`파일 ${n}개를 모두 변환하지 못했습니다.`);
        else announce(`파일 ${n}개 가운데 ${done}개를 변환했고 ${n - done}개는 변환하지 못했습니다.`);
      },
    },
    spec.admit,
  );

  // ---- 설정 고르기
  const paintPicker = () => {
    rerunBox.hidden = !queue.jobs.length || spec.same(spec.selected(), queue.target);
  };

  // ---- 결과 목록
  function rowOf(job: Job<R>): Row {
    let row = rows.get(job.id);
    if (row) return row;
    const nameId = `cv-file-${job.id}`;
    const sum = h('span', {});
    const sep = h('span', {});
    const meta = h('span', { translate: 'no' });
    const state = h('div', { class: 'cv-file-state' });
    const action = h('div', { class: 'cv-file-action' });
    const extra = h('div', { class: 'cv-file-extra' });
    const li = h('li', { class: 'cv-file' }, h('div', { class: 'cv-file-main' }, h('span', { class: 'cv-file-name', id: nameId, translate: 'no' }, job.file.name), h('span', { class: 'cv-file-meta' }, sum, sep, meta)), state, action, extra);
    row = { li, nameId, sum, sep, meta, state, action, extra };
    rows.set(job.id, row);
    return row;
  }

  function failureLines(f: Failure): HTMLElement[] {
    const out = [h('p', { class: 'cv-file-error' }, f.message)];
    if (f.hint) out.push(h('p', { class: 'cv-file-hint', ...raw(f.hint) }, f.hint));
    if (f.detail) out.push(h('p', { class: 'cv-file-hint', ...raw(f.detail) }, f.detail));
    return out;
  }

  function paint(job: Job<R>): void {
    const row = rowOf(job);
    if (!row.li.isConnected) list.append(row.li);
    row.li.dataset.state = job.state;
    const r = job.result;
    // 수·크기 글은 화면 언어 꼴(독일어 「1,5 MB」·「12.345」) — 화면 언어를 바꾸면 languagechange가 다시 부른다
    const sum = r ? (spec.summary?.(r) ?? '') : '';
    setText(row.sum, sum);
    setText(row.sep, sum ? ' · ' : '');
    setText(row.meta, r ? spec.meta(r) : formatBytes(job.file.size));
    if (row.shown !== job.state) {
      row.shown = job.state;
      row.bar = undefined;
      row.note = undefined;
      if (job.state === 'waiting') row.state.replaceChildren(h('span', {}, '기다리는 중'));
      else if (job.state === 'working') {
        row.bar = h('progress', { max: '1', value: '0', 'aria-labelledby': row.nameId });
        row.state.replaceChildren(h('span', {}, '변환하는 중…'), row.bar);
      } else if (job.state === 'done') row.state.replaceChildren(h('span', { class: 'cv-ok' }, '완료'));
      else row.state.replaceChildren(h('span', { class: 'cv-err' }, '변환하지 못함'));
      if (job.state === 'done') {
        const save = h('button', { type: 'button', class: 'btn', 'aria-describedby': row.nameId }, '내려받기');
        save.addEventListener('click', () => download(job));
        row.action.replaceChildren(save);
      } else row.action.replaceChildren();
      const extra: HTMLElement[] = [];
      // 큰 파일은 미리 알린다(크기로 막지 않는다). 글은 아래에서 쓴다
      if ((job.state === 'waiting' || job.state === 'working') && job.file.size > BIG_FILE_BYTES) extra.push((row.note = h('p', { class: 'cv-file-note' })));
      if (job.state === 'failed' && job.failure) extra.push(...failureLines(job.failure));
      // 523차: 다 바꾼 파일의 알림(STEP 여럿 든 ZIP), 524차: 해석기 경고 — 앱 열기 정보 탭 경고와 같은 글. 까닭 목록(삼각화하지 못한 면)은 정보 탭처럼 조각마다 마디라
      // 번역층이 까닭도 옮긴다(한 마디면 틀 「…({2})」의 자리 값으로 한국어가 남는다)
      if (job.state === 'done' && job.result) for (const n of spec.notes?.(job.result) ?? []) extra.push(h('p', { class: 'cv-file-note' }, ...warningNodes(n)));
      row.extra.replaceChildren(...extra);
    }
    if (row.note) setText(row.note, `큰 파일(${formatBytes(job.file.size)})이라 변환하는 데 시간이 걸리고 메모리를 많이 씁니다. 다른 탭을 닫아 두면 좋습니다.`);
    if (row.bar) row.bar.value = job.progress;
    paintActions();
  }

  function paintAll(): void {
    const ids = new Set(queue.jobs.map((j) => j.id));
    for (const [id, row] of rows)
      if (!ids.has(id)) {
        row.li.remove();
        rows.delete(id);
      }
    for (const j of queue.jobs) paint(j);
    results.hidden = !queue.jobs.length;
    title.replaceChildren(...spec.title(queue.target));
    paintPicker();
    paintActions();
  }

  function paintActions(): void {
    zip.disabled = zipping || queue.active || !queue.jobs.some((j) => j.state === 'done');
  }

  const track = (t: T): void => {
    const f = spec.format(t);
    if (f) trackExport(f);
  };

  function download(job: Job<R>): void {
    if (!job.result) return;
    saveBlob(job.result.blob, job.result.name);
    track(queue.target);
  }

  async function zipAll(): Promise<void> {
    const done = queue.jobs.filter((j): j is Job<R> & { result: R } => j.state === 'done' && !!j.result);
    if (!done.length || zipping) return;
    const target = queue.target;
    zipping = true;
    paintActions();
    alert.textContent = '';
    announce('ZIP 파일을 만드는 중…');
    try {
      const names = zipEntryNames(done.map((j) => j.result.name));
      const entries = [];
      // 하나씩 읽는다(Blob을 한꺼번에 풀지 않는다)
      for (const [i, j] of done.entries()) entries.push({ name: names[i]!, data: new Uint8Array(await j.result.blob.arrayBuffer()) });
      saveBlob(await buildZip(entries), spec.zipName(target));
      track(target);
      announce('ZIP 파일을 만들었습니다.');
    } catch (e) {
      announce('');
      const reason = failReason(e);
      alert.textContent = e instanceof Error && e.message === ZIP_TOO_LARGE ? ZIP_TOO_LARGE : reason === MEMORY_ANY ? MEMORY_ANY : 'ZIP 파일을 만들지 못했습니다.';
    } finally {
      zipping = false;
      paintActions();
    }
  }

  function addFiles(files: File[]): void {
    if (!files.length) return;
    alert.textContent = '';
    // 목록이 비었으면 지금 고른 설정으로 시작한다(목록이 있으면 그 설정 — 바꾸려면 「다시 …」)
    if (!queue.jobs.length) queue.target = spec.selected();
    // 「더」는 돌고 있는 목록에 더할 때만 — 「목록 비우기」 뒤 앞 파일의 멈춘 일(바이트 읽기·변환기 받기 — cancel이 닿지 않음)이
    // 아직 풀리지 않아 차례가 돌아도 빈 목록에 넣은 것이다(487차)
    const running = queue.jobs.length > 0 && queue.active;
    queue.add(files);
    announce(running ? `파일 ${files.length}개를 더 넣었습니다.` : `파일 ${files.length}개를 변환합니다.`);
  }

  // ---- 사건
  const off = new AbortController();
  const on = <K extends keyof HTMLElementEventMap>(el: EventTarget, type: K, fn: (ev: HTMLElementEventMap[K]) => void) => el.addEventListener(type, fn as EventListener, { signal: off.signal });
  for (const el of spec.inputs) on(el, 'change', paintPicker);
  on(rerun, 'click', () => {
    queue.rerun(spec.selected());
    // 돌던 해석은 멈춘다(그 결과는 차례가 이미 버렸다 — 다음 파일은 새 설정으로)
    spec.abort?.();
    announce(`파일 ${queue.jobs.length}개를 변환합니다.`);
    // 단추가 사라지니 초점을 결과 제목 옆 단추로(초점이 문서 처음으로 가지 않게)
    change.focus();
  });
  on(pick, 'click', () => input.click());
  on(more, 'click', () => input.click());
  // 끌어 놓는 칸의 빈 곳을 눌러도 고르기(단추는 키보드·화면 낭독기 길)
  on(drop, 'click', (ev) => {
    if (ev.target instanceof Element && ev.target.closest('.cv-drop') === drop && !ev.target.closest('button')) input.click();
  });
  on(input, 'change', () => {
    const files = [...(input.files ?? [])];
    // 같은 파일을 다시 고를 수 있게 비운다
    input.value = '';
    addFiles(files);
  });
  on(change, 'click', () => {
    // 고른 설정 단추로(첫 고르기 묶음 — 없으면 첫 칸)
    // 초점을 옮기면 브라우저가 그 칸을 보이는 곳으로 굴린다(앱처럼 따로 굴리지 않는다 — 282차 화면 자판)
    (spec.inputs.find((x) => x.checked) ?? spec.inputs[0])?.focus();
  });
  on(zip, 'click', () => void zipAll());
  on(clear, 'click', () => {
    queue.clear();
    spec.abort?.();
    alert.textContent = '';
    announce('목록을 비웠습니다.');
    // 목록 칸이 숨으니 초점을 파일 고르기 단추로
    pick.focus();
  });
  // 쪽 어디에 놓아도 받는다(브라우저가 파일을 열어 쪽을 떠나지 않게)
  const carriesFiles = (ev: DragEvent) => !!ev.dataTransfer && [...ev.dataTransfer.types].includes('Files');
  let depth = 0;
  const doc = root.ownerDocument;
  on(doc, 'dragenter', (ev: DragEvent) => {
    if (!carriesFiles(ev)) return;
    ev.preventDefault();
    depth++;
    drop.classList.add('drag');
  });
  on(doc, 'dragover', (ev: DragEvent) => {
    if (!carriesFiles(ev)) return;
    ev.preventDefault();
    ev.dataTransfer!.dropEffect = 'copy';
  });
  on(doc, 'dragleave', (ev: DragEvent) => {
    if (!carriesFiles(ev) || --depth > 0) return;
    depth = 0;
    drop.classList.remove('drag');
  });
  on(doc, 'drop', (ev: DragEvent) => {
    if (!carriesFiles(ev)) return;
    ev.preventDefault();
    depth = 0;
    drop.classList.remove('drag');
    addFiles([...(ev.dataTransfer?.files ?? [])]);
  });
  // 화면 언어를 바꾸면 수·크기 글(독일어 「12.345」·「1,5 MB」)을 다시 쓴다
  on(root, 'languagechange' as keyof HTMLElementEventMap, () => queue.jobs.forEach(paint));

  paintPicker();
  pick.disabled = false;
  return {
    queue,
    dispose: () => off.abort(),
  };
}
