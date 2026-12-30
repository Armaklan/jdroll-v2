import React, { useEffect, useRef, useState } from 'react';
import { EditorContent, useEditor, type Editor as TiptapEditor } from '@tiptap/react';
import {
  AlertCircle,
  Bold,
  Heading1,
  Heading2,
  Heading3,
  HelpCircle,
  Image as ImageIcon,
  Italic,
  Link as LinkIcon,
  List,
  ListOrdered,
  Loader2,
  Lock,
  Map,
  MessageCircle,
  Minus,
  EyeOff,
  Quote,
  SpellCheck,
  Sparkles,
  Strikethrough,
  Table as TableIcon,
  Underline,
  Upload,
  UserCheck,
  X,
} from 'lucide-react';
import { campaignsApi } from '../api/campaigns';
import { grammarApi, type GrammarMatch } from '../api/grammar';
import { uploadsApi } from '../api/uploads';
import { useAuth } from '../contexts/AuthContext';
import { useFeatures } from '../contexts/FeatureContext';
import { parseMessageContent, type ParseMessageOptions } from '../utils/bbcode-parser';
import { buildTextIndex, resolveMatchRange } from '../utils/grammar-text-index';
import { updateGrammarMatchesAfterReplacement } from '../utils/grammar-matches';
import { tiptapHtmlToStorageHtml } from '../utils/tiptap-html';
import { createTiptapExtensions, SPECIAL_MARK_NAMES } from '../utils/tiptap-extensions';
import { WysiwygGrammarOverlay } from './WysiwygGrammarOverlay';

export interface MarkdownEditorProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  minHeight?: string;
  onUploadImage?: (file: File) => Promise<string>;
  campaignId?: number;
  availableCharacters?: Array<{ id: number; name: string; concept?: string; avatar?: string }>;
  availableUsers?: Array<{ id?: number; username: string; avatar?: string }>;
  availableCartes?: Array<{ id: number; name: string }>;
  focusSignal?: number;
  enableForumBbcode?: boolean;
  previewOptions?: ParseMessageOptions;
}

const toolbarButtonClass = 'p-1.5 rounded-lg hover:bg-slate-200 text-slate-700 disabled:opacity-40 transition cursor-pointer';
const toolbarTextButtonClass = 'inline-flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-slate-200 text-slate-700 text-xs font-semibold disabled:opacity-40 transition cursor-pointer';

function normalizeSize(raw: string): string | null {
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return null;
  if (trimmed === 'auto') return 'auto';
  if (/^\d+$/.test(trimmed)) return `${trimmed}px`;
  return /^\d+(px|%)$/.test(trimmed) ? trimmed : null;
}

