// Stand-ins for @cove/runtime/lucide-react icons used by Clipper (harness only).
import { createElement as h } from "./react.js";
const icon = (name, d) => (props) =>
  h("svg", { ...props, "data-icon": name, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2 }, h("path", { d }));
export const Crosshair = icon("crosshair", "M12 2v4M12 18v4M2 12h4M18 12h4M12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8");
export const Trash2 = icon("trash-2", "M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14");
export const Plus = icon("plus", "M12 5v14M5 12h14");
export const Info = icon("info", "M12 16v-4M12 8h.01M12 2a10 10 0 1 0 0 20a10 10 0 1 0 0-20");
export const FolderOpen = icon("folder-open", "M3 7h6l2 2h10v10H3z");
export const Folder = icon("folder", "M3 6h7l2 2h9v11H3z");
export const ArrowUp = icon("arrow-up", "M12 19V5M5 12l7-7 7 7");
