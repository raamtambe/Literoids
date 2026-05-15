# Literoids

Literoids is a standalone desktop app for table-based comparison across PDF, Word, PowerPoint, and Excel documents.

## What it does

- extracts tables from supported documents
- matches tables by header similarity, content overlap, and location
- matches rows by content fingerprint instead of raw row order
- produces an XLSX workbook that highlights added, deleted, moved, and modified rows
- supports both one-off compares and batch comparison workspaces
- checks GitHub releases for app updates when running as an installed build

## Supported inputs

- PDF
- DOCX / DOC
- PPTX / PPT
- XLSX / XLS

## Output

- XLSX workbook comparison

## Development

```bash
npm install
npm start
```

`npm install` generates the local desktop icon assets from `icon.svg`, so the generated icon files do not need to live in source control.

## Build

```bash
npm run build:mac
npm run build:win
```

Install the Python processor dependencies first, then run the platform build you need. On macOS and Linux you can use `python3 -m pip install -r python/requirements.txt pyinstaller`; on Windows the equivalent is `py -3 -m pip install -r python/requirements.txt pyinstaller`.

The build scripts now compile and stage the native processor automatically for the current platform, so the packaged macOS and Windows apps do not depend on a manually created `resources/` folder.

## Releases

GitHub Actions builds macOS and Windows releases whenever a `v*` tag is pushed.
