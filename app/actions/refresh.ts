"use server";

import { revalidatePath, updateTag } from "next/cache";
import { currentUser } from "@/lib/auth";
import { isOwner } from "@/lib/env";
import { runRefresh, type RefreshResult } from "@/lib/corpus/refresh";
import { PUBLIC_FEED_CACHE_TAG } from "@/lib/corpus/cache-policy";

/** Owner-only manual corpus refresh. */
export async function triggerRefresh(): Promise<RefreshResult> {
  const user = await currentUser();
  if (!isOwner(user?.email)) throw new Error("owner only");

  try {
    const result = await runRefresh("manual");
    if (result.ingestion.inserted || result.ingestion.updated || result.ingestion.unconfirmed) {
      updateTag(PUBLIC_FEED_CACHE_TAG);
    }
    return result;
  } finally {
    revalidatePath("/");
    revalidatePath("/feed");
    revalidatePath("/search");
  }
}
