// CodeMirror 6 entry point — re-exports everything needed for the editor.
// Built with: cd Resources/code-editor && ./build.sh

export {
  EditorView, keymap, highlightSpecialChars, drawSelection,
  dropCursor, highlightActiveLine, rectangularSelection,
  crosshairCursor, lineNumbers, highlightActiveLineGutter,
  Decoration, ViewPlugin
} from "@codemirror/view";

export { EditorState, Compartment } from "@codemirror/state";

export {
  defaultHighlightStyle, syntaxHighlighting, indentOnInput,
  bracketMatching, foldGutter, foldKeymap,
  HighlightStyle, indentUnit
} from "@codemirror/language";

export { tags } from "@lezer/highlight";

export {
  defaultKeymap, history, historyKeymap, indentWithTab
} from "@codemirror/commands";

export {
  searchKeymap, highlightSelectionMatches, search
} from "@codemirror/search";

export {
  autocompletion, completionKeymap, closeBrackets,
  closeBracketsKeymap
} from "@codemirror/autocomplete";

// Language support
export { javascript } from "@codemirror/lang-javascript";
export { python } from "@codemirror/lang-python";
export { json } from "@codemirror/lang-json";
export { html } from "@codemirror/lang-html";
export { css } from "@codemirror/lang-css";
export { markdown } from "@codemirror/lang-markdown";
export { rust } from "@codemirror/lang-rust";
export { cpp } from "@codemirror/lang-cpp";
export { java } from "@codemirror/lang-java";
export { xml } from "@codemirror/lang-xml";
export { sql } from "@codemirror/lang-sql";
