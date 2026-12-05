import AsyncStorage from '@react-native-async-storage/async-storage';
import { MindMap, NodeProgress, StudySession } from '../types';
import { DEMO_STUDY_SESSION } from '../data/demoDeck';

const SESSIONS_KEY = '@recallme/sessions_v1';
const SERVER_URL_KEY = '@recallme/server_url_v1';

export const DEFAULT_SERVER_URL = 'http://localhost:8000';

export function createInitialNodeProgress(mindMap: MindMap): Record<string, NodeProgress> {
  const progress: Record<string, NodeProgress> = {};
  for (const node of mindMap.nodes) {
    progress[node.id] = {
      mastery: node.level === 0 || !node.parent ? 'unlocked' : 'locked',
    };
  }
  return progress;
}

export async function loadServerUrl(): Promise<string> {
  try {
    const saved = await AsyncStorage.getItem(SERVER_URL_KEY);
    return saved?.trim() || DEFAULT_SERVER_URL;
  } catch {
    return DEFAULT_SERVER_URL;
  }
}

export async function saveServerUrl(url: string): Promise<void> {
  try {
    const cleaned = url.trim().replace(/\/+$/, '');
    await AsyncStorage.setItem(SERVER_URL_KEY, cleaned || DEFAULT_SERVER_URL);
  } catch {
    // Ignore storage write errors
  }
}

export async function loadStudySessions(): Promise<StudySession[]> {
  try {
    const raw = await AsyncStorage.getItem(SESSIONS_KEY);
    if (!raw) {
      await AsyncStorage.setItem(SESSIONS_KEY, JSON.stringify([DEMO_STUDY_SESSION]));
      return [DEMO_STUDY_SESSION];
    }
    const parsed = JSON.parse(raw) as StudySession[];
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : [DEMO_STUDY_SESSION];
  } catch {
    return [DEMO_STUDY_SESSION];
  }
}

export async function saveStudySessions(sessions: StudySession[]): Promise<void> {
  try {
    await AsyncStorage.setItem(SESSIONS_KEY, JSON.stringify(sessions));
  } catch {
    // Ignore storage write errors
  }
}
