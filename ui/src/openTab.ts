/**
 * Keyboard action handler: switches the video page to the Clipper tab by pressing its tab button.
 *
 * Cove 1.7.0's video page (MediaDetailLayout) draws tabs three ways: a side rail (name in aria-label and title),
 * a top row and mobile pills (name in a span, maybe followed by a count). So match on the name, not on the markup around it.
 */
export function openClipperTab(root: Pick<Document, "querySelectorAll"> = document): boolean {
  const isClipper = (v: string | null) => v?.replace(/\s*\(\d+\)$/, "").trim() === "Clipper";
  const tab = Array.from(root.querySelectorAll<HTMLButtonElement>('[role="tab"]')).find((t) =>
    [t.getAttribute("aria-label"), t.getAttribute("title"), ...Array.from(t.querySelectorAll("span"), (s) => s.textContent)].some(isClipper),
  );
  tab?.click();
  return !!tab;
}
