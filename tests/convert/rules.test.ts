/**
 * STEP STL 변환 쪽의 순수 규칙(src/convert/rules.ts)과 ZIP 쓰기(src/convert/zip.ts):
 * 설정 고르기·곡면 품질 값(앱 표시 설정과 같은 값)·저장 이름(앱 내보내기와 같은 다듬기)·ZIP 안 이름·결과 줄 단위 글,
 * 실패 안내(앱 열기 오류와 같은 글 — 열기 앞 거르기 admitFile은 app.ts openFile과 같은 판정), 쓴 ZIP을 앱의 ZIP 읽개(archive.ts)로 다시 읽기.
 */
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { STEP_XML_MESSAGE, zipEntries, zipEntryData } from '../../src/archive';
import { QUALITY_OPTIONS } from '../../src/app/display';
import { IFC_MESSAGE } from '../../src/app/protocol';
import {
  admitFile,
  BIG_FILE_BYTES,
  convertFailure,
  DEFAULT_TARGET,
  emptyFailure,
  LOAD_FAILED_HINT,
  MakerGone,
  MeshEmpty,
  meshFailure,
  meshTarget,
  NO_FACES,
  NO_GEOMETRY,
  ONLY_STEP,
  OPEN_FAILED,
  outputName,
  qualityOptions,
  targetOptions,
  readFailure,
  unitText,
  zipEntryNames,
  zipFileName,
} from '../../src/convert/rules';
import { buildZip, ZIP_TOO_LARGE } from '../../src/convert/zip';
import { cube, StepText } from '../stepText';

const ROOT = join(__dirname, '../..');
const enc = (s: string) => new TextEncoder().encode(s);
/** 이름과 앞 바이트만 가진 파일(slice를 몇 번 불렀는지 센다) */
const fileOf = (name: string, bytes: Uint8Array) => {
  const f = { name, sliced: 0, slice: (a?: number, b?: number) => (f.sliced++, new Blob([bytes.slice(a, b) as BlobPart])) };
  return f;
};

describe('설정·이름', () => {
  it('설정 고르기: 모르는 값은 처음 값(STL·보통), 곡면 품질은 앱 표시 설정과 같은 삼각화 값', () => {
    expect(DEFAULT_TARGET).toEqual({ format: 'stl', quality: 'normal' });
    expect(meshTarget(undefined, undefined)).toEqual(DEFAULT_TARGET);
    expect(meshTarget('obj', 'fine')).toEqual({ format: 'obj', quality: 'fine' });
    expect(meshTarget('ply', 'finest')).toEqual(DEFAULT_TARGET);
    // 552차: 숨긴 형상도 넣기 — 켰을 때만 칸이 생기고 해석 선택에 든다
    expect([meshTarget('stl', 'normal', true), meshTarget('stl', 'normal', false)]).toEqual([{ format: 'stl', quality: 'normal', hidden: true }, DEFAULT_TARGET]);
    expect([targetOptions(DEFAULT_TARGET), targetOptions(meshTarget('stl', 'fine', true))]).toEqual([QUALITY_OPTIONS.normal, { ...QUALITY_OPTIONS.fine, hidden: true }]);
    expect(qualityOptions('normal')).toBe(QUALITY_OPTIONS.normal);
    expect(qualityOptions('fine')).toBe(QUALITY_OPTIONS.fine);
    expect(QUALITY_OPTIONS.fine).toEqual({ tolerance: 0.0003, angleTolerance: 10 });
  });

  it('저장 이름: STEP·압축 확장자를 떼고 .stl·.obj, 경로는 끝 이름만, 바꿀 글자·예약 이름·빈 줄기는 앱 내보내기와 같게', () => {
    expect(outputName('bracket.stp', 'stl')).toBe('bracket.stl');
    expect(outputName('Bracket.STEP', 'obj')).toBe('Bracket.obj');
    expect(outputName('asm.p21', 'stl')).toBe('asm.stl');
    expect(outputName('asm.stp.gz', 'stl')).toBe('asm.stl');
    expect(outputName('asm.STPZ', 'stl')).toBe('asm.stl');
    expect(outputName('pack.zip', 'obj')).toBe('pack.obj');
    expect(outputName('C:\\work\\부품 1.stp', 'stl')).toBe('부품 1.stl');
    // 끝 빈칸·보이지 않는 글자가 붙은 확장자도 뗀다(판정 이름 kindName과 같은 글자)
    expect(outputName('a.stp \u200b', 'stl')).toBe('a.stl');
    expect(outputName('a<b>.stp', 'stl')).toBe('a_b_.stl');
    expect(outputName('con.stp', 'stl')).toBe('_con.stl');
    expect(outputName('.stp', 'stl')).toBe('model.stl');
    // 523차: 앱 내보내기와 같은 함수(app/files.ts stemName) — STEP이 아닌 확장자도 운영 체제가 보는 확장자 하나를 바꾼다(전에는 이 쪽만 「notes.txt.stl」)
    expect(outputName('notes.txt', 'stl')).toBe('notes.stl');
    expect(['Bracket#2.stp.gz', 'My%20Part.step', 'a?b.p21'].map((n) => outputName(n, 'obj'))).toEqual(['Bracket#2.obj', 'My%20Part.obj', 'a_b.obj']);
  });

  it('ZIP 안 이름: 같은 이름(대소문자 무시)은 「이름(2)」, 경로 나눔·제어 글자는 _, 묶음 이름은 형식·품질', () => {
    expect(zipEntryNames(['a.stl', 'A.stl', 'a.stl', 'b/c.stl', 'd\u0001.stl'])).toEqual(['a.stl', 'A(2).stl', 'a(3).stl', 'b_c.stl', 'd_.stl']);
    expect(zipFileName({ format: 'stl', quality: 'normal' })).toBe('STEP-STL.zip');
    expect(zipFileName({ format: 'obj', quality: 'fine' })).toBe('STEP-OBJ-fine.zip');
  });

  it('결과 줄 단위 글: 앱 내보내기 알림과 같은 꼴(인치는 in, 모르면 「단위 모름」)', () => {
    expect(['mm', 'inch', 'm', 'unknown', ''].map(unitText)).toEqual(['단위 mm', '단위 in', '단위 m', '단위 모름', '단위 모름']);
  });
});

