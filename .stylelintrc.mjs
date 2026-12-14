// The same CSS checks as Obsidian's community directory review, which runs
// stylelint-config-obsidianmd (https://github.com/obsidianmd/stylelint-config)
// on theme.css. Run them with `npm run lint`.
//
// The review only reports the Obsidian rules, not the stylistic rules from
// stylelint-config-standard that the package extends, so those are left out.
// It also checks browser support against the oldest Obsidian the theme allows
// (manifest.json's minAppVersion), so that's worked out here too.
import { readFileSync } from "node:fs";
import obsidian from "stylelint-config-obsidianmd";

// Obsidian version -> Electron version, from the stylelint-config-obsidianmd README
const electronVersions = [
	["1.4.5", 25],
	["1.5.8", 28],
	["1.6.5", 30],
	["1.7.4", 31],
	["1.9.12", 37],
	["1.11.4", 39],
	["1.13.4", 43],
];

const compare = (a, b) => {
	const [x, y] = [a, b].map((v) => v.split(".").map(Number));
	for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) - (y[i] ?? 0);
	return 0;
};

const { minAppVersion } = JSON.parse(readFileSync(new URL("./manifest.json", import.meta.url), "utf8"));
const electron = electronVersions.findLast(([obsidianVersion]) => compare(obsidianVersion, minAppVersion) <= 0)?.[1] ?? electronVersions[0][1];

const [enabled, options] = obsidian.rules["plugin/no-unsupported-browser-features"];

export default {
	plugins: obsidian.plugins,
	rules: {
		...obsidian.rules,
		"plugin/no-unsupported-browser-features": [enabled, { ...options, browsers: [`electron >= ${electron}`] }],
	},
};
