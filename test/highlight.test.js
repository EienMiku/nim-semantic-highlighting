'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { mkdtemp, writeFile, readFile, rm } = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { highlight } = require('../src/suggest');
const { tokensFor } = require('../src/tokens');

function labels(text, reply) {
  const lines = text.split(/\r?\n/);
  return tokensFor(text, reply).map(({ line, start, length, type }) =>
    [lines[line].slice(start, start + length), type]);
}

test('converts UTF-8 columns to UTF-16 and ignores implicit calls, operators and duplicate rows', () => {
  const text = '# comment\r\necho "🔥", 范围.low + 1';
  const reply = [
    'highlight\tskField\t2\t20\t3',
    'highlight\tskParam\t2\t13\t6',
    'highlight\tskParam\t2\t13\t6',
    'highlight\tskIterator\t2\t13\t0',
    'highlight\tskProc\t2\t24\t1',
    'highlight\tskUnknown\t2\t0\t4',
    'highlight\tskProc\t99\t0\t4',
    'usage: sug|con|def',
  ].join('\r\n');
  assert.deepEqual(tokensFor(text, reply), [
    { line: 1, start: 11, length: 2, type: 'parameter' },
    { line: 1, start: 14, length: 3, type: 'property' },
  ]);
});

test('infers grouped parameters and constructor labels with compiler anchors only', () => {
  const text = [
    'proc run*[T](',
    '  a, b: T, # ignore: int',
    '  c: string = "foo, bar: 1") =',
    '  Point(x: fn(1, 2), #[ ignore: ]# y: 3)',
    '  fn(other: 42)',
    '  """Point(missing: 0)"""',
  ].join('\n');
  const reply = 'highlight\tskProc\t1\t5\t3\nhighlight\tskType\t4\t2\t5';
  assert.deepEqual(labels(text, reply), [
    ['run', 'function'], ['a', 'parameter'], ['b', 'parameter'], ['c', 'parameter'],
    ['Point', 'type'], ['x', 'property'], ['y', 'property'],
  ]);
  assert.deepEqual(labels(text, ''), []);
});

test('nimsuggest classifies shadowed names in a saved file and an unsaved buffer', async t => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'nim semantic test '));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'sample.nim');
  const saved = [
    'type Bounds = object',
    '  low, high: int',
    'proc width(range: Bounds): int =',
    '  range.high - range.low',
    'echo width(Bounds(low: 1, high: 3))',
    '',
  ].join('\n');
  await writeFile(file, saved);
  const result = labels(saved, await highlight(file));
  for (const [name, kind] of [['range', 'parameter'], ['low', 'property'], ['high', 'property']]) {
    assert.deepEqual(result.filter(([id]) => id === name).map(([, type]) => type), Array(3).fill(kind));
  }
  assert.ok(result.some(([id, type]) => id === 'echo' && type === 'function'));
  const dirty = saved + 'echo "🔥", high(int)\n';
  const edited = labels(dirty, await highlight(file, dirty));
  assert.ok(edited.some(([id, type]) => id === 'high' && type === 'function'));
  assert.equal(await readFile(file, 'utf8'), saved);
});

test('aborted requests do not return tokens', async () => {
  await assert.rejects(highlight(__filename, 'discard', undefined, AbortSignal.abort()), { name: 'AbortError' });
});
