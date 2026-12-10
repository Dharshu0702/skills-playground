# Manual drag-and-drop checklist

The page has no automated browser tests in v1, so run this by hand after changing
`public/app.js` or `public/style.css`. Start with `npm start`, open http://localhost:3000,
and create at least four Cards.

- [y] Drag a Card to another Column: it moves there, at the bottom if dropped below the last Card
- [y] Drop between two Cards in a different Column: it lands exactly on the drop line
- [y] Drop between two Cards in the same Column (up and down): it lands exactly on the drop line
- [y] Drop above the first Card and below the last Card
- [y] While dragging, the source Card dims and a thin blue drop line follows the pointer
- [y] While dragging, empty Columns show a faint "Drop here" hint, and accept a drop
- [y] Drop a Card where it started (same Column, same spot): nothing changes, no save
- [y] Cards of different Priority can be placed in any order: Priority never affects position
- [y] Reload the page: positions are kept
- [y] Stop and restart the server, reload: positions are kept
- [y] The "Move to..." selector still works
- [y] Press Esc mid-drag: dimming and drop line disappear, nothing moves