describe('실패 안내(앱 열기 오류와 같은 글)', () => {
  it('해석 오류: 「파일을 열지 못했습니다.」 + 까닭(friendlyError) — STEP 아님·IFC·STEP-XML은 unsupported, 빈 파일은 empty, 메모리·모름은 앱 글', () => {
    const notStep = convertFailure(new Error('STEP 파일이 아닙니다(ISO-10303-21 머리가 없습니다).'));
    expect(notStep).toEqual({ message: OPEN_FAILED, hint: 'STEP 파일이 아닙니다(ISO-10303-21 머리가 없습니다).', detail: '', opened: false, kind: 'unsupported' });
    expect(convertFailure(new Error(IFC_MESSAGE)).kind).toBe('unsupported');
    expect(convertFailure(new Error(STEP_XML_MESSAGE)).kind).toBe('unsupported');
    expect(convertFailure(new Error('빈 파일입니다.')).kind).toBe('empty');
    expect(convertFailure(new RangeError('Array buffer allocation failed')).hint).toBe('메모리가 모자라 파일을 끝까지 읽지 못했습니다. 다른 탭을 닫거나 더 작은 파일로 해 보십시오.');
    // 내부 꼴 글(빈 글·[object Object])은 앱 글 「알 수 없는 오류로…」
    expect(convertFailure({}).hint).toBe('알 수 없는 오류로 파일을 열지 못했습니다.');
    // 앱 열기 알림의 머리 글과 같다(이름은 결과 줄에 따로)
    expect(readFileSync(join(ROOT, 'src/app/app.ts'), 'utf8')).toContain(`: ${OPEN_FAILED}\``);
  });

  it('삼각형이 없음: 형상이 아예 없으면 앱 열기와 같은 글과 까닭, 선·점만 있으면 바꿀 면이 없다 — 둘 다 열기는 됐다(방문 통계 성공)', () => {
    expect(emptyFailure({ geometry: false, reason: '제품 구조만 있고 형상이 없는 파일입니다' })).toEqual({ message: OPEN_FAILED, hint: NO_GEOMETRY, detail: '제품 구조만 있고 형상이 없는 파일입니다', opened: true, kind: 'empty' });
    expect(emptyFailure({ geometry: true, reason: '' })).toMatchObject({ message: NO_FACES, opened: true, kind: 'empty' });
    expect(readFileSync(join(ROOT, 'src/app/app.ts'), 'utf8')).toContain(`'${NO_GEOMETRY}'`);
  });

  it('차례가 던진 것 갈래: 빈 결과(MeshEmpty)·변환 조각 받기 실패(MakerGone)·그 밖의 해석 오류', () => {
    expect(meshFailure(new MeshEmpty({ geometry: true, reason: '' })).message).toBe(NO_FACES);
    expect(meshFailure(new MakerGone(new TypeError('Failed to fetch dynamically imported module')))).toEqual({ message: OPEN_FAILED, hint: LOAD_FAILED_HINT, detail: '', opened: false, kind: 'parse_error' });
    expect(meshFailure(new Error('파일 구조가 너무 깊어 읽지 못했습니다.')).hint).toBe('파일 구조가 너무 깊어 읽지 못했습니다.');
  });

  it('바이트를 읽지 못함: 큰 파일은 메모리 탓, 옮기거나 지운 파일(NotFoundError)은 브라우저 까닭 그대로', () => {
    expect(readFailure(new DOMException('x', 'NotReadableError'), BIG_FILE_BYTES + 1)).toMatchObject({ message: '파일을 읽지 못했습니다.', kind: 'read_error', hint: expect.stringMatching(/^메모리가 모자라/) });
    expect(readFailure(new DOMException('A requested file could not be found', 'NotFoundError'), BIG_FILE_BYTES + 1).hint).toBe('A requested file could not be found');
  });
});

