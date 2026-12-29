import type { EditorMode } from '../types/auth';

/** Préférence d'interface persistée ; le contenu reste toujours du HTML. */
export function editorModeToNumber(mode: EditorMode): 0 | 1 {
  return mode === 'markdown' ? 1 : 0;
}

export function editorNumberToMode(editor: number | null | undefined): EditorMode {
  return editor === 1 ? 'markdown' : 'wysiwyg';
}
