import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile, readFile, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';
import { startServer, resolvePort } from '../server.js';
import { emptyBoard, createCard, moveCard } from '../public/board.js';

let dir;
let file;
let running;

async function boot() {
  running = await startServer({ dataFile: file, port: 0 });
  return `http://127.0.0.1:${running.port}`;
}

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'kanban-'));
  file = join(dir, 'board.json');
});

afterEach(async () => {
  if (running) await running.close();
  running = undefined;
  await rm(dir, { recursive: true, force: true });
});

const put = (base, body) =>
  fetch(`${base}/api/board`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });

test('with no data file, GET returns an empty Board with the five Columns', async () => {
  const base = await boot();
  const res = await fetch(`${base}/api/board`);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), emptyBoard());
});

test('a Board that was PUT comes back from GET', async () => {
  const base = await boot();
  const { board } = createCard(emptyBoard(), { title: 'Write spec', epic: 'Core', priority: 'High' });
  const saved = await put(base, board);
  assert.equal(saved.status, 200);
  const res = await fetch(`${base}/api/board`);
  assert.deepEqual(await res.json(), board);
});

test('a moved Card survives a round trip through PUT and GET, and a restart', async () => {
  let base = await boot();
  let { board } = createCard(emptyBoard(), { title: 'Travel', epic: 'Core', priority: 'Low' });
  board = createCard(board, { title: 'Stay' }).board;
  const moved = moveCard(board, 'KAN-1', 'In Review').board;
  assert.equal((await put(base, moved)).status, 200);

  let got = await (await fetch(`${base}/api/board`)).json();
  assert.deepEqual(got, moved);
  assert.deepEqual(got.columns['In Review'], ['KAN-1']);
  assert.deepEqual(got.columns.Backlog, ['KAN-2']);

  await running.close();
  base = await boot();
  got = await (await fetch(`${base}/api/board`)).json();
  assert.deepEqual(got, moved);
});

test('a saved Board survives a server restart', async () => {
  let base = await boot();
  const { board } = createCard(emptyBoard(), { title: 'Survive' });
  await put(base, board);
  await running.close();

  base = await boot();
  const res = await fetch(`${base}/api/board`);
  assert.deepEqual(await res.json(), board);
  assert.deepEqual(JSON.parse(await readFile(file, 'utf8')), board);
});

test('an invalid Board is rejected with an error and the stored Board is unchanged', async () => {
  const base = await boot();
  const { board: good } = createCard(emptyBoard(), { title: 'Keep me' });
  await put(base, good);

  const twoColumns = structuredClone(good);
  twoColumns.columns['Done'] = ['KAN-1'];
  const noTitle = structuredClone(good);
  noTitle.cards['KAN-1'].title = '';
  const badPriority = structuredClone(good);
  badPriority.cards['KAN-1'].priority = 'Urgent';
  const unknownColumn = structuredClone(good);
  unknownColumn.columns.Archive = [];

  for (const bad of [twoColumns, noTitle, badPriority, unknownColumn, { nope: true }]) {
    const res = await put(base, bad);
    assert.equal(res.status, 400);
    assert.equal(typeof (await res.json()).error, 'string');
  }
  const res = await fetch(`${base}/api/board`);
  assert.deepEqual(await res.json(), good);
});

test('a PUT whose body is not JSON is rejected with 400', async () => {
  const base = await boot();
  const res = await put(base, '{not json');
  assert.equal(res.status, 400);
});

test('the page is served at the root', async () => {
  const base = await boot();
  const res = await fetch(`${base}/`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /text\/html/);
});

test('files outside the page folder are not served', async () => {
  await writeFile(join(dir, 'secret.txt'), 'nope');
  const base = await boot();
  const res = await fetch(`${base}/..%2Fpackage.json`);
  assert.equal(res.status, 404);
});

test('GET / returns the page as HTML text, not a serialized Buffer', async () => {
  const base = await boot();
  const res = await fetch(`${base}/`);
  assert.match(res.headers.get('content-type'), /^text\/html/);
  const body = await res.text();
  assert.match(body, /^<!DOCTYPE html>/i);
  assert.doesNotMatch(body, /"type"\s*:\s*"Buffer"/);
});

test('scripts and styles are served as their real text, with the right content type', async () => {
  const base = await boot();
  const js = await fetch(`${base}/board.js`);
  assert.match(js.headers.get('content-type'), /^text\/javascript/);
  assert.match(await js.text(), /export function createCard/);

  const css = await fetch(`${base}/style.css`);
  assert.match(css.headers.get('content-type'), /^text\/css/);
  assert.match(await css.text(), /\.column\b/);
});

