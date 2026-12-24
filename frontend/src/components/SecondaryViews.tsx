import React, { useState } from 'react';
import { Eye, Play, RefreshCw, Search, Trash2 } from 'lucide-react';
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
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
      <div className="rounded-xl border border-[#E5E3DC] bg-white p-5 lg:col-span-7">
        <div className="mb-4 flex items-center justify-between border-b border-[#EFECE4] pb-3">
          <h2 className="text-sm font-semibold text-zinc-900">Hierarchical Syllabi</h2>
          <span className="text-xs text-zinc-500">Click any subtopic to practice</span>
        </div>
        <SyllabusTree
          syllabi={syllabi}
          selectedTopicId={selectedTopicId}
          onSelectTopic={onSelectTopic}
        />
      </div>

      <div className="space-y-4 lg:col-span-5">
        <div className="rounded-xl border border-[#E5E3DC] bg-white p-5">
          <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-zinc-500">
            Parse Material into Syllabus
          </h3>
          <div className="space-y-2.5">
            <select
              value={selectedMaterialId}
              onChange={(e) => setSelectedMaterialId(e.target.value)}
              className="w-full rounded-lg border border-[#DCD9D0] px-3 py-2 text-xs text-zinc-800"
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
              className="w-full rounded-lg bg-zinc-900 px-4 py-2 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-40"
            >
              Extract Topic Hierarchy
            </button>
          </div>
        </div>

        <form onSubmit={handleAddTopic} className="space-y-2.5 rounded-xl border border-[#E5E3DC] bg-white p-5">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
            Add Module or Subtopic
          </h3>
          <select
            value={activeSyl?.id ?? ''}
            onChange={(e) => {
              setTargetSyllabusId(e.target.value);
              setParentId('');
            }}
            className="w-full rounded-lg border border-[#DCD9D0] px-3 py-2 text-xs"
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
            className="w-full rounded-lg border border-[#DCD9D0] px-3 py-2 text-xs"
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
              placeholder="1.4"
              className="font-mono-num rounded-lg border border-[#DCD9D0] px-3 py-2 text-xs"
            />
            <input
              required
              value={topicTitle}
              onChange={(e) => setTopicTitle(e.target.value)}
              placeholder="Topic title"
              className="col-span-2 rounded-lg border border-[#DCD9D0] px-3 py-2 text-xs"
            />
          </div>
          <button
            type="submit"
            disabled={busy || !activeSyl}
            className="w-full rounded-lg border border-[#DCD9D0] bg-[#FAF9F6] px-4 py-2 text-xs font-medium text-zinc-800 hover:bg-[#F1EFEA]"
          >
            Add Topic
          </button>
        </form>

        <form onSubmit={handleCreateSyllabus} className="space-y-2.5 rounded-xl border border-[#E5E3DC] bg-white p-5">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
            New Syllabus Track
          </h3>
          <div className="flex gap-2">
            <input
              value={newSylTitle}
              onChange={(e) => setNewSylTitle(e.target.value)}
              placeholder="e.g. System Design Interview"
              className="flex-1 rounded-lg border border-[#DCD9D0] px-3 py-2 text-xs"
            />
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-zinc-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-zinc-800"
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
    <div className="space-y-5">
      <div className="grid grid-cols-1 divide-y divide-[#EFECE4] rounded-xl border border-[#E5E3DC] bg-white sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        <div className="p-5">
          <p className="text-xs font-medium text-zinc-500">Overall Mastery</p>
          <p className="font-mono-num mt-1 text-2xl font-semibold text-zinc-900">
            {progress?.overall_mastery ?? 0}%
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-zinc-500">Graded Practice Attempts</p>
          <p className="font-mono-num mt-1 text-2xl font-semibold text-zinc-900">
            {progress?.total_attempts ?? 0}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-zinc-500">Average Rubric Score</p>
          <p className="font-mono-num mt-1 text-2xl font-semibold text-teal-700">
            {progress?.average_score ?? 0} / 10
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="rounded-xl border border-[#E5E3DC] bg-white p-5 lg:col-span-7">
          <h3 className="mb-4 text-sm font-semibold text-zinc-900">Module Mastery Breakdown</h3>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {progress?.modules.map((mod) => (
              <CircularProgress key={mod.topic_id} value={mod.mastery_score} label={mod.title} />
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-[#E5E3DC] bg-white p-5 lg:col-span-5">
          <h3 className="mb-3 text-sm font-semibold text-zinc-900">Lowest Mastery Topics</h3>
          <div className="divide-y divide-[#EFECE4]">
            {progress?.knowledge_gaps.map((gap) => (
              <div key={gap.topic_id} className="flex items-center justify-between py-2.5 first:pt-0 last:pb-0">
                <div>
                  <p className="text-xs font-medium text-zinc-800">
                    <span className="font-mono-num mr-1 text-zinc-400">{gap.code}</span>
                    {gap.title}
                  </p>
                  <p className="font-mono-num text-[11px] text-zinc-500">
                    {Math.round(gap.mastery_score)}% mastery
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onPracticeTopicId(gap.topic_id)}
                  className="inline-flex items-center gap-1 rounded-md border border-[#DCD9D0] bg-[#FAF9F6] px-2.5 py-1 text-[11px] font-medium text-zinc-800 hover:bg-zinc-900 hover:text-white"
                >
                  <Play className="h-3 w-3" /> Practice
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-[#E5E3DC] bg-white p-5">
        <h3 className="mb-4 text-sm font-semibold text-zinc-900">Recent Evaluation History</h3>
        {history.length === 0 ? (
          <p className="text-xs text-zinc-500">No graded answers yet.</p>
        ) : (
          <div className="divide-y divide-[#EFECE4]">
            {history.map((item) => (
              <div key={item.attempt_id} className="py-3 first:pt-0 last:pb-0">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-teal-800">
                    {item.topic_title} · {item.question_type}
                  </span>
                  <span className="font-mono-num text-xs font-semibold text-zinc-900">
                    {item.score} / 10
                  </span>
                </div>
                <p className="mt-1 text-xs font-medium text-zinc-900">{item.prompt}</p>
                <p className="mt-1 text-xs text-zinc-500">{item.feedback}</p>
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
    overdue: 'bg-red-600',
    today: 'bg-red-600',
    soon: 'bg-amber-500',
    scheduled: 'bg-teal-600',
  };

  return (
    <div className="rounded-xl border border-[#E5E3DC] bg-white p-5">
      <div className="mb-4 border-b border-[#EFECE4] pb-3">
        <h2 className="text-sm font-semibold text-zinc-900">SM-2 Spaced Repetition Queue</h2>
        <p className="text-xs text-zinc-500">
          Review intervals adapt automatically from your active-recall scores using SuperMemo-2 ease factors.
        </p>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-[#EFECE4] text-[11px] uppercase tracking-wider text-zinc-400">
              <th className="py-2.5 pr-4">Topic</th>
              <th className="py-2.5 px-3">Mastery</th>
              <th className="py-2.5 px-3">Interval</th>
              <th className="py-2.5 px-3">Ease</th>
              <th className="py-2.5 px-3">Due</th>
              <th className="py-2.5 pl-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#EFECE4]">
            {items.map((item) => (
              <tr key={item.topic_id} className="hover:bg-[#FAF9F6]">
                <td className="py-3 pr-4">
                  <div className="flex items-center gap-2.5">
                    <span className={`h-2 w-2 rounded-full ${dotColor[item.urgency]}`} />
                    <div>
                      <p className="font-medium text-zinc-900">
                        <span className="font-mono-num mr-1.5 text-zinc-400">{item.code}</span>
                        {item.title}
                      </p>
                      <p className="text-[11px] text-zinc-400">{item.syllabus_title}</p>
                    </div>
                  </div>
                </td>
                <td className="font-mono-num py-3 px-3 font-medium text-zinc-700">
                  {Math.round(item.mastery_score)}%
                </td>
                <td className="font-mono-num py-3 px-3 text-zinc-600">{item.interval_days}d</td>
                <td className="font-mono-num py-3 px-3 text-zinc-600">{item.ease_factor.toFixed(2)}</td>
                <td className="py-3 px-3 font-medium text-zinc-700">{item.due_label}</td>
                <td className="py-3 pl-3 text-right">
                  <button
                    type="button"
                    onClick={() => onPracticeTopicId(item.topic_id)}
                    className="rounded-md bg-zinc-900 px-3 py-1.5 text-[11px] font-medium text-white hover:bg-zinc-800"
                  >
                    Review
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
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
      <div className="rounded-xl border border-[#E5E3DC] bg-white p-5 lg:col-span-5">
        <h2 className="mb-3 text-sm font-semibold text-zinc-900">
          Study Library <span className="font-mono-num text-xs text-zinc-400">({materials.length})</span>
        </h2>
        <div className="divide-y divide-[#EFECE4]">
          {materials.map((m) => (
            <div key={m.id} className="py-3 first:pt-0 last:pb-0">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono-num rounded bg-[#F3F1EB] px-1.5 py-0.5 text-[10px] font-medium uppercase text-zinc-600">
                      {m.source_type}
                    </span>
                    <span className="font-mono-num text-[11px] text-zinc-400">
                      {m.chunk_count} chunks
                    </span>
                  </div>
                  <h4 className="mt-1 text-xs font-semibold text-zinc-900">{m.title}</h4>
                  <p className="mt-0.5 line-clamp-2 text-xs text-zinc-500">{m.summary}</p>
                </div>
                <div className="flex shrink-0 gap-1">
                  <button
                    type="button"
                    onClick={() => handleInspect(m.id)}
                    title="View extracted text"
                    className="rounded-md p-1.5 text-zinc-500 hover:bg-zinc-100"
                  >
                    <Eye className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(m.id)}
                    title="Delete resource"
                    className="rounded-md p-1.5 text-zinc-400 hover:bg-red-50 hover:text-red-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="rounded-xl border border-[#E5E3DC] bg-white p-5 lg:col-span-7">
        <h2 className="mb-1 text-sm font-semibold text-zinc-900">Hybrid Retrieval Inspector</h2>
        <p className="mb-4 text-xs text-zinc-500">
          Searches local study chunks using BM25 + dense cosine similarity fused with Reciprocal Rank Fusion (RRF).
        </p>

        <form onSubmit={handleSearch} className="mb-4 flex gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-2.5 left-3 h-3.5 w-3.5 text-zinc-400" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="e.g. binary search halving space complexity"
              className="w-full rounded-lg border border-[#DCD9D0] py-2 pr-3 pl-8 text-xs focus:border-teal-700 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={searching}
            className="rounded-lg bg-zinc-900 px-4 py-2 text-xs font-medium text-white hover:bg-zinc-800"
          >
            {searching ? 'Searching...' : 'Retrieve'}
          </button>
        </form>

        <div className="space-y-2.5">
          {hits.map((hit) => (
            <div key={hit.chunk_id} className="rounded-lg border border-[#EAE7DF] bg-[#FAF9F6] p-3.5">
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span className="font-semibold text-zinc-800">
                  {hit.material_title} · Chunk #{hit.chunk_index}
                </span>
                <span className="font-mono-num rounded border border-[#E5E3DC] bg-white px-2 py-0.5 text-[10px] text-zinc-600">
                  RRF {hit.rrf_score.toFixed(4)} · BM25 {hit.bm25_score.toFixed(2)} · Vec {hit.vector_score.toFixed(2)}
                </span>
              </div>
              <p className="text-xs leading-relaxed text-zinc-600">{hit.content}</p>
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
      onNotify('Saved inference runtime settings');
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    await api.resetWorkspace();
    await onRefresh();
    onNotify('Reset workspace to starter curriculum');
  };

  return (
    <div className="mx-auto max-w-2xl">
      <div className="rounded-xl border border-[#E5E3DC] bg-white p-6">
        <div className="mb-5 flex items-center justify-between border-b border-[#EFECE4] pb-4">
          <div>
            <h2 className="text-sm font-semibold text-zinc-900">Local Inference Settings</h2>
            <p className="text-xs text-zinc-500">
              Connect LearnMate to a local Ollama daemon so study notes stay on your machine.
            </p>
          </div>
          <span
            className={`rounded-full px-2.5 py-1 text-[11px] font-medium ${
              llmStatus?.ollama_reachable
                ? 'bg-teal-50 text-teal-800'
                : 'bg-[#F3F1EB] text-zinc-600'
            }`}
          >
            {llmStatus?.ollama_reachable ? 'Ollama Connected' : 'Offline Heuristic'}
          </span>
        </div>

        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-600">Ollama Base URL</label>
            <input
              value={ollamaUrl}
              onChange={(e) => setOllamaUrl(e.target.value)}
              className="font-mono-num w-full rounded-lg border border-[#DCD9D0] px-3 py-2 text-xs"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-600">Tutor Model</label>
              {llmStatus?.available_models.length ? (
                <select
                  value={activeModel}
                  onChange={(e) => setActiveModel(e.target.value)}
                  className="font-mono-num w-full rounded-lg border border-[#DCD9D0] px-3 py-2 text-xs"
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
                  className="font-mono-num w-full rounded-lg border border-[#DCD9D0] px-3 py-2 text-xs"
                />
              )}
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-600">Embedding Model</label>
              <input
                value={embedModel}
                onChange={(e) => setEmbedModel(e.target.value)}
                className="font-mono-num w-full rounded-lg border border-[#DCD9D0] px-3 py-2 text-xs"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-600">Vision Model</label>
              <input
                value={visionModel}
                onChange={(e) => setVisionModel(e.target.value)}
                className="font-mono-num w-full rounded-lg border border-[#DCD9D0] px-3 py-2 text-xs"
              />
            </div>
          </div>

          <div className="space-y-2.5 rounded-lg border border-[#EAE7DF] bg-[#FAF9F6] p-4">
            <p className="text-xs font-medium text-zinc-700">
              Optional OpenAI-Compatible Endpoint (LM Studio / vLLM / API)
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <input
                value={openaiBase}
                onChange={(e) => setOpenaiBase(e.target.value)}
                placeholder="http://localhost:1234/v1"
                className="font-mono-num rounded-lg border border-[#DCD9D0] bg-white px-3 py-2 text-xs"
              />
              <input
                type="password"
                value={openaiKey}
                onChange={(e) => setOpenaiKey(e.target.value)}
                placeholder={llmStatus?.has_openai_key ? '•••••••• (saved)' : 'API key (optional)'}
                className="rounded-lg border border-[#DCD9D0] bg-white px-3 py-2 text-xs"
              />
            </div>
          </div>

          <div className="flex items-center justify-between pt-2">
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 px-3 py-2 text-xs font-medium text-red-700 hover:bg-red-50"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Reset Workspace
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-zinc-900 px-4 py-2 text-xs font-medium text-white hover:bg-zinc-800"
            >
              {saving ? 'Saving...' : 'Save & Reconnect'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
