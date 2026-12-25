# Nim Semantic Highlighting

A VS Code extension that uses `nimsuggest highlight` to color Nim identifiers by their role. It works alongside the Nim extension that provides TextMate highlighting, completion and navigation.

```nim
type Bounds = object
  low, high: int

proc width(range: Bounds): int =
  range.high - range.low
```

Here, `range` is a parameter and `high` and `low` are properties. VS Code themes choose the colors for those semantic token types. A TextMate injection gives bare `range` a neutral scope and uses keyword scopes for primitive types and `tuple`. For upright functions regardless of their spelling, set `"function:nim": { "italic": false }` in `editor.semanticTokenColorCustomizations.rules`. This overrides inherited italics without changing the function color.

## Getting started

1. Install Nim with `nimsuggest` on the machine running the workspace extension host. For SSH, WSL or a container, use the remote machine.
2. Run **Extensions: Install from VSIX…** in VS Code and select the [VSIX from the latest release](https://github.com/EienMiku/nim-semantic-highlighting/releases/latest).
3. Open a saved Nim file in a trusted workspace. Use **Developer: Inspect Editor Tokens and Scopes** on an identifier to see its semantic token type.

If your theme disables semantic highlighting, enable it for Nim in settings:

```json
{
  "[nim]": {
    "editor.semanticHighlighting.enabled": true
  }
}
```

Use `nimSemanticHighlighting.nimsuggestPath` to select an executable. The default looks for `nimsuggest` on PATH and in `~/.nimble/bin`. To switch off just this provider, set `nimSemanticHighlighting.enabled` to false.

## How it works

The extension runs a local nimsuggest process for the active file after a short editing pause. Unsaved changes to an existing file are passed through a temporary copy. Analysis uses the file itself as the project entry point. Imports reflect the files on disk. A module that requires flags or definitions from another entry point may produce incomplete results.

Nimsuggest sometimes omits parameter declarations and object constructor labels. The extension infers these in named routines and typed constructors using the surrounding syntax. This is a best effort, especially in incomplete code and macros. Operators and implicit calls do not receive semantic tokens.

Nimsuggest can execute project configuration and macros. The extension stays disabled in untrusted workspaces. Check **Output → Nim Semantic Highlighting** for analysis errors.

## Development

Use Node.js 24 and Nim with nimsuggest. From the repository root:

```sh
npm ci
npm test
npm run package
```

The VSIX appears in the repository root. To try the extension from source, launch VS Code with `code --extensionDevelopmentPath="$PWD" /path/to/nim-project`.

Inspired by the [nim.nvim highlighter](https://github.com/alaviss/nim.nvim/blob/master/autoload/nim/suggest/highlight.vim). Licensed under MIT.