test('a file that is not valid JSON stops startup with an error naming the file, and is left untouched', async () => {
  const garbage = '{"nextId": 3, "cards": ';
  await writeFile(file, garbage);
  await assert.rejects(boot(), (err) => err.message.includes(file) && /not valid JSON/.test(err.message));
  assert.equal(await readFile(file, 'utf8'), garbage);
});

test('a file that parses but is not a valid Board stops startup naming the file and the problem, and is left untouched', async () => {
  const { board } = createCard(emptyBoard(), { title: 'Broken' });
  board.columns.Done = ['KAN-1'];
  const text = JSON.stringify(board);
  await writeFile(file, text);
  await assert.rejects(boot(), (err) => err.message.includes(file) && /multiple columns/.test(err.message));
  assert.equal(await readFile(file, 'utf8'), text);
});

test('saving leaves no temporary files behind, and the file is always a complete Board', async () => {
  const base = await boot();
  let board = emptyBoard();
  for (let i = 1; i <= 5; i++) board = createCard(board, { title: `Card ${i}` }).board;
  await Promise.all([put(base, board), put(base, board), put(base, board)]);
  assert.deepEqual(await readdir(dir), ['board.json']);
  assert.deepEqual(JSON.parse(await readFile(file, 'utf8')), board);
});

test('a failed save returns 500 and leaves the stored Board as it was', async () => {
  const base = await boot();
  const { board: good } = createCard(emptyBoard(), { title: 'Keep me' });
  await put(base, good);
  const before = await readFile(file, 'utf8');
  // Make the rename fail: a directory already sits where the temp file's target must go.
  await rm(file);
  await mkdir(file);
  const res = await put(base, good);
  assert.equal(res.status, 500);
  assert.deepEqual((await readdir(dir)).sort(), ['board.json']);
  await rm(file, { recursive: true });
  await writeFile(file, before);
  assert.deepEqual(await (await fetch(`${base}/api/board`)).json(), good);
});

test('an old-format board.json loads with empty Descriptions and is rewritten in the new shape on the next save', async () => {
  const old = {
    nextId: 2,
    cards: { 'KAN-1': { title: 'Old', epic: '', priority: 'Medium' } },
    columns: { ...emptyBoard().columns, Backlog: ['KAN-1'] },
  };
  await writeFile(file, JSON.stringify(old));
  const base = await boot();
  const got = await (await fetch(`${base}/api/board`)).json();
  assert.equal(got.cards['KAN-1'].description, '');
  assert.equal(JSON.parse(await readFile(file, 'utf8')).cards['KAN-1'].description, undefined);

  const { board } = createCard(got, { title: 'New', description: 'Persist me' });
  assert.equal((await put(base, board)).status, 200);
  assert.equal(JSON.parse(await readFile(file, 'utf8')).cards['KAN-1'].description, '');
});

test('a Description survives a server restart', async () => {
  let base = await boot();
  const { board } = createCard(emptyBoard(), { title: 'A', description: 'multi\nline <b>text</b>' });
  await put(base, board);
  await running.close();
  base = await boot();
  assert.deepEqual(await (await fetch(`${base}/api/board`)).json(), board);
});

test('resolvePort uses PORT when it is a valid port and falls back to 3000 otherwise', () => {
  assert.equal(resolvePort({}), 3000);
  assert.equal(resolvePort({ PORT: '8080' }), 8080);
  for (const bad of ['', 'abc', '0', '-1', '70000', '80.5']) assert.equal(resolvePort({ PORT: bad }), 3000);
});

function freePort() {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once('error', reject);
    probe.listen(0, () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}

test('`node server.js` listens on the port named by PORT and saves to DATA_FILE', async () => {
  const port = await freePort();
  const child = spawn(process.execPath, [fileURLToPath(new URL('../server.js', import.meta.url))], {
    env: { ...process.env, PORT: String(port), DATA_FILE: file },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  try {
    let out = '';
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`server did not start; output: ${out}`)), 5000);
      child.once('exit', (code) => reject(new Error(`server exited with ${code}; output: ${out}`)));
      for (const stream of [child.stdout, child.stderr]) {
        stream.on('data', (chunk) => {
          out += chunk;
          if (out.includes(`localhost:${port}`)) { clearTimeout(timer); resolve(); }
        });
      }
    });
    const base = `http://127.0.0.1:${port}`;
    assert.deepEqual(await (await fetch(`${base}/api/board`)).json(), emptyBoard());
    const { board } = createCard(emptyBoard(), { title: 'Via the CLI' });
    assert.equal((await put(base, board)).status, 200);
    assert.deepEqual(JSON.parse(await readFile(file, 'utf8')), board);
  } finally {
    child.removeAllListeners('exit');
    child.kill();
  }
});
