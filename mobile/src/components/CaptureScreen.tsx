import React, { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { palette } from '../theme';
import { PickedUploadFile, StudySession } from '../types';
import { generateCards, generateMindMap, uploadAndReadFile } from '../api/client';
import { createInitialNodeProgress } from '../storage/decks';
import { DEMO_STUDY_SESSION } from '../data/demoDeck';

interface CaptureScreenProps {
  serverUrl: string;
  sessions: StudySession[];
  activeSessionId: string;
  onSessionCreated: (session: StudySession) => void;
  onSelectSession: (sessionId: string) => void;
  onDeleteSession: (sessionId: string) => void;
}

export function CaptureScreen({
  serverUrl,
  sessions,
  activeSessionId,
  onSessionCreated,
  onSelectSession,
  onDeleteSession,
}: CaptureScreenProps) {
  const [notesText, setNotesText] = useState('');
  const [selectedFileName, setSelectedFileName] = useState<string | null>(null);
  const [branchCount, setBranchCount] = useState(5);
  const [cardCount, setCardCount] = useState(8);
  const [stageMessage, setStageMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const isBusy = stageMessage !== null;

  async function handleReadPickedFile(file: PickedUploadFile) {
    setErrorMessage(null);
    setSelectedFileName(file.name);
    setStageMessage(`Reading "${file.name}" via /read (Vision / PDF)...`);
    try {
      const extracted = await uploadAndReadFile(serverUrl, file);
      setNotesText(extracted);
      setStageMessage(null);
    } catch (err) {
      setStageMessage(null);
      setErrorMessage(
        err instanceof Error
          ? `Could not read file from ${serverUrl}: ${err.message}`
          : 'Could not read file. Check server connection in the top bar.'
      );
    }
  }

  async function handleCameraCapture() {
    setErrorMessage(null);
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      setErrorMessage('Camera permission is required to photograph study notes.');
      return;
    }
    const result = await ImagePicker.launchCameraAsync({
      quality: 0.85,
    });
    if (result.canceled || !result.assets?.length) return;
    const asset = result.assets[0];
    await handleReadPickedFile({
      name: asset.fileName || `camera-note-${Date.now()}.jpg`,
      uri: asset.uri,
      mimeType: asset.mimeType || 'image/jpeg',
      webFile: (asset as unknown as { file?: File }).file,
    });
  }

  async function handleGalleryPick() {
    setErrorMessage(null);
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.9,
    });
    if (result.canceled || !result.assets?.length) return;
    const asset = result.assets[0];
    await handleReadPickedFile({
      name: asset.fileName || `photo-note-${Date.now()}.jpg`,
      uri: asset.uri,
      mimeType: asset.mimeType || 'image/jpeg',
      webFile: (asset as unknown as { file?: File }).file,
    });
  }

  async function handleDocumentPick() {
    setErrorMessage(null);
    const result = await DocumentPicker.getDocumentAsync({
      type: ['application/pdf', 'text/plain', 'text/markdown', 'image/*'],
      copyToCacheDirectory: true,
    });
    if (result.canceled || !result.assets?.length) return;
    const asset = result.assets[0];
    await handleReadPickedFile({
      name: asset.name,
      uri: asset.uri,
      mimeType: asset.mimeType || 'application/octet-stream',
      webFile: (asset as unknown as { file?: File }).file,
    });
  }

  async function handleGenerateStudyPack() {
    const trimmed = notesText.trim();
    if (!trimmed) {
      setErrorMessage('Upload a photo/PDF or paste study notes first.');
      return;
    }
    setErrorMessage(null);
    try {
      setStageMessage('Building interactive Mind Map (/mindmap) & Study Cards (/generate)...');
      const [mindMap, cards] = await Promise.all([
        generateMindMap(serverUrl, trimmed, branchCount),
        generateCards(serverUrl, trimmed, cardCount),
      ]);

      const newSession: StudySession = {
        id: `session-${Date.now()}`,
        title: mindMap.topic || selectedFileName || 'Study Notes',
        createdAt: new Date().toISOString(),
        rawText: trimmed,
        mindMap,
        cards,
        nodeProgress: createInitialNodeProgress(mindMap),
        cardRatings: {},
      };
      setStageMessage(null);
      onSessionCreated(newSession);
    } catch (err) {
      setStageMessage(null);
      setErrorMessage(
        err instanceof Error
          ? `Generation error (${serverUrl}): ${err.message}`
          : 'Failed to generate Mind Map and Cards. Verify backend URL & Docker status.'
      );
    }
  }

  function handleLoadSampleText() {
    setErrorMessage(null);
    setSelectedFileName('photosynthesis-sample.md');
    setNotesText(DEMO_STUDY_SESSION.rawText);
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.heroCard}>
        <Text style={styles.heroEyebrow}>100% PRIVATE · LOCAL AI PIPELINE</Text>
        <Text style={styles.heroTitle}>Turn Raw Notes into Active Recall</Text>
        <Text style={styles.heroSubtitle}>
          Snap handwritten notes, slides, or PDFs. ReCaLLMe extracts the text locally, builds a{' '}
          <Text style={styles.highlight}>Fog-of-War Mind Map</Text> +{' '}
          <Text style={styles.highlight}>Flashcards/Quiz</Text>, and caches everything on-device for
          Airplane Mode study.
        </Text>

        <View style={styles.uploadRow}>
          <Pressable
            style={[styles.uploadButton, isBusy && styles.disabled]}
            disabled={isBusy}
            onPress={handleCameraCapture}
          >
            <Text style={styles.uploadIcon}>📷</Text>
            <Text style={styles.uploadLabel}>Camera</Text>
            <Text style={styles.uploadHint}>Whiteboard / Notes</Text>
          </Pressable>

          <Pressable
            style={[styles.uploadButton, isBusy && styles.disabled]}
            disabled={isBusy}
            onPress={handleGalleryPick}
          >
            <Text style={styles.uploadIcon}>🖼️</Text>
            <Text style={styles.uploadLabel}>Photo</Text>
            <Text style={styles.uploadHint}>JPG · PNG · HEIC</Text>
          </Pressable>

          <Pressable
            style={[styles.uploadButton, isBusy && styles.disabled]}
            disabled={isBusy}
            onPress={handleDocumentPick}
          >
            <Text style={styles.uploadIcon}>📄</Text>
            <Text style={styles.uploadLabel}>PDF / MD</Text>
            <Text style={styles.uploadHint}>Slides · Markdown</Text>
          </Pressable>
        </View>
      </View>

      {stageMessage && (
        <View style={styles.statusBanner}>
          <ActivityIndicator color={palette.accent} size="small" />
          <Text style={styles.statusBannerText}>{stageMessage}</Text>
        </View>
      )}

      {errorMessage && (
        <View style={styles.errorBanner}>
          <Text style={styles.errorBannerText}>⚠️ {errorMessage}</Text>
        </View>
      )}

      <View style={styles.editorCard}>
        <View style={styles.editorHeader}>
          <View>
            <Text style={styles.sectionTitle}>Extracted / Raw Study Notes</Text>
            {selectedFileName && (
              <Text style={styles.fileTag}>Source: {selectedFileName}</Text>
            )}
          </View>
          <Pressable style={styles.ghostPill} onPress={handleLoadSampleText} disabled={isBusy}>
            <Text style={styles.ghostPillText}>Load Sample Notes</Text>
          </Pressable>
        </View>

        <TextInput
          style={styles.textArea}
          multiline
          placeholder="Paste Markdown or lecture notes here, or upload a photo/PDF above to transcribe with Qwen3-VL..."
          placeholderTextColor={palette.textMuted}
          value={notesText}
          onChangeText={setNotesText}
          editable={!isBusy}
          textAlignVertical="top"
        />

        <View style={styles.controlsRow}>
          <View style={styles.counterGroup}>
            <Text style={styles.counterLabel}>Map Branches</Text>
            <View style={styles.stepper}>
              <Pressable
                style={styles.stepBtn}
                onPress={() => setBranchCount((c) => Math.max(3, c - 1))}
              >
                <Text style={styles.stepBtnText}>−</Text>
              </Pressable>
              <Text style={styles.stepValue}>{branchCount}</Text>
              <Pressable
                style={styles.stepBtn}
                onPress={() => setBranchCount((c) => Math.min(8, c + 1))}
              >
                <Text style={styles.stepBtnText}>+</Text>
              </Pressable>
            </View>
          </View>

          <View style={styles.counterGroup}>
            <Text style={styles.counterLabel}>Cards / MCQs</Text>
            <View style={styles.stepper}>
              <Pressable
                style={styles.stepBtn}
                onPress={() => setCardCount((c) => Math.max(4, c - 2))}
              >
                <Text style={styles.stepBtnText}>−</Text>
              </Pressable>
              <Text style={styles.stepValue}>{cardCount}</Text>
              <Pressable
                style={styles.stepBtn}
                onPress={() => setCardCount((c) => Math.min(20, c + 2))}
              >
                <Text style={styles.stepBtnText}>+</Text>
              </Pressable>
            </View>
          </View>
        </View>

        <Pressable
          style={[styles.generateButton, (!notesText.trim() || isBusy) && styles.disabled]}
          disabled={!notesText.trim() || isBusy}
          onPress={handleGenerateStudyPack}
        >
          <Text style={styles.generateButtonText}>
            ✨ Generate Mind Map + Active Recall Pack
          </Text>
        </Pressable>
      </View>

      <View style={styles.savedCard}>
        <Text style={styles.sectionTitle}>Saved Offline Study Packs ({sessions.length})</Text>
        <Text style={styles.sectionSubtitle}>
          Cached in local device storage — works in Airplane Mode.
        </Text>

        {sessions.map((session) => {
          const active = session.id === activeSessionId;
          const totalLockable = session.mindMap.nodes.filter((n) => n.level > 0).length;
          const mastered = Object.entries(session.nodeProgress).filter(
            ([id, p]) => id !== 'root' && p.mastery === 'green'
          ).length;

          return (
            <Pressable
              key={session.id}
              style={[styles.sessionRow, active && styles.sessionRowActive]}
              onPress={() => onSelectSession(session.id)}
            >
              <View style={styles.sessionInfo}>
                <View style={styles.sessionTitleRow}>
                  <Text style={styles.sessionTitle} numberOfLines={1}>
                    {session.title}
                  </Text>
                  {active && <Text style={styles.activeBadge}>ACTIVE</Text>}
                </View>
                <Text style={styles.sessionMeta}>
                  🧠 {session.mindMap.nodes.length} nodes ({mastered}/{totalLockable} mastered) · 🃏{' '}
                  {session.cards.length} cards
                </Text>
              </View>

              {sessions.length > 1 && (
                <Pressable
                  style={styles.deleteBtn}
                  onPress={() => onDeleteSession(session.id)}
                >
                  <Text style={styles.deleteBtnText}>✕</Text>
                </Pressable>
              )}
            </Pressable>
          );
        })}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: palette.bg,
  },
  content: {
    padding: 16,
    paddingBottom: 36,
    gap: 16,
    maxWidth: 920,
    width: '100%',
    alignSelf: 'center',
  },
  heroCard: {
    backgroundColor: palette.surface,
    borderRadius: 16,
    padding: 18,
    borderWidth: 1,
    borderColor: palette.border,
  },
  heroEyebrow: {
    color: palette.accent,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1,
    marginBottom: 6,
  },
  heroTitle: {
    color: palette.text,
    fontSize: 22,
    fontWeight: '800',
    marginBottom: 6,
  },
  heroSubtitle: {
    color: palette.textSecondary,
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 16,
  },
  highlight: {
    color: palette.text,
    fontWeight: '700',
  },
  uploadRow: {
    flexDirection: 'row',
    gap: 10,
  },
  uploadButton: {
    flex: 1,
    backgroundColor: palette.surfaceElevated,
    borderRadius: 12,
    paddingVertical: 14,
    paddingHorizontal: 10,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: palette.border,
  },
  uploadIcon: {
    fontSize: 24,
    marginBottom: 6,
  },
  uploadLabel: {
    color: palette.text,
    fontWeight: '700',
    fontSize: 14,
  },
  uploadHint: {
    color: palette.textMuted,
    fontSize: 11,
    marginTop: 2,
    textAlign: 'center',
  },
  statusBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: palette.accentSoft,
    borderColor: palette.accent,
    borderWidth: 1,
    borderRadius: 12,
    padding: 13,
  },
  statusBannerText: {
    color: palette.text,
    fontSize: 13,
    fontWeight: '600',
    flex: 1,
  },
  errorBanner: {
    backgroundColor: palette.redSoft,
    borderColor: palette.red,
    borderWidth: 1,
    borderRadius: 12,
    padding: 13,
  },
  errorBannerText: {
    color: '#FECACA',
    fontSize: 13,
    lineHeight: 18,
  },
  editorCard: {
    backgroundColor: palette.surface,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: palette.border,
    gap: 14,
  },
  editorHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  sectionTitle: {
    color: palette.text,
    fontSize: 16,
    fontWeight: '700',
  },
  sectionSubtitle: {
    color: palette.textMuted,
    fontSize: 12,
    marginTop: 2,
    marginBottom: 8,
  },
  fileTag: {
    color: palette.accent,
    fontSize: 12,
    marginTop: 2,
  },
  ghostPill: {
    backgroundColor: palette.primarySoft,
    borderColor: palette.primary,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  ghostPillText: {
    color: palette.primaryLight,
    fontSize: 12,
    fontWeight: '700',
  },
  textArea: {
    backgroundColor: palette.surfaceMuted,
    color: palette.text,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: palette.borderSubtle,
    minHeight: 150,
    padding: 12,
    fontSize: 13,
    lineHeight: 19,
  },
  controlsRow: {
    flexDirection: 'row',
    gap: 12,
    flexWrap: 'wrap',
  },
  counterGroup: {
    flex: 1,
    minWidth: 140,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: palette.surfaceMuted,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: palette.borderSubtle,
  },
  counterLabel: {
    color: palette.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  stepBtn: {
    width: 26,
    height: 26,
    borderRadius: 6,
    backgroundColor: palette.surfaceElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepBtnText: {
    color: palette.text,
    fontSize: 16,
    fontWeight: '700',
  },
  stepValue: {
    color: palette.text,
    fontSize: 14,
    fontWeight: '700',
    minWidth: 18,
    textAlign: 'center',
  },
  generateButton: {
    backgroundColor: palette.primary,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
  },
  generateButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
  disabled: {
    opacity: 0.45,
  },
  savedCard: {
    backgroundColor: palette.surface,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: palette.border,
    gap: 8,
  },
  sessionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 12,
    borderRadius: 12,
    backgroundColor: palette.surfaceMuted,
    borderWidth: 1,
    borderColor: palette.borderSubtle,
  },
  sessionRowActive: {
    borderColor: palette.primary,
    backgroundColor: palette.primarySoft,
  },
  sessionInfo: {
    flex: 1,
    gap: 4,
  },
  sessionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  sessionTitle: {
    color: palette.text,
    fontSize: 14,
    fontWeight: '700',
    flexShrink: 1,
  },
  activeBadge: {
    color: palette.accent,
    fontSize: 10,
    fontWeight: '800',
    backgroundColor: palette.accentSoft,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  sessionMeta: {
    color: palette.textSecondary,
    fontSize: 12,
  },
  deleteBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  deleteBtnText: {
    color: palette.textMuted,
    fontSize: 14,
    fontWeight: '700',
  },
});
