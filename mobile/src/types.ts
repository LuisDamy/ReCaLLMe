export type NodeMastery = 'locked' | 'unlocked' | 'green' | 'yellow' | 'red';

export interface MindMapNode {
  id: string;
  title: string;
  summary: string;
  parent: string | null;
  level: number;
}

export interface MindMapEdge {
  id: string;
  source: string;
  target: string;
  relation: string;
}

export interface MindMap {
  topic: string;
  nodes: MindMapNode[];
  edges: MindMapEdge[];
}

export interface RecallGrade {
  mastery: 'green' | 'yellow' | 'red';
  feedback: string;
  missing_point: string;
  offlineFallback?: boolean;
}

export interface SocraticResponse {
  question: string;
  hint: string;
  offlineFallback?: boolean;
}

export interface StudyCard {
  type: 'flashcard' | 'mcq';
  question: string;
  answer: string;
  options: string[];
  explanation: string;
}

export type CardRating = 'again' | 'hard' | 'good' | 'easy';

export interface NodeProgress {
  mastery: NodeMastery;
  lastAttempt?: string;
  feedback?: string;
  missingPoint?: string;
}

export interface StudySession {
  id: string;
  title: string;
  createdAt: string;
  rawText: string;
  mindMap: MindMap;
  cards: StudyCard[];
  nodeProgress: Record<string, NodeProgress>;
  cardRatings: Record<number, CardRating>;
}

export interface HealthResponse {
  server: string;
  models: {
    vision: string;
    text: string;
  };
  missing: string[];
  ok: boolean;
}

export interface PickedUploadFile {
  name: string;
  uri: string;
  mimeType: string;
  webFile?: File;
}
