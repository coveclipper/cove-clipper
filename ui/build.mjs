// Bundles the Clipper frontend into one ESM file that Cove loads as `jsBundle`.
// Cove provides React and its shared libraries at runtime, so those stay external.
import { build } from "esbuild";

await build({
  entryPoints: ["src/index.tsx"],
  outfile: "dist/clipper.js",
  bundle: true,
  format: "esm",
  platform: "browser",
  target: "es2022",
  jsx: "automatic",
  // Cove's runtime names the JSX module "@cove/runtime/react-jsx-runtime", so map the
  // standard React specifiers onto Cove's runtime modules instead of bundling React.
  jsxImportSource: "react",
  alias: {
    "react/jsx-runtime": "@cove/runtime/react-jsx-runtime",
    "react": "@cove/runtime/react",
  },
  external: ["@cove/runtime/*"],
  minify: false,
  sourcemap: false,
  logLevel: "info",
});
