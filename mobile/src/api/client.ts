import { Platform } from 'react-native';
import {
  HealthResponse,
  MindMap,
  PickedUploadFile,
  RecallGrade,
  SocraticResponse,
  StudyCard,
} from '../types';

function normalizeBaseUrl(baseUrl: string): string {
  return (baseUrl.trim() || 'http://localhost:8000').replace(/\/+$/, '');
}

const STOPWORDS = new Set([
  'the', 'and', 'for', 'that', 'with', 'from', 'this', 'into', 'your', 'are', 'was', 'were',
  'que', 'con', 'para', 'por', 'una', 'uno', 'los', 'las', 'del', 'como', 'mas', 'pero',
]);

function extractKeyTerms(text: string): string[] {
  return Array.from(
    new Set(
      text
        .toLowerCase()
        .replace(/[^a-z0-9áéíóúüñ\s]/gi, ' ')
        .split(/\s+/)
        .filter((w) => w.length >= 4 && !STOPWORDS.has(w))
    )
  );
}

/**
 * Offline fallback grader when studying in Airplane Mode without a reachable server.
 */
export function gradeRecallOffline(
  concept: string,
  referenceSummary: string,
  studentAnswer: string
): RecallGrade {
  const trimmed = studentAnswer.trim();
  if (!trimmed) {
    return {
      mastery: 'red',
      feedback: 'Write what you recall about this concept to unlock the branch.',
      missing_point: referenceSummary,
      offlineFallback: true,
    };
  }

  const refTerms = extractKeyTerms(referenceSummary);
  const ansLower = trimmed.toLowerCase();
  const matched = refTerms.filter((term) => ansLower.includes(term.slice(0, Math.max(4, term.length - 2))));
  const ratio = refTerms.length ? matched.length / refTerms.length : 0.5;
  const missingTerms = refTerms.filter((t) => !matched.includes(t)).slice(0, 4);

  if (ratio >= 0.55 || (matched.length >= 3 && trimmed.length >= 35)) {
    return {
      mastery: 'green',
      feedback: `Great recall on ${concept}! You captured the core mechanism accurately (offline check).`,
      missing_point: '',
      offlineFallback: true,
    };
  }
  if (ratio >= 0.22 || matched.length >= 1) {
    return {
      mastery: 'yellow',
      feedback: 'Partially right—you got part of the idea, but key details are missing (offline check).',
      missing_point: missingTerms.length ? `Review key terms: ${missingTerms.join(', ')}` : referenceSummary,
      offlineFallback: true,
    };
  }
  return {
    mastery: 'red',
    feedback: 'Core idea missing or inaccurate. Compare your recall with the summary below (offline check).',
    missing_point: referenceSummary,
    offlineFallback: true,
  };
}

export function buildSocraticOffline(
  conceptA: string,
  conceptB: string,
  relation?: string
): SocraticResponse {
  const relHint = relation ? ` (${relation})` : '';
  return {
    question: `How does "${conceptA}" enable, drive, or constrain "${conceptB}"${relHint}?`,
    hint: `Trace what ${conceptA} produces or changes that directly affects ${conceptB}.`,
    offlineFallback: true,
  };
}

export async function checkHealth(baseUrl: string): Promise<HealthResponse> {
  const res = await fetch(`${normalizeBaseUrl(baseUrl)}/health`, { method: 'GET' });
  if (!res.ok) {
    const detail = await res.text();
    throw new Error(detail || `Health check failed (${res.status})`);
  }
  return (await res.json()) as HealthResponse;
}

export async function uploadAndReadFile(
  baseUrl: string,
  file: PickedUploadFile
): Promise<string> {
  const formData = new FormData();

  if (Platform.OS === 'web') {
    if (file.webFile) {
      formData.append('file', file.webFile, file.name);
    } else {
      const blobRes = await fetch(file.uri);
      const blob = await blobRes.blob();
      formData.append('file', blob, file.name);
    }
  } else {
    formData.append('file', {
      uri: file.uri,
      name: file.name,
      type: file.mimeType || 'application/octet-stream',
    } as unknown as Blob);
  }

  const res = await fetch(`${normalizeBaseUrl(baseUrl)}/read`, {
    method: 'POST',
    body: formData,
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(errText || `Failed to read file (${res.status})`);
  }
  const data = (await res.json()) as { text: string };
  return data.text;
}

export async function generateMindMap(
  baseUrl: string,
  text: string,
  maxBranches = 5
): Promise<MindMap> {
  const res = await fetch(`${normalizeBaseUrl(baseUrl)}/mindmap`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, max_branches: maxBranches }),
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(errText || `Mind map generation failed (${res.status})`);
  }
  return (await res.json()) as MindMap;
}

export async function generateCards(
  baseUrl: string,
  text: string,
  count = 8
): Promise<StudyCard[]> {
  const res = await fetch(`${normalizeBaseUrl(baseUrl)}/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, count }),
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(errText || `Card generation failed (${res.status})`);
  }
  const data = (await res.json()) as { cards: StudyCard[] };
  return data.cards;
}

export async function gradeRecall(
  baseUrl: string,
  concept: string,
  referenceSummary: string,
  studentAnswer: string
): Promise<RecallGrade> {
  try {
    const res = await fetch(`${normalizeBaseUrl(baseUrl)}/grade-recall`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        concept,
        reference_summary: referenceSummary,
        student_answer: studentAnswer,
      }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as RecallGrade;
  } catch {
    return gradeRecallOffline(concept, referenceSummary, studentAnswer);
  }
}

export async function fetchSocraticQuestion(
  baseUrl: string,
  conceptA: string,
  conceptB: string,
  context = '',
  relation = ''
): Promise<SocraticResponse> {
  try {
    const res = await fetch(`${normalizeBaseUrl(baseUrl)}/socratic`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        concept_a: conceptA,
        concept_b: conceptB,
        context,
      }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as SocraticResponse;
  } catch {
    return buildSocraticOffline(conceptA, conceptB, relation);
  }
}
