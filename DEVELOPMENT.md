# Developing Encore

Notes on working on the theme, including how to test changes in a running Obsidian. Written while preparing 2.11.1 (December 2026, Obsidian 1.15.1, macOS).

## Setup

1. `npm install` (the old instructions say pnpm, but npm works; `package-lock.json` is gitignored).
2. In Obsidian, use **Open folder as vault** on this repo. The repo *is* the dev vault.
3. Trust the vault and install the **Style Settings** community plugin. Leave Appearance → Themes on **Default**.
4. `npm run dev` watches `source/` and writes two snippets that Obsidian hot-reloads on every save:
   - `.obsidian/snippets/encore-dev.css`, compiled from `source/main.scss`.
   - `.obsidian/snippets/encore-dev-settings.css`, a copy of `source/style-settings.yaml`, so Encore's options show up in Style Settings.
   The script is `scripts/dev.mjs`.

`.obsidian/appearance.json` already enables the `encore-dev` and `encore-dev-settings` snippets. It's tracked in git even though it's listed in `.gitignore`, and Obsidian rewrites it, so don't commit changes to it by accident.

## Releasing

1. `npm run build`, and enter the new version when prompted. This compiles `theme.css`, prepends the Style Settings YAML, copies it to `obsidian.css` (legacy), and bumps `manifest.json`.
2. Commit and push to `main`. The `Release Obsidian theme` workflow (`.github/workflows/release.yml`) sees the new version in `manifest.json` and publishes a GitHub release tagged with it (no `v` prefix), with `manifest.json` and `theme.css` attached. Obsidian's community directory installs from that release, not from `main`. Since November 2026 a theme whose manifest version has no matching release is delisted. If the workflow fails, run it again from the Actions tab (it has a manual trigger), and check the listing at https://community.obsidian.md/account/themes.

Before releasing, check that `git diff theme.css` only contains the changes you meant to make. Newer Sass versions emit declarations that come after nested rules into a separate block, which reorders the CSS. Keep declarations above nested rules in `.scss` files so the output stays stable. As of 2.11.1, the source compiles to exactly the released CSS with Sass 1.109.

Contributors' PRs often edit `theme.css` directly. Port those changes into `source/` instead of merging, or the next build will overwrite them.

## Linting

`npm run lint` compiles `source/` to `build/lint.css` and runs the same stylelint checks as Obsidian's community directory review ([stylelint-config-obsidianmd](https://github.com/obsidianmd/stylelint-config)). The `Lint theme CSS` workflow runs it on every PR and push to `main`, and fails on any warning. `.stylelintrc.mjs` explains how it matches the review: only Obsidian's own rules, with browser support checked against `minAppVersion` in `manifest.json`.

The review ignores `stylelint-disable` comments, so a silenced warning still shows up there. `npm run lint:review` shows exactly what the review will report. Comments are fine for warnings that really can't be avoided, as long as they give a reason, e.g. `/* stylelint-disable-next-line declaration-no-important -- reason */` (use `/* */`, since Sass drops `//` comments). As of 2.13.1 the only ones left are the two `:has()` selectors for the optional highlight borders. Tricks that avoided the others:

