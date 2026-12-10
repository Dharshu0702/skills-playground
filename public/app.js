import { COLUMNS, PRIORITIES, MAX_TITLE, MAX_EPIC, MAX_DESCRIPTION, createCard, editCard, deleteCard, moveCard } from './board.js';

const boardEl = document.querySelector('#board');
const formEl = document.querySelector('#create-form');
const messageEl = document.querySelector('#message');

let board = null;
let draggedId = null;

const dropLine = document.createElement('div');
dropLine.className = 'drop-line';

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

// Where should the dragged Card land among the other Cards in a Column?
// `cards` are the Column's Card elements in order, WITHOUT the dragged one, so
// the index you return is exactly the `position` that moveCard() expects.
// `clientY` is the pointer's vertical position.
// Return 0 to drop above the first Card, cards.length to drop below the last.
function dropIndex(cards, clientY) {
  for (let i = 0; i < cards.length; i++) {
    const rect = cards[i].getBoundingClientRect();
    const midpoint = rect.top + rect.height / 2;
    if (clientY < midpoint) {
      return i;
    }
  }
  return cards.length;
}


function clearDragState() {
  draggedId = null;
  dropLine.remove();
  boardEl.classList.remove('is-dragging');
  for (const el of boardEl.querySelectorAll('.dragging, .drop-target')) {
    el.classList.remove('dragging', 'drop-target');
  }
}

function cardsInList(list) {
  return [...list.querySelectorAll('.card:not(.dragging)')];
}

function cardElement(id, card, currentColumn) {
  const el = document.createElement('article');
  el.className = 'card';
  el.dataset.id = id;
  el.draggable = true;
  el.addEventListener('dragstart', (event) => {
    draggedId = id;
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', id);
    // Dim after the browser has captured the drag image, or the ghost is dim too.
    setTimeout(() => {
      if (draggedId !== id) return;
      el.classList.add('dragging');
      boardEl.classList.add('is-dragging');
    }, 0);
  });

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

  const moverLabel = document.createElement('label');
  moverLabel.className = 'move-to-label';
  const moverText = document.createElement('span');
  moverText.textContent = 'Move to';
  moverLabel.append(moverText, mover);

  const actions = document.createElement('div');
  actions.className = 'card-actions';
  const editBtn = document.createElement('button');
  editBtn.type = 'button';
  editBtn.textContent = 'Edit';
  editBtn.setAttribute('aria-label', `Edit ${id}`);
  editBtn.addEventListener('click', () => startEdit(el, id, card));
  const deleteBtn = document.createElement('button');
  deleteBtn.type = 'button';
  deleteBtn.textContent = 'Delete';
  deleteBtn.setAttribute('aria-label', `Delete ${id}`);
  deleteBtn.addEventListener('click', () => startDelete(el, id, actions));
  actions.append(editBtn, deleteBtn);

  el.append(idEl, actions, titleEl);
  if (card.description) {
    // textContent, never innerHTML; CSS keeps the line breaks.
    const descriptionEl = document.createElement('p');
    descriptionEl.className = 'card-description';
    descriptionEl.textContent = card.description;
    el.append(descriptionEl);
  }
  el.append(meta, moverLabel);
  return el;
}

function startDelete(el, id, actions) {
  const confirm = document.createElement('div');
  confirm.className = 'delete-confirm';
  confirm.setAttribute('role', 'group');
  confirm.setAttribute('aria-label', `Delete ${id}?`);
  const question = document.createElement('span');
  question.textContent = 'Delete?';
  const yes = document.createElement('button');
  yes.type = 'button';
  yes.textContent = 'Yes';
  const no = document.createElement('button');
  no.type = 'button';
  no.textContent = 'No';
  yes.addEventListener('click', () => {
    const result = deleteCard(board, id);
    if (!result.ok) return showMessage(result.error);
    showMessage('');
    board = result.board;
    render();
    save();
  });
  no.addEventListener('click', () => {
    confirm.remove();
    actions.hidden = false;
    actions.querySelector('button:last-child').focus();
  });
  confirm.append(question, yes, no);
  actions.hidden = true;
  actions.after(confirm);
  no.focus();
}

// Replace the Card's content with an inline edit form.
function startEdit(el, id, card) {
  el.draggable = false;
  const form = document.createElement('form');
  form.className = 'edit-form';

  const title = document.createElement('input');
  title.name = 'title';
  title.value = card.title;
  title.maxLength = MAX_TITLE;
  title.required = true;
  title.setAttribute('aria-label', `Title of ${id}`);

  const epic = document.createElement('input');
  epic.name = 'epic';
  epic.value = card.epic;
  epic.maxLength = MAX_EPIC;
  epic.placeholder = 'Epic (optional)';
  epic.setAttribute('aria-label', `Epic of ${id}`);

  const priority = document.createElement('select');
  priority.name = 'priority';
  priority.setAttribute('aria-label', `Priority of ${id}`);
  for (const p of PRIORITIES) priority.append(new Option(p, p, false, p === card.priority));

  const description = document.createElement('textarea');
  description.name = 'description';
  description.value = card.description;
  description.maxLength = MAX_DESCRIPTION;
  description.rows = 3;
  description.placeholder = 'Description (optional)';
  description.setAttribute('aria-label', `Description of ${id}`);

  const save_ = document.createElement('button');
  save_.type = 'submit';
  save_.textContent = 'Save';
  const cancel = document.createElement('button');
  cancel.type = 'button';
  cancel.textContent = 'Cancel';
  cancel.addEventListener('click', () => render());

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const result = editCard(board, id, { title: title.value, epic: epic.value, priority: priority.value, description: description.value });
    if (!result.ok) return showMessage(result.error);
    showMessage('');
    board = result.board;
    render();
    save();
  });
  form.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') render();
  });

  form.append(title, epic, priority, description, save_, cancel);
  el.replaceChildren(form);
  title.focus();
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
    if (board.columns[name].length === 0) {
      const hint = document.createElement('p');
      hint.className = 'empty-hint';
      hint.textContent = 'Drop here';
      list.append(hint);
    }
    column.append(list);

    column.addEventListener('dragover', (event) => {
      if (!draggedId) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'move';
      for (const el of boardEl.querySelectorAll('.drop-target')) el.classList.remove('drop-target');
      column.classList.add('drop-target');
      const cards = cardsInList(list);
      const index = Math.max(0, Math.min(dropIndex(cards, event.clientY), cards.length));
      if (index < cards.length) cards[index].before(dropLine);
      else list.append(dropLine);
    });
    column.addEventListener('drop', (event) => {
      if (!draggedId) return;
      event.preventDefault();
      const id = draggedId;
      const index = cardsInList(list).length === 0
        ? 0
        : Math.max(0, Math.min(dropIndex(cardsInList(list), event.clientY), cardsInList(list).length));
      clearDragState();
      const result = moveCard(board, id, name, index);
      if (!result.ok) return showMessage(result.error);
      // Dropping a Card where it started changes nothing: skip the re-render and save.
      if (JSON.stringify(result.board.columns) === JSON.stringify(board.columns)) return;
      showMessage('');
      board = result.board;
      render();
      save();
    });
    boardEl.append(column);
  }
}

document.addEventListener('dragend', clearDragState);

formEl.addEventListener('submit', (event) => {
  event.preventDefault();
  const data = new FormData(formEl);
  const result = createCard(board, {
    title: data.get('title'),
    epic: data.get('epic'),
    priority: data.get('priority'),
    description: data.get('description'),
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
