export type NavTab =
  | 'dashboard'
  | 'syllabus'
  | 'practice'
  | 'progress'
  | 'revision'
  | 'resources'
  | 'settings';

export type QuestionType = 'Conceptual' | 'Applied' | 'System Design' | 'Quick Recall';
export type Difficulty = 'Easy' | 'Medium' | 'Hard';

export interface MaterialSummary {
  id: number;
  title: string;
  source_type: string;
  source_ref: string;
  summary: string;
  chunk_count: number;
  has_embeddings: boolean;
  created_at: string;
}

export interface MaterialDetail extends MaterialSummary {
  raw_text: string;
}

export interface TopicNode {
  id: number;
  syllabus_id: number;
  parent_id: number | null;
  code: string;
  title: string;
  description: string;
  order_index: number;
  mastery_score: number;
  ease_factor: number;
  interval_days: number;
  repetitions: number;
  next_review_at: string | null;
  last_reviewed_at: string | null;
  source_material_id: number | null;
  children: TopicNode[];
}

export interface Syllabus {
  id: number;
  title: string;
  description: string;
  created_at: string;
  topics: TopicNode[];
}

export interface SourceCitation {
  chunk_id: number;
  material_title: string;
  rrf_score: number;
}

export interface PracticeQuestion {
  id: number;
  topic_id: number;
  topic_title: string;
  question_type: QuestionType | string;
  difficulty: Difficulty | string;
  prompt: string;
  hint: string;
  key_concepts: string[];
  source_citations: SourceCitation[];
  created_at: string;
}

export interface AttemptFeedback {
  attempt_id: number;
  question_id: number;
  topic_id: number;
  score: number;
  feedback: string;
  strengths: string[];
  missing_concepts: string[];
  follow_up_tip: string;
  updated_mastery: number;
  next_review_at: string | null;
  interval_days: number;
  inference_mode: string;
  created_at: string;
}

export interface PracticeHistoryItem {
  attempt_id: number;
  topic_id: number;
  topic_title: string;
  question_type: string;
  prompt: string;
  user_answer: string;
  score: number;
  feedback: string;
  strengths: string[];
  missing_concepts: string[];
  created_at: string;
}

export interface ModuleProgress {
  topic_id: number;
  title: string;
  mastery_score: number;
  subtopic_count: number;
}

export interface KnowledgeGap {
  topic_id: number;
  code: string;
  title: string;
  mastery_score: number;
}

export interface ProgressSummary {
  modules: ModuleProgress[];
  overall_mastery: number;
  total_attempts: number;
  average_score: number;
  knowledge_gaps: KnowledgeGap[];
}

export interface RevisionItem {
  topic_id: number;
  title: string;
  code: string;
  syllabus_title: string;
  mastery_score: number;
  interval_days: number;
  ease_factor: number;
  repetitions: number;
  next_review_at: string;
  due_label: string;
  urgency: 'overdue' | 'today' | 'soon' | 'scheduled';
}

export interface RagSearchHit {
  chunk_id: number;
  material_id: number;
  material_title: string;
  chunk_index: number;
  content: string;
  bm25_score: number;
  vector_score: number;
  rrf_score: number;
}

export interface LlmStatus {
  ollama_reachable: boolean;
  ollama_base_url: string;
  active_model: string;
  embed_model: string;
  vision_model: string;
  available_models: string[];
  mode: 'local_ollama' | 'openai_compatible' | 'offline_heuristic';
  openai_api_base: string;
  has_openai_key: boolean;
}
