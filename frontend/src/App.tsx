import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  Bot,
  CalendarDays,
  Camera,
  ChevronRight,
  ClipboardList,
  FileText,
  FolderOpen,
  Home,
  Lightbulb,
  Link2,
  ListChecks,
  RefreshCw,
  Settings,
  Sparkles,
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
      } catch (err) {
        console.error('Initialization failed:', err);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [refreshAll]);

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
      notify(`Graded ${res.score}/10 • Next review in ${res.interval_days}d`);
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
      notify(`Imported "${res.material.title}" (${res.material.chunk_count} chunks indexed)`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'File upload failed');
    } finally {
      setUploadingFile(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const navItems: { id: NavTab; label: string; icon: React.ReactNode }[] = [
    { id: 'dashboard', label: 'Dashboard', icon: <Home className="h-4 w-4" /> },
    { id: 'syllabus', label: 'My Syllabus', icon: <BookOpen className="h-4 w-4" /> },
    { id: 'practice', label: 'Practice', icon: <ClipboardList className="h-4 w-4" /> },
    { id: 'progress', label: 'Progress', icon: <BarChart3 className="h-4 w-4" /> },
    { id: 'revision', label: 'Revision', icon: <CalendarDays className="h-4 w-4" /> },
    { id: 'resources', label: 'Resources', icon: <FolderOpen className="h-4 w-4" /> },
    { id: 'settings', label: 'Settings', icon: <Settings className="h-4 w-4" /> },
  ];

  const urgencyDot: Record<RevisionItem['urgency'], string> = {
    overdue: 'bg-red-500',
    today: 'bg-red-500',
    soon: 'bg-amber-400',
    scheduled: 'bg-emerald-500',
  };

  const renderPracticeCard = () => (
    <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
            <ListChecks className="h-4 w-4" />
          </div>
          <h2 className="text-base font-semibold text-slate-900">Practice Question</h2>
          {selectedTopic && (
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
              {selectedTopic.code} {selectedTopic.title}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <select
            value={questionType}
            onChange={(e) => {
              const next = e.target.value as QuestionType;
              setQuestionType(next);
              void handleGenerateQuestion(next);
            }}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 focus:border-indigo-500 focus:outline-none"
          >
            <option value="Conceptual">Conceptual</option>
            <option value="Applied">Applied</option>
            <option value="System Design">System Design</option>
            <option value="Quick Recall">Quick Recall</option>
          </select>

          <select
            value={difficulty}
            onChange={(e) => setDifficulty(e.target.value as Difficulty)}
            className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-600 focus:border-indigo-500 focus:outline-none"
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
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw className={`h-3 w-3 ${generating ? 'animate-spin' : ''}`} />
            New
          </button>
        </div>
      </div>

      {activeQuestion ? (
        <>
          <div className="mb-3 rounded-xl bg-slate-50/80 p-3.5">
            <p className="text-sm font-medium leading-relaxed text-slate-800">
              <span className="mr-1.5 font-semibold text-indigo-600">Q.</span>
              {activeQuestion.prompt}
            </p>
            {activeQuestion.source_citations.length > 0 && (
              <p className="mt-2 text-[11px] text-slate-400">
                Grounded in: {activeQuestion.source_citations[0].material_title}
              </p>
            )}
          </div>

          {showHint && activeQuestion.hint && (
            <div className="mb-3 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-900">
              <Lightbulb className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" />
              <span>{activeQuestion.hint}</span>
            </div>
          )}

          <textarea
            rows={3}
            value={answerText}
            onChange={(e) => setAnswerText(e.target.value)}
            placeholder="Write your answer here..."
            className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-800 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
          />

          <div className="mt-3 flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={submitting || !answerText.trim()}
              onClick={handleSubmitAnswer}
              className="rounded-xl bg-indigo-600 px-5 py-2 text-sm font-medium text-white shadow-xs transition hover:bg-indigo-700 disabled:opacity-50"
            >
              {submitting ? 'Grading...' : 'Submit Answer'}
            </button>
            <button
              type="button"
              onClick={() => setShowHint((prev) => !prev)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
            >
              <Lightbulb className="h-4 w-4 text-slate-500" />
              {showHint ? 'Hide Hint' : 'Show Hint'}
            </button>
          </div>
        </>
      ) : (
        <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-sm text-slate-500">
          Select any topic from Your Syllabus to generate an active-recall question.
        </div>
      )}
    </div>
  );

  const renderFeedbackCard = () => (
    <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
            <Bot className="h-4 w-4" />
          </div>
          <h3 className="text-base font-semibold text-slate-900">AI Feedback</h3>
        </div>
        {feedback && (
          <span
            className={`rounded-lg px-2.5 py-0.5 text-xs font-bold ${
              feedback.score >= 7.5
                ? 'bg-emerald-50 text-emerald-700'
                : feedback.score >= 5
                  ? 'bg-amber-50 text-amber-700'
                  : 'bg-red-50 text-red-700'
            }`}
          >
            {feedback.score}/10
          </span>
        )}
      </div>

      {feedback ? (
        <div className="space-y-3">
          <p className="text-sm leading-relaxed text-slate-600">{feedback.feedback}</p>

          {feedback.strengths.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {feedback.strengths.map((s, i) => (
                <span
                  key={i}
                  className="rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700"
                >
                  ✓ {s}
                </span>
              ))}
            </div>
          )}

          {feedback.missing_concepts.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {feedback.missing_concepts.map((m, i) => (
                <span
                  key={i}
                  className="rounded-md bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-700"
                >
                  Gap: {m}
                </span>
              ))}
            </div>
          )}

          {feedback.follow_up_tip && (
            <p className="rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-500">
              <strong className="text-slate-700">Tip:</strong> {feedback.follow_up_tip}
            </p>
          )}
        </div>
      ) : (
        <p className="text-sm text-slate-400">
          Submit an answer to receive rubric-based AI critique, knowledge-gap detection, and SM-2 scheduling.
        </p>
      )}
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#F5F7FB] text-slate-900">
      {/* Left Sidebar */}
      <aside className="hidden w-60 shrink-0 flex-col border-r border-slate-200/80 bg-white px-4 py-5 md:flex">
        <div className="mb-7 flex items-center gap-2.5 px-2">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-xs">
            <BookOpen className="h-5 w-5" />
          </div>
          <div>
            <span className="text-lg font-bold tracking-tight text-slate-900">LearnMate</span>
            <p className="text-[10px] font-medium uppercase tracking-wider text-slate-400">
              Local AI Tutor
            </p>
          </div>
        </div>

        <nav className="flex-1 space-y-1">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                  active
                    ? 'bg-indigo-50 text-indigo-700'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <span className={active ? 'text-indigo-600' : 'text-slate-400'}>{item.icon}</span>
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="mt-4 rounded-xl border border-slate-100 bg-slate-50 p-3">
          <p className="text-[11px] font-semibold text-slate-700">100% Private Local Storage</p>
          <p className="mt-0.5 text-[11px] text-slate-500">
            SQLite + Hybrid RAG + SM-2 stays on your machine.
          </p>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Bar */}
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 bg-white/90 px-6 py-3.5 backdrop-blur-xs">
          <div className="flex items-center gap-3">
            <h1 className="text-base font-semibold text-slate-900 capitalize">
              {navItems.find((n) => n.id === activeTab)?.label ?? 'Dashboard'}
            </h1>
            {selectedTopic && activeTab === 'dashboard' && (
              <span className="hidden items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700 sm:inline-flex">
                <Sparkles className="h-3 w-3" />
                Active: {selectedTopic.code} {selectedTopic.title}
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={() => setActiveTab('settings')}
            className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-3.5 py-1.5 text-left transition hover:bg-slate-50"
          >
            <span
              className={`h-2.5 w-2.5 rounded-full ${
                llmStatus?.ollama_reachable
                  ? 'bg-emerald-500'
                  : llmStatus?.mode === 'openai_compatible'
                    ? 'bg-indigo-500'
                    : 'bg-amber-400'
              }`}
            />
            <div className="leading-tight">
              <p className="text-xs font-semibold text-slate-800">
                {llmStatus?.ollama_reachable
                  ? 'Running locally'
                  : llmStatus?.mode === 'openai_compatible'
                    ? 'API Connected'
                    : 'Local Heuristic Mode'}
              </p>
              <p className="text-[11px] text-slate-500">
                {llmStatus?.ollama_reachable
                  ? `${llmStatus.active_model} (Local)`
                  : 'Connect Ollama in Settings'}
              </p>
            </div>
          </button>
        </header>

        {/* Mobile Nav */}
        <div className="flex gap-1 overflow-x-auto border-b border-slate-200 bg-white px-4 py-2 md:hidden">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-medium ${
                activeTab === item.id ? 'bg-indigo-50 text-indigo-700' : 'text-slate-600'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <main className="mx-auto w-full max-w-7xl flex-1 p-5 sm:p-6">
          {activeTab === 'dashboard' && (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              {/* Left / Center Bento Column */}
              <div className="space-y-5 lg:col-span-7">
                {/* Add Your Study Material */}
                <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
                  <div className="mb-4 flex items-center gap-3">
                    <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 text-slate-600">
                      <FileText className="h-5 w-5" />
                    </div>
                    <div>
                      <h2 className="text-base font-semibold text-slate-900">Add Your Study Material</h2>
                      <p className="text-xs text-slate-500">Import PDF, image, URL or paste text</p>
                    </div>
                  </div>

                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".pdf,.txt,.md,.csv,.png,.jpg,.jpeg,.webp"
                    onChange={handleFileUpload}
                    className="hidden"
                  />

                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <button
                      type="button"
                      disabled={uploadingFile}
                      onClick={() => fileInputRef.current?.click()}
                      className="flex flex-col items-center justify-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50/70 px-3 py-4 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100/70"
                    >
                      <Upload className="h-5 w-5" />
                      {uploadingFile ? 'Indexing...' : 'Upload File'}
                    </button>

                    <button
                      type="button"
                      onClick={() => setTextModalOpen(true)}
                      className="flex flex-col items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-4 text-xs font-medium text-slate-700 transition hover:bg-slate-100"
                    >
                      <FileText className="h-5 w-5 text-slate-600" />
                      Paste Text
                    </button>

                    <button
                      type="button"
                      onClick={() => setUrlModalOpen(true)}
                      className="flex flex-col items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-4 text-xs font-medium text-slate-700 transition hover:bg-slate-100"
                    >
                      <Link2 className="h-5 w-5 text-slate-600" />
                      Add URL
                    </button>

                    <button
                      type="button"
                      onClick={() => setPhotoModalOpen(true)}
                      className="flex flex-col items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-4 text-xs font-medium text-slate-700 transition hover:bg-slate-100"
                    >
                      <Camera className="h-5 w-5 text-slate-600" />
                      Take Photo
                    </button>
                  </div>
                </div>

                {/* Practice Question */}
                {renderPracticeCard()}

                {/* Your Progress */}
                <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
                  <div className="mb-3 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <BarChart3 className="h-4 w-4 text-indigo-600" />
                      <h2 className="text-base font-semibold text-slate-900">Your Progress</h2>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab('progress')}
                      className="inline-flex items-center gap-0.5 text-xs font-medium text-slate-500 hover:text-indigo-600"
                    >
                      Details <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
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

              {/* Right Bento Column */}
              <div className="space-y-5 lg:col-span-5">
                {/* Your Syllabus */}
                <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
                  <div className="mb-3 flex items-center justify-between">
                    <h2 className="text-base font-semibold text-slate-900">Your Syllabus</h2>
                    <button
                      type="button"
                      onClick={() => setActiveTab('syllabus')}
                      className="text-xs font-medium text-indigo-600 hover:text-indigo-700"
                    >
                      Manage
                    </button>
                  </div>
                  <div className="max-h-64 overflow-y-auto pr-1">
                    <SyllabusTree
                      syllabi={syllabi}
                      selectedTopicId={selectedTopicId}
                      onSelectTopic={(t) => void handleSelectTopic(t, false)}
                      compact
                    />
                  </div>
                </div>

                {/* AI Feedback */}
                {renderFeedbackCard()}

                {/* Revision Schedule */}
                <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
                  <div className="mb-3 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <CalendarDays className="h-4 w-4 text-indigo-600" />
                      <h2 className="text-base font-semibold text-slate-900">Revision Schedule</h2>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab('revision')}
                      className="text-xs font-medium text-indigo-600 hover:text-indigo-700"
                    >
                      Full Queue
                    </button>
                  </div>

                  <div className="space-y-2">
                    {revisionItems.slice(0, 4).map((item) => (
                      <button
                        key={item.topic_id}
                        type="button"
                        onClick={() => void handlePracticeById(item.topic_id)}
                        className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left text-sm transition hover:bg-slate-50"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${urgencyDot[item.urgency]}`} />
                          <span className="truncate font-medium text-slate-700">{item.title}</span>
                        </div>
                        <span className="ml-3 shrink-0 text-xs font-medium text-slate-500">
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
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <div className="space-y-5 lg:col-span-7">
                {renderPracticeCard()}
                {renderFeedbackCard()}
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-5">
                <h3 className="mb-3 text-base font-semibold text-slate-900">Select Topic</h3>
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

      {/* Toast Notification */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-medium text-white shadow-lg">
          {toast}
        </div>
      )}
    </div>
  );
}

export default App;
