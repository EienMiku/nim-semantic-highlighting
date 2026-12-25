'use strict';

const vscode = require('vscode');
const { setTimeout: delay } = require('node:timers/promises');
const { tokensFor, legend } = require('./tokens');
const { highlight } = require('./suggest');

const section = 'nimSemanticHighlighting';

async function analyze(document, version, executable, signal) {
  if (document.isDirty) await delay(300, undefined, { signal });
  if (document.version !== version || document.isClosed) return;
  const text = document.getText();
  const reply = await highlight(document.fileName, document.isDirty ? text : undefined, executable, signal);
  if (signal.aborted || document.version !== version || document.isClosed) return;
  const builder = new vscode.SemanticTokensBuilder();
  for (const { line, start, length, type } of tokensFor(text, reply)) {
    builder.push(line, start, length, legend.indexOf(type), 0);
  }
  return builder.build();
}

function activate(context) {
  if (!vscode.workspace.isTrusted) return;
  const channel = vscode.window.createOutputChannel('Nim Semantic Highlighting');
  const refresh = new vscode.EventEmitter();
  const requests = new Map();
  function cancelAll() {
    for (const request of requests.values()) request.controller.abort();
    requests.clear();
  }

  const provider = {
    onDidChangeSemanticTokens: refresh.event,
    async provideDocumentSemanticTokens(document, cancellation) {
      const config = vscode.workspace.getConfiguration(section, document.uri);
      if (!config.get('enabled', true) || cancellation.isCancellationRequested) return;
      // A split editor and the scope inspector may request the same version.
      const { version } = document;
      let request = requests.get(document);
      if (!request || request.version !== version || request.controller.signal.aborted) {
        request?.controller.abort();
        const controller = new AbortController();
        const promise = analyze(document, version, config.get('nimsuggestPath'), controller.signal)
          .catch(error => {
            if (!controller.signal.aborted) channel.appendLine(error.message);
          })
          .finally(() => {
            if (requests.get(document) === request) requests.delete(document);
          });
        request = { controller, promise, version, readers: 0 };
        requests.set(document, request);
      }
      request.readers++;
      const subscription = cancellation.onCancellationRequested(() => {
        if (--request.readers === 0) request.controller.abort();
      });
      try {
        const tokens = await request.promise;
        if (!cancellation.isCancellationRequested) return tokens;
      } finally {
        subscription.dispose();
      }
    },
  };

  context.subscriptions.push(channel, refresh, { dispose: cancelAll },
    vscode.workspace.onDidCloseTextDocument(doc => requests.get(doc)?.controller.abort()),
    vscode.workspace.onDidChangeConfiguration(event => {
      if (event.affectsConfiguration(section)) {
        cancelAll();
        refresh.fire();
      }
    }),
    vscode.languages.registerDocumentSemanticTokensProvider(
      { language: 'nim', scheme: 'file' }, provider, new vscode.SemanticTokensLegend(legend)
    )
  );
}

module.exports = { activate };
