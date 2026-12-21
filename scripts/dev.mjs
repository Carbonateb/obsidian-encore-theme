// `npm run dev`: watch source/ and write the dev snippets that Obsidian hot-reloads.
// - source/main.scss          -> .obsidian/snippets/encore-dev.css (via sass --watch)
// - source/style-settings.yaml -> .obsidian/snippets/encore-dev-settings.css (copied on start and on every save)

import { copyFileSync, mkdirSync, watch } from "node:fs";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const require = createRequire(import.meta.url);
// sass.js (its CLI) isn't in the package's exports, so find it next to the main entry.
const sassCli = join(dirname(require.resolve("sass")), "sass.js");

const snippetsDir = ".obsidian/snippets";
const settingsSrc = "source/style-settings.yaml";
const settingsDest = `${snippetsDir}/encore-dev-settings.css`;

// .obsidian/snippets is gitignored, so a fresh clone doesn't have it.
mkdirSync(snippetsDir, { recursive: true });

function copySettings() {
	try {
		copyFileSync(settingsSrc, settingsDest);
		console.log(`[${new Date().toLocaleTimeString()}] Copied ${settingsSrc} to ${settingsDest}`);
	} catch (err) {
		console.error(`Couldn't copy ${settingsSrc}: ${err.message}`);
	}
}

copySettings();

// Watch the folder rather than the file, since some editors save by replacing the file.
// Editors also fire several events per save, so wait for them to settle.
let timer;
watch("source", (_event, filename) => {
	if (filename !== "style-settings.yaml") return;
	clearTimeout(timer);
	timer = setTimeout(copySettings, 100);
});

// Run the project's Sass through Node itself rather than npx: on Windows npx is
// npx.cmd, which spawn can't start without a shell.
const sass = spawn(
	process.execPath,
	[
		sassCli,
		"--watch",
		"--no-source-map",
		"source/main.scss",
		`${snippetsDir}/encore-dev.css`,
	],
	{ stdio: "inherit" }
);
sass.on("exit", (code) => process.exit(code ?? 0));
for (const signal of ["SIGINT", "SIGTERM"]) {
	process.on(signal, () => sass.kill(signal));
}
