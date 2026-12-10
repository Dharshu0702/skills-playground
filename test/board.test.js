import { test } from 'node:test';
import assert from 'node:assert/strict';
import { COLUMNS, emptyBoard, upgradeBoard, createCard, editCard, deleteCard, moveCard, validateBoard } from '../public/board.js';

test('a new Board has the five Columns in workflow order, all empty', () => {
  const board = emptyBoard();
  assert.deepEqual(Object.keys(board.columns), [
    'Backlog',
    'Selected for Development',
    'In Progress',
    'In Review',
    'Done',
  ]);
  assert.deepEqual(COLUMNS, Object.keys(board.columns));
  for (const ids of Object.values(board.columns)) assert.deepEqual(ids, []);
});

test('creating a Card puts it at the bottom of Backlog with Priority Medium and the first Card ID', () => {
  const first = createCard(emptyBoard(), { title: 'Write spec' });
  assert.equal(first.ok, true);
  assert.deepEqual(first.board.columns.Backlog, ['KAN-1']);
  assert.deepEqual(first.board.cards['KAN-1'], { title: 'Write spec', epic: '', priority: 'Medium', description: '' });

  const second = createCard(first.board, { title: 'Build it', epic: 'Core', priority: 'High' });
  assert.deepEqual(second.board.columns.Backlog, ['KAN-1', 'KAN-2']);
  assert.deepEqual(second.board.cards['KAN-2'], { title: 'Build it', epic: 'Core', priority: 'High', description: '' });
});

test('title and Epic are trimmed before being stored', () => {
  const result = createCard(emptyBoard(), { title: '  Fix login  ', epic: ' Auth ' });
  assert.equal(result.ok, true);
  assert.deepEqual(result.board.cards['KAN-1'], { title: 'Fix login', epic: 'Auth', priority: 'Medium', description: '' });
});

test('an empty or whitespace-only title is rejected and the Board is unchanged', () => {
  for (const title of ['', '   ', undefined]) {
    const result = createCard(emptyBoard(), { title });
    assert.equal(result.ok, false);
    assert.match(result.error, /title/i);
    assert.equal(result.board, undefined);
  }
});

test('a title over 120 characters is rejected, exactly 120 is accepted', () => {
  assert.equal(createCard(emptyBoard(), { title: 'a'.repeat(121) }).ok, false);
  assert.equal(createCard(emptyBoard(), { title: 'a'.repeat(120) }).ok, true);
});

test('an Epic over 40 characters is rejected, exactly 40 is accepted, empty is allowed', () => {
  assert.equal(createCard(emptyBoard(), { title: 'x', epic: 'e'.repeat(41) }).ok, false);
  assert.equal(createCard(emptyBoard(), { title: 'x', epic: 'e'.repeat(40) }).ok, true);
  assert.equal(createCard(emptyBoard(), { title: 'x', epic: '' }).ok, true);
});

test('Priority must be Low, Medium or High', () => {
  for (const priority of ['Low', 'Medium', 'High']) {
    assert.equal(createCard(emptyBoard(), { title: 'x', priority }).ok, true);
  }
  for (const priority of ['Urgent', 'low', '', 3]) {
    const result = createCard(emptyBoard(), { title: 'x', priority });
    assert.equal(result.ok, false);
    assert.match(result.error, /priority/i);
  }
});

// --- validateBoard ---

function boardWithTwoCards() {
  let board = emptyBoard();
  board = createCard(board, { title: 'One' }).board;
  board = createCard(board, { title: 'Two', epic: 'Core', priority: 'High' }).board;
  return board;
}

test('validateBoard accepts an empty Board and a Board built through the module', () => {
  assert.equal(validateBoard(emptyBoard()).ok, true);
  assert.equal(validateBoard(boardWithTwoCards()).ok, true);
});

test('validateBoard rejects a Card that appears in two Columns', () => {
  const board = boardWithTwoCards();
  board.columns['In Progress'] = ['KAN-1'];
  assert.equal(validateBoard(board).ok, false);
});

test('validateBoard rejects a Card ID that appears twice in the same Column', () => {
  const board = boardWithTwoCards();
  board.columns.Backlog = ['KAN-1', 'KAN-1', 'KAN-2'];
  assert.equal(validateBoard(board).ok, false);
});

test('validateBoard rejects a Column listing an ID that has no Card', () => {
  const board = boardWithTwoCards();
  board.columns.Done = ['KAN-99'];
  assert.equal(validateBoard(board).ok, false);
});

