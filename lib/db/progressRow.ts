/** @file Partial reader updates share one row shape across HTML, PDF, and Library status writes. */
import type { ReadingStatus } from "@/lib/types";

export interface ProgressUpdate {
  scrollPct?: number;
  blockAnchor?: string | null;
  markedAnchor?: string | null;
  readPct?: number;
  markedPct?: number;
  readerKind?: "html" | "pdf";
  status?: ReadingStatus;
}

/** Preserve fields omitted by the caller, including the mark during a position save. */
export function buildProgressRow(
  userId: string,
  paperId: string,
  update: ProgressUpdate,
  now: string,
): Record<string, unknown> {
  const row: Record<string, unknown> = {
    user_id: userId,
    paper_id: paperId,
    updated_at: now,
  };
  if (update.status !== undefined) row.status = update.status;
  if (update.scrollPct !== undefined) row.scroll_pct = update.scrollPct;
  if (update.blockAnchor !== undefined) row.block_anchor = update.blockAnchor;
  if (update.markedAnchor !== undefined) row.marked_anchor = update.markedAnchor;
  if (update.readPct !== undefined) row.read_pct = update.readPct;
  if (update.markedPct !== undefined) row.marked_pct = update.markedPct;
  if (update.readerKind !== undefined) row.reader_kind = update.readerKind;
  return row;
}
