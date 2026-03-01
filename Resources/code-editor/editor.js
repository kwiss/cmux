import {
  EditorView, keymap, highlightSpecialChars, drawSelection,
  dropCursor, highlightActiveLine, rectangularSelection,
  crosshairCursor, lineNumbers, highlightActiveLineGutter
} from "./cm/codemirror.min.js";

import {
  EditorState, Compartment
} from "./cm/codemirror.min.js";

import {
  syntaxHighlighting, indentOnInput,
  bracketMatching, foldGutter, foldKeymap,
  HighlightStyle, indentUnit
} from "./cm/codemirror.min.js";

import { tags } from "./cm/codemirror.min.js";

import {
  defaultKeymap, history, historyKeymap, indentWithTab
} from "./cm/codemirror.min.js";

import {
  searchKeymap, highlightSelectionMatches, search
} from "./cm/codemirror.min.js";

import {
  autocompletion, completionKeymap, closeBrackets,
  closeBracketsKeymap
} from "./cm/codemirror.min.js";

import {
  javascript, python, json, html, css, markdown,
  rust, cpp, java, xml, sql
} from "./cm/codemirror.min.js";

// State
let editor = null;
let currentPath = null;
let savedContent = "";
let isDirty = false;

const languageConf = new Compartment();
const themeConf = new Compartment();

// Language detection from file extension
function detectLanguage(path) {
  const ext = path.split(".").pop().toLowerCase();
  switch (ext) {
    case "js": case "jsx": case "mjs": case "cjs":
      return javascript();
    case "ts": case "tsx": case "mts": case "cts":
      return javascript({ typescript: true });
    case "py": case "pyw":
      return python();
    case "json": case "jsonc": case "jsonl":
      return json();
    case "html": case "htm":
      return html();
    case "css": case "scss": case "less":
      return css();
    case "md": case "markdown":
      return markdown();
    case "rs":
      return rust();
    case "c": case "cpp": case "cc": case "cxx": case "h": case "hpp": case "hxx":
      return cpp();
    case "java":
      return java();
    case "xml": case "svg": case "plist": case "xib": case "storyboard":
      return xml();
    case "sql":
      return sql();
    case "swift":
      // Swift is close enough to Rust for basic highlighting
      return rust();
    default:
      return [];
  }
}

// Build the highlight style from CSS custom properties
function buildHighlightStyle() {
  return HighlightStyle.define([
    { tag: tags.keyword, color: "var(--p1)" },
    { tag: tags.controlKeyword, color: "var(--p1)" },
    { tag: tags.operatorKeyword, color: "var(--p1)" },
    { tag: tags.definitionKeyword, color: "var(--p1)" },
    { tag: tags.moduleKeyword, color: "var(--p1)" },
    { tag: tags.string, color: "var(--p2)" },
    { tag: tags.special(tags.string), color: "var(--p2)" },
    { tag: tags.regexp, color: "var(--p2)" },
    { tag: tags.number, color: "var(--p3)" },
    { tag: tags.bool, color: "var(--p3)" },
    { tag: tags.null, color: "var(--p3)" },
    { tag: tags.function(tags.variableName), color: "var(--p4)" },
    { tag: tags.function(tags.definition(tags.variableName)), color: "var(--p4)" },
    { tag: tags.definition(tags.variableName), color: "var(--p12)" },
    { tag: tags.typeName, color: "var(--p5)" },
    { tag: tags.className, color: "var(--p5)" },
    { tag: tags.namespace, color: "var(--p5)" },
    { tag: tags.comment, color: "var(--fg-dim)", fontStyle: "italic" },
    { tag: tags.lineComment, color: "var(--fg-dim)", fontStyle: "italic" },
    { tag: tags.blockComment, color: "var(--fg-dim)", fontStyle: "italic" },
    { tag: tags.docComment, color: "var(--fg-dim)", fontStyle: "italic" },
    { tag: tags.variableName, color: "var(--fg)" },
    { tag: tags.propertyName, color: "var(--p6)" },
    { tag: tags.definition(tags.propertyName), color: "var(--p6)" },
    { tag: tags.operator, color: "var(--p9)" },
    { tag: tags.punctuation, color: "var(--fg)" },
    { tag: tags.meta, color: "var(--p13)" },
    { tag: tags.annotation, color: "var(--p13)" },
    { tag: tags.processingInstruction, color: "var(--p13)" },
    { tag: tags.tagName, color: "var(--p1)" },
    { tag: tags.attributeName, color: "var(--p3)" },
    { tag: tags.attributeValue, color: "var(--p2)" },
    { tag: tags.self, color: "var(--p1)" },
    { tag: tags.atom, color: "var(--p3)" },
    { tag: tags.labelName, color: "var(--p6)" },
    { tag: tags.inserted, color: "var(--p2)" },
    { tag: tags.deleted, color: "var(--p1)" },
    { tag: tags.changed, color: "var(--p3)" },
    { tag: tags.invalid, color: "var(--p9)", textDecoration: "underline" },
    { tag: tags.heading, color: "var(--p4)", fontWeight: "bold" },
    { tag: tags.heading1, color: "var(--p4)", fontWeight: "bold", fontSize: "1.3em" },
    { tag: tags.heading2, color: "var(--p4)", fontWeight: "bold", fontSize: "1.2em" },
    { tag: tags.heading3, color: "var(--p4)", fontWeight: "bold", fontSize: "1.1em" },
    { tag: tags.emphasis, fontStyle: "italic" },
    { tag: tags.strong, fontWeight: "bold" },
    { tag: tags.link, color: "var(--accent)", textDecoration: "underline" },
    { tag: tags.url, color: "var(--accent)" },
    { tag: tags.escape, color: "var(--p6)" },
  ]);
}

