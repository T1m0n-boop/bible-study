// Content-format versions are independent of application release versions.
// v1: legacy content including Text blocks.
// v2: Text blocks are represented as Slide blocks with the same content/style.
// Increment this constant only when a corresponding atomic SQL migration exists.
export const CURRENT_STUDY_FORMAT = 2 as const;

export type StudyUpgradeResult = {
  status: "upgraded" | "current" | "locked" | "has_sessions" | "trashed" | "future_format";
  from_version: number;
  to_version: number;
  converted_blocks?: number;
};

// Older snapshots and browser recovery copies can still contain legacy block
// types. Adapt them in memory; do not write to the database until Save.
// Never discard unknown content keys (future formats may introduce them).
export function upgradeLegacyDraft<T extends { blocks: Array<{ type: string }> }>(draft: T): T {
  return {
    ...draft,
    blocks: draft.blocks.map(block => block.type === "text"
      ? { ...block, type: "slide" } : block),
  } as T;
}
