import type { ExportOptions } from "./options.ts";

/** A controlled options editor: the video tab binds it to the shared store, the settings page to its draft. */
export interface OptionsEditorProps {
  value: ExportOptions;
  onChange: (patch: Partial<ExportOptions>) => void;
}
