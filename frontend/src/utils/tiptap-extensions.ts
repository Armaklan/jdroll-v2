import {
  InputRule,
  Mark,
  Node as TiptapNode,
  markInputRule,
  mergeAttributes,
  type Editor as TiptapEditor,
  type Extensions,
} from '@tiptap/core';
import { TextSelection } from '@tiptap/pm/state';
import type { NodeType } from '@tiptap/pm/model';
import StarterKit from '@tiptap/starter-kit';
import Paragraph from '@tiptap/extension-paragraph';
import Image from '@tiptap/extension-image';
import Placeholder from '@tiptap/extension-placeholder';
import TextAlign from '@tiptap/extension-text-align';
import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table';

export interface SpecialMarkDefinition {
  name: 'pensee' | 'dialogue' | 'rp1' | 'rp2' | 'rp3' | 'hrp';
  className: string;
  marker: string;
  inputRegex: RegExp;
}

/**
 * Les règles courtes excluent le délimiteur suivant. Ainsi, le premier `!` de
 * la fermeture de `!!dialogue!!` ne peut pas transformer une pensée par erreur.
 */
export const SPECIAL_MARK_DEFINITIONS: SpecialMarkDefinition[] = [
  { name: 'dialogue', className: 'dialogue', marker: '!!', inputRegex: /(?:^|\s)(!!([^!\n]+)!!)$/ },
  { name: 'pensee', className: 'pensee', marker: '!', inputRegex: /(?:^|\s)(!([^!\n]+)!(?!!))$/ },
  { name: 'rp3', className: 'rp3', marker: '§§§', inputRegex: /(?:^|\s)(§§§([^§\n]+)§§§)$/ },
  { name: 'rp2', className: 'rp2', marker: '§§', inputRegex: /(?:^|\s)(§§([^§\n]+)§§(?!§))$/ },
  { name: 'rp1', className: 'rp1', marker: '§', inputRegex: /(?:^|\s)(§([^§\n]+)§(?!§))$/ },
  { name: 'hrp', className: 'hrp', marker: '==', inputRegex: /(?:^|\s)(==([^=\n]+)==)$/ },
];

export const SPECIAL_MARK_NAMES = SPECIAL_MARK_DEFINITIONS.map((definition) => definition.name);

function createSpecialMark(definition: SpecialMarkDefinition) {
  return Mark.create({
    name: definition.name,
    parseHTML() {
      return [{ tag: `span.${definition.className}` }];
    },
    renderHTML({ HTMLAttributes }) {
      return ['span', mergeAttributes(HTMLAttributes, { class: definition.className }), 0];
    },
    addInputRules() {
      return [markInputRule({ find: definition.inputRegex, type: this.type })];
    },
  });
}

interface InlineBbcodeDefinition {
  name: 'pnj' | 'carte';
  dataAttribute: 'data-pnj' | 'data-carte';
  className: string;
  inputRegex: RegExp;
  closingTag: string;
}

function createInlineBbcodeNode(definition: InlineBbcodeDefinition) {
  return TiptapNode.create({
    name: definition.name,
    inline: true,
    group: 'inline',
    content: 'inline*',
    defining: true,
    addAttributes() {
      return {
        target: {
          default: '',
          parseHTML: (element) => element.getAttribute(definition.dataAttribute) ?? '',
          renderHTML: (attributes) => ({ [definition.dataAttribute]: attributes.target }),
        },
      };
    },
    parseHTML() {
      return [
        // ProseMirror trie ces règles indépendamment des extensions. Sans
        // priorité explicite, la marque Link (50) capte les <a> métier.
        { tag: `a[${definition.dataAttribute}]`, priority: 60 },
        { tag: `span[${definition.dataAttribute}]`, priority: 60 },
      ];
    },
    renderHTML({ HTMLAttributes }) {
      return ['span', mergeAttributes(HTMLAttributes, { class: definition.className }), 0];
    },
    addInputRules() {
      return [new InputRule({
        find: definition.inputRegex,
        handler: ({ state, range, match }) => {
          const nodeType = state.schema.nodes[definition.name];
          if (!nodeType) return;
          const openingEnd = match[0].indexOf(']');
          const closingStart = match[0].toLowerCase().lastIndexOf(definition.closingTag);
          if (openingEnd < 0 || closingStart < 0) return;
          // Préserve les marques déjà transformées dans le libellé (gras, RP…).
          const content = state.doc.slice(
            range.from + openingEnd + 1,
            range.from + closingStart
          ).content;
          const node = nodeType.create({ target: match[1] }, content);
          state.tr.replaceWith(range.from, range.to, node).scrollIntoView();
        },
      })];
    },
  });
}

