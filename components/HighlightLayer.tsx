"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { RefObject } from "react";
import { createHighlight, deleteHighlight, updateHighlightNote } from "@/lib/reader/mutations";
import {
  offsetsFromSelection,
  decorateBlock,
  clearHighlights,
  MARK_CLASS,
  type DecorateTarget,
} from "@/lib/reader/highlightRange";
import { runReaderAction } from "@/lib/reader/runReaderAction";
import { SaveStatus, saveStatusText } from "@/components/SaveStatus";
import { useUnsavedChanges } from "@/components/useUnsavedChanges";
import { newHighlightId } from "@/lib/reader/highlightId";
import type { SaveState } from "@/lib/reader/progressSaver";
import { NOTE_MAX } from "@/lib/db/highlightRow";
import { HighlightFallback } from "@/components/HighlightFallback";
import { Button } from "@/components/ui";
import { readerViewportTop } from "@/lib/reader/viewport";
import type { Highlight } from "@/lib/types";

type Pending = {
  requestId: string;
  x: number;
  y: number;
  below: boolean;
  blockAnchor: string;
  start: number;
  end: number;
  quote: string;
};
type Editing = { id: string; x: number; y: number };

export function HighlightLayer({
  paperId,
  containerRef,
  initialHighlights,
  requestedHighlightId,
}: {
  paperId: string;
  containerRef: RefObject<HTMLDivElement | null>;
  initialHighlights: Highlight[];
  requestedHighlightId?: string;
}) {
  const [highlights, setHighlights] = useState<Highlight[]>(initialHighlights);
  const located = useRef<string | null>(null);
  const [missingTarget, setMissingTarget] = useState(false);
  const [pending, setPending] = useState<Pending | null>(null);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [noteDraft, setNoteDraft] = useState("");
  const draftRef = useRef("");
  const busy = useRef(false);
  const locked = useRef(false);
  const [saveState, setSaveState] = useState<SaveState>({ status: "idle" });
  const [lastOperation, setLastOperation] = useState<"create" | "note" | "delete" | "discard">("create");
  const saving = saveState.status === "saving";
  useEffect(() => {
    if (saveState.status !== "saved") return;
    const timer = setTimeout(() => setSaveState((current) =>
      current.status === "saved" ? { status: "idle" } : current), 2000);
    return () => clearTimeout(timer);
  }, [saveState]);
  useUnsavedChanges(saving || saveState.status === "error" || Boolean(editing &&
    noteDraft !== (highlights.find((h) => h.id === editing.id)?.note ?? "")));

  // Keep a ref so click handlers bound into the DOM read current highlights
  // without changing identity (which would thrash the repaint effect).
  const hlRef = useRef(highlights);
  useEffect(() => {
    hlRef.current = highlights;
  }, [highlights]);

  const openEditor = useCallback(
    (id: string) => {
      if (locked.current) return;
      locked.current = true;
      setPending(null);
      setSaveState({ status: "idle" });
      const root = containerRef.current;
      const mark = root?.querySelector<HTMLElement>(`mark.${MARK_CLASS}[data-hl-id="${id}"]`);
      const rect = mark?.getBoundingClientRect();
      const h = hlRef.current.find((x) => x.id === id);
      setEditing({ id, x: rect?.left ?? 0, y: rect?.bottom ?? 0 });
      draftRef.current = h?.note ?? "";
      setNoteDraft(draftRef.current);
    },
    [containerRef],
  );

  // (Re)paint marks whenever the highlight set changes.
  useEffect(() => {
    const root = containerRef.current;
    if (!root) return;
    clearHighlights(root);
    const byBlock = new Map<string, DecorateTarget[]>();
    for (const h of highlights) {
      if (h.pdfAnchor) continue;
      const target: DecorateTarget = {
        id: h.id,
        startOffset: h.startOffset,
        endOffset: h.endOffset,
        quote: h.quote,
        hasNote: !!h.note,
      };
      const arr = byBlock.get(h.blockAnchor) ?? [];
      arr.push(target);
      byBlock.set(h.blockAnchor, arr);
    }
    const blocks = new Map(
      Array.from(root.querySelectorAll("[data-blk]"), (block) => [
        block.getAttribute("data-blk"),
        block,
      ]),
    );
    for (const [blk, targets] of byBlock) {
      const block = blocks.get(blk);
      if (block) decorateBlock(block, targets, openEditor);
    }
    if (!requestedHighlightId || located.current === requestedHighlightId) {
      return () => clearHighlights(root);
    }
    const frame = requestAnimationFrame(() => {
      located.current = requestedHighlightId;
      const mark = Array.from(root.querySelectorAll<HTMLElement>(`mark.${MARK_CLASS}`))
        .find((node) => node.dataset.hlId === requestedHighlightId);
      setMissingTarget(!mark);
      if (mark) {
        mark.tabIndex = -1;
        mark.scrollIntoView({ block: "center" });
        mark.focus({ preventScroll: true });
      } else {
        window.scrollTo({ top: 0 });
      }
    });
    return () => {
      cancelAnimationFrame(frame);
      clearHighlights(root);
    };
  }, [highlights, containerRef, openEditor, requestedHighlightId]);

  // Show the "Highlight" button when a fresh selection sits inside one block.
  useEffect(() => {
    function onMouseUp(event: MouseEvent) {
      if (locked.current || (event.target instanceof Element && event.target.closest("[data-highlight-controls]"))) return;
      const root = containerRef.current;
      const sel = window.getSelection();
      if (!root || !sel || sel.isCollapsed || sel.rangeCount === 0) {
        setPending(null);
        return;
      }
      const range = sel.getRangeAt(0);
      const block = (range.startContainer.parentElement ?? null)?.closest("[data-blk]");
      if (!block || !root.contains(block)) {
        setPending(null);
        return;
      }
      // No overlaps in v1: ignore selections that touch an existing mark.
      if (range.cloneContents().querySelector(`mark.${MARK_CLASS}`)) {
        setPending(null);
        return;
      }
      const offsets = offsetsFromSelection(block, range);
      if (!offsets) {
        setPending(null);
        return;
      }
      // Range.getBoundingClientRect exists in browsers but not jsdom; fall back to 0s.
      const rect =
        typeof range.getBoundingClientRect === "function"
          ? range.getBoundingClientRect()
          : { left: 0, top: 0, bottom: 0, width: 0 };
      const below = rect.top < readerViewportTop() + 96;
      setSaveState({ status: "idle" });
      setPending({
        requestId: newHighlightId(),
        x: rect.left + rect.width / 2,
        y: below ? rect.bottom + 8 : rect.top,
        below,
        blockAnchor: block.getAttribute("data-blk") ?? "",
        start: offsets.start,
        end: offsets.end,
        quote: offsets.quote,
      });
    }
    document.addEventListener("mouseup", onMouseUp);
    return () => document.removeEventListener("mouseup", onMouseUp);
  }, [containerRef]);

  async function cancel() {
    if (busy.current) return;
    if (pending && saveState.status === "error" && saveState.error.code === "storage") {
      // The insert may have committed despite its lost response. Cancel means
      // discard that stable ID, including any row already written by it.
      // Authentication failures happen before the insert, so they can close locally.
      busy.current = true;
      locked.current = true;
      setLastOperation("discard");
      setSaveState({ status: "saving" });
      try {
        const result = await runReaderAction(() => deleteHighlight(pending.requestId));
        if (!result.ok) {
          setSaveState({ status: "error", error: { ...result,
            message: "Couldn’t discard this uncertain highlight. Retry Cancel when connected." } });
          return;
        }
      } finally {
        busy.current = false;
      }
    }
    if (editing && saveState.status === "error" && saveState.error.code === "not_found") {
      setHighlights((hs) => hs.filter((h) => h.id !== editing.id));
    }
    locked.current = false;
    setPending(null);
    setEditing(null);
    setSaveState({ status: "idle" });
    window.getSelection()?.removeAllRanges();
  }

  async function confirmHighlight() {
    if (!pending || busy.current) return;
    busy.current = true;
    locked.current = true;
    setLastOperation("create");
    setSaveState({ status: "saving" });
    try {
      const result = await runReaderAction(() => createHighlight({
        paperId,
        blockAnchor: pending.blockAnchor,
        startOffset: pending.start,
        endOffset: pending.end,
        quote: pending.quote,
        note: null,
      }, pending.requestId));
      if (!result.ok) {
        setSaveState({ status: "error", error: result });
        return;
      }
      setHighlights((hs) => [...hs.filter((h) => h.id !== result.data.id), result.data]);
      setPending(null);
      locked.current = false;
      window.getSelection()?.removeAllRanges();
      setSaveState({ status: "saved" });
    } finally {
      busy.current = false;
    }
  }

  async function saveNote() {
    if (!editing || busy.current) return;
    busy.current = true;
    setLastOperation("note");
    const submittedDraft = draftRef.current;
    const note = submittedDraft.trim() || null;
    setSaveState({ status: "saving" });
    try {
      const result = await runReaderAction(() => updateHighlightNote(editing.id, note));
      if (!result.ok) {
        setSaveState({ status: "error", error: result });
        return;
      }
      setHighlights((hs) => hs.map((h) => h.id === editing.id ? { ...h, note } : h));
      // The textarea stays editable during a slow save. Its newer text must not
      // be discarded or described as saved by this older acknowledgement.
      if (draftRef.current === submittedDraft) {
        setEditing(null);
        locked.current = false;
        setSaveState({ status: "saved" });
      } else {
        setSaveState({ status: "pending" });
      }
    } finally {
      busy.current = false;
    }
  }

  async function removeHighlight() {
    if (!editing || busy.current) return;
    busy.current = true;
    setLastOperation("delete");
    setSaveState({ status: "saving" });
    try {
      const result = await runReaderAction(() => deleteHighlight(editing.id));
      if (!result.ok) {
        setSaveState({ status: "error", error: result });
        return;
      }
      setHighlights((hs) => hs.filter((h) => h.id !== editing.id));
      setEditing(null);
      locked.current = false;
      setSaveState({ status: "saved" });
    } finally {
      busy.current = false;
    }
  }

  function retry() {
    void (lastOperation === "discard" ? cancel() : lastOperation === "create" ? confirmHighlight() :
      lastOperation === "delete" ? removeHighlight() : saveNote());
  }

  return (
    <>
      <span role="status" aria-label="Highlight save" className="sr-only">{saveStatusText(saveState)}</span>
      {missingTarget && (
        <HighlightFallback
          floating
          highlight={highlights.find((h) => h.id === requestedHighlightId)}
        />
      )}
      {!pending && !editing && saveState.status === "saved" && (
        <div className="fixed bottom-36 right-4 z-30 rounded-xl bg-card px-3 py-2 shadow-md">
          <SaveStatus state={saveState} onRetry={retry} />
        </div>
      )}
      {pending && (
        <div
          data-highlight-controls
          className={`pd-enter fixed z-30 flex w-72 max-w-[calc(100vw-2rem)] flex-col items-center pb-2 ${pending.below ? "" : "-translate-y-full"}`}
          style={{ left: `clamp(1rem, calc(${pending.x}px - 9rem), calc(100vw - 19rem))`, top: pending.y }}
        >
          <Button
            variant="primary"
            className="h-8 px-3 text-xs shadow-md"
            onClick={confirmHighlight}
            disabled={saving || saveState.status === "error"}
          >
            Highlight
          </Button>
          <div className="mt-1 w-full rounded-xl bg-card p-2 shadow-md">
            <SaveStatus state={saveState} onRetry={retry} />
            <button type="button" className="mt-1 text-xs underline" disabled={saving} onClick={cancel}>Cancel</button>
          </div>
        </div>
      )}

      {editing && (
        <div
          data-highlight-controls
          className="pd-enter fixed z-30 w-72 max-w-[calc(100vw-2rem)] rounded-xl border border-line bg-card p-3 shadow-lg"
          style={{ left: `clamp(1rem, ${editing.x}px, calc(100vw - 19rem))`, top: editing.y + 6 }}
        >
          <textarea
            aria-label="Note"
            className="h-24 w-full resize-none rounded-md border border-line bg-background p-2 text-sm text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
            placeholder="Add a note…"
            value={noteDraft}
            maxLength={NOTE_MAX}
            disabled={saving && lastOperation === "delete"}
            onChange={(e) => {
              draftRef.current = e.target.value;
              setNoteDraft(e.target.value);
            }}
          />
          <SaveStatus state={saveState} onRetry={retry} />
          <div className="mt-2 flex items-center justify-between">
            <button
              type="button"
              onClick={removeHighlight}
              disabled={saving}
              className="text-xs font-medium text-danger hover:underline"
            >
              Delete
            </button>
            <div className="flex gap-2">
              <Button
                variant="ghost"
                className="h-8 px-3 text-xs"
                onClick={cancel}
                disabled={saving}
              >
                Cancel
              </Button>
              <Button variant="primary" className="h-8 px-3 text-xs" disabled={saving} onClick={saveNote}>
                Save
              </Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