export const MarkdownEditor: React.FC<MarkdownEditorProps> = ({
  value,
  onChange,
  placeholder = 'Rédigez votre message avec les raccourcis Markdown…',
  disabled = false,
  minHeight = '180px',
  onUploadImage,
  campaignId,
  availableCharacters,
  availableUsers,
  availableCartes,
  focusSignal,
  enableForumBbcode = true,
  previewOptions,
}) => {
  const { user: authUser } = useAuth();
  const { isFeatureEnabled } = useFeatures();
  const isGrammarFeatureEnabled = isFeatureEnabled('grammar-checker');
  const editorRef = useRef<TiptapEditor | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const grammarSequenceRef = useRef(0);
  const onChangeRef = useRef(onChange);
  const onUploadImageRef = useRef(onUploadImage);
  const previewOptionsRef = useRef(previewOptions);
  const authUserRef = useRef(authUser);
  const lastEmittedValueRef = useRef(value);
  const uploadImageRef = useRef<(file: File, width?: string, height?: string) => Promise<void>>(async () => {});

  onChangeRef.current = onChange;
  onUploadImageRef.current = onUploadImage;
  previewOptionsRef.current = previewOptions;
  authUserRef.current = authUser;

  const [isGrammarEnabled, setIsGrammarEnabled] = useState(true);
  const [grammarMatches, setGrammarMatches] = useState<GrammarMatch[]>([]);
  const [showHelp, setShowHelp] = useState(false);
  const [campaignCartes, setCampaignCartes] = useState<Array<{ id: number; name: string }>>([]);

  const [isImageModalOpen, setIsImageModalOpen] = useState(false);
  const [imageTab, setImageTab] = useState<'url' | 'upload'>('url');
  const [imageUrl, setImageUrl] = useState('');
  const [imageAlt, setImageAlt] = useState('Image');
  const [imageWidth, setImageWidth] = useState('');
  const [imageHeight, setImageHeight] = useState('');
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const storageToEditorHtml = (storageHtml: string): string => {
    const options = previewOptionsRef.current;
    const currentUser = options?.currentUser === undefined ? authUserRef.current : options.currentUser;
    return parseMessageContent(storageHtml, {
      ...options,
      currentUser,
      authorUserId: options?.authorUserId ?? currentUser?.id,
      parseDice: false,
      editor: 0,
    });
  };
  const storageToEditorHtmlRef = useRef(storageToEditorHtml);
  storageToEditorHtmlRef.current = storageToEditorHtml;

  useEffect(() => {
    if (availableCartes && availableCartes.length > 0) {
      setCampaignCartes(availableCartes);
      return;
    }
    if (!campaignId) {
      setCampaignCartes([]);
      return;
    }
    let cancelled = false;
    campaignsApi.getCampaignCartes(campaignId)
      .then((cartes) => {
        if (!cancelled) setCampaignCartes(cartes.map((carte) => ({ id: carte.id, name: carte.name })));
      })
      .catch(() => {
        if (!cancelled) setCampaignCartes([]);
      });
    return () => {
      cancelled = true;
    };
  }, [campaignId, availableCartes]);

  const insertImage = (url: string, alt: string, width = '', height = '') => {
    const editor = editorRef.current;
    if (!editor) return;
    editor.chain().focus().insertContent({
      type: 'image',
      attrs: {
        src: url,
        alt: alt.trim() || 'Image',
        width: normalizeSize(width),
        height: normalizeSize(height),
      },
    }).run();
  };

  const uploadImage = async (file: File, width = '', height = '') => {
    if (!file.type.startsWith('image/')) {
      setUploadError('Le fichier doit être une image (PNG, JPG, WebP, GIF, SVG, AVIF).');
      return;
    }
    setIsUploading(true);
    setUploadError(null);
    try {
      const upload = onUploadImageRef.current ?? (async (selected: File) => (await uploadsApi.uploadEditorImage(selected)).url);
      const url = await upload(file);
      // Lire l'instance au moment de l'insertion évite d'écraser le texte saisi
      // pendant le téléversement asynchrone.
      insertImage(url, file.name, width, height);
      setIsImageModalOpen(false);
    } catch (error) {
      setUploadError(error instanceof Error ? error.message : 'Erreur lors du téléversement.');
    } finally {
      setIsUploading(false);
    }
  };
  uploadImageRef.current = uploadImage;

  const editor = useEditor({
    extensions: createTiptapExtensions(placeholder),
    content: storageToEditorHtmlRef.current(value),
    editable: !disabled,
    shouldRerenderOnTransaction: true,
    editorProps: {
      attributes: {
        'data-testid': 'editor-markdown-input',
        'aria-label': 'Éditeur Markdown visuel Tiptap',
        lang: 'fr',
        spellcheck: 'true',
        class: 'wysiwyg-content wysiwyg-editor-area tiptap-markdown-editor p-4 text-sm sm:text-base text-slate-900 focus:outline-none overflow-y-auto leading-relaxed break-words [&_img]:max-w-full',
        style: `min-height: ${minHeight}; max-height: 400px;`,
      },
      handlePaste: (_view, event) => {
        const file = Array.from(event.clipboardData?.files ?? []).find((item) => item.type.startsWith('image/'));
        if (!file) return false;
        event.preventDefault();
        void uploadImageRef.current(file);
        return true;
      },
      handleDrop: (_view, event) => {
        const file = Array.from(event.dataTransfer?.files ?? []).find((item) => item.type.startsWith('image/'));
        if (!file) return false;
        event.preventDefault();
        void uploadImageRef.current(file);
        return true;
      },
    },
    onUpdate: ({ editor: updatedEditor }) => {
      const storageHtml = tiptapHtmlToStorageHtml(updatedEditor.getHTML());
      lastEmittedValueRef.current = storageHtml;
      onChangeRef.current(storageHtml);
    },
  }, []);
  editorRef.current = editor;

  // Synchronise uniquement les changements externes (brouillon rechargé, post
  // ouvert). Une frappe locale ne réinitialise jamais le contenu ni le curseur.
  useEffect(() => {
    const current = editorRef.current;
    if (!current || current.isDestroyed || value === lastEmittedValueRef.current) return;
    lastEmittedValueRef.current = value;
    current.commands.setContent(storageToEditorHtmlRef.current(value), { emitUpdate: false });
  }, [value]);

  useEffect(() => {
    editor?.setEditable(!disabled);
  }, [editor, disabled]);

  useEffect(() => {
    if (!focusSignal || !editor) return;
    editor.chain().focus('end').run();
  }, [editor, focusSignal]);

  // LanguageTool travaille sur le texte visible, pas sur les balises HTML.
  useEffect(() => {
    if (!editor || disabled || !isGrammarEnabled || !isGrammarFeatureEnabled) {
      setGrammarMatches([]);
      return;
    }
    const dom = editor.view.dom as HTMLDivElement;
    const { text } = buildTextIndex(dom);
    if (!text.trim()) {
      setGrammarMatches([]);
      return;
    }
    const sequence = ++grammarSequenceRef.current;
    const timeout = setTimeout(async () => {
      try {
        const matches = await grammarApi.check(text);
        if (sequence === grammarSequenceRef.current) setGrammarMatches(matches);
      } catch {
        if (sequence === grammarSequenceRef.current) setGrammarMatches([]);
      }
    }, 1500);
    return () => clearTimeout(timeout);
  }, [editor, value, disabled, isGrammarEnabled, isGrammarFeatureEnabled]);

  const resolveGrammarPositions = (match: GrammarMatch) => {
    const current = editorRef.current;
    if (!current) return null;
    const index = buildTextIndex(current.view.dom as HTMLDivElement);
    const domRange = resolveMatchRange(index, match.offset, match.length);
    if (!domRange) return null;
    try {
      const from = current.view.posAtDOM(domRange.startNode as unknown as Node, domRange.startOffset);
      const to = current.view.posAtDOM(domRange.endNode as unknown as Node, domRange.endOffset);
      return { from, to };
    } catch {
      return null;
    }
  };

  const selectGrammarMatch = (match: GrammarMatch) => {
    const current = editorRef.current;
    if (!current || disabled) return;
    const range = resolveGrammarPositions(match);
    if (!range) return;
    // Le clic sur le soulignement ne doit pas faire perdre le contexte
    // d'édition : on donne le focus à Tiptap et on sélectionne le mot concerné.
    current.chain().focus().setTextSelection(range).run();
  };

  const applyGrammarReplacement = (match: GrammarMatch, replacement: string) => {
    const current = editorRef.current;
    if (!current || disabled) return;
    const range = resolveGrammarPositions(match);
    if (!range) {
      setGrammarMatches([]);
      return;
    }
    try {
      current.chain().focus().insertContentAt(range, replacement).run();
      // Une réponse déjà en cours porte sur l'ancien texte : elle ne doit pas
      // écraser les suggestions conservées pour enchaîner les corrections.
      grammarSequenceRef.current += 1;
      setGrammarMatches((currentMatches) =>
        updateGrammarMatchesAfterReplacement(currentMatches, match, replacement)
      );
    } catch {
      setGrammarMatches([]);
    }
  };

  const insertLink = () => {
    const current = editorRef.current;
    if (!current) return;
    const url = window.prompt('Adresse URL du lien (ex: https://example.com) :', 'https://');
    if (!url?.trim()) return;
    if (current.state.selection.empty) {
      current.chain().focus().insertContent({
        type: 'text',
        text: 'Lien',
        marks: [{ type: 'link', attrs: { href: url.trim() } }],
      }).run();
      return;
    }
    current.chain().focus().extendMarkRange('link').setLink({ href: url.trim() }).run();
  };

  const toggleSpecialMark = (name: typeof SPECIAL_MARK_NAMES[number], placeholderText: string) => {
    const current = editorRef.current;
    if (!current) return;
    if (current.state.selection.empty) {
      current.chain().focus().insertContent({
        type: 'text',
        text: placeholderText,
        marks: [{ type: name }],
      }).run();
      return;
    }
    const chain = current.chain().focus();
    SPECIAL_MARK_NAMES.forEach((other) => {
      if (other !== name) chain.unsetMark(other);
    });
    chain.toggleMark(name).run();
  };

  const insertAdvancedTag = (kind: 'private' | 'hide' | 'pnj' | 'carte') => {
    const current = editorRef.current;
    if (!current) return;
    const { from, to, empty } = current.state.selection;
    const selected = current.state.doc.textBetween(from, to, ' ');

    if (kind === 'private' || kind === 'hide') {
      const isPrivate = kind === 'private';
      const defaultTarget = isPrivate ? availableUsers?.[0]?.username ?? '' : '';
      const input = window.prompt(
        isPrivate ? 'Destinataire(s) du message privé (séparés par des virgules) :' : 'Titre de la zone masquée (optionnel) :',
        defaultTarget
      );
      if (input === null || (isPrivate && !input.trim())) return;
      if (empty) current.chain().focus().insertContent(isPrivate ? 'Contenu privé' : 'Contenu masqué').run();
      current.chain().focus().toggleWrap(kind, isPrivate ? { target: input.trim() } : { title: input.trim() }).run();
      return;
    }

    if (kind === 'pnj') {
      const defaultTarget = availableCharacters?.[0]?.name ?? '';
      const target = window.prompt('Nom ou identifiant du PNJ :', defaultTarget);
      if (!target?.trim()) return;
      const label = window.prompt('Libellé du lien :', selected || target.trim());
      if (label === null) return;
      current.chain().focus().insertContent({
        type: 'pnj',
        attrs: { target: target.trim() },
        content: [{ type: 'text', text: label.trim() || target.trim() }],
      }).run();
      return;
    }

    const cartes = availableCartes?.length ? availableCartes : campaignCartes;
    const defaultTarget = cartes[0] ? String(cartes[0].id) : '';
    const target = window.prompt('Identifiant de la carte :', defaultTarget);
    if (!target?.trim()) return;
    const defaultLabel = selected || cartes.find((carte) => String(carte.id) === target.trim())?.name || `Carte #${target.trim()}`;
    const label = window.prompt('Libellé du lien :', defaultLabel);
    if (label === null) return;
    current.chain().focus().insertContent({
      type: 'carte',
      attrs: { target: target.trim() },
      content: [{ type: 'text', text: label.trim() || defaultLabel }],
    }).run();
  };

  const insertTable = () => {
    const current = editorRef.current;
    if (!current) return;
    const rowsInput = window.prompt('Nombre de lignes (1 à 20) :', '3');
    if (rowsInput === null) return;
    const colsInput = window.prompt('Nombre de colonnes (1 à 10) :', '3');
    if (colsInput === null) return;
    const rows = Math.max(1, Math.min(20, Number.parseInt(rowsInput, 10) || 3));
    const cols = Math.max(1, Math.min(10, Number.parseInt(colsInput, 10) || 3));
    current.chain().focus().insertTable({ rows, cols, withHeaderRow: true }).run();
  };

  const applyHtmlOption = (option: string) => {
    const current = editorRef.current;
    if (!current || !option) return;
    if (option.startsWith('align:')) {
      current.chain().focus().setTextAlign(option.slice(6)).run();
      return;
    }
    if (option === 'indent') {
      current.chain().focus().updateAttributes('paragraph', { marginLeft: '40px' }).run();
      return;
    }
    if (option === 'indent-reset') {
      current.chain().focus().updateAttributes('paragraph', { marginLeft: null }).run();
      return;
    }
    if (option.startsWith('font:')) {
      current.chain().focus().setMark('fontSize', { size: option.slice(5) }).run();
    }
  };

  const openImageModal = () => {
    setImageTab('url');
    setImageUrl('');
    setImageAlt('Image');
    setImageWidth('');
    setImageHeight('');
    setImageFile(null);
    setUploadError(null);
    setIsImageModalOpen(true);
  };

  const confirmImageModal = async (event: React.FormEvent) => {
    event.preventDefault();
    if (imageTab === 'url') {
      if (!imageUrl.trim()) return;
      insertImage(imageUrl.trim(), imageAlt.trim() || 'Image', imageWidth, imageHeight);
      setIsImageModalOpen(false);
      return;
    }
    if (!imageFile) {
      setUploadError('Veuillez sélectionner une image.');
      return;
    }
    await uploadImage(imageFile, imageWidth, imageHeight);
  };

  const activeClass = (active: boolean) => active ? 'bg-indigo-100 text-indigo-700' : '';

  return (
    <div
      className={`relative border rounded-2xl bg-white shadow-xs overflow-hidden transition ${
        isDraggingFile ? 'border-indigo-500 ring-2 ring-indigo-200' : 'border-slate-200 focus-within:border-indigo-500'
      }`}
      onDragOver={(event) => {
        if (disabled || !event.dataTransfer.types.includes('Files')) return;
        event.preventDefault();
        setIsDraggingFile(true);
      }}
      onDragLeave={() => setIsDraggingFile(false)}
      onDrop={(event) => {
        if (disabled || event.defaultPrevented) return;
        event.preventDefault();
        setIsDraggingFile(false);
        const file = Array.from(event.dataTransfer.files ?? []).find((item) => item.type.startsWith('image/'));
        if (file) void uploadImage(file);
      }}
    >
      <div className="flex flex-wrap items-center gap-1 p-2 bg-slate-50 border-b border-slate-200 text-slate-700 select-none">
        <div className="flex items-center gap-0.5 pr-1 border-r border-slate-200">
          <button type="button" className={`${toolbarButtonClass} ${editor ? activeClass(editor.isActive('bold')) : ''}`} disabled={disabled} onClick={() => editor?.chain().focus().toggleBold().run()} title="Gras (**texte**)"><Bold className="w-4 h-4" /></button>
          <button type="button" className={`${toolbarButtonClass} ${editor ? activeClass(editor.isActive('italic')) : ''}`} disabled={disabled} onClick={() => editor?.chain().focus().toggleItalic().run()} title="Italique (*texte*)"><Italic className="w-4 h-4" /></button>
          <button type="button" className={`${toolbarButtonClass} ${editor ? activeClass(editor.isActive('underline')) : ''}`} disabled={disabled} onClick={() => editor?.chain().focus().toggleUnderline().run()} title="Souligné"><Underline className="w-4 h-4" /></button>
          <button type="button" className={`${toolbarButtonClass} ${editor ? activeClass(editor.isActive('strike')) : ''}`} disabled={disabled} onClick={() => editor?.chain().focus().toggleStrike().run()} title="Barré (~~texte~~)"><Strikethrough className="w-4 h-4" /></button>
        </div>

        <div className="flex items-center gap-0.5 px-1 border-r border-slate-200">
          <button type="button" className={`${toolbarButtonClass} ${editor ? activeClass(editor.isActive('heading', { level: 1 })) : ''}`} disabled={disabled} onClick={() => editor?.chain().focus().toggleHeading({ level: 1 }).run()} title="Titre 1 (# )"><Heading1 className="w-4 h-4" /></button>
          <button type="button" className={`${toolbarButtonClass} ${editor ? activeClass(editor.isActive('heading', { level: 2 })) : ''}`} disabled={disabled} onClick={() => editor?.chain().focus().toggleHeading({ level: 2 }).run()} title="Titre 2 (## )"><Heading2 className="w-4 h-4" /></button>
          <button type="button" className={`${toolbarButtonClass} ${editor ? activeClass(editor.isActive('heading', { level: 3 })) : ''}`} disabled={disabled} onClick={() => editor?.chain().focus().toggleHeading({ level: 3 }).run()} title="Titre 3 (### )"><Heading3 className="w-4 h-4" /></button>
          <button type="button" className={`${toolbarButtonClass} ${editor ? activeClass(editor.isActive('blockquote')) : ''}`} disabled={disabled} onClick={() => editor?.chain().focus().toggleBlockquote().run()} title="Citation (> )"><Quote className="w-4 h-4" /></button>
          <button type="button" className={`${toolbarButtonClass} ${editor ? activeClass(editor.isActive('bulletList')) : ''}`} disabled={disabled} onClick={() => editor?.chain().focus().toggleBulletList().run()} title="Liste à puces"><List className="w-4 h-4" /></button>
          <button type="button" className={`${toolbarButtonClass} ${editor ? activeClass(editor.isActive('orderedList')) : ''}`} disabled={disabled} onClick={() => editor?.chain().focus().toggleOrderedList().run()} title="Liste numérotée"><ListOrdered className="w-4 h-4" /></button>
          <button type="button" className={`${toolbarButtonClass} ${editor ? activeClass(editor.isActive('link')) : ''}`} disabled={disabled} onClick={insertLink} title="Insérer un lien"><LinkIcon className="w-4 h-4" /></button>
          <button type="button" className={toolbarButtonClass} disabled={disabled} onClick={openImageModal} title="Insérer / Uploader une image"><ImageIcon className="w-4 h-4" /></button>
          <button type="button" className={toolbarButtonClass} disabled={disabled} onClick={() => editor?.chain().focus().setHorizontalRule().run()} title="Ligne de séparation (---)"><Minus className="w-4 h-4" /></button>
          <button type="button" className={toolbarButtonClass} disabled={disabled} onClick={insertTable} title="Insérer un tableau"><TableIcon className="w-4 h-4" /></button>
        </div>

        <div className="flex items-center gap-1 px-1 border-r border-slate-200">
          <button type="button" className={toolbarTextButtonClass} disabled={disabled} onClick={() => toggleSpecialMark('dialogue', 'dialogue')} title="Dialogue (!!texte!!)"><MessageCircle className="w-3.5 h-3.5" style={{ color: 'var(--dialogue-color, #4488CC)' }} /><span className="hidden sm:inline">Dialogue</span></button>
          <button type="button" className={toolbarTextButtonClass} disabled={disabled} onClick={() => toggleSpecialMark('pensee', 'pensée')} title="Pensée (!texte!)"><Sparkles className="w-3.5 h-3.5" style={{ color: 'var(--pensee-color, #8844CC)' }} /><span className="hidden sm:inline">Pensée</span></button>
          <button type="button" className={toolbarTextButtonClass} disabled={disabled} onClick={() => toggleSpecialMark('rp1', 'RP1')} title="RP1 (§texte§)"><span className="font-bold" style={{ color: 'var(--rp1-color, #ff6600)' }}>RP1</span></button>
          <button type="button" className={toolbarTextButtonClass} disabled={disabled} onClick={() => toggleSpecialMark('rp2', 'RP2')} title="RP2 (§§texte§§)"><span className="font-bold" style={{ color: 'var(--rp2-color, #5EFF6C)' }}>RP2</span></button>
          <button type="button" className={toolbarTextButtonClass} disabled={disabled} onClick={() => toggleSpecialMark('rp3', 'RP3')} title="RP3 (§§§texte§§§)"><span className="font-bold" style={{ color: 'var(--rp3-color, #D946EF)' }}>RP3</span></button>
          <button type="button" className={toolbarTextButtonClass} disabled={disabled} onClick={() => toggleSpecialMark('hrp', 'HRP')} title="Hors-RP (==texte==)"><HelpCircle className="w-3.5 h-3.5" /><span className="hidden sm:inline">HRP</span></button>
        </div>

        {enableForumBbcode && (
          <div className="flex items-center gap-1 px-1 border-r border-slate-200">
            <button type="button" className={toolbarTextButtonClass} disabled={disabled} onClick={() => insertAdvancedTag('private')} title="Message privé ([private=Destinataire]texte[/private])"><Lock className="w-3.5 h-3.5 text-amber-600" /><span className="hidden sm:inline">Privé</span></button>
            <button type="button" className={toolbarTextButtonClass} disabled={disabled} onClick={() => insertAdvancedTag('hide')} title="Texte masqué ([hide=Titre]texte[/hide])"><EyeOff className="w-3.5 h-3.5 text-indigo-600" /><span className="hidden sm:inline">Masqué</span></button>
            <button type="button" className={toolbarTextButtonClass} disabled={disabled} onClick={() => insertAdvancedTag('pnj')} title="Lien PNJ ([pnj=Nom]Nom[/pnj])"><UserCheck className="w-3.5 h-3.5 text-purple-600" /><span className="hidden sm:inline">PNJ</span></button>
            <button type="button" className={toolbarTextButtonClass} disabled={disabled} onClick={() => insertAdvancedTag('carte')} title="Lien carte ([carte=ID]Nom[/carte])"><Map className="w-3.5 h-3.5 text-emerald-600" /><span className="hidden sm:inline">Carte</span></button>
          </div>
        )}

        <div className="flex items-center gap-1 ml-auto">
          <select
            aria-label="Mise en forme HTML complémentaire"
            value=""
            disabled={disabled}
            onChange={(event) => applyHtmlOption(event.target.value)}
            className="h-8 px-2 text-xs bg-white border border-slate-300 rounded-lg text-slate-700"
            title="Alignement, indentation et taille"
          >
            <option value="" disabled>Options HTML</option>
            <option value="align:left">Aligner à gauche</option>
            <option value="align:center">Centrer</option>
            <option value="align:right">Aligner à droite</option>
            <option value="align:justify">Justifier</option>
            <option value="indent">Décaler à droite</option>
            <option value="indent-reset">Retirer le décalage</option>
            <option value="font:1">Très petit</option>
            <option value="font:3">Taille normale</option>
            <option value="font:5">Grand</option>
            <option value="font:7">Très grand</option>
          </select>
          {isGrammarFeatureEnabled && (
            <button
              type="button"
              onClick={() => setIsGrammarEnabled((current) => !current)}
              disabled={disabled}
              title={isGrammarEnabled ? 'Désactiver le correcteur grammatical' : 'Activer le correcteur grammatical'}
              className={`relative p-1.5 rounded-lg transition cursor-pointer ${isGrammarEnabled ? 'bg-amber-100 text-amber-700' : 'hover:bg-slate-200 text-slate-600'}`}
            >
              <SpellCheck className="w-4 h-4" />
              {isGrammarEnabled && grammarMatches.length > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-amber-600 text-white text-[10px] font-bold flex items-center justify-center">
                  {grammarMatches.length > 9 ? '9+' : grammarMatches.length}
                </span>
              )}
            </button>
          )}
          <button type="button" onClick={() => setShowHelp((current) => !current)} className={toolbarButtonClass} title="Aide de syntaxe Markdown" aria-expanded={showHelp}><HelpCircle className="w-4 h-4" /></button>
        </div>
      </div>

      {showHelp && (
        <div className="px-4 py-3 bg-indigo-50/70 border-b border-indigo-100 text-xs text-slate-700 grid sm:grid-cols-2 gap-x-6 gap-y-1">
          <p>Les raccourcis se transforment pendant la saisie ; le HTML final est enregistré. <strong>Ctrl/⌘+Entrée</strong> sort d’un encadré privé ou masqué.</p>
          <p><code>**gras**</code>, <code>*italique*</code>, <code>~~barré~~</code>, <code># Titre</code>, <code>&gt; citation</code></p>
          <p><code>!pensée!</code>, <code>!!dialogue!!</code>, <code>==HRP==</code></p>
          <p><code>§RP1§</code>, <code>§§RP2§§</code>, <code>§§§RP3§§§</code></p>
          <p><code>![image](https://…/image.png)</code> et option <code>{'{width=150 height=auto}'}</code></p>
          <p>Balises métier inchangées : <code>[private=…]…[/private]</code>, <code>[hide]…[/hide]</code>, <code>[pnj=…]…[/pnj]</code>, <code>[carte=…]…[/carte]</code></p>
        </div>
      )}

      <div className="relative">
        <EditorContent editor={editor} />
        {!disabled && isGrammarFeatureEnabled && isGrammarEnabled && (
          <WysiwygGrammarOverlay
            editor={editor ? (editor.view.dom as HTMLDivElement) : null}
            matches={grammarMatches}
            onApply={applyGrammarReplacement}
            onSelect={selectGrammarMatch}
            testIdPrefix="markdown-grammar"
          />
        )}
      </div>

      {uploadError && !isImageModalOpen && (
        <div className="p-3 bg-rose-50 border-t border-rose-200 text-xs text-rose-700 flex items-center gap-2">
          <AlertCircle className="w-4 h-4" />{uploadError}
        </div>
      )}

      {isDraggingFile && (
        <div className="absolute inset-0 z-20 bg-indigo-600/90 text-white flex flex-col items-center justify-center pointer-events-none">
          <Upload className="w-10 h-10 mb-2" /><p className="font-bold">Déposez votre image ici</p>
        </div>
      )}
      {isUploading && (
        <div className="absolute inset-0 z-20 bg-white/70 flex items-center justify-center gap-2 text-indigo-700 text-sm font-semibold pointer-events-none">
          <Loader2 className="w-5 h-5 animate-spin" />Téléversement de l’image…
        </div>
      )}

      {isImageModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
          <form onSubmit={confirmImageModal} className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-4">
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2"><ImageIcon className="w-5 h-5 text-indigo-600" />Insérer une image</h3>
              <button type="button" onClick={() => setIsImageModalOpen(false)} className="text-slate-400 hover:text-slate-600 p-1" title="Fermer"><X className="w-5 h-5" /></button>
            </div>
            {uploadError && <div className="p-3 mb-4 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700">{uploadError}</div>}
            <div className="flex items-center bg-slate-100 p-1 rounded-xl mb-4 text-xs font-semibold">
              <button type="button" onClick={() => setImageTab('url')} className={`flex-1 py-1.5 rounded-lg ${imageTab === 'url' ? 'bg-white text-indigo-600 shadow-xs' : 'text-slate-600'}`}>URL Web</button>
              <button type="button" onClick={() => setImageTab('upload')} className={`flex-1 py-1.5 rounded-lg ${imageTab === 'upload' ? 'bg-white text-indigo-600 shadow-xs' : 'text-slate-600'}`}>Uploader</button>
            </div>
            {imageTab === 'url' ? (
              <div className="space-y-3">
                <input type="url" value={imageUrl} onChange={(event) => setImageUrl(event.target.value)} placeholder="https://example.com/image.png" className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm" autoFocus />
                <input type="text" value={imageAlt} onChange={(event) => setImageAlt(event.target.value)} placeholder="Texte alternatif" aria-label="Texte alternatif" className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm" />
              </div>
            ) : (
              <div>
                <input ref={fileInputRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml,image/avif" onChange={(event) => {
                  const file = event.target.files?.[0] ?? null;
                  setImageFile(file);
                  if (file) setImageAlt(file.name);
                }} className="hidden" />
                <button type="button" onClick={() => fileInputRef.current?.click()} className="w-full border-2 border-dashed border-slate-300 rounded-xl p-6 text-sm text-slate-600 hover:border-indigo-400 hover:bg-indigo-50/40">
                  <Upload className="w-6 h-6 mx-auto mb-2 text-indigo-500" />
                  {imageFile ? imageFile.name : 'Choisir une image ou la déposer ici'}
                </button>
              </div>
            )}
            <div className="grid grid-cols-2 gap-3 mt-4">
              <label className="text-xs font-semibold text-slate-600">Largeur<input value={imageWidth} onChange={(event) => setImageWidth(event.target.value)} placeholder="ex: 150" className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-xl text-sm font-normal" /></label>
              <label className="text-xs font-semibold text-slate-600">Hauteur<input value={imageHeight} onChange={(event) => setImageHeight(event.target.value)} placeholder="auto" className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-xl text-sm font-normal" /></label>
            </div>
            <div className="flex justify-end gap-2 mt-5">
              <button type="button" onClick={() => setIsImageModalOpen(false)} className="px-4 py-2 rounded-xl border border-slate-200 text-sm">Annuler</button>
              <button type="submit" disabled={isUploading} className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-sm font-semibold disabled:opacity-50">Insérer l’image</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
