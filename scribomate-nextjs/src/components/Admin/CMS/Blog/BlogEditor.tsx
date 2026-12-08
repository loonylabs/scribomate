'use client';

/**
 * Tiptap-based rich text editor for blog posts.
 * Outputs Tiptap JSON via onChange.
 *
 * @since Blog CMS
 */

import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Image from '@tiptap/extension-image';
import Link from '@tiptap/extension-link';
import type { JSONContent } from '@tiptap/core';
import { useCallback, useEffect } from 'react';
import {
  Bold, Italic, Strikethrough, Heading2, Heading3,
  List, ListOrdered, Quote, LinkIcon, ImageIcon,
  Undo, Redo, Minus,
} from 'lucide-react';
import { cn } from '@/lib/utils';

interface Props {
  value: JSONContent;
  onChange: (json: JSONContent) => void;
  onUploadImage: (file: File) => Promise<string>;
  placeholder?: string;
  className?: string;
}

export function BlogEditor({ value, onChange, onUploadImage, className }: Props) {
  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3] },
      }),
      Image.configure({ allowBase64: false }),
      Link.configure({
        openOnClick: false,
        HTMLAttributes: { rel: 'noopener noreferrer', target: '_blank' },
      }),
    ],
    content: value,
    immediatelyRender: false,
    editorProps: {
      attributes: {
        class: cn(
          'prose prose-sm dark:prose-invert max-w-none',
          'min-h-[400px] p-4 focus:outline-none',
          'prose-headings:font-bold',
          'prose-a:text-primary',
        ),
      },
    },
    onUpdate: ({ editor }) => {
      onChange(editor.getJSON());
    },
  });

  // Sync external value changes (e.g., loading existing post)
  useEffect(() => {
    if (!editor) return;
    const current = editor.getJSON();
    if (JSON.stringify(current) !== JSON.stringify(value)) {
      editor.commands.setContent(value, { emitUpdate: false });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor, value]);

  const handleAddImage = useCallback(async () => {
    if (!editor) return;
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/jpeg,image/png,image/webp,image/gif';
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      try {
        const url = await onUploadImage(file);
        editor.chain().focus().setImage({ src: url, alt: file.name }).run();
      } catch (err) {
        console.error('Image upload failed', err);
        alert('Bild-Upload fehlgeschlagen');
      }
    };
    input.click();
  }, [editor, onUploadImage]);

  const handleAddLink = useCallback(() => {
    if (!editor) return;
    const previous = editor.getAttributes('link').href;
    const url = window.prompt('URL eingeben (leer zum Entfernen):', previous);
    if (url === null) return;
    if (url === '') {
      editor.chain().focus().extendMarkRange('link').unsetLink().run();
      return;
    }
    editor.chain().focus().extendMarkRange('link').setLink({ href: url }).run();
  }, [editor]);

  if (!editor) {
    return (
      <div className={cn('rounded-lg border border-border bg-panel min-h-[400px]', className)} />
    );
  }

  return (
    <div className={cn('rounded-lg border border-border bg-panel overflow-hidden', className)}>
      <Toolbar
        editor={editor}
        onAddImage={handleAddImage}
        onAddLink={handleAddLink}
      />
      <EditorContent editor={editor} />
    </div>
  );
}

// =============================================================================
// Toolbar
// =============================================================================

interface ToolbarProps {
  editor: ReturnType<typeof useEditor> & object;
  onAddImage: () => void;
  onAddLink: () => void;
}

function Toolbar({ editor, onAddImage, onAddLink }: ToolbarProps) {
  return (
    <div className="flex items-center gap-1 border-b border-border bg-surface/50 p-2 flex-wrap">
      <ToolbarButton
        icon={<Bold className="w-4 h-4" />}
        title="Fett (Ctrl+B)"
        active={editor.isActive('bold')}
        onClick={() => editor.chain().focus().toggleBold().run()}
      />
      <ToolbarButton
        icon={<Italic className="w-4 h-4" />}
        title="Kursiv (Ctrl+I)"
        active={editor.isActive('italic')}
        onClick={() => editor.chain().focus().toggleItalic().run()}
      />
      <ToolbarButton
        icon={<Strikethrough className="w-4 h-4" />}
        title="Durchgestrichen"
        active={editor.isActive('strike')}
        onClick={() => editor.chain().focus().toggleStrike().run()}
      />

      <Divider />

      <ToolbarButton
        icon={<Heading2 className="w-4 h-4" />}
        title="Überschrift 2"
        active={editor.isActive('heading', { level: 2 })}
        onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
      />
      <ToolbarButton
        icon={<Heading3 className="w-4 h-4" />}
        title="Überschrift 3"
        active={editor.isActive('heading', { level: 3 })}
        onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
      />

      <Divider />

      <ToolbarButton
        icon={<List className="w-4 h-4" />}
        title="Liste"
        active={editor.isActive('bulletList')}
        onClick={() => editor.chain().focus().toggleBulletList().run()}
      />
      <ToolbarButton
        icon={<ListOrdered className="w-4 h-4" />}
        title="Nummerierte Liste"
        active={editor.isActive('orderedList')}
        onClick={() => editor.chain().focus().toggleOrderedList().run()}
      />
      <ToolbarButton
        icon={<Quote className="w-4 h-4" />}
        title="Zitat"
        active={editor.isActive('blockquote')}
        onClick={() => editor.chain().focus().toggleBlockquote().run()}
      />

      <Divider />

      <ToolbarButton
        icon={<LinkIcon className="w-4 h-4" />}
        title="Link"
        active={editor.isActive('link')}
        onClick={onAddLink}
      />
      <ToolbarButton
        icon={<ImageIcon className="w-4 h-4" />}
        title="Bild einfügen"
        onClick={onAddImage}
      />
      <ToolbarButton
        icon={<Minus className="w-4 h-4" />}
        title="Trennlinie"
        onClick={() => editor.chain().focus().setHorizontalRule().run()}
      />

      <Divider />

      <ToolbarButton
        icon={<Undo className="w-4 h-4" />}
        title="Rückgängig"
        onClick={() => editor.chain().focus().undo().run()}
      />
      <ToolbarButton
        icon={<Redo className="w-4 h-4" />}
        title="Wiederherstellen"
        onClick={() => editor.chain().focus().redo().run()}
      />
    </div>
  );
}

function Divider() {
  return <span className="w-px h-5 bg-border mx-1" />;
}

interface ToolbarButtonProps {
  icon: React.ReactNode;
  title: string;
  active?: boolean;
  onClick: () => void;
}

function ToolbarButton({ icon, title, active, onClick }: ToolbarButtonProps) {
  return (
    <button
      type="button"
      title={title}
      onClick={onClick}
      className={cn(
        'p-1.5 rounded-md transition-colors',
        active
          ? 'bg-primary/10 text-primary'
          : 'text-text-secondary hover:bg-highlight-hover hover:text-text-primary',
      )}
    >
      {icon}
    </button>
  );
}
