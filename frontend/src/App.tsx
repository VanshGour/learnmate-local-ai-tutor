import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  CalendarDays,
  Camera,
  ChevronRight,
  ClipboardList,
  FileText,
  FolderOpen,
  Home,
  Lightbulb,
  Link2,
  RefreshCw,
  Settings,
  Upload,
} from 'lucide-react';
import { api } from './api';
import { CircularProgress } from './components/CircularProgress';
import {
  AddUrlModal,
  MaterialViewerModal,
  PasteTextModal,
  PhotoCaptureModal,
} from './components/IngestModals';
import {
  ProgressView,
  ResourcesView,
  RevisionView,
  SettingsView,
  SyllabusManagerView,
} from './components/SecondaryViews';
import { SyllabusTree } from './components/SyllabusTree';
import type {
  AttemptFeedback,
  Difficulty,
  LlmStatus,
  MaterialDetail,
  MaterialSummary,
  NavTab,
  PracticeHistoryItem,
  PracticeQuestion,
  ProgressSummary,
  QuestionType,
  RevisionItem,
  Syllabus,
  TopicNode,
} from './types';

function findFirstLeafTopic(syllabi: Syllabus[]): TopicNode | null {
  for (const syl of syllabi) {
    for (const mod of syl.topics) {
      if (mod.children.length > 0) return mod.children[0];
      return mod;
    }
  }
  return null;
}

function findTopicById(syllabi: Syllabus[], id: number | null): TopicNode | null {
  if (id === null) return null;
  const search = (nodes: TopicNode[]): TopicNode | null => {
    for (const node of nodes) {
      if (node.id === id) return node;
      const found = search(node.children);
      if (found) return found;
    }
    return null;
  };
  for (const syl of syllabi) {
    const found = search(syl.topics);
    if (found) return found;
  }
  return null;
}