describe('읽기 전 거르기(app.ts openFile과 같은 판정)', () => {
  const step = (() => {
    const w = new StepText();
    w.product('c', [cube(w, 10).solid], w.context('mm'));
    return w.bytes('c.stp');
  })();

  it('확장자가 STEP이면 앞부분도 읽지 않고 통과, STEP-XML 이름은 거절', async () => {
    const f = fileOf('a.STP', enc('not a step'));
    expect(await admitFile(f)).toBeNull();
    expect(f.sliced).toBe(0);
    expect(await admitFile(fileOf('a.stpx', step))).toMatchObject({ message: OPEN_FAILED, hint: STEP_XML_MESSAGE, kind: 'unsupported' });
  });

  it('그 밖의 이름은 앞부분: STEP 글·gzip·ZIP은 통과(워커가 푼다), XML·빈 파일·모르는 꼴은 앱과 같은 글로 거절', async () => {
    expect(await admitFile(fileOf('download', step))).toBeNull();
    expect(await admitFile(fileOf('a.stp.gz', new Uint8Array(gzipSync(step))))).toBeNull();
    expect(await admitFile(fileOf('a.zip', new Uint8Array([0x50, 0x4b, 3, 4, 0])))).toBeNull();
    expect(await admitFile(fileOf('a.xml', enc('<?xml version="1.0"?><svg/>')))).toMatchObject({ hint: 'XML 파일입니다. STEP Part 21(.stp·.step) 파일만 열 수 있습니다.', kind: 'unsupported' });
    expect(await admitFile(fileOf('a.stpx.txt', enc('<?xml version="1.0"?>\n<p28:iso_10303_28 xmlns:p28="urn:oid:1.0.10303.28.2.1.1">')))).toMatchObject({ hint: STEP_XML_MESSAGE });
    expect(await admitFile(fileOf('photo.png', new Uint8Array([0x89, 0x50, 0x4e, 0x47])))).toEqual({ message: ONLY_STEP, hint: 'STEP 파일이 아닙니다(ISO-10303-21 머리가 없습니다).', detail: '', opened: false, kind: 'unsupported' });
    expect(await admitFile(fileOf('empty.bin', new Uint8Array(0)))).toMatchObject({ message: ONLY_STEP, hint: '빈 파일입니다.', kind: 'empty' });
    // 앱 열기 알림과 같은 글(앱은 「{이름}: 」을 앞에 붙인다)
    expect(readFileSync(join(ROOT, 'src/app/app.ts'), 'utf8')).toContain(`\`\${fname}: ${ONLY_STEP}\``);
  });
});

describe('ZIP 쓰기(모두 ZIP으로 받기)', () => {
  it('쓴 ZIP을 앱의 ZIP 읽개로 다시 읽으면 이름(UTF-8)·바이트가 같다 — 줄어드는 항목은 deflate, 아닌 것은 저장', async () => {
    const stl = new Uint8Array(84 + 50 * 200);
    // 줄지 않는 바이트(무작위 — deflate가 더 커져 저장)
    const noise = new Uint8Array(randomBytes(4096));
    const blob = await buildZip([
      { name: '부품.stl', data: stl },
      { name: 'noise.obj', data: noise },
      { name: 'empty.obj', data: new Uint8Array(0) },
    ]);
    expect(blob.type).toBe('application/zip');
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const entries = zipEntries(bytes);
    expect(entries.map((e) => [e.name, e.method])).toEqual([
      ['부품.stl', 8],
      ['noise.obj', 0],
      ['empty.obj', 0],
    ]);
    for (const [i, want] of [stl, noise, new Uint8Array(0)].entries()) expect(Buffer.from(await zipEntryData(bytes, entries[i]!)).equals(Buffer.from(want))).toBe(true);
  });

  it('항목이 65,535개를 넘으면 ZIP_TOO_LARGE(만들기 전에)', async () => {
    const many = Array.from({ length: 0x10000 }, () => ({ name: 'a', data: new Uint8Array(0) }));
    await expect(buildZip(many)).rejects.toThrow(ZIP_TOO_LARGE);
  });
});
