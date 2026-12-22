/** 면의 모양 종류(559차): 다른 꼴로 적힌 평면 · 원기둥 · 원뿔 · 구 · 원환(quadric.ts가 채운 like 칸)은 그 종류로, 그 밖은 파일이 적은 종류 그대로. names는 면 종류 이름(brep.ts FACE_KINDS) */
export const shapeKind = (t: { kinds: Uint8Array; like?: Uint8Array }, f: number, names: readonly string[]): string => names[t.like?.[f] ? t.like[f]! - 1 : t.kinds[f]!] ?? 'unknown';