test('validateBoard rejects a Card that sits in no Column', () => {
  const board = boardWithTwoCards();
  board.columns.Backlog = ['KAN-1'];
  assert.equal(validateBoard(board).ok, false);
});

test('validateBoard rejects an unknown, missing or reordered Column', () => {
  const extra = boardWithTwoCards();
  extra.columns.Archive = [];
  assert.equal(validateBoard(extra).ok, false);

  const missing = boardWithTwoCards();
  delete missing.columns.Done;
  assert.equal(validateBoard(missing).ok, false);

  const reordered = boardWithTwoCards();
  reordered.columns = Object.fromEntries(Object.entries(reordered.columns).reverse());
  assert.equal(validateBoard(reordered).ok, false);
});

test('validateBoard rejects Cards with a bad title or Priority', () => {
  const noTitle = boardWithTwoCards();
  noTitle.cards['KAN-1'].title = '  ';
  assert.equal(validateBoard(noTitle).ok, false);

  const badPriority = boardWithTwoCards();
  badPriority.cards['KAN-2'].priority = 'Urgent';
  assert.equal(validateBoard(badPriority).ok, false);
});

test('validateBoard rejects a counter that would reissue an existing Card ID', () => {
  const board = boardWithTwoCards();
  board.nextId = 2;
  assert.equal(validateBoard(board).ok, false);
});

test('validateBoard rejects things that are not a Board at all', () => {
  for (const junk of [null, undefined, 'board', 42, [], {}, { nextId: 1 }]) {
    assert.equal(validateBoard(junk).ok, false);
  }
});

test('validateBoard rejects stored Cards that are missing Priority or Epic, or carry extra fields', () => {
  const noPriority = boardWithTwoCards();
  delete noPriority.cards['KAN-1'].priority;
  assert.equal(validateBoard(noPriority).ok, false);

  const noEpic = boardWithTwoCards();
  delete noEpic.cards['KAN-1'].epic;
  assert.equal(validateBoard(noEpic).ok, false);

  const extra = boardWithTwoCards();
  extra.cards['KAN-1'].colour = 'red';
  assert.equal(validateBoard(extra).ok, false);
});

// --- Move ---

function boardWithCards(...titles) {
  let board = emptyBoard();
  for (const title of titles) board = createCard(board, { title, epic: 'E', priority: 'High' }).board;
  return board;
}

test('a Card can be moved from any Column to any other, including backwards', () => {
  for (const from of COLUMNS) {
    for (const to of COLUMNS) {
      if (from === to) continue;
      let board = boardWithCards('A');
      board = moveCard(board, 'KAN-1', from).board;
      const result = moveCard(board, 'KAN-1', to);
      assert.equal(result.ok, true, `${from} -> ${to}`);
      assert.deepEqual(result.board.columns[to], ['KAN-1']);
      assert.deepEqual(result.board.columns[from], []);
      assert.equal(validateBoard(result.board).ok, true);
    }
  }
});

test('a moved Card goes to the bottom of the target Column', () => {
  let board = boardWithCards('A', 'B', 'C');
  board = moveCard(board, 'KAN-1', 'Done').board;
  board = moveCard(board, 'KAN-2', 'Done').board;
  assert.deepEqual(board.columns.Done, ['KAN-1', 'KAN-2']);
  assert.deepEqual(board.columns.Backlog, ['KAN-3']);
});

test('a Move keeps the Card ID and attributes, and does not mutate the input Board', () => {
  const before = boardWithCards('A');
  const snapshot = structuredClone(before);
  const result = moveCard(before, 'KAN-1', 'In Review');
  assert.deepEqual(result.board.cards, before.cards);
  assert.equal(result.board.nextId, before.nextId);
  assert.deepEqual(before, snapshot);
});

test('choosing the Card\'s current Column changes nothing, even if it is not at the bottom', () => {
  const board = boardWithCards('A', 'B', 'C');
  const result = moveCard(board, 'KAN-1', 'Backlog');
  assert.equal(result.ok, true);
  assert.deepEqual(result.board, board);
  assert.deepEqual(result.board.columns.Backlog, ['KAN-1', 'KAN-2', 'KAN-3']);
});

