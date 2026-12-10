# Skills Playground 

## Known limits

- **Two open tabs are last-write-wins.** Each tab saves the whole Board. If you edit in two tabs at once, the last save replaces the other tab's changes; reload a tab to see what is on disk.

## Resilience

- If `data/board.json` is corrupt (not JSON, or not a valid Board), the server refuses to start and prints an error naming the file and the problem. It never overwrites or resets the file: fix or remove it yourself.
- Saves write a temporary file next to `data/board.json` and rename it into place, so a crash cannot leave a half-written Board.
- If a background save fails, the page shows a banner and re-fetches the saved Board, so the screen matches what is on disk.