- Obsidian's own `!important` on a background colour: paint the colour as `background-image: linear-gradient(c, c)` instead.
- An inline style set by Obsidian (the modal backdrop's opacity): style a pseudo-element on the parent instead.
- `text-decoration` with a colour, style or thickness is flagged as only partly supported (a false positive). Plain `text-decoration: line-through` is fine.

## Inspecting a running Obsidian (DevTools from the terminal)

Obsidian is Electron, so you can expose the Chrome DevTools Protocol. Quit Obsidian fully, then:

```bash
open -a Obsidian --args --remote-debugging-port=9222
```

While it runs like this, any local process can control Obsidian, so only use it for dev sessions. `curl -s http://127.0.0.1:9222/json/list` lists the windows.

Helper scripts (Node 22+, no dependencies):

```bash
node scripts/obsidian/eval.mjs 'app.vault.getName()'          # run JS in Obsidian, print JSON
node scripts/obsidian/eval.mjs "$(cat my-test.js)"            # run a longer script
node scripts/obsidian/screenshot.mjs /tmp/obsidian.png        # screenshot the main window
node scripts/obsidian/map.mjs                                 # snapshot Obsidian's DOM, CSS variables and classes into reference/
node scripts/obsidian/compare-css.mjs build/old.css build/new.css   # diff computed styles between two builds
```

`reference/` holds those snapshots and a review of Encore against Obsidian 1.15.1. Regenerate it after Obsidian updates and diff against the previous version.

The `app` global (Obsidian's API) is available. Useful calls:

- `app.customCss.setCssEnabledStatus('encore-dev', false)` toggles the theme snippet, for comparing against the default theme.
- `app.commands.executeCommandById('editor:focus-right')` runs any command (`Object.keys(app.commands.commands)` lists them).
- `app.workspace.getLeaf('split', 'vertical')` and `app.workspace.createLeafBySplit(leaf, 'horizontal')` build split layouts; `leaf.detach()` closes them.
- `app.vault.create(path, text)` and `app.vault.delete(file)` make throwaway test notes. Delete them afterwards.

### Testing techniques that worked

- **"Can't click X" bugs:** use `document.elementFromPoint(x, y)` at the centre of the element's `getBoundingClientRect()`, and check `el.contains(hit)`. If it isn't the element, the result tells you what's on top. Pseudo-elements resolve to their host, so a full-screen `::before` overlay shows up as `BODY` or `.workspace`. Decorative overlays need `pointer-events: none`.
- **Toggling Style Settings options:** they're just body classes (e.g. `encore-translucency encore-bg-prismatic`). Set `document.body.className` directly for a test, then restore the original value.
- **Forcing hover-only visuals:** inject a temporary `<style>` that applies the hover styles permanently, take a screenshot, then remove it.
- **Before/after comparisons:** inject a `<style>` that reverts your fix (e.g. `pointer-events: auto !important`) to confirm the test really detects the bug.

- **Content missing from the DOM:** when Obsidian's window isn't in front, it renders note contents lazily, so `querySelector('h1')` can come back empty. Taking a screenshot forces a frame. For CSS checks you can also add probe elements (e.g. `<h1>`) inside `.markdown-preview-view` or `.cm-content`, read their `getComputedStyle`, and remove them.
- **Text size / Ctrl+scroll zoom:** "Quick font size adjustment" sets `--font-text-size` on `body`. Set it directly with `document.body.style.setProperty('--font-text-size', '24px')` (`app.vault.setConfig('baseFontSize', …)` didn't apply live). Sizes that should follow it need `em`, not `rem`.
- **Fancy View Headers:** to check whether a view's content is hidden, compare the `.view-header` bottom with the top of the first visible element in `.view-content`. On by default, also without the Style Settings plugin: in SCSS use `#{$fancy}` and `#{$no-fancy}` from `source/variables.scss`, never the class itself. Switched off, the headers, tabs and ribbon should look like 2.13.1. In the main area, views not listed in `$fancy-header-views` in `source/workspace.scss` start below the header; in the sidebars they get a normal (non-floating) one. Check tabs, stacked tabs and phones.

### Settings is a separate window (Obsidian 1.13+)

`app.setting.open()` opens Settings in a popout window, not a modal in the main window. Its DOM is at `app.setting.win.document`, and it has its own `body` and classes. Body classes you set in the main window don't carry over. The theme CSS is injected into the popout too.

### Mobile layout

- `app.emulateMobile(true)` reloads Obsidian in mobile mode. At desktop widths you get **tablet** mode, which hides the bottom navigation bar.
- For **phone** mode, make the window phone-sized and reload. Either resize it by hand, or:
  `require('@electron/remote').getCurrentWindow().setSize(390, 844)` and then `location.reload()`. Check that `document.body.classList.contains('is-phone')` is true.
- CDP's `Emulation.setDeviceMetricsOverride` doesn't help here, because the override is dropped when the script's connection closes.
- Undo with `app.emulateMobile(false)` and resize the window back.

### Platform limits

On macOS the window buttons are native, so Windows/Linux titlebar bugs can't be click-tested. Check what element covers `.titlebar` instead.

### Checking that a refactor changes nothing

`scripts/obsidian/compare-css.mjs` takes two compiled builds (e.g. `main` and your branch, see the comment at the top of the script), injects each into Obsidian in turn with the `encore-dev` snippet off, and diffs `getComputedStyle()` for every element and `::before`/`::after`. It goes through the colour schemes, translucency, fancy headers, a few Encore themes and colour options, forced `:hover` on resize handles and plugin elements, the command palette and the Settings window, then puts everything back. It adds stand-ins for Dataview and Kanban elements, since those plugins may not be installed. It turns off transitions and animations for both builds, so changes to `animation` on elements that had `!important` show up as differences.
