# Kanban Board

A single-page Kanban board: five fixed Columns, Cards you create, edit, delete and drag between Columns. Everything is saved to a file, so the Board looks the same after a reload or a restart. Terms (Board, Column, Card, Epic, ...) are defined in [`GLOSSARY.md`](GLOSSARY.md).

## Run it

```
npm start
```

Then open http://localhost:3000. There is nothing to install: the server uses only Node's built-in modules.

To use another port, set `PORT`:

```
PORT=8080 npm start          # macOS, Linux, Git Bash
$env:PORT = 8080; npm start  # PowerShell
```

To keep the Board somewhere else, set `DATA_FILE` to the file's path (the folder is created on first save). If `PORT` is missing or not a valid port number, the default 3000 is used.

Run the tests with `npm test`.

## Where your data lives

The Board is saved automatically to `data/board.json`, created on first save. With no file, the app starts with an empty Board. `data/` is git-ignored: it is your data, not part of the code. Back it up by copying the file.

## Checking the page by hand

The browser page has no automated tests. After changing `public/app.js` or `public/style.css`, run through [`docs/manual-dnd-checklist.md`](docs/manual-dnd-checklist.md), and after changing saving or loading, [`docs/manual-resilience-checklist.md`](docs/manual-resilience-checklist.md).

## Known limits

- **Two open tabs are last-write-wins.** Each tab saves the whole Board. If you edit in two tabs at once, the last save replaces the other tab's changes; reload a tab to see what is on disk.

## Resilience

- If `data/board.json` is corrupt (not JSON, or not a valid Board), the server refuses to start and prints an error naming the file and the problem. It never overwrites or resets the file: fix or remove it yourself.
- Saves write a temporary file next to `data/board.json` and rename it into place, so a crash cannot leave a half-written Board.
- If a background save fails, the page shows a banner and re-fetches the saved Board, so the screen matches what is on disk.