// Build the editor base theme
function buildEditorTheme() {
  return EditorView.theme({
    "&": {
      backgroundColor: "var(--bg)",
      color: "var(--fg)",
    },
    ".cm-content": {
      caretColor: "var(--cursor-color)",
    },
    ".cm-cursor, .cm-dropCursor": {
      borderLeftColor: "var(--cursor-color)",
      borderLeftWidth: "2px",
    },
    "&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection": {
      backgroundColor: "var(--selection-bg)",
    },
    ".cm-gutters": {
      backgroundColor: "var(--bg)",
      color: "var(--line-number)",
      border: "none",
      paddingRight: "4px",
    },
    ".cm-activeLineGutter": {
      backgroundColor: "var(--active-line)",
      color: "var(--fg)",
    },
    ".cm-activeLine": {
      backgroundColor: "var(--active-line)",
    },
    ".cm-foldPlaceholder": {
      backgroundColor: "transparent",
      border: "1px solid var(--toolbar-border)",
      color: "var(--fg-dim)",
    },
    ".cm-tooltip": {
      backgroundColor: "var(--bg)",
      border: "1px solid var(--toolbar-border)",
      color: "var(--fg)",
    },
    ".cm-tooltip.cm-tooltip-autocomplete > ul > li[aria-selected]": {
      backgroundColor: "var(--selection-bg)",
      color: "var(--fg)",
    },
    ".cm-searchMatch": {
      backgroundColor: "rgba(255, 200, 0, 0.25)",
    },
    ".cm-searchMatch.cm-searchMatch-selected": {
      backgroundColor: "rgba(255, 200, 0, 0.4)",
    },
    ".cm-panels": {
      backgroundColor: "var(--bg)",
      color: "var(--fg)",
    },
    ".cm-panels.cm-panels-top": {
      borderBottom: "1px solid var(--toolbar-border)",
    },
    ".cm-panel.cm-search label": {
      color: "var(--fg)",
    },
    ".cm-panel.cm-search input, .cm-panel.cm-search button": {
      color: "var(--fg)",
      backgroundColor: "rgba(255,255,255,0.06)",
      border: "1px solid var(--toolbar-border)",
      borderRadius: "3px",
    },
    ".cm-panel.cm-search button:hover": {
      backgroundColor: "rgba(255,255,255,0.1)",
    },
    ".cm-matchingBracket": {
      backgroundColor: "rgba(255,255,255,0.1)",
      outline: "1px solid rgba(255,255,255,0.2)",
    },
  });
}