function createBlockBbcodeInputRule(
  nodeName: 'private' | 'hide',
  find: RegExp,
  closingTag: string,
  getAttributes: (match: RegExpMatchArray) => Record<string, unknown>
): InputRule {
  return new InputRule({
    find,
    handler: ({ state, range, match }) => {
      const nodeType = state.schema.nodes[nodeName];
      const paragraphType = state.schema.nodes.paragraph;
      const $from = state.doc.resolve(range.from);
      if (!nodeType || !paragraphType || $from.depth === 0 || !$from.parent.isTextblock) return;

      const openingEnd = match[0].indexOf(']');
      const closingStart = match[0].toLowerCase().lastIndexOf(closingTag);
      if (openingEnd < 0 || closingStart < 0) return;
      const content = state.doc.slice(
        range.from + openingEnd + 1,
        range.from + closingStart
      ).content;
      const paragraph = paragraphType.create(null, content);
      const node = nodeType.create(getAttributes(match), paragraph);
      state.tr.replaceWith($from.before($from.depth), $from.after($from.depth), node).scrollIntoView();
    },
  });
}

function exitContainer(editor: TiptapEditor, nodeType: NodeType): boolean {
  const { $from } = editor.state.selection;
  for (let depth = $from.depth; depth > 0; depth--) {
    if ($from.node(depth).type !== nodeType) continue;
    const insertAt = $from.after(depth);
    return editor.commands.command(({ state, tr, dispatch }) => {
      if (dispatch) {
        const paragraph = state.schema.nodes.paragraph.create();
        tr.insert(insertAt, paragraph);
        tr.setSelection(TextSelection.create(tr.doc, insertAt + 1));
        tr.scrollIntoView();
        dispatch(tr);
      }
      return true;
    });
  }
  return false;
}

const PrivateNode = TiptapNode.create({
  name: 'private',
  content: 'block+',
  group: 'block',
  defining: true,
  addAttributes() {
    return {
      target: {
        default: '',
        parseHTML: (element) => element.getAttribute('data-target') ?? '',
        renderHTML: (attributes) => ({ 'data-target': attributes.target }),
      },
    };
  },
  parseHTML() {
    return [{ tag: 'div.private-box', contentElement: '.private-content' }];
  },
  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      mergeAttributes(HTMLAttributes, { class: 'private-box tiptap-private-box' }),
      ['div', { class: 'private-content' }, 0],
    ];
  },
  addInputRules() {
    return [createBlockBbcodeInputRule(
      'private',
      /^\[private=([^\]\n]+)\]([\s\S]*?)\[\/private\]$/i,
      '[/private]',
      (match) => ({ target: match[1] })
    )];
  },
  addKeyboardShortcuts() {
    return { 'Mod-Enter': () => exitContainer(this.editor, this.type) };
  },
});

const HideNode = TiptapNode.create({
  name: 'hide',
  content: 'block+',
  group: 'block',
  defining: true,
  addAttributes() {
    return {
      title: {
        default: '',
        parseHTML: (element) => element.getAttribute('data-title') ?? '',
        renderHTML: (attributes) => ({ 'data-title': attributes.title }),
      },
    };
  },
  parseHTML() {
    return [
      { tag: 'details.hide-box', contentElement: '.hide-content' },
      { tag: 'div.hide-box', contentElement: '.hide-content' },
    ];
  },
  renderHTML({ node, HTMLAttributes }) {
    return [
      'div',
      mergeAttributes(HTMLAttributes, {
        class: 'hide-box tiptap-hide-box',
        'data-display-title': node.attrs.title || 'Texte masqué',
      }),
      ['div', { class: 'hide-content' }, 0],
    ];
  },
  addInputRules() {
    return [createBlockBbcodeInputRule(
      'hide',
      /^\[hide(?:=([^\]\n]*))?\]([\s\S]*?)\[\/hide\]$/i,
      '[/hide]',
      (match) => ({ title: match[1] ?? '' })
    )];
  },
  addKeyboardShortcuts() {
    return { 'Mod-Enter': () => exitContainer(this.editor, this.type) };
  },
});

function normalizeImageSize(value: unknown): string | null {
  const trimmed = String(value ?? '').trim().toLowerCase();
  if (!trimmed) return null;
  if (trimmed === 'auto') return 'auto';
  if (/^\d+$/.test(trimmed)) return `${trimmed}px`;
  return /^\d+(?:px|%)$/.test(trimmed) ? trimmed : null;
}

function parseImageDimensions(raw: string): { width?: string; height?: string } {
  const dimensions: { width?: string; height?: string } = {};
  for (const part of raw.trim().split(/\s+/)) {
    const [key, value] = part.split('=', 2);
    const normalized = normalizeImageSize(value);
    if ((key === 'width' || key === 'height') && normalized) dimensions[key] = normalized;
  }
  return dimensions;
}

