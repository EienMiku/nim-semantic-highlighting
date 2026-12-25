'use strict';

const fs = require('node:fs');
const { mkdtemp, writeFile, rm } = require('node:fs/promises');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const path = require('node:path');
const os = require('node:os');

const execute = promisify(execFile);

function executable(setting = 'nimsuggest') {
  if (path.isAbsolute(setting)) return setting;
  if (!setting || /[\\/]/.test(setting)) throw new Error('Use an executable name or an absolute nimsuggest path.');
  const dirs = (process.env.PATH || '').split(path.delimiter).filter(d => path.isAbsolute(d));
  if (setting === 'nimsuggest') dirs.push(path.join(os.homedir(), '.nimble', 'bin'));
  const name = process.platform === 'win32' && !/\.exe$/i.test(setting) ? setting + '.exe' : setting;
  for (const dir of dirs) {
    const file = path.join(dir, name);
    try {
      fs.accessSync(file, fs.constants.X_OK);
      if (fs.statSync(file).isFile()) return file;
    } catch { /* Try the next directory. */ }
  }
  throw new Error('Cannot find nimsuggest. Configure nimSemanticHighlighting.nimsuggestPath.');
}

async function highlight(file, dirtyText, setting, signal) {
  const command = executable(setting);
  let temp;
  try {
    let query = '"' + file + '"';
    if (dirtyText !== undefined) {
      temp = await mkdtemp(path.join(os.tmpdir(), 'nim-highlight-'));
      const snapshot = path.join(temp, 'buffer.nim');
      await writeFile(snapshot, dirtyText, { mode: 0o600, signal });
      query += ';"' + snapshot + '"';
    }
    if (/[\r\n"]/.test(file + (temp || ''))) throw new Error('Invalid path for nimsuggest protocol.');
    signal?.throwIfAborted();
    const request = execute(command, ['--stdin', '--v2', file], {
      signal, cwd: path.dirname(file), timeout: 30000, maxBuffer: 16 * 1024 * 1024,
      windowsHide: true,
      env: { ...process.env, PATH: path.dirname(command) + path.delimiter + (process.env.PATH || '') },
    });
    // An early compiler exit may close the pipe before the write completes.
    request.child.stdin?.on('error', () => {}).end('highlight ' + query + ':1:0\nquit\n');
    const { stdout } = await request;
    return stdout;
  } finally {
    if (temp) await rm(temp, { recursive: true, force: true, maxRetries: 3 });
  }
}

module.exports = { highlight, executable };
