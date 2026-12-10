/** What currently blocks an export because of the output settings (pure). Step 11 disables "Create clips" with this. */
import { folderBlocker, type FolderCheckState } from "../folders/folders.ts";
import { validateTemplate } from "../template/template.ts";

export interface OutputProblemsInput {
  template: string;
  /** The folder that would be used (the user's choice, else the default), "" when none. */
  folder: string;
  check: FolderCheckState;
}

export function outputProblems({ template, folder, check }: OutputProblemsInput): string[] {
  const problems = validateTemplate(template);
  if (folder.trim() === "") problems.push("Output folder is not set.");
  else {
    const blocker = folderBlocker(check);
    if (blocker) problems.push(blocker);
  }
  return problems;
}

/** The folder a job would write to: the user's choice, else the server default. */
export function effectiveOutputFolder(chosen: string, defaultFolder: string): string {
  return chosen.trim() !== "" ? chosen.trim() : defaultFolder.trim();
}
