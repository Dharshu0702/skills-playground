import { COLUMNS, createCard, moveCard } from './board.js';

const boardEl = document.querySelector('#board');
const formEl = document.querySelector('#create-form');
const messageEl = document.querySelector('#message');

let board = null;

function showMessage(text) {
  messageEl.textContent = text;
  messageEl.hidden = !text;
}

async function loadBoard() {
  try {
    const res = await fetch('/api/board');
    if (!res.ok) throw new Error('The board could not be loaded.');
    board = await res.json();
    render();
  } catch (err) {
    showMessage(err.message);
  }
}

// Save the whole Board in the background. On failure, show the problem and
// fall back to what is actually on disk.
async function save() {
  try {
    const res = await fetch('/api/board', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(board),
    });
    if (!res.ok) throw new Error((await res.json()).error ?? 'The board could not be saved.');
  } catch (err) {
    showMessage(err.message);
    await loadBoard();
  }
}

function cardElement(id, card, currentColumn) {
  const el = document.createElement('article');
  el.className = 'card';
  el.dataset.id = id;

  const idEl = document.createElement('span');
  idEl.className = 'card-id';
  idEl.textContent = id;

  const titleEl = document.createElement('p');
  titleEl.className = 'card-title';
  titleEl.textContent = card.title;

  const meta = document.createElement('div');
  meta.className = 'card-meta';
  if (card.epic) {
    const epic = document.createElement('span');
    epic.className = 'epic';
    epic.textContent = card.epic;
    meta.append(epic);
  }
  const priority = document.createElement('span');
  priority.className = `priority priority-${card.priority.toLowerCase()}`;
  priority.textContent = card.priority;
  meta.append(priority);

  const mover = document.createElement('select');
  mover.className = 'move-to';
  mover.setAttribute('aria-label', `Move ${id} to...`);
  for (const name of COLUMNS) {
    const option = new Option(name, name, false, name === currentColumn);
    mover.append(option);
  }
  mover.addEventListener('change', () => {
    const result = moveCard(board, id, mover.value);
    if (!result.ok) {
      mover.value = currentColumn;
      return showMessage(result.error);
    }
    showMessage('');
    board = result.board;
    render();
    save();
  });

  el.append(idEl, titleEl, meta, mover);
  return el;
}

function render() {
  boardEl.replaceChildren();
  for (const name of COLUMNS) {
    const column = document.createElement('section');
    column.className = 'column';
    column.dataset.column = name;

    const heading = document.createElement('h2');
    heading.textContent = `${name} (${board.columns[name].length})`;
    column.append(heading);

    const list = document.createElement('div');
    list.className = 'cards';
    for (const id of board.columns[name]) list.append(cardElement(id, board.cards[id], name));
    column.append(list);
    boardEl.append(column);
  }
}

formEl.addEventListener('submit', (event) => {
  event.preventDefault();
  const data = new FormData(formEl);
  const result = createCard(board, {
    title: data.get('title'),
    epic: data.get('epic'),
    priority: data.get('priority'),
  });
  if (!result.ok) return showMessage(result.error);
  showMessage('');
  board = result.board;
  render();
  formEl.reset();
  formEl.elements.title.focus();
  save();
});

loadBoard();
