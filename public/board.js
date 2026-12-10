// Board rules: pure functions, no I/O. Shared by the server and the browser.

export const COLUMNS = ['Backlog', 'Selected for Development', 'In Progress', 'In Review', 'Done'];

export const PRIORITIES = ['Low', 'Medium', 'High'];
export const MAX_TITLE = 120;
export const MAX_EPIC = 40;
export const MAX_DESCRIPTION = 1000;

// Trim and check the user-editable attributes of a Card.
// Returns { ok: true, card } or { ok: false, error }.
function normalizeCard(input) {
  const title = typeof input.title === 'string' ? input.title.trim() : '';
  if (title === '') return { ok: false, error: 'A title is required.' };
  if (title.length > MAX_TITLE) return { ok: false, error: `The title must be at most ${MAX_TITLE} characters.` };

  const epic = typeof (input.epic ?? '') === 'string' ? (input.epic ?? '').trim() : null;
  if (epic === null) return { ok: false, error: 'The Epic must be text.' };
  if (epic.length > MAX_EPIC) return { ok: false, error: `The Epic must be at most ${MAX_EPIC} characters.` };

  const priority = input.priority ?? 'Medium';
  if (!PRIORITIES.includes(priority)) return { ok: false, error: 'The Priority must be Low, Medium or High.' };

  const description = typeof (input.description ?? '') === 'string' ? (input.description ?? '').trim() : null;
  if (description === null) return { ok: false, error: 'The Description must be text.' };
  if (description.length > MAX_DESCRIPTION) {
    return { ok: false, error: `The Description must be at most ${MAX_DESCRIPTION} characters.` };
  }

  return { ok: true, card: { title, epic, priority, description } };
}

// Bring a Board saved by an older version up to the current Card shape: Cards
// with no Description get ''. Returns a new Board; never mutates the input, and
// leaves anything that is not a Board-like object for validateBoard to reject.
export function upgradeBoard(board) {
  if (!board || typeof board !== 'object' || !board.cards || typeof board.cards !== 'object' || Array.isArray(board.cards)) {
    return board;
  }
  const cards = Object.fromEntries(
    Object.entries(board.cards).map(([id, card]) => [
      id,
      card && typeof card === 'object' && !Array.isArray(card) && !('description' in card)
        ? { ...card, description: '' }
        : card,
    ])
  );
  return { ...board, cards };
}

export function emptyBoard() {
  return {
    nextId: 1,
    cards: {},
    columns: Object.fromEntries(COLUMNS.map((name) => [name, []])),
  };
}

export function createCard(board, input) {
  const checked = normalizeCard(input);
  if (!checked.ok) return checked;
  const id = `KAN-${board.nextId}`;
  const card = checked.card;
  return {
    ok: true,
    board: {
      nextId: board.nextId + 1,
      cards: { ...board.cards, [id]: card },
      columns: { ...board.columns, Backlog: [...board.columns.Backlog, id] },
    },
  };
}

// Change a Card's title, Epic, Priority and Description, with the same trimming
// and checks as creation. A Description left out of `input` is kept as it was;
// pass '' to clear it. The Card ID, Column and position are untouched.
export function editCard(board, cardId, input) {
  if (!board.cards || !Object.prototype.hasOwnProperty.call(board.cards, cardId)) {
    return { ok: false, error: `Unknown Card ID: "${cardId}".` };
  }
  const kept = input.description === undefined ? { description: board.cards[cardId].description ?? '' } : {};
  const checked = normalizeCard({ ...input, ...kept });
  if (!checked.ok) return checked;
  return {
    ok: true,
    board: { ...board, cards: { ...board.cards, [cardId]: checked.card } },
  };
}

// Remove a Card from the Board. Its Card ID is never reissued: `nextId` stays as is.
// Returns { ok: true, board } or { ok: false, error }. Never mutates `board`.
export function deleteCard(board, cardId) {
  if (!board.cards || !Object.prototype.hasOwnProperty.call(board.cards, cardId)) {
    return { ok: false, error: `Unknown Card ID: "${cardId}".` };
  }

  const { [cardId]: _removed, ...restCards } = board.cards;
  const nextColumns = Object.fromEntries(
    Object.entries(board.columns).map(([colName, ids]) => [
      colName,
      ids.filter((id) => id !== cardId),
    ])
  );

  return {
    ok: true,
    board: {
      nextId: board.nextId,
      cards: restCards,
      columns: nextColumns,
    },
  };
}


