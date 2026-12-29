import React, { useEffect } from 'react';
import { Loader2 } from 'lucide-react';
import { useFeatures } from '../contexts/FeatureContext';
import type { EditorMode } from '../types/auth';
import { WysiwygEditor } from './WysiwygEditor';
import { MarkdownEditor, type MarkdownEditorProps } from './MarkdownEditor';

export interface PostEditorProps extends Omit<MarkdownEditorProps, 'value' | 'onChange'> {
  value: string;
  onChange: (value: string) => void;
  mode: EditorMode;
  onModeChange: (mode: EditorMode) => void;
  testId?: string;
}

/** Éditeur de post commun : `mode` mémorise l'interface, le contenu reste du HTML. */
export const PostEditor: React.FC<PostEditorProps> = (props) => {
  const {
    value,
    onChange,
    mode,
    onModeChange,
    testId,
    previewOptions,
    ...editorProps
  } = props;
  const { isFeatureEnabled, isLoading } = useFeatures();
  const isMarkdownEnabled = isFeatureEnabled('markdown-editor');
  const mustFallbackToWysiwyg = !isLoading && !isMarkdownEnabled && mode === 'markdown';

  useEffect(() => {
    if (!mustFallbackToWysiwyg) return;
    onModeChange('wysiwyg');
    // Le HTML canonique reste inchangé lors du repli sur l’éditeur Classique.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mustFallbackToWysiwyg]);

  if (isLoading) {
    return (
      <div
        data-testid={testId ? `${testId}-loading` : undefined}
        className="border border-slate-200 rounded-2xl bg-white p-6 flex items-center justify-center gap-2 text-sm text-slate-500"
        style={{ minHeight: editorProps.minHeight ?? '180px' }}
      >
        <Loader2 className="w-4 h-4 animate-spin" />
        Chargement de l’éditeur…
      </div>
    );
  }

  const handleModeSwitch = (nextMode: EditorMode) => {
    if (nextMode === mode || (nextMode === 'markdown' && !isMarkdownEnabled)) return;
    onModeChange(nextMode);
  };

  return (
    <div data-testid={testId} className="space-y-2">
      {isMarkdownEnabled && (
        <div className="flex justify-end">
          <div
            data-testid="editor-mode-switch"
            role="group"
            aria-label="Mode d’édition du message"
            className="inline-flex items-center bg-slate-100 border border-slate-200 rounded-xl p-0.5 text-xs font-semibold"
          >
            <button
              type="button"
              data-testid="editor-mode-wysiwyg"
              aria-pressed={mode === 'wysiwyg'}
              onClick={() => handleModeSwitch('wysiwyg')}
              disabled={editorProps.disabled}
              className={`px-3 py-1.5 rounded-lg transition cursor-pointer disabled:opacity-40 ${
                mode === 'wysiwyg' ? 'bg-white text-indigo-700 shadow-xs' : 'text-slate-500 hover:text-slate-800'
              }`}
              title="Éditer avec l’éditeur Classique (même contenu HTML)"
            >
              Classique
            </button>
            <button
              type="button"
              data-testid="editor-mode-markdown"
              aria-pressed={mode === 'markdown'}
              onClick={() => handleModeSwitch('markdown')}
              disabled={editorProps.disabled}
              className={`px-3 py-1.5 rounded-lg transition cursor-pointer disabled:opacity-40 ${
                mode === 'markdown' ? 'bg-white text-indigo-700 shadow-xs' : 'text-slate-500 hover:text-slate-800'
              }`}
              title="Éditer avec Tiptap et les raccourcis Markdown (HTML enregistré)"
            >
              Tiptap
            </button>
          </div>
        </div>
      )}

      {mode === 'markdown' && isMarkdownEnabled ? (
        <MarkdownEditor
          {...editorProps}
          value={value}
          onChange={onChange}
          previewOptions={previewOptions}
        />
      ) : (
        <WysiwygEditor
          {...editorProps}
          value={value}
          onChange={onChange}
        />
      )}
    </div>
  );
};
