# Lucid

Lucid is a Chrome Extension that replaces your New Tab page with a notepad. It
also tells you what day it is. It uses your location to determine whether it
should have a dark background or a light one, based on daylight hours.

## Tables

Write a Markdown pipe table, then press Enter twice or leave the notepad to
format it. Move the caret into a table to edit its Markdown source. It renders
again when you move the caret outside it or leave the notepad. Tables save with
the rest of your notes.

```markdown
| Name | Count | Status |
| :--- | ---: | :---: |
| Lucid | 2 | Ready |
```

Outer pipes are optional. Use colons in the separator row for left, right, or
center alignment, and `\|` for a literal pipe inside a cell.

## Development

Open `tests/markdown.html` in Chrome to run the Markdown regression checks.

## Publishing an update

Increase the version in `manifest.json` above the version already published.
Create a ZIP containing `manifest.json`, `src/`, `icons/`, and `_locales/`, with
the manifest at the ZIP root. Exclude tests and repository files.

In the existing extension's [Partner Center listing](https://partner.microsoft.com/dashboard/microsoftedge/public/login?ref=dd),
upload the ZIP under Packages, review the listing, and select Publish to submit
the update for certification.