// Cmd+S save handler
const saveKeymap = keymap.of([{
  key: "Mod-s",
  run: () => {
    save();
    return true;
  }
}]);

function save() {
  if (!currentPath || !editor) return;
  const content = editor.state.doc.toString();
  postToSwift("save", { path: currentPath, content });
  savedContent = content;
  setDirty(false);
}

function setDirty(dirty) {
  if (isDirty === dirty) return;
  isDirty = dirty;
  document.getElementById("modified-indicator").classList.toggle("hidden", !dirty);
  document.getElementById("save-btn").classList.toggle("hidden", !dirty);
  postToSwift("modified", { isDirty: dirty });
}

function postToSwift(action, payload) {
  if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.codeEditor) {
    window.webkit.messageHandlers.codeEditor.postMessage({ action, payload });
  }
}

// Create the editor
function createEditor() {
  const container = document.getElementById("editor-container");

  const updateListener = EditorView.updateListener.of((update) => {
    if (update.docChanged) {
      const content = update.state.doc.toString();
      setDirty(content !== savedContent);
    }
  });

  const state = EditorState.create({
    doc: "",
    extensions: [
      lineNumbers(),
      highlightActiveLineGutter(),
      highlightSpecialChars(),
      history(),
      foldGutter(),
      drawSelection(),
      dropCursor(),
      EditorState.allowMultipleSelections.of(true),
      indentOnInput(),
      bracketMatching(),
      closeBrackets(),
      autocompletion(),
      rectangularSelection(),
      crosshairCursor(),
      highlightActiveLine(),
      highlightSelectionMatches(),
      search({ top: true }),
      indentUnit.of("  "),
      saveKeymap,
      keymap.of([
        ...closeBracketsKeymap,
        ...defaultKeymap,
        ...searchKeymap,
        ...historyKeymap,
        ...foldKeymap,
        ...completionKeymap,
        indentWithTab,
      ]),
      languageConf.of([]),
      themeConf.of([buildEditorTheme(), syntaxHighlighting(buildHighlightStyle())]),
      updateListener,
    ],
  });

  editor = new EditorView({
    state,
    parent: container,
  });
}

// Handle messages from Swift
function handleMessage(msg) {
  switch (msg.action) {
    case "openFile": {
      const { path, content } = msg;
      currentPath = path;
      savedContent = content;
      isDirty = false;

      // Update toolbar
      const fileName = path.split("/").pop();
      document.getElementById("file-name").textContent = fileName;
      document.getElementById("file-name").title = path;
      document.getElementById("modified-indicator").classList.add("hidden");
      document.getElementById("save-btn").classList.add("hidden");

      // Determine language and set content
      const lang = detectLanguage(path);
      const contentLen = content.length;

      // Skip syntax highlighting for large files (>1MB)
      const langExt = contentLen > 1_000_000 ? [] : lang;

      editor.dispatch({
        changes: { from: 0, to: editor.state.doc.length, insert: content },
      });
      editor.dispatch({
        effects: languageConf.reconfigure(langExt),
      });

      // Focus editor and scroll to top
      editor.dispatch({
        selection: { anchor: 0 },
        scrollIntoView: true,
      });
      editor.focus();
      break;
    }

    case "setTheme": {
      const { colors } = msg;
      const root = document.documentElement;
      for (const [key, value] of Object.entries(colors)) {
        root.style.setProperty(`--${key}`, value);
      }
      // Rebuild theme to pick up new CSS variable values
      editor.dispatch({
        effects: themeConf.reconfigure([
          buildEditorTheme(),
          syntaxHighlighting(buildHighlightStyle()),
        ]),
      });
      break;
    }
  }
}

// UI bindings
document.getElementById("back-btn").addEventListener("click", () => {
  if (isDirty) {
    if (!confirm("You have unsaved changes. Discard them?")) return;
  }
  postToSwift("back", {});
});

document.getElementById("save-btn").addEventListener("click", save);

// Initialize
createEditor();

// Expose to Swift bridge
window.codeEditor = { handleMessage };
