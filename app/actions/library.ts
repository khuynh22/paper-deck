/** @file Library writes authenticate through the caller's session and bind ownership on the server. */
"use server";
import { revalidatePath } from "next/cache";
import { withMutation } from "@/lib/db/mutation";
import { mutationFailure, type MutationResult } from "@/lib/mutationResult";
import { isUuid, STATUS_LABELS } from "@/lib/library/params";
import { saveProgress } from "./progress";
import type { ReadingStatus } from "@/lib/types";

/** Use one validation message for malformed IDs, names, and selections. */
const invalid = (): MutationResult => ({
  ok: false,
  code: "validation",
  message: "Check the name or selection and try again.",
});
/** Enforce the form's trimmed name limit and reject control characters in submitted names. */
function nameValid(name: unknown): name is string {
  return (
    typeof name === "string" &&
    name.trim().length > 0 &&
    name.trim().length <= 80 &&
    !/[\u0000-\u001f\u007f]/.test(name)
  );
}
/** Invalidate cached views after a collection write is acknowledged. */
function revalidateCollectionViews() {
  revalidatePath("/library");
  revalidatePath("/");
}
/** Make a conflicting collection name actionable from its form. */
function collectionFailure(error: { code?: string } | null) {
  return error?.code === "23505"
    ? {
        ok: false as const,
        code: "validation" as const,
        message: "A collection with that name already exists.",
      }
    : mutationFailure(error);
}
/** Persist an explicit status without writing the paper's reading position or mark. */
export async function setLibraryStatus(
  paperId: string,
  status: ReadingStatus,
): Promise<MutationResult> {
  if (!isUuid(paperId) || !Object.hasOwn(STATUS_LABELS, status))
    return invalid();
  return saveProgress(paperId, { status });
}

/** Use the request ID to acknowledge a retried create without overwriting a later rename. */
export async function createCollection(
  id: string,
  name: string,
): Promise<MutationResult> {
  if (!isUuid(id) || !nameValid(name)) return invalid();
  return withMutation(async (db, userId) => {
    const { data, error } = await db
      .from("collections")
      .insert({ id, user_id: userId, name: name.trim() })
      .select("id")
      .single();
    if (error?.code === "23505") {
      const existing = await db
        .from("collections")
        .select("id")
        .eq("id", id)
        .eq("user_id", userId)
        .maybeSingle();
      if (existing.error) return mutationFailure(existing.error);
      if (!existing.data) return collectionFailure(error);
    } else if (error || !data) {
      return mutationFailure(error);
    }
    revalidateCollectionViews();
    return { ok: true, data: undefined };
  });
}
/** Acknowledge a rename only if the caller's collection still exists. */
export async function renameCollection(
  id: string,
  name: string,
): Promise<MutationResult> {
  if (!isUuid(id) || !nameValid(name)) return invalid();
  return withMutation(async (db, userId) => {
    const { data, error } = await db
      .from("collections")
      .update({ name: name.trim(), updated_at: new Date().toISOString() })
      .eq("id", id)
      .eq("user_id", userId)
      .select("id")
      .single();
    if (error || !data) return collectionFailure(error);
    revalidateCollectionViews();
    return { ok: true, data: undefined };
  });
}
/** Remove the collection and its memberships while keeping stars and progress. */
export async function deleteCollection(id: string): Promise<MutationResult> {
  if (!isUuid(id)) return invalid();
  return withMutation(async (db, userId) => {
    const { error } = await db
      .from("collections")
      .delete()
      .eq("id", id)
      .eq("user_id", userId);
    if (error) return mutationFailure(error);
    revalidateCollectionViews();
    return { ok: true, data: undefined };
  });
}
/** Apply the requested membership state for a collection and saved paper owned by the caller. */
export async function setCollectionMembership(
  collectionId: string,
  paperId: string,
  present: boolean,
): Promise<MutationResult> {
  if (!isUuid(collectionId) || !isUuid(paperId) || typeof present !== "boolean")
    return invalid();
  return withMutation(async (db, userId) => {
    const result = present
      ? await db
          .from("collection_papers")
          .upsert(
            { user_id: userId, collection_id: collectionId, paper_id: paperId },
            { onConflict: "user_id,collection_id,paper_id" },
          )
          .select("paper_id")
          .single()
      : await db
          .from("collection_papers")
          .delete()
          .eq("user_id", userId)
          .eq("collection_id", collectionId)
          .eq("paper_id", paperId);
    if (result.error || (present && !result.data))
      return mutationFailure(result.error);
    revalidateCollectionViews();
    return { ok: true, data: undefined };
  });
}
