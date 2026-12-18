import React, { useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  Cpu,
  Database,
  Eye,
  FolderPlus,
  Play,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { api } from '../api';
import type {
  LlmStatus,
  MaterialDetail,
  MaterialSummary,
  PracticeHistoryItem,
  ProgressSummary,
  RagSearchHit,
  RevisionItem,
  Syllabus,
  TopicNode,
} from '../types';
import { CircularProgress } from './CircularProgress';
import { SyllabusTree } from './SyllabusTree';

export const SyllabusManagerView: React.FC<{
  syllabi: Syllabus[];
  materials: MaterialSummary[];
  selectedTopicId: number | null;
  onSelectTopic: (topic: TopicNode) => void;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string) => void;
}> = ({ syllabi, materials, selectedTopicId, onSelectTopic, onRefresh, onNotify }) => {
  const [newSylTitle, setNewSylTitle] = useState('');
  const [selectedMaterialId, setSelectedMaterialId] = useState<string>('');
  const [topicTitle, setTopicTitle] = useState('');
  const [topicCode, setTopicCode] = useState('');
  const [targetSyllabusId, setTargetSyllabusId] = useState<string>(syllabi[0]?.id ? String(syllabi[0].id) : '');
  const [parentId, setParentId] = useState<string>('');
  const [busy, setBusy] = useState(false);

  const activeSyl = syllabi.find((s) => String(s.id) === targetSyllabusId) ?? syllabi[0];

  const handleCreateSyllabus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSylTitle.trim()) return;
    setBusy(true);
    try {
      await api.createSyllabus(newSylTitle.trim());
      setNewSylTitle('');
      await onRefresh();
      onNotify('Created new syllabus');
    } finally {
      setBusy(false);
    }
  };

  const handleParseMaterial = async () => {
    if (!selectedMaterialId) return;
    setBusy(true);
    try {
      await api.parseSyllabus(Number(selectedMaterialId));
      await onRefresh();
      onNotify('Parsed material into hierarchical syllabus');
    } finally {
      setBusy(false);
    }
  };

  const handleAddTopic = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSyl || !topicTitle.trim()) return;
    setBusy(true);
    try {
      await api.createTopic({
        syllabus_id: activeSyl.id,
        parent_id: parentId ? Number(parentId) : null,
        code: topicCode.trim(),
        title: topicTitle.trim(),
      });
      setTopicTitle('');
      setTopicCode('');
      await onRefresh();
      onNotify('Added topic node');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-7">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-base font-semibold text-slate-900">Hierarchical Syllabi</h2>
          <span className="text-xs text-slate-500">Click any subtopic to practice</span>
        </div>
        <SyllabusTree
          syllabi={syllabi}
          selectedTopicId={selectedTopicId}
          onSelectTopic={onSelectTopic}
        />
      </div>

      <div className="space-y-5 lg:col-span-5">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-900">
            <Sparkles className="h-4 w-4 text-indigo-600" />
            Auto-Parse Material into Syllabus
          </h3>
          <div className="space-y-3">
            <select
              value={selectedMaterialId}
              onChange={(e) => setSelectedMaterialId(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            >
              <option value="">Select uploaded material...</option>
              {materials.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.title} ({m.source_type.toUpperCase()})
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={!selectedMaterialId || busy}
              onClick={handleParseMaterial}
              className="w-full rounded-xl bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              Parse Topic Hierarchy
            </button>
          </div>
        </div>

        <form onSubmit={handleAddTopic} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <Plus className="h-4 w-4 text-indigo-600" />
            Add Module or Subtopic
          </h3>
          <select
            value={activeSyl?.id ?? ''}
            onChange={(e) => {
              setTargetSyllabusId(e.target.value);
              setParentId('');
            }}
            className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
          >
            {syllabi.map((s) => (
              <option key={s.id} value={s.id}>
                {s.title}
              </option>
            ))}
          </select>
          <select
            value={parentId}
            onChange={(e) => setParentId(e.target.value)}
            className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
          >
            <option value="">Top-level Module</option>
            {activeSyl?.topics.map((mod) => (
              <option key={mod.id} value={mod.id}>
                Inside: {mod.code} {mod.title}
              </option>
            ))}
          </select>
          <div className="grid grid-cols-3 gap-2">
            <input
              value={topicCode}
              onChange={(e) => setTopicCode(e.target.value)}
              placeholder="Code (e.g. 1.4)"
              className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
            <input
              required
              value={topicTitle}
              onChange={(e) => setTopicTitle(e.target.value)}
              placeholder="Topic title"
              className="col-span-2 rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={busy || !activeSyl}
            className="w-full rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2 text-sm font-medium text-indigo-700 hover:bg-indigo-100"
          >
            Add Topic
          </button>
        </form>

        <form onSubmit={handleCreateSyllabus} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <FolderPlus className="h-4 w-4 text-indigo-600" />
            New Syllabus Track
          </h3>
          <div className="flex gap-2">
            <input
              value={newSylTitle}
              onChange={(e) => setNewSylTitle(e.target.value)}
              placeholder="e.g. Machine Learning Interview Prep"
              className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
            <button
              type="submit"
              disabled={busy}
              className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
            >
              Create
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export const ProgressView: React.FC<{
  progress: ProgressSummary | null;
  history: PracticeHistoryItem[];
  onPracticeTopicId: (topicId: number) => void;
}> = ({ progress, history, onPracticeTopicId }) => {
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <p className="text-xs font-medium text-slate-500">Overall Mastery</p>
          <p className="mt-1 text-3xl font-bold text-slate-900">{progress?.overall_mastery ?? 0}%</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <p className="text-xs font-medium text-slate-500">Graded Practice Attempts</p>
          <p className="mt-1 text-3xl font-bold text-slate-900">{progress?.total_attempts ?? 0}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <p className="text-xs font-medium text-slate-500">Average AI Rubric Score</p>
          <p className="mt-1 text-3xl font-bold text-indigo-600">{progress?.average_score ?? 0} / 10</p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-7">
          <h3 className="mb-4 text-base font-semibold text-slate-900">Module Mastery Breakdown</h3>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            {progress?.modules.map((mod) => (
              <CircularProgress key={mod.topic_id} value={mod.mastery_score} label={mod.title} />
            ))}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-5">
          <h3 className="mb-3 flex items-center gap-2 text-base font-semibold text-slate-900">
            <AlertTriangle className="h-4 w-4 text-amber-500" />
            Detected Knowledge Gaps
          </h3>
          <div className="space-y-2.5">
            {progress?.knowledge_gaps.map((gap) => (
              <div
                key={gap.topic_id}
                className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 px-3 py-2.5"
              >
                <div>
                  <p className="text-sm font-medium text-slate-800">
                    {gap.code} {gap.title}
                  </p>
                  <p className="text-xs text-slate-500">Mastery: {Math.round(gap.mastery_score)}%</p>
                </div>
                <button
                  type="button"
                  onClick={() => onPracticeTopicId(gap.topic_id)}
                  className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700"
                >
                  <Play className="h-3 w-3" /> Practice
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <h3 className="mb-4 text-base font-semibold text-slate-900">Recent Evaluation History</h3>
        {history.length === 0 ? (
          <p className="text-sm text-slate-500">No graded answers yet.</p>
        ) : (
          <div className="space-y-3">
            {history.map((item) => (
              <div key={item.attempt_id} className="rounded-xl border border-slate-100 p-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-indigo-600">
                    {item.topic_title} • {item.question_type}
                  </span>
                  <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-emerald-700">
                    {item.score} / 10
                  </span>
                </div>
                <p className="mt-1 text-sm font-medium text-slate-900">{item.prompt}</p>
                <p className="mt-1 text-xs text-slate-600">{item.feedback}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export const RevisionView: React.FC<{
  items: RevisionItem[];
  onPracticeTopicId: (topicId: number) => void;
}> = ({ items, onPracticeTopicId }) => {
  const dotColor: Record<RevisionItem['urgency'], string> = {
    overdue: 'bg-red-500',
    today: 'bg-red-500',
    soon: 'bg-amber-400',
    scheduled: 'bg-emerald-500',
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
            <CalendarClock className="h-5 w-5 text-indigo-600" />
            SM-2 Spaced Repetition Queue
          </h2>
          <p className="text-xs text-slate-500">
            Review intervals adapt automatically from your active-recall scores using SuperMemo-2 ease factors.
          </p>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-slate-100 text-xs uppercase text-slate-400">
              <th className="py-2.5 pr-4">Topic</th>
              <th className="py-2.5 px-3">Mastery</th>
              <th className="py-2.5 px-3">Interval</th>
              <th className="py-2.5 px-3">Ease</th>
              <th className="py-2.5 px-3">Due</th>
              <th className="py-2.5 pl-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {items.map((item) => (
              <tr key={item.topic_id} className="hover:bg-slate-50/80">
                <td className="py-3 pr-4">
                  <div className="flex items-center gap-2.5">
                    <span className={`h-2.5 w-2.5 rounded-full ${dotColor[item.urgency]}`} />
                    <div>
                      <p className="font-medium text-slate-800">
                        {item.code} {item.title}
                      </p>
                      <p className="text-xs text-slate-400">{item.syllabus_title}</p>
                    </div>
                  </div>
                </td>
                <td className="py-3 px-3 font-medium text-slate-700">{Math.round(item.mastery_score)}%</td>
                <td className="py-3 px-3 text-slate-600">{item.interval_days}d</td>
                <td className="py-3 px-3 text-slate-600">{item.ease_factor.toFixed(2)}</td>
                <td className="py-3 px-3 text-xs font-medium text-slate-700">{item.due_label}</td>
                <td className="py-3 pl-3 text-right">
                  <button
                    type="button"
                    onClick={() => onPracticeTopicId(item.topic_id)}
                    className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700"
                  >
                    Review Now
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export const ResourcesView: React.FC<{
  materials: MaterialSummary[];
  onRefresh: () => Promise<void>;
  onViewMaterial: (mat: MaterialDetail) => void;
  onNotify: (msg: string) => void;
}> = ({ materials, onRefresh, onViewMaterial, onNotify }) => {
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<RagSearchHit[]>([]);
  const [searching, setSearching] = useState(false);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    setSearching(true);
    try {
      const res = await api.searchRag(query.trim(), 5);
      setHits(res);
    } finally {
      setSearching(false);
    }
  };

  const handleDelete = async (id: number) => {
    await api.deleteMaterial(id);
    await onRefresh();
    onNotify('Deleted study material');
  };

  const handleInspect = async (id: number) => {
    const detail = await api.getMaterial(id);
    onViewMaterial(detail);
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-6">
        <h2 className="mb-4 flex items-center gap-2 text-base font-semibold text-slate-900">
          <Database className="h-4 w-4 text-indigo-600" />
          Local Study Library ({materials.length})
        </h2>
        <div className="space-y-3">
          {materials.map((m) => (
            <div key={m.id} className="rounded-xl border border-slate-100 p-3.5 hover:border-slate-200">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="inline-block rounded-md bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold uppercase text-indigo-700">
                    {m.source_type}
                  </span>
                  <h4 className="mt-1 text-sm font-semibold text-slate-900">{m.title}</h4>
                  <p className="mt-0.5 line-clamp-2 text-xs text-slate-500">{m.summary}</p>
                  <p className="mt-1.5 text-[11px] text-slate-400">
                    {m.chunk_count} chunks • {m.has_embeddings ? 'BM25 + Dense Vector' : 'BM25 Lexical Index'}
                  </p>
                </div>
                <div className="flex shrink-0 gap-1">
                  <button
                    type="button"
                    onClick={() => handleInspect(m.id)}
                    title="View extracted text"
                    className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
                  >
                    <Eye className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(m.id)}
                    title="Delete resource"
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-6">
        <h2 className="mb-1 flex items-center gap-2 text-base font-semibold text-slate-900">
          <Search className="h-4 w-4 text-indigo-600" />
          Hybrid RAG Retrieval Inspector
        </h2>
        <p className="mb-4 text-xs text-slate-500">
          Queries your local study chunks using BM25 + Dense Cosine Similarity fused via Reciprocal Rank Fusion (RRF).
        </p>

        <form onSubmit={handleSearch} className="mb-4 flex gap-2">
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="e.g. binary search halving space complexity"
            className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={searching}
            className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
          >
            {searching ? 'Searching...' : 'Retrieve'}
          </button>
        </form>

        <div className="space-y-3">
          {hits.map((hit) => (
            <div key={hit.chunk_id} className="rounded-xl border border-slate-100 bg-slate-50 p-3.5">
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span className="font-semibold text-slate-700">
                  {hit.material_title} (Chunk #{hit.chunk_index})
                </span>
                <span className="rounded-md bg-white px-2 py-0.5 font-mono text-slate-600 shadow-2xs">
                  RRF {hit.rrf_score.toFixed(4)} • BM25 {hit.bm25_score.toFixed(2)} • Vec {hit.vector_score.toFixed(2)}
                </span>
              </div>
              <p className="text-xs leading-relaxed text-slate-600">{hit.content}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export const SettingsView: React.FC<{
  llmStatus: LlmStatus | null;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string) => void;
}> = ({ llmStatus, onRefresh, onNotify }) => {
  const [ollamaUrl, setOllamaUrl] = useState(llmStatus?.ollama_base_url ?? 'http://localhost:11434');
  const [activeModel, setActiveModel] = useState(llmStatus?.active_model ?? 'llama3.1:8b');
  const [embedModel, setEmbedModel] = useState(llmStatus?.embed_model ?? 'nomic-embed-text');
  const [visionModel, setVisionModel] = useState(llmStatus?.vision_model ?? 'llama3.2-vision');
  const [openaiBase, setOpenaiBase] = useState(llmStatus?.openai_api_base ?? '');
  const [openaiKey, setOpenaiKey] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.updateLlmSettings({
        ollama_base_url: ollamaUrl,
        active_model: activeModel,
        embed_model: embedModel,
        vision_model: visionModel,
        openai_api_base: openaiBase,
        ...(openaiKey ? { openai_api_key: openaiKey } : {}),
      });
      await onRefresh();
      onNotify('Saved local AI runtime settings');
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    await api.resetWorkspace();
    await onRefresh();
    onNotify('Reset workspace to starter Computer Science curriculum');
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
              <Cpu className="h-5 w-5 text-indigo-600" />
              Local AI Inference Settings
            </h2>
            <p className="text-xs text-slate-500">
              Connect LearnMate to your local Ollama daemon so study data never leaves your machine.
            </p>
          </div>
          <span
            className={`rounded-full px-3 py-1 text-xs font-medium ${
              llmStatus?.ollama_reachable
                ? 'bg-emerald-50 text-emerald-700'
                : 'bg-amber-50 text-amber-700'
            }`}
          >
            {llmStatus?.ollama_reachable ? 'Ollama Connected' : 'Offline Heuristic Active'}
          </span>
        </div>

        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Ollama Base URL</label>
            <input
              value={ollamaUrl}
              onChange={(e) => setOllamaUrl(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Chat / Tutor Model</label>
              {llmStatus?.available_models.length ? (
                <select
                  value={activeModel}
                  onChange={(e) => setActiveModel(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                >
                  {llmStatus.available_models.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  value={activeModel}
                  onChange={(e) => setActiveModel(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              )}
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Embedding Model</label>
              <input
                value={embedModel}
                onChange={(e) => setEmbedModel(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Vision OCR Model</label>
              <input
                value={visionModel}
                onChange={(e) => setVisionModel(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="rounded-xl border border-slate-100 bg-slate-50 p-4 space-y-3">
            <p className="text-xs font-semibold text-slate-700">
              Optional OpenAI-Compatible Endpoint (LM Studio / vLLM / Cloud)
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <input
                value={openaiBase}
                onChange={(e) => setOpenaiBase(e.target.value)}
                placeholder="http://localhost:1234/v1"
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
              />
              <input
                type="password"
                value={openaiKey}
                onChange={(e) => setOpenaiKey(e.target.value)}
                placeholder={llmStatus?.has_openai_key ? '•••••••• (saved)' : 'API key (optional)'}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="flex items-center justify-between pt-2">
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 px-3.5 py-2 text-xs font-medium text-red-600 hover:bg-red-50"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Reset Starter Workspace
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-indigo-600 px-5 py-2 text-sm font-medium text-white hover:bg-indigo-700"
            >
              {saving ? 'Saving...' : 'Save & Reconnect'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
