"use server";

import { withMutation } from "@/lib/db/mutation";
import { mutationFailure, type MutationResult } from "@/lib/mutationResult";
import { refresh } from "next/cache";
import { serverClient } from "@/lib/db/server";
import { resolvePaperId } from "@/lib/db/paperIdentity";
import { currentUser } from "@/lib/auth";
import type { ProgressRow } from "@/lib/types";
import { buildProgressRow, type ProgressUpdate } from "@/lib/db/progressRow";

/** Load the current user's reading progress for a paper. */
export async function loadProgress(paperId: string): Promise<ProgressRow | null> {
  const user = await currentUser();
  if (!user) return null;
  const db = await serverClient();
  paperId = await resolvePaperId(db, paperId);
  const { data } = await db
    .from("reading_progress")
    .select("*")
    .eq("user_id", user.id)
    .eq("paper_id", paperId)
    .maybeSingle();
  if (!data) return null;
  return {
    scrollPct: data.scroll_pct,
    blockAnchor: data.block_anchor,
    markedAnchor: data.marked_anchor,
    readPct: data.read_pct ?? 0,
    markedPct: data.marked_pct ?? 0,
    readerKind: data.reader_kind,
    status: data.status,
  };
}

/**
 * Persist a partial progress update (debounced by the caller). Only the provided
 * fields are written; unspecified fields keep their existing values on conflict.
 */
export async function saveProgress(paperId: string, update: ProgressUpdate): Promise<MutationResult> {
  // The reader refreshes its client router after acknowledgement without
  // evicting the shared corpus cache.
  return withMutation(async (db, userId) => {
    paperId = await resolvePaperId(db, paperId);
    const row = buildProgressRow(userId, paperId, update, new Date().toISOString());
    const { data, error } = await db.from("reading_progress")
      .upsert(row, { onConflict: "user_id,paper_id" })
      .select("paper_id").single();
    if (error || !data) return mutationFailure(error);
    return { ok: true, data: undefined };
  });
}

/** Remove a single paper from the user's reading history ("Continue reading" shelf). */
export async function clearProgress(paperId: string): Promise<void> {
  const user = await currentUser();
  if (!user) return;
  const db = await serverClient();
  paperId = await resolvePaperId(db, paperId);
  await db.from("reading_progress").delete().eq("user_id", user.id).eq("paper_id", paperId);
  refresh();
}

/** Clear every in-progress paper, emptying the "Continue reading" shelf. */
export async function clearAllReading(): Promise<void> {
  const user = await currentUser();
  if (!user) return;
  const db = await serverClient();
  await db.from("reading_progress").delete().eq("user_id", user.id).eq("status", "reading");
  refresh();
}
