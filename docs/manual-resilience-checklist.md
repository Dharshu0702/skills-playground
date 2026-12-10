# Manual resilience checklist

Run by hand after changing `server.js` or the save/load code in `public/app.js`.

## Failed save shows the banner and re-fetches

- [ ] `npm start`, open http://localhost:3000, create two Cards
- [ ] In `data/`, delete `board.json` and create a **directory** named `board.json` (this makes every save fail)
- [ ] Add a third Card: the red banner appears
- [ ] The third Card disappears from the screen (the page re-fetched), and the page shows what the server holds
- [ ] Remove the `board.json` directory and restore the file (or let a Card save recreate it); add a Card: no banner, and it survives a reload

## Corrupt file stops startup

- [ ] Stop the server. Put `{oops` in `data/board.json`
- [ ] `npm start` exits with an error naming `data/board.json` and "not valid JSON"
- [ ] The file still contains `{oops` (untouched)