test('an explicit position inserts at that index, clamped to the Column\'s bounds', () => {
  let board = boardWithCards('A', 'B', 'C', 'D');
  board = moveCard(board, 'KAN-3', 'Done').board;
  board = moveCard(board, 'KAN-4', 'Done').board;
  assert.deepEqual(moveCard(board, 'KAN-1', 'Done', 1).board.columns.Done, ['KAN-3', 'KAN-1', 'KAN-4']);
  assert.deepEqual(moveCard(board, 'KAN-1', 'Done', 0).board.columns.Done, ['KAN-1', 'KAN-3', 'KAN-4']);
  assert.deepEqual(moveCard(board, 'KAN-1', 'Done', 99).board.columns.Done, ['KAN-3', 'KAN-4', 'KAN-1']);
  assert.deepEqual(moveCard(board, 'KAN-1', 'Done', -5).board.columns.Done, ['KAN-1', 'KAN-3', 'KAN-4']);
});

test('an explicit position within the same Column reorders without losing or duplicating the Card', () => {
  const board = boardWithCards('A', 'B', 'C');
  const toTop = moveCard(board, 'KAN-3', 'Backlog', 0);
  assert.deepEqual(toTop.board.columns.Backlog, ['KAN-3', 'KAN-1', 'KAN-2']);
  const toEnd = moveCard(board, 'KAN-1', 'Backlog', 99);
  assert.deepEqual(toEnd.board.columns.Backlog, ['KAN-2', 'KAN-3', 'KAN-1']);
  assert.equal(validateBoard(toTop.board).ok, true);
});

test('moving an unknown Card, an unknown Column, or to a non-integer position is rejected', () => {
  const board = boardWithCards('A');
  for (const result of [
    moveCard(board, 'KAN-9', 'Done'),
    moveCard(board, 'KAN-1', 'Archive'),
    moveCard(board, 'KAN-1', 'Done', 1.5),
  ]) {
    assert.equal(result.ok, false);
    assert.equal(typeof result.error, 'string');
    assert.equal(result.board, undefined);
  }
  assert.equal(moveCard(board, 'toString', 'Done').ok, false);
});

test('editing a Card changes title, Epic and Priority, trimmed, and nothing else', () => {
  let board = createCard(emptyBoard(), { title: 'A', epic: 'Core' }).board;
  board = createCard(board, { title: 'B' }).board;
  board = moveCard(board, 'KAN-1', 'In Progress').board;
  const result = editCard(board, 'KAN-1', { title: '  New  ', epic: ' Auth ', priority: 'High' });
  assert.equal(result.ok, true);
  assert.deepEqual(result.board.cards['KAN-1'], { title: 'New', epic: 'Auth', priority: 'High', description: '' });
  assert.deepEqual(result.board.columns, board.columns);
  assert.equal(result.board.nextId, board.nextId);
  assert.deepEqual(result.board.cards['KAN-2'], board.cards['KAN-2']);
  assert.equal(validateBoard(result.board).ok, true);
});

test('clearing the Epic while editing leaves it empty', () => {
  const board = createCard(emptyBoard(), { title: 'A', epic: 'Core' }).board;
  const result = editCard(board, 'KAN-1', { title: 'A', epic: '', priority: 'Medium' });
  assert.equal(result.board.cards['KAN-1'].epic, '');
});

test('editing validates like creation and leaves the Board unchanged on failure', () => {
  const board = createCard(emptyBoard(), { title: 'A' }).board;
  for (const input of [{ title: '  ' }, { title: 'x'.repeat(121) }, { title: 'x', epic: 'e'.repeat(41) }, { title: 'x', priority: 'Urgent' }]) {
    assert.equal(editCard(board, 'KAN-1', input).ok, false);
  }
  assert.equal(editCard(board, 'KAN-9', { title: 'x' }).ok, false);
  assert.equal(board.cards['KAN-1'].title, 'A');
});

test('deleting a Card removes it from its Column and the Board, without mutating the input', () => {
  let board = createCard(emptyBoard(), { title: 'A' }).board;
  board = createCard(board, { title: 'B' }).board;
  board = moveCard(board, 'KAN-2', 'Done').board;
  const result = deleteCard(board, 'KAN-2');
  assert.equal(result.ok, true);
  assert.deepEqual(result.board.columns.Done, []);
  assert.deepEqual(result.board.columns.Backlog, ['KAN-1']);
  assert.equal('KAN-2' in result.board.cards, false);
  assert.equal(validateBoard(result.board).ok, true);
  assert.deepEqual(board.columns.Done, ['KAN-2']);
  assert.equal(deleteCard(board, 'KAN-9').ok, false);
});

