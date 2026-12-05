import React, { useCallback, useEffect, useState } from 'react';
import {
  Modal,
  Pressable,
  SafeAreaView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { palette } from './src/theme';
import { CardRating, HealthResponse, NodeProgress, StudySession } from './src/types';
import { DEMO_STUDY_SESSION } from './src/data/demoDeck';
import {
  createInitialNodeProgress,
  DEFAULT_SERVER_URL,
  loadServerUrl,
  loadStudySessions,
  saveServerUrl,
  saveStudySessions,
} from './src/storage/decks';
import { checkHealth } from './src/api/client';
import { CaptureScreen } from './src/components/CaptureScreen';
import { MindMapScreen } from './src/components/MindMapScreen';
import { CardsScreen } from './src/components/CardsScreen';

type ActiveTab = 'capture' | 'mindmap' | 'cards';

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('mindmap');
  const [sessions, setSessions] = useState<StudySession[]>([DEMO_STUDY_SESSION]);
  const [activeSessionId, setActiveSessionId] = useState<string>(DEMO_STUDY_SESSION.id);

  // Server connection state
  const [serverUrl, setServerUrl] = useState<string>(DEFAULT_SERVER_URL);
  const [draftUrl, setDraftUrl] = useState<string>(DEFAULT_SERVER_URL);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [serverOnline, setServerOnline] = useState<boolean | null>(null);

  const refreshHealth = useCallback(async (url: string) => {
    try {
      const res = await checkHealth(url);
      setHealth(res);
      setServerOnline(res.ok);
    } catch {
      setHealth(null);
      setServerOnline(false);
    }
  }, []);

  useEffect(() => {
    (async () => {
      const [savedUrl, savedSessions] = await Promise.all([
        loadServerUrl(),
        loadStudySessions(),
      ]);
      setServerUrl(savedUrl);
      setDraftUrl(savedUrl);
      setSessions(savedSessions);
      if (savedSessions.length > 0) {
        setActiveSessionId(savedSessions[0].id);
      }
      refreshHealth(savedUrl);
    })();
  }, [refreshHealth]);

  const activeSession =
    sessions.find((s) => s.id === activeSessionId) ?? sessions[0] ?? DEMO_STUDY_SESSION;

  async function persistSessions(updated: StudySession[]) {
    setSessions(updated);
    await saveStudySessions(updated);
  }

  async function handleSessionCreated(newSession: StudySession) {
    const next = [newSession, ...sessions];
    await persistSessions(next);
    setActiveSessionId(newSession.id);
    setActiveTab('mindmap');
  }

  async function handleDeleteSession(sessionId: string) {
    const remaining = sessions.filter((s) => s.id !== sessionId);
    const safeList = remaining.length > 0 ? remaining : [DEMO_STUDY_SESSION];
    await persistSessions(safeList);
    if (activeSessionId === sessionId) {
      setActiveSessionId(safeList[0].id);
    }
  }

  async function handleUpdateNodeProgress(nodeId: string, progress: NodeProgress) {
    const updated = sessions.map((s) =>
      s.id === activeSession.id
        ? {
            ...s,
            nodeProgress: {
              ...s.nodeProgress,
              [nodeId]: progress,
            },
          }
        : s
    );
    await persistSessions(updated);
  }

  async function handleResetFogOfWar() {
    const updated = sessions.map((s) =>
      s.id === activeSession.id
        ? {
            ...s,
            nodeProgress: createInitialNodeProgress(s.mindMap),
          }
        : s
    );
    await persistSessions(updated);
  }

  async function handleRateCard(cardIndex: number, rating: CardRating) {
    const updated = sessions.map((s) =>
      s.id === activeSession.id
        ? {
            ...s,
            cardRatings: {
              ...s.cardRatings,
              [cardIndex]: rating,
            },
          }
        : s
    );
    await persistSessions(updated);
  }

  async function handleSaveServerSettings() {
    const cleaned = (draftUrl.trim() || DEFAULT_SERVER_URL).replace(/\/+$/, '');
    setServerUrl(cleaned);
    await saveServerUrl(cleaned);
    setSettingsOpen(false);
    refreshHealth(cleaned);
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar style="light" />

      {/* Header */}
      <View style={styles.header}>
        <View style={styles.brandBlock}>
          <Text style={styles.brandTitle}>ReCaLLMe</Text>
          <Text style={styles.deckSubtitle} numberOfLines={1}>
            {activeSession.title}
          </Text>
        </View>

        <Pressable
          style={[
            styles.serverPill,
            serverOnline === true
              ? styles.serverPillOnline
              : serverOnline === false
              ? styles.serverPillOffline
              : null,
          ]}
          onPress={() => {
            setDraftUrl(serverUrl);
            setSettingsOpen(true);
          }}
        >
          <Text style={styles.serverDot}>
            {serverOnline === true ? '🟢' : serverOnline === false ? '✈️' : '⏳'}
          </Text>
          <Text style={styles.serverPillText}>
            {serverOnline === true
              ? 'Local LLM Ready'
              : serverOnline === false
              ? 'Offline / Airplane'
              : 'Checking API...'}
          </Text>
        </Pressable>
      </View>

      {/* Main Screen Body */}
      <View style={styles.body}>
        {activeTab === 'capture' && (
          <CaptureScreen
            serverUrl={serverUrl}
            sessions={sessions}
            activeSessionId={activeSession.id}
            onSessionCreated={handleSessionCreated}
            onSelectSession={(id) => {
              setActiveSessionId(id);
              setActiveTab('mindmap');
            }}
            onDeleteSession={handleDeleteSession}
          />
        )}

        {activeTab === 'mindmap' && (
          <MindMapScreen
            serverUrl={serverUrl}
            mindMap={activeSession.mindMap}
            nodeProgress={activeSession.nodeProgress}
            onUpdateNodeProgress={handleUpdateNodeProgress}
            onResetFogOfWar={handleResetFogOfWar}
          />
        )}

        {activeTab === 'cards' && (
          <CardsScreen
            cards={activeSession.cards}
            cardRatings={activeSession.cardRatings}
            onRateCard={handleRateCard}
          />
        )}
      </View>

      {/* Bottom Tab Navigation */}
      <View style={styles.tabBar}>
        <Pressable
          style={[styles.tabItem, activeTab === 'capture' && styles.tabItemActive]}
          onPress={() => setActiveTab('capture')}
        >
          <Text style={styles.tabIcon}>📥</Text>
          <Text style={[styles.tabLabel, activeTab === 'capture' && styles.tabLabelActive]}>
            Scan / Notes
          </Text>
        </Pressable>

        <Pressable
          style={[styles.tabItem, activeTab === 'mindmap' && styles.tabItemActive]}
          onPress={() => setActiveTab('mindmap')}
        >
          <Text style={styles.tabIcon}>🧠</Text>
          <Text style={[styles.tabLabel, activeTab === 'mindmap' && styles.tabLabelActive]}>
            Mind Map
          </Text>
        </Pressable>

        <Pressable
          style={[styles.tabItem, activeTab === 'cards' && styles.tabItemActive]}
          onPress={() => setActiveTab('cards')}
        >
          <Text style={styles.tabIcon}>🃏</Text>
          <Text style={[styles.tabLabel, activeTab === 'cards' && styles.tabLabelActive]}>
            Cards ({activeSession.cards.length})
          </Text>
        </Pressable>
      </View>

      {/* Endpoint Configuration Modal */}
      <Modal
        visible={settingsOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setSettingsOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>ReCaLLMe Backend Endpoint</Text>
            <Text style={styles.modalHelp}>
              • On Web / Emulator on same PC: <Text style={styles.code}>http://localhost:8000</Text>
              {'\n'}• On Physical Phone via Expo Go (Wi-Fi): use your laptop LAN IP, e.g.{' '}
              <Text style={styles.code}>http://192.168.1.42:8000</Text>
              {'\n'}• In Airplane Mode: cached maps & offline recall grading remain active!
            </Text>

            <TextInput
              style={styles.urlInput}
              value={draftUrl}
              onChangeText={setDraftUrl}
              autoCapitalize="none"
              autoCorrect={false}
              placeholder="http://localhost:8000"
              placeholderTextColor={palette.textMuted}
            />

            {health && (
              <View style={styles.healthInfo}>
                <Text style={styles.healthText}>
                  ✓ Connected · Vision: {health.models.vision} · Text: {health.models.text}
                </Text>
              </View>
            )}

            <View style={styles.modalBtns}>
              <Pressable
                style={styles.cancelBtn}
                onPress={() => setSettingsOpen(false)}
              >
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </Pressable>
              <Pressable style={styles.saveBtn} onPress={handleSaveServerSettings}>
                <Text style={styles.saveBtnText}>Save & Test /health</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: palette.bg,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 11,
    backgroundColor: palette.surface,
    borderBottomWidth: 1,
    borderBottomColor: palette.border,
    gap: 12,
  },
  brandBlock: {
    flex: 1,
  },
  brandTitle: {
    color: palette.text,
    fontSize: 18,
    fontWeight: '900',
    letterSpacing: 0.3,
  },
  deckSubtitle: {
    color: palette.textSecondary,
    fontSize: 12,
    marginTop: 1,
  },
  serverPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: palette.surfaceElevated,
    borderWidth: 1,
    borderColor: palette.border,
  },
  serverPillOnline: {
    borderColor: palette.green,
    backgroundColor: palette.greenSoft,
  },
  serverPillOffline: {
    borderColor: palette.yellow,
    backgroundColor: palette.yellowSoft,
  },
  serverDot: {
    fontSize: 11,
  },
  serverPillText: {
    color: palette.text,
    fontSize: 11.5,
    fontWeight: '700',
  },
  body: {
    flex: 1,
  },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: palette.surface,
    borderTopWidth: 1,
    borderTopColor: palette.border,
    paddingVertical: 6,
    paddingHorizontal: 8,
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 6,
    borderRadius: 12,
  },
  tabItemActive: {
    backgroundColor: palette.primarySoft,
  },
  tabIcon: {
    fontSize: 17,
  },
  tabLabel: {
    color: palette.textMuted,
    fontSize: 11.5,
    fontWeight: '700',
    marginTop: 2,
  },
  tabLabelActive: {
    color: palette.primaryLight,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(5, 8, 18, 0.8)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    backgroundColor: palette.surface,
    borderRadius: 18,
    padding: 20,
    borderWidth: 1,
    borderColor: palette.border,
    maxWidth: 480,
    width: '100%',
    alignSelf: 'center',
    gap: 12,
  },
  modalTitle: {
    color: palette.text,
    fontSize: 18,
    fontWeight: '800',
  },
  modalHelp: {
    color: palette.textSecondary,
    fontSize: 12.5,
    lineHeight: 19,
  },
  code: {
    color: palette.accent,
    fontWeight: '700',
  },
  urlInput: {
    backgroundColor: palette.surfaceMuted,
    color: palette.text,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: palette.border,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  healthInfo: {
    backgroundColor: palette.greenSoft,
    borderRadius: 8,
    padding: 10,
    borderWidth: 1,
    borderColor: palette.green,
  },
  healthText: {
    color: palette.green,
    fontSize: 12,
    fontWeight: '700',
  },
  modalBtns: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    marginTop: 4,
  },
  cancelBtn: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: palette.surfaceElevated,
  },
  cancelBtnText: {
    color: palette.textSecondary,
    fontSize: 13,
    fontWeight: '700',
  },
  saveBtn: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: palette.primary,
  },
  saveBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
});
