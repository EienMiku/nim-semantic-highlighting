'use strict';

const kinds = {
  skModule: 'namespace', skType: 'type', skGenericParam: 'typeParameter',
  skField: 'property', skEnumField: 'enumMember', skParam: 'parameter',
  skVar: 'variable', skLet: 'variable', skConst: 'variable', skResult: 'variable',
  skForVar: 'variable', skGlobalVar: 'variable', skGlobalLet: 'variable',
  skProc: 'function', skFunc: 'function', skIterator: 'function',
  skConverter: 'function', skMethod: 'method', skMacro: 'macro', skTemplate: 'macro',
};
const primitiveTypes = new Set(['uint', 'uint8', 'uint16', 'uint32', 'uint64', 'int', 'int8', 'int16', 'int32', 'int64', 'cint', 'float', 'float32', 'float64', 'bool', 'string', 'auto', 'cstring', 'char', 'byte', 'tobject', 'typedesc', 'stmt', 'expr', 'any', 'untyped', 'typed']);
const legend = [...new Set([...Object.values(kinds), 'keyword'])];

function parseHighlights(reply) {
  const rows = new Map();
  for (const row of reply.split(/\r?\n/)) {
    const [tag, kind, line, col, size] = row.split('\t');
    if (tag !== 'highlight' || !Object.hasOwn(kinds, kind) || !(+size > 0)) continue;
    const index = +line - 1;
    if (!rows.has(index)) rows.set(index, new Map());
    rows.get(index).set(+col, { type: kinds[kind], size: +size });
  }
  return rows;
}

// Nimsuggest omits some parameter declarations and constructor field labels.
// Keep only punctuation and words outside comments and literals. Never infer
// a label without a compiler-identified type or named routine at its opening.
const word = /^[a-zA-Z_\u0080-\uFFFF]/;
const lexeme = /##?\[|\]##?|#|"""|"|'(?:\\.|[^'\\])'|`[^`]*`|[a-zA-Z_\u0080-\uFFFF][\w\u0080-\uFFFF]*|\S/g;
const routines = new Set(['proc', 'func', 'iterator', 'method', 'template', 'macro', 'converter']);

function tokensFor(text, reply) {
  const rows = parseHighlights(reply);
  const tokens = [];
  const brackets = [];
  const comments = [];
  let triple = false;
  const lines = text.split(/\r?\n/);
  for (let line = 0; line < lines.length; line++) {
    const source = lines[line];
    const highlights = rows.get(line);
    let previous, context;
    let byte = 0, last = 0;
    lexeme.lastIndex = 0;
    let match;
    while ((match = lexeme.exec(source))) {
      const [value] = match;
      const start = match.index;
      if (triple) {
        if (value === '"""') triple = false;
        continue;
      }
      if (value === '#[' || value === '##[') {
        comments.push(value === '#[' ? ']#' : ']##');
        continue;
      }
      if (comments.length) {
        if (value === comments.at(-1)) comments.pop();
        continue;
      }
      if (value === '#') break;
      if (value === '"""') {
        triple = true;
        continue;
      }
      if (value === '"') {
        const raw = start > 0 && word.test(source[start - 1]);
        while (lexeme.lastIndex < source.length) {
          const char = source[lexeme.lastIndex++];
          if (char === '"') {
            if (!raw || source[lexeme.lastIndex] !== '"') break;
            lexeme.lastIndex++;
          } else if (char === '\\' && !raw) lexeme.lastIndex++;
        }
        continue;
      }

      // UTF-8 byte columns in the protocol, UTF-16 code units in VS Code.
      byte += Buffer.byteLength(source.slice(last, start));
      last = start;
      const symbol = highlights?.get(byte);
      const parent = brackets.at(-1);
      if (word.test(value)) {
        const token = { line, start, length: value.length };
        if (symbol && symbol.size === Buffer.byteLength(value)) {
          tokens.push({ ...token, type: symbol.type === 'type' && primitiveTypes.has(value) ? 'keyword' : symbol.type });
        } else if (parent?.role && parent.expectName) {
          parent.pending.push(token);
        }
      }
      if (parent?.role) {
        if (value === ':' && parent.expectName) {
          for (const token of parent.pending) tokens.push({ ...token, type: parent.role });
          parent.pending = [];
          parent.expectName = false;
        } else if (value === ',' || value === ';') {
          if (parent.role === 'property') parent.pending = [];
          parent.expectName = true;
        } else if (value === '=') {
          parent.pending = [];
          parent.expectName = false;
        }
      }
      if (['(', '[', '{'].includes(value)) {
        const role = value === '(' ? context : undefined;
        brackets.push({ role, context, expectName: true, pending: [] });
        context = undefined;
      } else if ([')', ']', '}'].includes(value)) {
        const open = brackets.pop();
        context = value === ']' ? open?.context : undefined;
      } else if (symbol?.type === 'type') {
        context = 'property';
      } else if (symbol && routines.has(previous)) {
        context = 'parameter';
      } else if (value !== '*') {
        context = undefined;
      }
      previous = value;
    }
  }
  return tokens.sort((a, b) => a.line - b.line || a.start - b.start);
}

module.exports = { tokensFor, legend };
