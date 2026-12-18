import type {
  AttemptFeedback,
  Difficulty,
  LlmStatus,
  MaterialDetail,
  MaterialSummary,
  PracticeHistoryItem,
  PracticeQuestion,
  ProgressSummary,
  QuestionType,
  RagSearchHit,
  RevisionItem,
  Syllabus,
  TopicNode,
} from './types';

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const isFormData = options?.body instanceof FormData;
  const headers: Record<string, string> = isFormData
    ? {}
    : { 'Content-Type': 'application/json' };

  const res = await fetch(path, {
    ...options,
    headers: {
      ...headers,
      ...(options?.headers as Record<string, string> | undefined),
    },
  });

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const err = await res.json();
      if (err?.detail) message = String(err.detail);
    } catch {
      // ignore non-json error body
    }
    throw new Error(message);
  }
  return res.json() as Promise<T>;
}

export const api = {
  getLlmStatus: () => request<LlmStatus>('/api/llm/status'),

  updateLlmSettings: (payload: {
    ollama_base_url?: string;
    active_model?: string;
    embed_model?: string;
    vision_model?: string;
    openai_api_base?: string;
    openai_api_key?: string;
  }) =>
    request<LlmStatus>('/api/llm/settings', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  listMaterials: () => request<MaterialSummary[]>('/api/materials'),
  getMaterial: (id: number) => request<MaterialDetail>(`/api/materials/${id}`),
  deleteMaterial: (id: number) =>
    request<{ deleted: number }>(`/api/materials/${id}`, { method: 'DELETE' }),

  ingestText: (payload: {
    title: string;
    content: string;
    auto_parse_syllabus?: boolean;
    syllabus_id?: number | null;
  }) =>
    request<{ material: MaterialSummary; syllabus: Syllabus | null }>('/api/materials/text', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  ingestUrl: (payload: {
    url: string;
    title?: string;
    auto_parse_syllabus?: boolean;
    syllabus_id?: number | null;
  }) =>
    request<{ material: MaterialSummary; syllabus: Syllabus | null }>('/api/materials/url', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  ingestFile: (
    file: File,
    opts?: { title?: string; auto_parse_syllabus?: boolean; syllabus_id?: number | null }
  ) => {
    const form = new FormData();
    form.append('file', file);
    if (opts?.title) form.append('title', opts.title);
    form.append('auto_parse_syllabus', String(opts?.auto_parse_syllabus ?? true));
    if (opts?.syllabus_id) form.append('syllabus_id', String(opts.syllabus_id));
    return request<{ material: MaterialSummary; syllabus: Syllabus | null }>(
      '/api/materials/upload',
      { method: 'POST', body: form }
    );
  },

  searchRag: (query: string, top_k = 5, material_id?: number | null) =>
    request<RagSearchHit[]>('/api/rag/search', {
      method: 'POST',
      body: JSON.stringify({ query, top_k, material_id: material_id ?? null }),
    }),

  listSyllabi: () => request<Syllabus[]>('/api/syllabi'),
  createSyllabus: (title: string, description = '') =>
    request<Syllabus>('/api/syllabi', {
      method: 'POST',
      body: JSON.stringify({ title, description }),
    }),
  deleteSyllabus: (id: number) =>
    request<{ deleted: number }>(`/api/syllabi/${id}`, { method: 'DELETE' }),
  parseSyllabus: (material_id: number, syllabus_id?: number | null, syllabus_title?: string) =>
    request<Syllabus>('/api/syllabi/parse', {
      method: 'POST',
      body: JSON.stringify({ material_id, syllabus_id, syllabus_title }),
    }),

  createTopic: (payload: {
    syllabus_id: number;
    parent_id?: number | null;
    code?: string;
    title: string;
    description?: string;
  }) =>
    request<TopicNode>('/api/topics', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  deleteTopic: (id: number) =>
    request<{ deleted: number }>(`/api/topics/${id}`, { method: 'DELETE' }),

  getLatestPractice: (topicId?: number) =>
    request<{ question: PracticeQuestion | null; feedback: AttemptFeedback | null }>(
      topicId ? `/api/practice/latest?topic_id=${topicId}` : '/api/practice/latest'
    ),

  generateQuestion: (
    topic_id: number,
    question_type: QuestionType,
    difficulty: Difficulty
  ) =>
    request<PracticeQuestion>('/api/practice/generate', {
      method: 'POST',
      body: JSON.stringify({ topic_id, question_type, difficulty }),
    }),

  submitAnswer: (question_id: number, user_answer: string) =>
    request<AttemptFeedback>('/api/practice/submit', {
      method: 'POST',
      body: JSON.stringify({ question_id, user_answer }),
    }),

  getPracticeHistory: (limit = 20) =>
    request<PracticeHistoryItem[]>(`/api/practice/history?limit=${limit}`),

  getProgress: () => request<ProgressSummary>('/api/progress'),
  getRevisionSchedule: () => request<RevisionItem[]>('/api/revision'),
  resetWorkspace: () => request<{ status: string }>('/api/workspace/reset', { method: 'POST' }),
};
