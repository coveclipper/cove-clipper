import { build } from "esbuild";
import fs from "node:fs";
import { createRequire } from "node:module";

// Generates rt/{react,jsx,dom}.js (React runtime shims standing in for @cove/runtime/*).
// Needs react + react-dom resolvable via NODE_PATH (agent container: /opt/npm-tools/node_modules).
const require = createRequire(import.meta.url);
const nodePaths = (process.env.NODE_PATH || "/opt/npm-tools/node_modules").split(":");
const req = (m) => require(require.resolve(m, { paths: nodePaths }));
const gen = (mod, file, def) => {
  const keys = Object.keys(req(mod)).filter((k) => /^[A-Za-z_$][\w$]*$/.test(k) && k !== "default");
  fs.writeFileSync(file, `import M from "${mod}";\nexport const {${keys.join(",")}} = M;\n${def ? "globalThis.__React = M;\nexport default M;\n" : ""}`);
};
gen("react", "harness/rt-entry-react.js", true);
gen("react/jsx-runtime", "harness/rt-entry-jsx.js", false);
gen("react-dom/client", "harness/rt-entry-dom.js", false);
// One shared React instance: bare "react" inside the jsx/dom bundles reads globalThis.__React,
// which ./react.js sets; the banner import makes sure react.js evaluates first.
const shareReact = { name: "share-react", setup(b) {
  b.onResolve({ filter: /^react$/ }, () => ({ path: "react", namespace: "shared-react" }));
  b.onLoad({ filter: /.*/, namespace: "shared-react" }, () => ({ contents: "module.exports = globalThis.__React;", loader: "js" }));
} };
const common = { bundle: true, format: "esm", platform: "browser", define: { "process.env.NODE_ENV": '"development"' }, nodePaths, logLevel: "warning" };
await build({ ...common, entryPoints: ["harness/rt-entry-react.js"], outfile: "harness/rt/react.js" });
await build({ ...common, entryPoints: ["harness/rt-entry-jsx.js"], outfile: "harness/rt/jsx.js", plugins: [shareReact], banner: { js: 'import "./react.js";' } });
await build({ ...common, entryPoints: ["harness/rt-entry-dom.js"], outfile: "harness/rt/dom.js", plugins: [shareReact], banner: { js: 'import "./react.js";' } });
