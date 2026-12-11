# Encore theme

Read DEVELOPMENT.md before changing or testing anything. It covers the vault-as-repo setup, the release process, and how to inspect a running Obsidian from the terminal (scripts in `scripts/obsidian/`).

- Edit `source/*.scss`, never `theme.css` or `obsidian.css` directly; those are build output.
- Check fixes live in Obsidian (via the CDP scripts) and compare against the default theme by toggling the `encore-dev` snippet.
- Pushing to `main` publishes to every user. Get approval before merging, and before closing or commenting on GitHub issues/PRs.
