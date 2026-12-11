# Obsidian reference maps

Snapshots of Obsidian's own DOM and CSS, to check Encore's selectors against. Regenerate after an Obsidian update with `node scripts/obsidian/map.mjs` (Obsidian must be running with the debugging port, see DEVELOPMENT.md). It writes a new `obsidian-<version>/` folder, so the two versions can be diffed.

- `dom-desktop.txt`: outline of the main window (tags, classes, `data-type`).
- `dom-phone.txt`: the same in phone mode with the left drawer open (captured by hand).
- `variables.txt`: every CSS variable `app.css` defines, with Obsidian's value and Encore's value where it differs.
- `classes.txt`: class names `app.css` styles, and the ones in the live DOM.

Some classes are built in JavaScript by string concatenation (e.g. `mod-left-split`), so a class missing from `app.css` isn't necessarily gone. Check the live DOM too.

---

# Review against Obsidian 1.15.1 (December 2026)

**Status:** all three steps of the plan below are done (commits after 8381d0e). `reset.scss` is gone; its job is now the variable block at the top of `workspace.scss`. Plugin styles are still unchecked.

Method: every class and selector in the compiled theme was checked against `app.css`, `app.js` and the live DOM in these states: a note in live preview and reading view, canvas, image, graph, vertical split, split sidebar, command palette, quick switcher, the Settings window (Appearance, Community plugins, Editor, Hotkeys, Style Settings), a tooltip, and phone mode with the drawer open. Plugin styles (Dataview, Kanban, Excalidraw, Calendar, MAKE.md, Projects) weren't checked because those plugins aren't installed in the dev vault.

Overall the theme holds up well: almost all core selectors still match. The problems are a handful of dead rules, one rule that never matched, and some mobile drift.

## Bugs

1. **Light mode fancy header never gets its colour.** `workspace.scss` has `body.theme-light .mod-root.encore-fancy-headers …`, but `encore-fancy-headers` is a body class, so the selector can't match. Light mode falls back to the dark-mode rule's `$grey-800`. Should be `body.theme-light.encore-fancy-headers .mod-root …`.
2. **Phone drawer has dark bands at the top and bottom.** `mobile.scss` paints `.workspace-drawer-inner` with `--background-primary`, but Obsidian 1.15 paints the drawer contents and its fade gradients with `--mobile-sidebar-background`. Setting that variable instead (or both) fixes it.
3. **`--italic-color` / `--bold-color: var(--text-color)`** (`_default.scss`, `obsidian.scss`): Obsidian has no `--text-color`, so these are invalid and only work by accident (they fall back to inheriting). Use `inherit` or `var(--text-normal)`.

## Dead code (safe to delete)

- `theme-browser.scss` isn't `@use`d by `main.scss`, so none of it ships. Its `.modal-setting-nav-bar` class no longer exists either. Delete the file, or rewrite it if the community theme browser needs styling.
- `reset.scss`: `.workspace-ribbon.mod-left.is-collapsed` and `.workspace-ribbon.mod-left:before` (the ribbon is `.mod-primary` now, and the `::before` is already handled further up), `.view-header-title-container:not(.mod-at-end):after` (Obsidian fades titles with a mask now), and the `// temp` `body { background-color: black }`, which `workspace.scss` always overrides.
- `mobile.scss`: `.workspace-drawer-active-tab-header` and `.workspace-drawer-tab-option-item` no longer exist (now `.workspace-drawer-tab-select` and `.workspace-drawer-tab-options-list`), plus an empty `.nav-header {}` block.
- `main.scss`: `--tab-height` is set but nothing reads it.

## Worth checking next

- **Floating mobile navbar.** 1.15 turned `.mobile-navbar` into a floating pill (`body.is-floating-nav`, `.mod-raised` with Obsidian's own blur). Encore's mobile translucency option adds `border-top` and its own background and blur to it, which probably looks wrong on the pill. Phone mode without that option looked fine.
- **New `.mod-raised` surfaces** (floating view header buttons, drawer header icons) take their look from `--raised-*` variables. Encore could theme these through the variables rather than selectors.
- **Sidebar tab bars.** Sidebars now always have a top tab group (`.workspace-tabs.mod-top`), so Encore's pill-style "side tabs" only appear on a second tab group after splitting a sidebar. That might be intended, but the two look quite different side by side.
- `--header-height` is still used by Obsidian (the ribbon's top spacer). Encore raises it to 44px and uses it for the fancy header offsets, which still line up.

## The reset styles

Turning `reset.scss` off (everything else on) shows it still does real work: without it the note area goes back to Obsidian's flat `--background-primary`, the sidebars get `--background-secondary`, the ribbon and tab bars get their own colour and borders, and the active tab gets Obsidian's shape.

What's changed since it was written is how Obsidian applies those styles. In 1.15 nearly every property the reset fights is driven by a variable:

| Reset currently overrides | Obsidian 1.15 variable |
|---|---|
| `.titlebar`, `.titlebar-button-container.mod-right`, ribbon `::before` spacer | `--titlebar-background`, `--titlebar-background-focused`, `--titlebar-border-width` |
| `.workspace-ribbon` background and right border | `--ribbon-background`, `--ribbon-background-collapsed` (border uses `--divider-color`) |
| `.workspace-tab-header-container`, `.workspace-split` | `--tab-container-background`, `--sidebar-tab-container-background` |
| Tab bar bottom border, active tab outline | `--tab-outline-width` |
| Active tab background | `--tab-background-active` |
| `.view-header` background and border | `--file-header-background`, `--file-header-background-focused`, `--file-header-border` |

Only three backgrounds aren't variable-driven, because they use the general `--background-primary`/`--background-secondary`, which are also used by menus, modals and inputs and can't be made transparent globally:

- `.workspace-split.mod-root` and `.workspace-split.mod-root .view-content` (`--background-primary`)
- `.workspace-tabs .workspace-leaf` (`--background-secondary`)

**Recommendation: yes, fold it in.** Replace `reset.scss` with a short block of variable overrides on `body` plus those three selector overrides, and move the tab-shape tweaks (`::before`/`::after` curves, inner padding) into `workspace.scss` next to the tab styles they belong to. Expected result: about 90 lines down to roughly 30, no `!important` on the titlebar, and Encore stops depending on Obsidian's selector structure for these, which is what broke in past Obsidian updates. Variables also cascade into popout windows and the Settings window for free.

Risks: `--divider-color` is shared with the Settings window, the vault profile and the resize handles, so it should stay scoped to the ribbon rather than set globally. And a few themes (Glass Royale, RGB, Flexoki, Obsidian) override tab and header backgrounds with selectors of their own, so each needs a quick visual check after the change.

## Proposed plan

1. Small fix release: the three bugs above plus the dead-code removal. Low risk, quick to verify by toggling `encore-dev`.
2. Reset rework as its own change: variables in, `reset.scss` out, then screenshot every bundled colour theme in dark and light before and after.
3. Mobile pass for the 1.15 floating navbar and `.mod-raised` surfaces, with and without the mobile translucency option.
