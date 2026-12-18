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
      await onSuccess(`Imported "${res.material.title}" (${res.material.chunk_count} chunks indexed)`);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to import text');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs">
      <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FileText className="h-5 w-5 text-indigo-600" />
            <h3 className="text-base font-semibold text-slate-900">Paste Study Material</h3>
          </div>
          <button onClick={onClose} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100">
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Title / Subject</label>
            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Operating Systems - Virtual Memory"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">
              Notes, Markdown, or Syllabus Outline
            </label>
            <textarea
              required
              rows={7}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="# 1. Paging&#10;Page tables map virtual addresses to physical frames..."
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-600">
            <input
              type="checkbox"
              checked={autoParse}
              onChange={(e) => setAutoParse(e.target.checked)}
              className="rounded border-slate-300 text-indigo-600"
            />
            Automatically parse into hierarchical syllabus topics
          </label>

          {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-600">{error}</p>}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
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
      await onSuccess(`Imported URL "${res.material.title}" (${res.material.chunk_count} chunks indexed)`);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch URL');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs">
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Link2 className="h-5 w-5 text-indigo-600" />
            <h3 className="text-base font-semibold text-slate-900">Import from Web URL</h3>
          </div>
          <button onClick={onClose} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100">
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Article / Docs URL</label>
            <input
              required
              type="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://en.wikipedia.org/wiki/Binary_search"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Custom Title (optional)</label>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Auto-detected from page title"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-600">
            <input
              type="checkbox"
              checked={autoParse}
              onChange={(e) => setAutoParse(e.target.checked)}
              className="rounded border-slate-300 text-indigo-600"
            />
            Automatically parse into hierarchical syllabus topics
          </label>

          {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-600">{error}</p>}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs">
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Camera className="h-5 w-5 text-indigo-600" />
            <h3 className="text-base font-semibold text-slate-900">Import Photo / Whiteboard Note</h3>
          </div>
          <button onClick={onClose} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100">
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mb-4 text-xs text-slate-500">
          Upload a textbook page, handwritten notes, or diagram image. When a local Ollama vision model
          (e.g. <code>llama3.2-vision</code>) is running, LearnMate extracts the concepts privately on-device.
        </p>

        <div className="space-y-4">
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Optional note title (e.g. Lecture 4 Whiteboard)"
            className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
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
            className="flex w-full items-center justify-center gap-2 rounded-xl border-2 border-dashed border-indigo-200 bg-indigo-50/40 px-4 py-6 text-sm font-medium text-indigo-700 hover:bg-indigo-50"
          >
            <Upload className="h-5 w-5" />
            {loading ? 'Analyzing Image...' : 'Select Photo or Take Picture'}
          </button>

          {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-600">{error}</p>}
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs">
      <div className="flex max-h-[85vh] w-full max-w-2xl flex-col rounded-2xl bg-white p-6 shadow-xl">
        <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-3">
          <div>
            <h3 className="text-base font-semibold text-slate-900">{material.title}</h3>
            <p className="text-xs text-slate-500">
              {material.source_type.toUpperCase()} • {material.chunk_count} chunks •{' '}
              {material.has_embeddings ? 'Dense + BM25 indexed' : 'BM25 indexed'}
            </p>
          </div>
          <button onClick={onClose} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100">
            <X className="h-4 w-4" />
          </button>
        </div>
        <pre className="flex-1 overflow-y-auto whitespace-pre-wrap rounded-xl bg-slate-50 p-4 font-sans text-xs leading-relaxed text-slate-700">
          {material.raw_text}
        </pre>
      </div>
    </div>
  );
};