const TiptapImage = Image.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      width: {
        default: null,
        parseHTML: (element) => normalizeImageSize(element.style.width || element.getAttribute('width')),
        renderHTML: () => ({}),
      },
      height: {
        default: null,
        parseHTML: (element) => normalizeImageSize(element.style.height || element.getAttribute('height')),
        renderHTML: () => ({}),
      },
    };
  },
  renderHTML({ node, HTMLAttributes }) {
    const width = normalizeImageSize(node.attrs.width);
    const height = normalizeImageSize(node.attrs.height);
    const style = [
      width ? `width: ${width}` : '',
      height ? `height: ${height}` : '',
    ].filter(Boolean).join('; ');
    return ['img', mergeAttributes(this.options.HTMLAttributes, HTMLAttributes, style ? { style } : {})];
  },
  addInputRules() {
    return [
      ...(this.parent?.() ?? []),
      new InputRule({
        // L'image standard est insérée à `)`. Si des dimensions suivent
        // immédiatement, cette seconde règle les applique au nœud précédent.
        find: /\{([^{}\n]+)\}$/,
        handler: ({ state, range, match }) => {
          const dimensions = parseImageDimensions(match[1]);
          if (!dimensions.width && !dimensions.height) return;
          const $from = state.doc.resolve(range.from);
          const image = $from.nodeBefore;
          if (!image || image.type.name !== 'image') return;
          const imagePosition = range.from - image.nodeSize;
          state.tr
            .setNodeMarkup(imagePosition, undefined, { ...image.attrs, ...dimensions })
            .delete(range.from, range.to)
            .scrollIntoView();
        },
      }),
    ];
  },
}).configure({
  inline: true,
  allowBase64: false,
  HTMLAttributes: {
    class: 'rounded-xl max-w-full my-2 inline-block shadow-xs border border-slate-200',
  },
});

const FontSizeMark = Mark.create({
  name: 'fontSize',
  addAttributes() {
    return {
      size: {
        default: '3',
        parseHTML: (element) => element.getAttribute('size') || '3',
        renderHTML: (attributes) => ({ size: attributes.size }),
      },
    };
  },
  parseHTML() {
    return [{ tag: 'font[size]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['font', mergeAttributes(HTMLAttributes), 0];
  },
});

const IndentedParagraph = Paragraph.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      marginLeft: {
        default: null,
        parseHTML: (element) => element.style.marginLeft || null,
        renderHTML: (attributes) => attributes.marginLeft
          ? { style: `margin-left: ${attributes.marginLeft}` }
          : {},
      },
    };
  },
});

/** Extensions partagées par l'éditeur et ses tests d'intégration. */
export function createTiptapExtensions(placeholder: string): Extensions {
  return [
    StarterKit.configure({
      paragraph: false,
      heading: { levels: [1, 2, 3] },
      link: {
        openOnClick: false,
        autolink: true,
        markdownLinks: true,
        linkOnPaste: true,
        HTMLAttributes: { rel: 'noopener noreferrer nofollow' },
      },
      trailingNode: { node: 'paragraph', notAfter: ['paragraph', 'heading'] },
    }),
    IndentedParagraph,
    TextAlign.configure({ types: ['paragraph'], defaultAlignment: null }),
    Placeholder.configure({
      placeholder,
      showOnlyCurrent: false,
      emptyEditorClass: 'is-editor-empty',
      emptyNodeClass: 'is-empty',
    }),
    TiptapImage,
    Table.configure({ resizable: false, renderWrapper: false }),
    TableRow,
    TableHeader,
    TableCell,
    FontSizeMark,
    PrivateNode,
    HideNode,
    createInlineBbcodeNode({
      name: 'pnj',
      dataAttribute: 'data-pnj',
      className: 'pnj-link inline-flex items-center gap-1.5 px-2 py-0.5 mx-0.5 rounded-lg bg-purple-50 text-purple-700 border border-purple-200 text-xs sm:text-sm font-semibold no-underline',
      inputRegex: /\[pnj=([^\]\n]+)\]([^\n]*?)\[\/pnj\]$/i,
      closingTag: '[/pnj]',
    }),
    createInlineBbcodeNode({
      name: 'carte',
      dataAttribute: 'data-carte',
      className: 'carte-link inline-flex items-center gap-1.5 px-2.5 py-1 mx-0.5 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-300 text-xs sm:text-sm font-semibold no-underline',
      inputRegex: /\[carte=([^\]\n]+)\]([^\n]*?)\[\/carte\]$/i,
      closingTag: '[/carte]',
    }),
    ...SPECIAL_MARK_DEFINITIONS.map(createSpecialMark),
  ];
}
