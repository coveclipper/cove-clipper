import { useEffect, useRef, useState } from "@cove/runtime/react";
import { copyText } from "./clipboard.ts";

export interface CopyButtonProps {
  text: string;
  /** Visible label, e.g. "Copy path". */
  label: string;
  /** Accessible name that says what is copied, e.g. "Copy path of clip 2". */
  ariaLabel: string;
}

/** A small text button that copies `text` and says "Copied" for a moment. */
export function CopyButton({ text, label, ariaLabel }: CopyButtonProps) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  const onClick = async () => {
    const ok = await copyText(text);
    setState(ok ? "copied" : "failed");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setState("idle"), 2000);
  };

  return (
    <button type="button" className="clipper-link clipper-small" aria-label={ariaLabel} title={text} onClick={onClick}>
      {state === "copied" ? "Copied" : state === "failed" ? "Copy failed" : label}
    </button>
  );
}