test('a deleted Card ID is never reissued', () => {
  let board = createCard(emptyBoard(), { title: 'A' }).board;
  board = createCard(board, { title: 'B' }).board;
  board = deleteCard(board, 'KAN-2').board;
  board = createCard(board, { title: 'C' }).board;
  assert.deepEqual(board.columns.Backlog, ['KAN-1', 'KAN-3']);
});

test('a Card can be created with a Description, which is trimmed and keeps its line breaks', () => {
  const result = createCard(emptyBoard(), { title: 'A', description: '  line one\nline two  ' });
  assert.equal(result.ok, true);
  assert.equal(result.board.cards['KAN-1'].description, 'line one\nline two');
});

test('a missing or empty Description is stored as an empty string', () => {
  assert.equal(createCard(emptyBoard(), { title: 'A' }).board.cards['KAN-1'].description, '');
  assert.equal(createCard(emptyBoard(), { title: 'A', description: '   ' }).board.cards['KAN-1'].description, '');
});

test('a Description of exactly 1,000 characters is accepted and 1,001 is rejected', () => {
  assert.equal(createCard(emptyBoard(), { title: 'A', description: 'd'.repeat(1000) }).ok, true);
  const tooLong = createCard(emptyBoard(), { title: 'A', description: 'd'.repeat(1001) });
  assert.equal(tooLong.ok, false);
  assert.match(tooLong.error, /Description/);
});

test('a Description that is not text is rejected with a clear error', () => {
  for (const description of [42, true, ['x'], { a: 1 }]) {
    const result = createCard(emptyBoard(), { title: 'A', description });
    assert.equal(result.ok, false);
    assert.match(result.error, /Description must be text/);
  }
});

test('editing a Card changes its Description, and an empty one clears it', () => {
  let board = createCard(emptyBoard(), { title: 'A', description: 'first' }).board;
  board = editCard(board, 'KAN-1', { title: 'A', epic: '', priority: 'Medium', description: ' second ' }).board;
  assert.equal(board.cards['KAN-1'].description, 'second');
  board = editCard(board, 'KAN-1', { title: 'A', epic: '', priority: 'Medium', description: '' }).board;
  assert.equal(board.cards['KAN-1'].description, '');
});

test('editing without a Description keeps it, and moving a Card never alters it', () => {
  let board = createCard(emptyBoard(), { title: 'A', description: 'keep me' }).board;
  board = editCard(board, 'KAN-1', { title: 'B', epic: 'E', priority: 'High' }).board;
  assert.equal(board.cards['KAN-1'].description, 'keep me');
  board = moveCard(board, 'KAN-1', 'Done', 0).board;
  assert.equal(board.cards['KAN-1'].description, 'keep me');
  assert.equal(editCard(board, 'KAN-1', { title: 'B', description: 'x'.repeat(1001) }).ok, false);
});

test('a Board with Descriptions is valid; a stored Card with extra or untrimmed fields is not', () => {
  const board = createCard(emptyBoard(), { title: 'A', description: 'hello' }).board;
  assert.deepEqual(validateBoard(board), { ok: true });
  const untrimmed = structuredClone(board);
  untrimmed.cards['KAN-1'].description = ' hello ';
  assert.equal(validateBoard(untrimmed).ok, false);
  const missing = structuredClone(board);
  delete missing.cards['KAN-1'].description;
  assert.equal(validateBoard(missing).ok, false);
});

test('an old-format Board (Cards without a Description) is upgraded, not rejected', () => {
  const old = {
    nextId: 3,
    cards: {
      'KAN-1': { title: 'Old', epic: 'Core', priority: 'High' },
      'KAN-2': { title: 'Older', epic: '', priority: 'Low' },
    },
    columns: { ...emptyBoard().columns, Backlog: ['KAN-1'], Done: ['KAN-2'] },
  };
  const snapshot = structuredClone(old);
  assert.equal(validateBoard(old).ok, false);
  const upgraded = upgradeBoard(old);
  assert.deepEqual(validateBoard(upgraded), { ok: true });
  assert.equal(upgraded.cards['KAN-1'].description, '');
  assert.deepEqual(upgraded.columns, old.columns);
  assert.deepEqual(old, snapshot);
});
