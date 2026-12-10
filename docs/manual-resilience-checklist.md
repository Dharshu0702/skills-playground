# Manual resilience checklist

Run by hand after changing `server.js` or the save/load code in `public/app.js`.

## Failed save shows the banner and re-fetches

- [y] `npm start`, open http://localhost:3000, create two Cards
- [y] In `data/`, delete `board.json` and create a **directory** named `board.json` (this makes every save fail)
- [y] Add a third Card: the red banner appears
- [y] The third Card disappears from the screen (the page re-fetched), and the page shows what the server holds
- [x] Remove the `board.json` directory and restore the file (or let a Card save recreate it); add a Card: no banner, and it survives a reload

## Corrupt file stops startup

- [y] Stop the server. Put `{oops` in `data/board.json`
- [y] `npm start` exits with an error naming `data/board.json` and "not valid JSON"
- [y] The file still contains `{oops` (untouched)