// Move a Card to a Column, at `position` (an index in that Column's list).
// When `position` is omitted the Card goes to the bottom.
// Returns { ok: true, board } or { ok: false, error }. Never mutates `board`.
export function moveCard(board, cardId, targetColumn, position) {
  if (!COLUMNS.includes(targetColumn)) {
    return { ok: false, error: `Unknown column: "${targetColumn}".` };
  }
  if (!board.cards || !Object.prototype.hasOwnProperty.call(board.cards, cardId)) {
    return { ok: false, error: `Unknown Card ID: "${cardId}".` };
  }

  const sourceColumn = COLUMNS.find((col) => board.columns[col].includes(cardId));
  if (!sourceColumn) {
    return { ok: false, error: `Card "${cardId}" is not in any column.` };
  }

  // Same column with no explicit position is a no-op
  if (sourceColumn === targetColumn && position === undefined) {
    return { ok: true, board };
  }

  // Remove card from source column first (immutably)
  const sourceWithoutCard = board.columns[sourceColumn].filter((id) => id !== cardId);
  const baseTargetList =
    sourceColumn === targetColumn ? sourceWithoutCard : [...board.columns[targetColumn]];

  // Determine insertion index (default to bottom, clamp to [0, length])
  let insertIndex = baseTargetList.length;
  if (position !== undefined) {
    if (!Number.isInteger(position)) {
      return { ok: false, error: 'Position must be an integer.' };
    }
    insertIndex = Math.max(0, Math.min(position, baseTargetList.length));
  }

  const nextTargetList = [
    ...baseTargetList.slice(0, insertIndex),
    cardId,
    ...baseTargetList.slice(insertIndex),
  ];

  const nextColumns = {
    ...board.columns,
    [sourceColumn]: sourceWithoutCard,
    [targetColumn]: nextTargetList,
  };

  return {
    ok: true,
    board: {
      ...board,
      columns: nextColumns,
    },
  };
}


// Check that a whole Board value is internally consistent.
// Returns { ok: true } or { ok: false, error } with a message naming the problem.
export function validateBoard(board) {
  if (!board || typeof board !== 'object' || Array.isArray(board)) {
    return { ok: false, error: 'Board must be an object.' };
  }
  if (!Number.isInteger(board.nextId) || board.nextId < 1) {
    return { ok: false, error: 'nextId must be a positive integer.' };
  }
  if (!board.columns || typeof board.columns !== 'object' || Array.isArray(board.columns)) {
    return { ok: false, error: 'Board columns must be an object.' };
  }
  if (!board.cards || typeof board.cards !== 'object' || Array.isArray(board.cards)) {
    return { ok: false, error: 'Board cards must be an object.' };
  }

  // Columns must match COLUMNS in exact order
  const actualColumns = Object.keys(board.columns);
  if (
    actualColumns.length !== COLUMNS.length ||
    !COLUMNS.every((col, idx) => actualColumns[idx] === col)
  ) {
    return { ok: false, error: 'Columns must match the fixed columns in exact order.' };
  }

  // Validate every Card in board.cards and find highest KAN-<n>
  let maxIdNum = 0;
  for (const [id, card] of Object.entries(board.cards)) {
    const match = /^KAN-([1-9]\d*)$/.exec(id);
    if (!match) {
      return { ok: false, error: `Invalid Card ID format: ${id}.` };
    }
    const num = Number(match[1]);
    if (num > maxIdNum) maxIdNum = num;

    if (!card || typeof card !== 'object' || Array.isArray(card)) {
      return { ok: false, error: `Card ${id} must be an object.` };
    }

    const checked = normalizeCard(card);
    if (!checked.ok) {
      return { ok: false, error: `Invalid card ${id}: ${checked.error}` };
    }
    // A stored Card must already be in canonical form: exactly these four
    // fields, trimmed, with nothing defaulted in on its behalf.
    const canonical = Object.keys(card).sort().join(',') === 'description,epic,priority,title';
    if (
      !canonical ||
      checked.card.title !== card.title ||
      checked.card.epic !== card.epic ||
      checked.card.priority !== card.priority ||
      checked.card.description !== card.description
    ) {
      return { ok: false, error: `Card ${id} must have exactly a trimmed title, epic, priority and description.` };
    }
  }

  if (board.nextId <= maxIdNum) {
    return {
      ok: false,
      error: `nextId (${board.nextId}) must be greater than highest Card ID (KAN-${maxIdNum}).`,
    };
  }

  // Cross-reference columns <-> cards (no missing cards, no duplicates, no orphans)
  const seenInColumns = new Set();
  for (const colName of COLUMNS) {
    const list = board.columns[colName];
    if (!Array.isArray(list)) {
      return { ok: false, error: `Column "${colName}" must be an array.` };
    }
    for (const cardId of list) {
      if (typeof cardId !== 'string' || !Object.prototype.hasOwnProperty.call(board.cards, cardId)) {
        return { ok: false, error: `Column "${colName}" references missing card "${cardId}".` };
      }
      if (seenInColumns.has(cardId)) {
        return { ok: false, error: `Card "${cardId}" appears in multiple columns or twice in one.` };
      }
      seenInColumns.add(cardId);
    }
  }

  for (const cardId of Object.keys(board.cards)) {
    if (!seenInColumns.has(cardId)) {
      return { ok: false, error: `Card "${cardId}" is not in any column.` };
    }
  }

  return { ok: true };
}

