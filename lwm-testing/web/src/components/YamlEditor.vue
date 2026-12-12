<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from "vue";
import { EditorState } from "@codemirror/state";
import { EditorView, keymap, lineNumbers, highlightActiveLineGutter } from "@codemirror/view";
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import {
  bracketMatching,
  foldGutter,
  indentOnInput,
  syntaxHighlighting,
  HighlightStyle,
} from "@codemirror/language";
import { yaml } from "@codemirror/lang-yaml";
import { tags } from "@lezer/highlight";

const props = defineProps<{ modelValue: string; readonly?: boolean }>();
const emit = defineEmits<{ "update:modelValue": [value: string] }>();
const host = ref<HTMLDivElement | null>(null);
let editor: EditorView | null = null;

const colors = HighlightStyle.define([
  { tag: tags.keyword, color: "#6C3BFF", fontWeight: "600" },
  { tag: tags.string, color: "#087e6d" },
  { tag: tags.number, color: "#c2410c" },
  { tag: tags.bool, color: "#b45309", fontWeight: "600" },
  { tag: tags.null, color: "#64748b" },
  { tag: tags.comment, color: "#94a3b8", fontStyle: "italic" },
  { tag: tags.propertyName, color: "#4338ca", fontWeight: "600" },
  { tag: tags.punctuation, color: "#64748b" },
]);

function state(value: string): EditorState {
  return EditorState.create({
    doc: value,
    extensions: [
      lineNumbers(),
      highlightActiveLineGutter(),
      foldGutter(),
      history(),
      indentOnInput(),
      bracketMatching(),
      yaml(),
      syntaxHighlighting(colors),
      EditorState.readOnly.of(props.readonly ?? false),
      EditorView.editable.of(!(props.readonly ?? false)),
      keymap.of([...defaultKeymap, ...historyKeymap, indentWithTab]),
      EditorView.updateListener.of((update) => {
        if (update.docChanged) {
          emit("update:modelValue", update.state.doc.toString());
        }
      }),
      EditorView.theme({
        "&": { height: "34rem", backgroundColor: "#fbfbfe", fontSize: "13px" },
        ".cm-content": {
          padding: "14px 0",
          fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
          lineHeight: "1.75",
        },
        ".cm-line": { padding: "0 20px" },
        ".cm-gutters": {
          backgroundColor: "#fbfbfe",
          color: "#a1a1aa",
          border: "none",
          paddingLeft: "8px",
        },
        ".cm-activeLineGutter": { backgroundColor: "#f1efff", color: "#6C3BFF" },
        ".cm-activeLine": { backgroundColor: "rgba(108,59,255,0.035)" },
        "&.cm-focused": { outline: "none" },
        ".cm-foldGutter": { width: "14px" },
      }),
    ],
  });
}

onMounted(() => {
  if (host.value) {
    editor = new EditorView({ state: state(props.modelValue), parent: host.value });
  }
});

watch(
  () => props.modelValue,
  (value) => {
    if (editor && editor.state.doc.toString() !== value) {
      editor.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: value } });
    }
  },
);

watch(
  () => props.readonly,
  () => {
    if (editor) {
      const position = editor.state.selection.main;
      const view = new EditorView({
        state: state(editor.state.doc.toString()),
        parent: host.value ?? undefined,
      });
      editor.destroy();
      editor = view;
      editor.dispatch({ selection: position });
    }
  },
);

onBeforeUnmount(() => editor?.destroy());
</script>

<template>
  <div ref="host" class="overflow-hidden" />
</template>
