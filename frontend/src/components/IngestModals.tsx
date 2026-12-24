import React, { useRef, useState } from 'react';
import { Camera, FileText, Link2, Upload, X } from 'lucide-react';
import { api } from '../api';
import type { MaterialDetail } from '../types';

interface TextModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess: (message: string) => Promise<void> | void;
}

export const PasteTextModal: React.FC<TextModalProps> = ({ open, onClose, onSuccess }) => {
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [autoParse, setAutoParse] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await api.ingestText({
        title: title.trim(),
        content: content.trim(),
        auto_parse_syllabus: autoParse,
      });
      setTitle('');
      setContent('');
      await onSuccess(`Imported "${res.material.title}" (${res.material.chunk_count} chunks)`);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to import text');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/35 p-4 backdrop-blur-xs">
      <div className="w-full max-w-lg rounded-xl border border-[#E5E3DC] bg-white p-6 shadow-xl">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FileText className="h-4 w-4 text-teal-700" />
            <h3 className="text-sm font-semibold text-zinc-900">Paste Study Material</h3>
          </div>
          <button onClick={onClose} className="rounded-md p-1 text-zinc-400 hover:bg-zinc-100">
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-600">Title / Subject</label>
            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Operating Systems - Virtual Memory"
              className="w-full rounded-lg border border-[#DCD9D0] px-3 py-2 text-sm focus:border-teal-700 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-600">
              Notes, Markdown, or Syllabus Outline
            </label>
            <textarea
              required
              rows={7}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="# 1. Paging&#10;Page tables map virtual addresses to physical frames..."
              className="w-full rounded-lg border border-[#DCD9D0] px-3 py-2 text-sm focus:border-teal-700 focus:outline-none"
            />
          </div>

          <label className="flex items-center gap-2 text-xs text-zinc-600">
            <input
              type="checkbox"
              checked={autoParse}
              onChange={(e) => setAutoParse(e.target.checked)}
              className="rounded border-zinc-300 accent-teal-700"
            />
            Automatically parse into hierarchical syllabus topics
          </label>

          {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[#DCD9D0] px-4 py-2 text-xs font-medium text-zinc-600 hover:bg-zinc-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="rounded-lg bg-zinc-900 px-4 py-2 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-50"
            >
              {loading ? 'Indexing...' : 'Import & Index'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export const AddUrlModal: React.FC<TextModalProps> = ({ open, onClose, onSuccess }) => {
  const [url, setUrl] = useState('');
  const [title, setTitle] = useState('');
  const [autoParse, setAutoParse] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await api.ingestUrl({
        url: url.trim(),
        title: title.trim() || undefined,
        auto_parse_syllabus: autoParse,
      });
      setUrl('');
      setTitle('');
      await onSuccess(`Imported "${res.material.title}" (${res.material.chunk_count} chunks)`);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch URL');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/35 p-4 backdrop-blur-xs">
      <div className="w-full max-w-md rounded-xl border border-[#E5E3DC] bg-white p-6 shadow-xl">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Link2 className="h-4 w-4 text-teal-700" />
            <h3 className="text-sm font-semibold text-zinc-900">Import from Web URL</h3>
          </div>
          <button onClick={onClose} className="rounded-md p-1 text-zinc-400 hover:bg-zinc-100">
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-600">Article / Docs URL</label>
            <input
              required
              type="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://en.wikipedia.org/wiki/Binary_search"
              className="w-full rounded-lg border border-[#DCD9D0] px-3 py-2 text-sm focus:border-teal-700 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-600">Custom Title (optional)</label>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Auto-detected from page title"
              className="w-full rounded-lg border border-[#DCD9D0] px-3 py-2 text-sm focus:border-teal-700 focus:outline-none"
            />
          </div>

          <label className="flex items-center gap-2 text-xs text-zinc-600">
            <input
              type="checkbox"
              checked={autoParse}
              onChange={(e) => setAutoParse(e.target.checked)}
              className="rounded border-zinc-300 accent-teal-700"
            />
            Automatically parse into hierarchical syllabus topics
          </label>

          {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[#DCD9D0] px-4 py-2 text-xs font-medium text-zinc-600 hover:bg-zinc-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="rounded-lg bg-zinc-900 px-4 py-2 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-50"
            >
              {loading ? 'Fetching...' : 'Fetch & Index'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export const PhotoCaptureModal: React.FC<TextModalProps> = ({ open, onClose, onSuccess }) => {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [title, setTitle] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  if (!open) return null;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setLoading(true);
    try {
      const res = await api.ingestFile(file, {
        title: title.trim() || undefined,
        auto_parse_syllabus: true,
      });
      setTitle('');
      await onSuccess(`Processed image "${res.material.title}" (${res.material.chunk_count} chunks)`);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Image upload failed');
    } finally {
      setLoading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/35 p-4 backdrop-blur-xs">
      <div className="w-full max-w-md rounded-xl border border-[#E5E3DC] bg-white p-6 shadow-xl">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Camera className="h-4 w-4 text-teal-700" />
            <h3 className="text-sm font-semibold text-zinc-900">Import Photo / Whiteboard Note</h3>
          </div>
          <button onClick={onClose} className="rounded-md p-1 text-zinc-400 hover:bg-zinc-100">
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mb-4 text-xs leading-relaxed text-zinc-500">
          Upload a textbook page, handwritten notes, or diagram image. When a local Ollama vision model
          (<code className="font-mono-num text-zinc-700">llama3.2-vision</code>) is active, LearnMate extracts concepts on-device.
        </p>

        <div className="space-y-4">
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Optional note title (e.g. Lecture 4 Whiteboard)"
            className="w-full rounded-lg border border-[#DCD9D0] px-3 py-2 text-sm focus:border-teal-700 focus:outline-none"
          />

          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={handleFileChange}
            className="hidden"
          />

          <button
            type="button"
            disabled={loading}
            onClick={() => fileRef.current?.click()}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-dashed border-zinc-300 bg-[#FAF9F6] px-4 py-6 text-xs font-medium text-zinc-700 hover:border-teal-700 hover:bg-teal-50/30"
          >
            <Upload className="h-4 w-4 text-teal-700" />
            {loading ? 'Analyzing Image...' : 'Select Photo or Take Picture'}
          </button>

          {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>}
        </div>
      </div>
    </div>
  );
};

interface MaterialViewerProps {
  material: MaterialDetail | null;
  onClose: () => void;
}

export const MaterialViewerModal: React.FC<MaterialViewerProps> = ({ material, onClose }) => {
  if (!material) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/35 p-4 backdrop-blur-xs">
      <div className="flex max-h-[85vh] w-full max-w-2xl flex-col rounded-xl border border-[#E5E3DC] bg-white p-6 shadow-xl">
        <div className="mb-3 flex items-center justify-between border-b border-[#EAE7DF] pb-3">
          <div>
            <h3 className="text-sm font-semibold text-zinc-900">{material.title}</h3>
            <p className="font-mono-num text-[11px] text-zinc-500">
              {material.source_type.toUpperCase()} · {material.chunk_count} chunks ·{' '}
              {material.has_embeddings ? 'Dense + BM25 indexed' : 'BM25 indexed'}
            </p>
          </div>
          <button onClick={onClose} className="rounded-md p-1 text-zinc-400 hover:bg-zinc-100">
            <X className="h-4 w-4" />
          </button>
        </div>
        <pre className="flex-1 overflow-y-auto whitespace-pre-wrap rounded-lg bg-[#FAF9F6] p-4 font-sans text-xs leading-relaxed text-zinc-700">
          {material.raw_text}
        </pre>
      </div>
    </div>
  );
};
