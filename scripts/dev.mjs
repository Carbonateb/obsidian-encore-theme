// `npm run dev`: watch source/ and write the dev snippets that Obsidian hot-reloads.
// - source/main.scss          -> .obsidian/snippets/encore-dev.css (via sass --watch)
// - source/style-settings.yaml -> .obsidian/snippets/encore-dev-settings.css (copied on start and on every save)

import { copyFileSync, watch } from "node:fs";
import { spawn } from "node:child_process";

const settingsSrc = "source/style-settings.yaml";
const settingsDest = ".obsidian/snippets/encore-dev-settings.css";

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

const sass = spawn(
	"npx",
	["sass", "--watch", "--no-source-map", "source/main.scss", ".obsidian/snippets/encore-dev.css"],
	{ stdio: "inherit" }
);
sass.on("exit", (code) => process.exit(code ?? 0));
for (const signal of ["SIGINT", "SIGTERM"]) {
	process.on(signal, () => sass.kill(signal));
}