export function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [llmStatus, setLlmStatus] = useState<LlmStatus | null>(null);
  const [syllabi, setSyllabi] = useState<Syllabus[]>([]);
  const [materials, setMaterials] = useState<MaterialSummary[]>([]);
  const [progress, setProgress] = useState<ProgressSummary | null>(null);
  const [revisionItems, setRevisionItems] = useState<RevisionItem[]>([]);
  const [history, setHistory] = useState<PracticeHistoryItem[]>([]);

  const [selectedTopicId, setSelectedTopicId] = useState<number | null>(null);
  const [questionType, setQuestionType] = useState<QuestionType>('Conceptual');
  const [difficulty, setDifficulty] = useState<Difficulty>('Medium');
  const [activeQuestion, setActiveQuestion] = useState<PracticeQuestion | null>(null);
  const [answerText, setAnswerText] = useState('');
  const [showHint, setShowHint] = useState(false);
  const [feedback, setFeedback] = useState<AttemptFeedback | null>(null);

  const [generating, setGenerating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const [textModalOpen, setTextModalOpen] = useState(false);
  const [urlModalOpen, setUrlModalOpen] = useState(false);
  const [photoModalOpen, setPhotoModalOpen] = useState(false);
  const [viewingMaterial, setViewingMaterial] = useState<MaterialDetail | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 4000);
  }, []);

  const refreshAll = useCallback(async () => {
    const [statusRes, sylRes, matRes, progRes, revRes, histRes] = await Promise.all([
      api.getLlmStatus(),
      api.listSyllabi(),
      api.listMaterials(),
      api.getProgress(),
      api.getRevisionSchedule(),
      api.getPracticeHistory(15),
    ]);
    setLlmStatus(statusRes);
    setSyllabi(sylRes);
    setMaterials(matRes);
    setProgress(progRes);
    setRevisionItems(revRes);
    setHistory(histRes);
    return sylRes;
  }, []);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const sylRes = await refreshAll();
        const latest = await api.getLatestPractice();
        if (!mounted) return;
        if (latest.question) {
          setActiveQuestion(latest.question);
          setSelectedTopicId(latest.question.topic_id);
        } else {
          const firstLeaf = findFirstLeafTopic(sylRes);
          if (firstLeaf) setSelectedTopicId(firstLeaf.id);
        }
        if (latest.feedback) {
          setFeedback(latest.feedback);
        }
      } catch {
        if (mounted) notify('Could not load your study desk. Check the local server and reload.');
      }
    })();
    return () => {
      mounted = false;
    };
  }, [notify, refreshAll]);

  const selectedTopic = useMemo(
    () => findTopicById(syllabi, selectedTopicId),
    [syllabi, selectedTopicId]
  );

  const handleSelectTopic = async (topic: TopicNode, switchToDashboard = false) => {
    setSelectedTopicId(topic.id);
    setShowHint(false);
    setAnswerText('');
    if (switchToDashboard) setActiveTab('dashboard');

    setGenerating(true);
    try {
      const q = await api.generateQuestion(topic.id, questionType, difficulty);
      setActiveQuestion(q);
      setFeedback(null);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to generate question');
    } finally {
      setGenerating(false);
    }
  };

  const handlePracticeById = async (topicId: number) => {
    const topic = findTopicById(syllabi, topicId);
    if (topic) {
      await handleSelectTopic(topic, true);
    }
  };

  const handleGenerateQuestion = async (nextType?: QuestionType) => {
    if (!selectedTopicId) return;
    const chosenType = nextType ?? questionType;
    setGenerating(true);
    setShowHint(false);
    try {
      const q = await api.generateQuestion(selectedTopicId, chosenType, difficulty);
      setActiveQuestion(q);
      setAnswerText('');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not generate question');
    } finally {
      setGenerating(false);
    }
  };

  const handleSubmitAnswer = async () => {
    if (!activeQuestion || !answerText.trim()) return;
    setSubmitting(true);
    try {
      const res = await api.submitAnswer(activeQuestion.id, answerText.trim());
      setFeedback(res);
      await refreshAll();
      notify(`Graded ${res.score}/10 · Next review in ${res.interval_days}d`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Grading failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingFile(true);
    try {
      const res = await api.ingestFile(file, { auto_parse_syllabus: true });
      await refreshAll();
      notify(`Imported "${res.material.title}" (${res.material.chunk_count} chunks)`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'File upload failed');
    } finally {
      setUploadingFile(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const navItems: { id: NavTab; label: string; icon: React.ReactNode }[] = [
    { id: 'dashboard', label: 'Study desk', icon: <Home className="h-4 w-4" /> },
    { id: 'syllabus', label: 'My Syllabus', icon: <BookOpen className="h-4 w-4" /> },
    { id: 'practice', label: 'Practice', icon: <ClipboardList className="h-4 w-4" /> },
    { id: 'progress', label: 'Progress', icon: <BarChart3 className="h-4 w-4" /> },
    { id: 'revision', label: 'Revision', icon: <CalendarDays className="h-4 w-4" /> },
    { id: 'resources', label: 'Resources', icon: <FolderOpen className="h-4 w-4" /> },
    { id: 'settings', label: 'Settings', icon: <Settings className="h-4 w-4" /> },
  ];

  const urgencyDot: Record<RevisionItem['urgency'], string> = {
    overdue: 'bg-red-600',
    today: 'bg-red-600',
    soon: 'bg-amber-500',
    scheduled: 'bg-teal-600',
  };

  const renderPracticeCard = () => (
    <div className="rounded-xl border border-[#E5E3DC] bg-white p-5">
      <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2 border-b border-[#EFECE4] pb-3">
        <div>
          <h2 className="text-sm font-semibold text-zinc-900">Practice question</h2>
          {selectedTopic && (
            <p className="mt-0.5 text-xs text-zinc-500">
              <span className="font-mono-num mr-1 text-zinc-400">{selectedTopic.code}</span>
              {selectedTopic.title}
            </p>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <select
            aria-label="Question type" value={questionType}
            onChange={(e) => {
              const next = e.target.value as QuestionType;
              setQuestionType(next);
              void handleGenerateQuestion(next);
            }}
            className="rounded-lg border border-[#DCD9D0] bg-[#FAF9F6] px-2.5 py-1 text-xs font-medium text-zinc-700 focus:border-teal-700 focus:outline-none"
          >
            <option value="Conceptual">Conceptual</option>
            <option value="Applied">Applied</option>
            <option value="System Design">System Design</option>
            <option value="Quick Recall">Quick Recall</option>
          </select>

          <select
            aria-label="Difficulty" value={difficulty}
            onChange={(e) => setDifficulty(e.target.value as Difficulty)}
            className="rounded-lg border border-[#DCD9D0] bg-[#FAF9F6] px-2 py-1 text-xs font-medium text-zinc-600 focus:border-teal-700 focus:outline-none"
          >
            <option value="Easy">Easy</option>
            <option value="Medium">Medium</option>
            <option value="Hard">Hard</option>
          </select>

          <button
            type="button"
            disabled={generating || !selectedTopicId}
            onClick={() => void handleGenerateQuestion()}
            title="Generate fresh question"
            className="inline-flex items-center gap-1 rounded-lg border border-[#DCD9D0] px-2.5 py-1 text-xs font-medium text-zinc-700 hover:bg-[#FAF9F6] disabled:opacity-50"
          >
            <RefreshCw className={`h-3 w-3 ${generating ? 'animate-spin' : ''}`} />
            New
          </button>
        </div>
      </div>

      {activeQuestion ? (
        <>
          <div className="mb-3.5 border-l-2 border-teal-700 bg-[#FAF9F6] px-4 py-3">
            <p className="font-serif-editorial text-[16px] leading-snug font-medium text-zinc-900">
              {activeQuestion.prompt}
            </p>
            {activeQuestion.source_citations.length > 0 && (
              <p className="mt-1.5 text-[11px] text-zinc-400">
                Source: {activeQuestion.source_citations[0].material_title}
              </p>
            )}
          </div>

          {showHint && activeQuestion.hint && (
            <div className="mb-3 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-950">
              <Lightbulb className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
              <span>{activeQuestion.hint}</span>
            </div>
          )}

          <textarea
            rows={3}
            value={answerText}
            onChange={(e) => setAnswerText(e.target.value)}
            placeholder="Write your answer here..."
            className="w-full rounded-lg border border-[#DCD9D0] bg-white px-3.5 py-2.5 text-sm text-zinc-800 placeholder:text-zinc-400 focus:border-teal-700 focus:outline-none"
          />

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={submitting || !answerText.trim()}
              onClick={handleSubmitAnswer}
              className="rounded-lg bg-teal-800 px-4 py-2 text-xs font-semibold text-white transition hover:bg-teal-900 disabled:opacity-45"
            >
              {submitting ? 'Grading...' : 'Submit Answer'}
            </button>
            <button
              type="button"
              onClick={() => setShowHint((prev) => !prev)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCD9D0] bg-white px-3.5 py-2 text-xs font-medium text-zinc-700 transition hover:bg-[#FAF9F6]"
            >
              <Lightbulb className="h-3.5 w-3.5 text-zinc-500" />
              {showHint ? 'Hide Hint' : 'Show Hint'}
            </button>
          </div>
        </>
      ) : (
        <div className="rounded-lg border border-dashed border-[#DCD9D0] p-6 text-center text-xs text-zinc-500">
          Select any topic from Your Syllabus to generate an active-recall question.
        </div>
      )}
    </div>
  );

  const renderFeedbackCard = () => (
    <div className="rounded-xl border border-[#E5E3DC] bg-white p-5">
      <div className="mb-3 flex items-center justify-between border-b border-[#EFECE4] pb-2.5">
        <h3 className="text-sm font-semibold text-zinc-900">Answer feedback</h3>
        {feedback && (
          <span
            className={`font-mono-num rounded-md px-2 py-0.5 text-xs font-semibold ${
              feedback.score >= 7.5
                ? 'bg-teal-50 text-teal-800'
                : feedback.score >= 5
                  ? 'bg-amber-50 text-amber-800'
                  : 'bg-red-50 text-red-700'
            }`}
          >
            {feedback.score}/10
          </span>
        )}
      </div>

      {feedback ? (
        <div className="space-y-3">
          <p className="text-[13px] leading-relaxed text-zinc-700">{feedback.feedback}</p>

          {(feedback.strengths.length > 0 || feedback.missing_concepts.length > 0) && (
            <div className="flex flex-wrap gap-1.5">
              {feedback.strengths.map((s, i) => (
                <span
                  key={`s-${i}`}
                  className="rounded border border-teal-200 bg-teal-50/70 px-2 py-0.5 text-[11px] font-medium text-teal-900"
                >
                  {s}
                </span>
              ))}
              {feedback.missing_concepts.map((m, i) => (
                <span
                  key={`m-${i}`}
                  className="rounded border border-amber-200 bg-amber-50/70 px-2 py-0.5 text-[11px] font-medium text-amber-900"
                >
                  Missing: {m}
                </span>
              ))}
            </div>
          )}

          {feedback.follow_up_tip && (
            <p className="border-t border-[#EFECE4] pt-2.5 text-xs text-zinc-500">
              <strong className="font-medium text-zinc-700">Next step:</strong> {feedback.follow_up_tip}
            </p>
          )}
        </div>
      ) : (
        <p className="text-xs text-zinc-400">
          Submit an answer to see what you got right and what to review.
        </p>
      )}
    </div>
  );

  return (
    <div className="study flex min-h-screen bg-[#F8F7F4] text-zinc-900">
      {/* Warm Editorial Left Rail */}
      <aside className="hidden w-56 shrink-0 flex-col border-r border-[#E5E3DC] bg-[#F3F1EB] px-3.5 py-5 md:flex">
        <div className="mb-6 flex items-center gap-2.5 px-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-900 text-white">
            <BookOpen className="h-4 w-4" />
          </div>
          <div>
            <span className="font-serif-editorial text-lg font-semibold tracking-tight text-zinc-950">
              LearnMate
            </span>
            <p className="text-[10px] font-medium tracking-wide text-zinc-500 uppercase">
              Local tutor
            </p>
          </div>
        </div>

        <nav className="flex-1 space-y-0.5">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id} aria-current={activeTab === item.id ? 'page' : undefined}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] transition ${
                  active
                    ? 'bg-white font-semibold text-zinc-950 shadow-2xs ring-1 ring-[#E5E3DC]'
                    : 'font-medium text-zinc-600 hover:bg-[#EAE7DF] hover:text-zinc-900'
                }`}
              >
                <span className={active ? 'text-teal-800' : 'text-zinc-400'}>{item.icon}</span>
                {item.label}
              </button>
            );
          })}
        </nav>

        <button
          type="button"
          onClick={() => setActiveTab('settings')}
          className="mt-4 flex items-center gap-2 rounded-lg border border-[#E2DFD6] bg-white/70 px-3 py-2 text-left transition hover:bg-white"
        >
          <span
            className={`h-2 w-2 shrink-0 rounded-full ${
              llmStatus?.ollama_reachable
                ? 'bg-teal-600'
                : llmStatus?.mode === 'openai_compatible'
                  ? 'bg-zinc-800'
                  : 'bg-amber-500'
            }`}
          />
          <div className="min-w-0 leading-tight">
            <p className="truncate text-[11px] font-semibold text-zinc-800">
              {llmStatus?.ollama_reachable ? llmStatus.active_model : 'Offline Heuristic'}
            </p>
            <p className="truncate text-[10px] text-zinc-500">
              {llmStatus?.ollama_reachable ? 'Ollama local' : 'Configure model'}
            </p>
          </div>
        </button>
      </aside>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5E3DC] bg-[#F8F7F4]/95 px-6 py-3.5 backdrop-blur-xs">
          <div className="flex items-center gap-2.5">
            <h1 className="text-sm font-semibold text-zinc-900">
              {navItems.find((n) => n.id === activeTab)?.label ?? 'Dashboard'}
            </h1>
            {selectedTopic && activeTab === 'dashboard' && (
              <>
                <span className="text-zinc-300">/</span>
                <span className="text-xs font-medium text-zinc-500">
                  <span className="font-mono-num mr-1 text-zinc-400">{selectedTopic.code}</span>
                  {selectedTopic.title}
                </span>
              </>
            )}
          </div>

          <div className="flex items-center gap-2">
            <span className="font-mono-num hidden rounded-md border border-[#E5E3DC] bg-white px-2.5 py-1 text-[11px] text-zinc-600 sm:inline-block">
              {materials.length} {materials.length === 1 ? 'source' : 'sources'} · {progress?.overall_mastery ?? 0}% mastery
            </span>
          </div>
        </header>

        {/* Mobile Nav */}
        <div className="flex gap-1 overflow-x-auto border-b border-[#E5E3DC] bg-white px-4 py-2 md:hidden">
          {navItems.map((item) => (
            <button
              key={item.id} aria-current={activeTab === item.id ? 'page' : undefined}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`shrink-0 rounded-md px-3 py-1.5 text-xs font-medium ${
                activeTab === item.id ? 'bg-zinc-900 text-white' : 'text-zinc-600'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <main className="mx-auto w-full max-w-6xl flex-1 p-5 sm:p-6">
          {activeTab === 'dashboard' && (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              {/* Left / Primary Column */}
              <div className="space-y-5 lg:col-span-7">
                {/* Compact Study Material Import Strip */}
                <div className="import-panel rounded-xl border border-[#E5E3DC] bg-white p-4">
                  <div className="mb-3 flex items-center justify-between">
                    <div>
                      <h2 className="text-sm font-semibold text-zinc-900">Add study material</h2>
                      <p className="text-xs text-zinc-500">Choose a source to add to your library.</p>
                    </div>
                  </div>

                  <svg className="bookplate" aria-hidden="true" viewBox="0 0 180 90" fill="none" stroke="currentColor" strokeWidth="1.6">
                    <circle cx="108" cy="39" r="29" fill="#f0c579" stroke="none" />
                    <g fill="#194c43">
                      <path d="M12 55 74 81 161 58 97 36Z" />
                      <path d="M25 53 76 74 150 54 150 44 94 28 25 41Z" />
                      <path d="M76 67 Q67 50 22 39 L90 21 Q133 26 151 45Z" />
                      <path d="M76 67 Q80 49 151 45 L103 29 Q54 31 42 47Z" />
                    </g>
                    <path d="M76 67V74M86 60Q99 53 136 47M92 54Q104 49 128 46M35 38L77 28" />
                  </svg>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".pdf,.txt,.md,.csv,.png,.jpg,.jpeg,.webp"
                    onChange={handleFileUpload}
                    className="hidden"
                  />

                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    <button
                      type="button"
                      disabled={uploadingFile}
                      onClick={() => fileInputRef.current?.click()}
                      className="flex items-center justify-center gap-2 rounded-lg border border-zinc-900 bg-zinc-900 px-3 py-2.5 text-xs font-medium text-white transition hover:bg-zinc-800"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      {uploadingFile ? 'Indexing...' : 'Upload File'}
                    </button>

                    <button
                      type="button"
                      onClick={() => setTextModalOpen(true)}
                      className="flex items-center justify-center gap-2 rounded-lg border border-[#DCD9D0] bg-[#FAF9F6] px-3 py-2.5 text-xs font-medium text-zinc-800 transition hover:bg-[#F1EFEA]"
                    >
                      <FileText className="h-3.5 w-3.5 text-zinc-500" />
                      Paste Text
                    </button>

                    <button
                      type="button"
                      onClick={() => setUrlModalOpen(true)}
                      className="flex items-center justify-center gap-2 rounded-lg border border-[#DCD9D0] bg-[#FAF9F6] px-3 py-2.5 text-xs font-medium text-zinc-800 transition hover:bg-[#F1EFEA]"
                    >
                      <Link2 className="h-3.5 w-3.5 text-zinc-500" />
                      Add URL
                    </button>

                    <button
                      type="button"
                      onClick={() => setPhotoModalOpen(true)}
                      className="flex items-center justify-center gap-2 rounded-lg border border-[#DCD9D0] bg-[#FAF9F6] px-3 py-2.5 text-xs font-medium text-zinc-800 transition hover:bg-[#F1EFEA]"
                    >
                      <Camera className="h-3.5 w-3.5 text-zinc-500" />
                      Photo
                    </button>
                  </div>
                </div>

                {renderPracticeCard()}

                {/* Progress Rings */}
                <div className="rounded-xl border border-[#E5E3DC] bg-white p-5">
                  <div className="mb-3 flex items-center justify-between">
                    <h2 className="text-sm font-semibold text-zinc-900">Your progress</h2>
                    <button
                      type="button"
                      onClick={() => setActiveTab('progress')}
                      className="inline-flex items-center gap-0.5 text-xs font-medium text-zinc-500 hover:text-zinc-900"
                    >
                      Breakdown <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {!progress?.modules.length && (
                      <p className="col-span-full text-sm text-zinc-600">Complete a practice question to start tracking mastery by topic.</p>
                    )}
                    {(progress?.modules.slice(0, 4) ?? []).map((mod) => (
                      <CircularProgress
                        key={mod.topic_id}
                        value={mod.mastery_score}
                        label={mod.title}
                        onClick={() => setActiveTab('progress')}
                      />
                    ))}
                  </div>
                </div>
              </div>

              {/* Right Column */}
              <div className="space-y-5 lg:col-span-5">
                {/* Syllabus Tree */}
                <div className="rounded-xl border border-[#E5E3DC] bg-white p-5">
                  <div className="mb-3 flex items-center justify-between border-b border-[#EFECE4] pb-2.5">
                    <h2 className="text-sm font-semibold text-zinc-900">Syllabus</h2>
                    <button
                      type="button"
                      onClick={() => setActiveTab('syllabus')}
                      className="text-xs font-medium text-teal-800 hover:text-teal-950"
                    >
                      Manage
                    </button>
                  </div>
                  <div className="max-h-60 overflow-y-auto pr-1">
                    <SyllabusTree
                      syllabi={syllabi}
                      selectedTopicId={selectedTopicId}
                      onSelectTopic={(t) => void handleSelectTopic(t, false)}
                      compact
                    />
                  </div>
                </div>

                {renderFeedbackCard()}

                {/* Revision Schedule */}
                <div className="rounded-xl border border-[#E5E3DC] bg-white p-5">
                  <div className="mb-3 flex items-center justify-between border-b border-[#EFECE4] pb-2.5">
                    <h2 className="text-sm font-semibold text-zinc-900">Revision queue</h2>
                    <button
                      type="button"
                      onClick={() => setActiveTab('revision')}
                      className="text-xs font-medium text-teal-800 hover:text-teal-950"
                    >
                      Full Queue
                    </button>
                  </div>

                  <div className="divide-y divide-[#EFECE4]">
                    {revisionItems.length === 0 && (
                      <p className="text-sm text-zinc-600">No reviews scheduled yet.</p>
                    )}
                    {revisionItems.slice(0, 4).map((item) => (
                      <button
                        key={item.topic_id}
                        type="button"
                        onClick={() => void handlePracticeById(item.topic_id)}
                        className="flex w-full items-center justify-between py-2 text-left text-[13px] transition hover:bg-[#FAF9F6]"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span className={`h-2 w-2 shrink-0 rounded-full ${urgencyDot[item.urgency]}`} />
                          <span className="truncate font-medium text-zinc-800">{item.title}</span>
                        </div>
                        <span className="font-mono-num ml-3 shrink-0 text-[11px] text-zinc-500">
                          {item.due_label}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'syllabus' && (
            <SyllabusManagerView
              syllabi={syllabi}
              materials={materials}
              selectedTopicId={selectedTopicId}
              onSelectTopic={(t) => void handleSelectTopic(t, true)}
              onRefresh={async () => {
                await refreshAll();
              }}
              onNotify={notify}
            />
          )}

          {activeTab === 'practice' && (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              <div className="space-y-5 lg:col-span-7">
                {renderPracticeCard()}
                {renderFeedbackCard()}
              </div>
              <div className="rounded-xl border border-[#E5E3DC] bg-white p-5 lg:col-span-5">
                <h3 className="mb-3 text-sm font-semibold text-zinc-900">Select Topic</h3>
                <SyllabusTree
                  syllabi={syllabi}
                  selectedTopicId={selectedTopicId}
                  onSelectTopic={(t) => void handleSelectTopic(t, false)}
                />
              </div>
            </div>
          )}

          {activeTab === 'progress' && (
            <ProgressView
              progress={progress}
              history={history}
              onPracticeTopicId={(id) => void handlePracticeById(id)}
            />
          )}

          {activeTab === 'revision' && (
            <RevisionView
              items={revisionItems}
              onPracticeTopicId={(id) => void handlePracticeById(id)}
            />
          )}

          {activeTab === 'resources' && (
            <ResourcesView
              materials={materials}
              onRefresh={async () => {
                await refreshAll();
              }}
              onViewMaterial={setViewingMaterial}
              onNotify={notify}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsView
              llmStatus={llmStatus}
              onRefresh={async () => {
                await refreshAll();
              }}
              onNotify={notify}
            />
          )}
        </main>
      </div>

      {/* Modals */}
      <PasteTextModal
        open={textModalOpen}
        onClose={() => setTextModalOpen(false)}
        onSuccess={async (msg) => {
          await refreshAll();
          notify(msg);
        }}
      />
      <AddUrlModal
        open={urlModalOpen}
        onClose={() => setUrlModalOpen(false)}
        onSuccess={async (msg) => {
          await refreshAll();
          notify(msg);
        }}
      />
      <PhotoCaptureModal
        open={photoModalOpen}
        onClose={() => setPhotoModalOpen(false)}
        onSuccess={async (msg) => {
          await refreshAll();
          notify(msg);
        }}
      />
      <MaterialViewerModal
        material={viewingMaterial}
        onClose={() => setViewingMaterial(null)}
      />

      {toast && (
        <div className="fixed right-5 bottom-5 z-50 rounded-lg border border-zinc-800 bg-zinc-900 px-4 py-2.5 text-xs font-medium text-white shadow-lg">
          {toast}
        </div>
      )}
    </div>
  );
}

export default App;

