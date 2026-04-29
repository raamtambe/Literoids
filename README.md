# Literoids

Literoids is a standalone desktop app for table-based redline comparison across PDF, Word, PowerPoint, and Excel documents.

## What it does

- extracts tables from supported documents
- matches tables by header similarity, content overlap, and position
- matches rows by content fingerprint instead of raw row position
- generates an Excel workbook that highlights added, deleted, modified, and moved rows
- supports single comparisons and batch comparison workspaces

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

The app will use the packaged processor when available. In development, it falls back to running `python/document_redline.py` directly.

## Releases

GitHub Actions builds macOS and Windows releases whenever a `v*` tag is pushed.
