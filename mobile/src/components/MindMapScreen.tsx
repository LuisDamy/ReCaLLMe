import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { palette } from '../theme';
import {
  MindMap,
  NodeMastery,
  NodeProgress,
  RecallGrade,
  SocraticResponse,
} from '../types';
import {
  computeMindMapLayout,
  PositionedEdge,
  PositionedNode,
} from '../utils/layout';
import { fetchSocraticQuestion, gradeRecall } from '../api/client';

interface MindMapScreenProps {
  serverUrl: string;
  mindMap: MindMap;
  nodeProgress: Record<string, NodeProgress>;
  onUpdateNodeProgress: (nodeId: string, progress: NodeProgress) => void;
  onResetFogOfWar: () => void;
}

function masteryPalette(mastery: NodeMastery, fogEnabled: boolean) {
  if (!fogEnabled && mastery === 'locked') {
    return {
      border: palette.primaryLight,
      bg: palette.surfaceElevated,
      badgeBg: palette.primarySoft,
      badgeText: palette.primaryLight,
      label: 'OPEN',
    };
  }
  switch (mastery) {
    case 'green':
      return {
        border: palette.green,
        bg: '#0E2923',
        badgeBg: palette.greenSoft,
        badgeText: palette.green,
        label: 'MASTERED',
      };
    case 'yellow':
      return {
        border: palette.yellow,
        bg: '#2A2210',
        badgeBg: palette.yellowSoft,
        badgeText: palette.yellow,
        label: 'PARTIAL',
      };
    case 'red':
      return {
        border: palette.red,
        bg: '#2C1418',
        badgeBg: palette.redSoft,
        badgeText: palette.red,
        label: 'REVIEW',
      };
    case 'unlocked':
      return {
        border: palette.accent,
        bg: palette.surfaceElevated,
        badgeBg: palette.accentSoft,
        badgeText: palette.accent,
        label: 'CORE TOPIC',
      };
    case 'locked':
    default:
      return {
        border: palette.locked,
        bg: '#111827',
        badgeBg: palette.lockedSoft,
        badgeText: '#CBD5E1',
        label: '🔒 FOG OF WAR',
      };
  }
}

export function MindMapScreen({
  serverUrl,
  mindMap,
  nodeProgress,
  onUpdateNodeProgress,
  onResetFogOfWar,
}: MindMapScreenProps) {
  const [fogEnabled, setFogEnabled] = useState(true);
  const [zoom, setZoom] = useState(1);

  // Active Recall Modal State (Fog of War)
  const [selectedNode, setSelectedNode] = useState<PositionedNode | null>(null);
  const [recallInput, setRecallInput] = useState('');
  const [isGrading, setIsGrading] = useState(false);
  const [gradeResult, setGradeResult] = useState<RecallGrade | null>(null);

  // Socratic Connection Modal State (Edge Click)
  const [selectedEdge, setSelectedEdge] = useState<PositionedEdge | null>(null);
  const [socraticData, setSocraticData] = useState<SocraticResponse | null>(null);
  const [isLoadingSocratic, setIsLoadingSocratic] = useState(false);
  const [showSocraticHint, setShowSocraticHint] = useState(false);
  const [socraticAnswer, setSocraticAnswer] = useState('');
  const [socraticFeedback, setSocraticFeedback] = useState<RecallGrade | null>(null);
  const [isCheckingSocratic, setIsCheckingSocratic] = useState(false);

  const layout = useMemo(() => computeMindMapLayout(mindMap), [mindMap]);

  const stats = useMemo(() => {
    const childNodes = mindMap.nodes.filter((n) => n.level > 0);
    let green = 0;
    let yellow = 0;
    let red = 0;
    for (const n of childNodes) {
      const m = nodeProgress[n.id]?.mastery ?? 'locked';
      if (m === 'green') green++;
      else if (m === 'yellow') yellow++;
      else if (m === 'red') red++;
    }
    return {
      total: childNodes.length,
      unlocked: green + yellow + red,
      green,
      yellow,
      red,
    };
  }, [mindMap.nodes, nodeProgress]);

  function openNodeModal(node: PositionedNode) {
    const existing = nodeProgress[node.id];
    setSelectedNode(node);
    setRecallInput(existing?.lastAttempt ?? '');
    if (existing?.feedback && existing.mastery !== 'locked' && existing.mastery !== 'unlocked') {
      setGradeResult({
        mastery: existing.mastery,
        feedback: existing.feedback,
        missing_point: existing.missingPoint ?? '',
      });
    } else {
      setGradeResult(null);
    }
  }

  async function handleSubmitRecall() {
    if (!selectedNode) return;
    setIsGrading(true);
    try {
      const result = await gradeRecall(
        serverUrl,
        selectedNode.title,
        selectedNode.summary,
        recallInput
      );
      setGradeResult(result);
      onUpdateNodeProgress(selectedNode.id, {
        mastery: result.mastery,
        lastAttempt: recallInput,
        feedback: result.feedback,
        missingPoint: result.missing_point,
      });
    } finally {
      setIsGrading(false);
    }
  }

  function handleRevealWithoutGrading() {
    if (!selectedNode) return;
    const fallback: RecallGrade = {
      mastery: 'yellow',
      feedback: 'Summary revealed—re-test yourself later to turn this node green!',
      missing_point: '',
    };
    setGradeResult(fallback);
    onUpdateNodeProgress(selectedNode.id, {
      mastery: 'yellow',
      lastAttempt: recallInput,
      feedback: fallback.feedback,
      missingPoint: '',
    });
  }

  async function handleEdgeTap(edge: PositionedEdge) {
    setSelectedEdge(edge);
    setSocraticData(null);
    setShowSocraticHint(false);
    setSocraticAnswer('');
    setSocraticFeedback(null);
    setIsLoadingSocratic(true);
    try {
      const response = await fetchSocraticQuestion(
        serverUrl,
        edge.sourceNode.title,
        edge.targetNode.title,
        `${edge.sourceNode.summary} -> ${edge.targetNode.summary}`,
        edge.relation
      );
      setSocraticData(response);
    } finally {
      setIsLoadingSocratic(false);
    }
  }

  async function handleCheckSocraticAnswer() {
    if (!selectedEdge || !socraticData || !socraticAnswer.trim()) return;
    setIsCheckingSocratic(true);
    try {
      const reference = `${selectedEdge.sourceNode.title} (${selectedEdge.sourceNode.summary}) connects to ${selectedEdge.targetNode.title} (${selectedEdge.targetNode.summary}).`;
      const grade = await gradeRecall(
        serverUrl,
        `${selectedEdge.sourceNode.title} -> ${selectedEdge.targetNode.title}`,
        reference,
        socraticAnswer
      );
      setSocraticFeedback(grade);
    } finally {
      setIsCheckingSocratic(false);
    }
  }

  const scaledW = Math.round(layout.canvasWidth * zoom);
  const scaledH = Math.round(layout.canvasHeight * zoom);

  return (
    <View style={styles.container}>
      {/* Top Toolbar: Fog of War Toggle + Mastery Counters + Zoom */}
      <View style={styles.toolbar}>
        <View style={styles.toolbarLeft}>
          <Pressable
            style={[styles.fogToggle, fogEnabled && styles.fogToggleActive]}
            onPress={() => setFogEnabled((v) => !v)}
          >
            <Text style={styles.fogToggleText}>
              {fogEnabled ? '🌫️ Fog of War: ON' : '👁️ Fog of War: OFF'}
            </Text>
          </Pressable>

          <Pressable style={styles.resetPill} onPress={onResetFogOfWar}>
            <Text style={styles.resetPillText}>↺ Re-lock All</Text>
          </Pressable>
        </View>

        <View style={styles.statsBar}>
          <View style={[styles.dotStat, { borderColor: palette.green }]}>
            <Text style={[styles.dotStatText, { color: palette.green }]}>● {stats.green}</Text>
          </View>
          <View style={[styles.dotStat, { borderColor: palette.yellow }]}>
            <Text style={[styles.dotStatText, { color: palette.yellow }]}>● {stats.yellow}</Text>
          </View>
          <View style={[styles.dotStat, { borderColor: palette.red }]}>
            <Text style={[styles.dotStatText, { color: palette.red }]}>● {stats.red}</Text>
          </View>
          <Text style={styles.progressFraction}>
            {stats.unlocked}/{stats.total} unlocked
          </Text>
        </View>

        <View style={styles.zoomControls}>
          <Pressable
            style={styles.zoomBtn}
            onPress={() => setZoom((z) => Math.max(0.65, Number((z - 0.15).toFixed(2))))}
          >
            <Text style={styles.zoomBtnText}>−</Text>
          </Pressable>
          <Pressable style={styles.zoomReset} onPress={() => setZoom(1)}>
            <Text style={styles.zoomResetText}>{Math.round(zoom * 100)}%</Text>
          </Pressable>
          <Pressable
            style={styles.zoomBtn}
            onPress={() => setZoom((z) => Math.min(1.45, Number((z + 0.15).toFixed(2))))}
          >
            <Text style={styles.zoomBtnText}>+</Text>
          </Pressable>
        </View>
      </View>

      <View style={styles.tipStrip}>
        <Text style={styles.tipText}>
          💡 Tap any <Text style={styles.tipBold}>locked node</Text> for Active Recall grading, or
          tap any <Text style={styles.tipBold}>? edge connector</Text> for a Socratic question!
        </Text>
      </View>

      {/* Interactive 2D Pan/Scroll Canvas */}
      <ScrollView
        horizontal
        style={styles.canvasScroll}
        contentContainerStyle={styles.canvasOuterContent}
        showsHorizontalScrollIndicator
      >
        <ScrollView
          nestedScrollEnabled
          contentContainerStyle={{ minWidth: scaledW, minHeight: scaledH }}
          showsVerticalScrollIndicator
        >
          <View style={{ width: scaledW, height: scaledH }}>
            <Svg width={scaledW} height={scaledH} style={StyleSheet.absoluteFill}>
              {layout.edges.map((edge) => {
                const targetMastery = nodeProgress[edge.target]?.mastery ?? 'locked';
                const strokeColor =
                  targetMastery === 'green'
                    ? palette.green
                    : targetMastery === 'yellow'
                    ? palette.yellow
                    : targetMastery === 'red'
                    ? palette.red
                    : '#4B5E8E';

                const sx1 = edge.sourceNode.x * zoom + edge.sourceNode.width * zoom;
                const sy1 = edge.sourceNode.y * zoom + (edge.sourceNode.height * zoom) / 2;
                const sx2 = edge.targetNode.x * zoom;
                const sy2 = edge.targetNode.y * zoom + (edge.targetNode.height * zoom) / 2;
                const sdx = Math.max(36, (sx2 - sx1) * 0.5);
                const scaledPath = `M ${sx1} ${sy1} C ${sx1 + sdx} ${sy1}, ${sx2 - sdx} ${sy2}, ${sx2} ${sy2}`;

                return (
                  <React.Fragment key={edge.id}>
                    <Path
                      d={scaledPath}
                      stroke={strokeColor}
                      strokeWidth={2.5}
                      strokeDasharray={
                        fogEnabled && targetMastery === 'locked' ? '6,5' : undefined
                      }
                      fill="none"
                    />
                    <Circle cx={sx1} cy={sy1} r={4} fill={strokeColor} />
                    <Circle cx={sx2} cy={sy2} r={4} fill={strokeColor} />
                  </React.Fragment>
                );
              })}
            </Svg>

            {/* Tappable Socratic Connection Pills on Every Edge */}
            {layout.edges.map((edge) => {
              const pillW = Math.round(108 * zoom);
              const pillH = Math.round(28 * zoom);
              const left = edge.midX * zoom - pillW / 2;
              const top = edge.midY * zoom - pillH / 2;

              return (
                <Pressable
                  key={`pill-${edge.id}`}
                  style={[
                    styles.edgePill,
                    {
                      left,
                      top,
                      width: pillW,
                      minHeight: pillH,
                    },
                  ]}
                  onPress={() => handleEdgeTap(edge)}
                >
                  <Text
                    style={[styles.edgePillText, { fontSize: Math.max(9, Math.round(10.5 * zoom)) }]}
                    numberOfLines={1}
                  >
                    💬 {edge.relation || 'Socratic ?'}
                  </Text>
                </Pressable>
              );
            })}

            {/* Mind Map Node Cards */}
            {layout.nodes.map((node) => {
              const rawMastery: NodeMastery =
                node.level === 0 ? 'unlocked' : nodeProgress[node.id]?.mastery ?? 'locked';
              const isHiddenByFog = fogEnabled && rawMastery === 'locked' && node.level > 0;
              const colors = masteryPalette(rawMastery, fogEnabled);

              return (
                <Pressable
                  key={node.id}
                  onPress={() => openNodeModal(node)}
                  style={[
                    styles.nodeCard,
                    {
                      left: node.x * zoom,
                      top: node.y * zoom,
                      width: node.width * zoom,
                      height: node.height * zoom,
                      backgroundColor: colors.bg,
                      borderColor: colors.border,
                      borderWidth: node.level === 0 ? 2.5 : 2,
                    },
                  ]}
                >
                  <View style={styles.nodeHeader}>
                    <View style={[styles.masteryBadge, { backgroundColor: colors.badgeBg }]}>
                      <Text
                        style={[
                          styles.masteryBadgeText,
                          {
                            color: colors.badgeText,
                            fontSize: Math.max(8, Math.round(9.5 * zoom)),
                          },
                        ]}
                      >
                        {colors.label}
                      </Text>
                    </View>
                  </View>

                  <Text
                    style={[
                      styles.nodeTitle,
                      { fontSize: Math.max(11, Math.round(13.5 * zoom)) },
                    ]}
                    numberOfLines={2}
                  >
                    {node.title}
                  </Text>

                  {isHiddenByFog ? (
                    <View style={styles.fogMaskBox}>
                      <Text
                        style={[
                          styles.fogBlurredPreview,
                          Platform.OS === 'web'
                            ? ({ filter: 'blur(5px)', userSelect: 'none' } as object)
                            : null,
                        ]}
                        numberOfLines={1}
                      >
                        {node.summary}
                      </Text>
                      <Text
                        style={[
                          styles.fogPromptText,
                          { fontSize: Math.max(9, Math.round(10.5 * zoom)) },
                        ]}
                      >
                        Tap to explain & unlock
                      </Text>
                    </View>
                  ) : (
                    <Text
                      style={[
                        styles.nodeSummary,
                        { fontSize: Math.max(9.5, Math.round(11 * zoom)) },
                      ]}
                      numberOfLines={3}
                    >
                      {node.summary}
                    </Text>
                  )}
                </Pressable>
              );
            })}
          </View>
        </ScrollView>
      </ScrollView>

      {/* Active Recall Bottom Sheet Modal (Fog of War) */}
      <Modal
        visible={selectedNode !== null}
        transparent
        animationType="slide"
        onRequestClose={() => setSelectedNode(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            {selectedNode && (
              <>
                <View style={styles.modalHeader}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.modalEyebrow}>
                      {selectedNode.level === 0
                        ? 'CENTRAL TOPIC'
                        : 'FOG OF WAR · ACTIVE RECALL'}
                    </Text>
                    <Text style={styles.modalTitle}>{selectedNode.title}</Text>
                  </View>
                  <Pressable
                    style={styles.closeBtn}
                    onPress={() => setSelectedNode(null)}
                  >
                    <Text style={styles.closeBtnText}>✕</Text>
                  </Pressable>
                </View>

                {selectedNode.level === 0 ? (
                  <View style={styles.referenceBox}>
                    <Text style={styles.referenceLabel}>Topic Overview</Text>
                    <Text style={styles.referenceText}>{selectedNode.summary}</Text>
                  </View>
                ) : (
                  <>
                    <Text style={styles.promptInstruction}>
                      Explain everything you remember about{' '}
                      <Text style={styles.tipBold}>{selectedNode.title}</Text> in your own words:
                    </Text>

                    <TextInput
                      style={styles.modalInput}
                      multiline
                      placeholder="Write what this concept means, how it works, or why it matters..."
                      placeholderTextColor={palette.textMuted}
                      value={recallInput}
                      onChangeText={setRecallInput}
                      textAlignVertical="top"
                    />

                    <View style={styles.modalActionRow}>
                      <Pressable
                        style={[
                          styles.primaryModalBtn,
                          (isGrading || !recallInput.trim()) && styles.disabledBtn,
                        ]}
                        disabled={isGrading || !recallInput.trim()}
                        onPress={handleSubmitRecall}
                      >
                        {isGrading ? (
                          <ActivityIndicator color="#FFFFFF" size="small" />
                        ) : (
                          <Text style={styles.primaryModalBtnText}>
                            🧠 Grade My Recall
                          </Text>
                        )}
                      </Pressable>

                      <Pressable
                        style={styles.secondaryModalBtn}
                        disabled={isGrading}
                        onPress={handleRevealWithoutGrading}
                      >
                        <Text style={styles.secondaryModalBtnText}>👁️ Peek</Text>
                      </Pressable>
                    </View>

                    {gradeResult && (
                      <View
                        style={[
                          styles.gradeCard,
                          {
                            borderColor:
                              gradeResult.mastery === 'green'
                                ? palette.green
                                : gradeResult.mastery === 'yellow'
                                ? palette.yellow
                                : palette.red,
                          },
                        ]}
                      >
                        <View style={styles.gradeHeaderRow}>
                          <Text
                            style={[
                              styles.gradeBadgeTitle,
                              {
                                color:
                                  gradeResult.mastery === 'green'
                                    ? palette.green
                                    : gradeResult.mastery === 'yellow'
                                    ? palette.yellow
                                    : palette.red,
                              },
                            ]}
                          >
                            {gradeResult.mastery === 'green'
                              ? '🟢 GREEN · Precise & Complete'
                              : gradeResult.mastery === 'yellow'
                              ? '🟡 YELLOW · Partially Correct'
                              : '🔴 RED · Core Idea Missing'}
                          </Text>
                          {gradeResult.offlineFallback && (
                            <Text style={styles.offlineTag}>OFFLINE GRADER</Text>
                          )}
                        </View>

                        <Text style={styles.gradeFeedback}>{gradeResult.feedback}</Text>

                        {!!gradeResult.missing_point && (
                          <Text style={styles.missingPointText}>
                            🎯 Key detail to review: {gradeResult.missing_point}
                          </Text>
                        )}

                        <View style={styles.referenceBox}>
                          <Text style={styles.referenceLabel}>Unlocked Reference Summary</Text>
                          <Text style={styles.referenceText}>{selectedNode.summary}</Text>
                        </View>
                      </View>
                    )}
                  </>
                )}
              </>
            )}
          </View>
        </View>
      </Modal>

      {/* Socratic Connection Modal (Edge Click) */}
      <Modal
        visible={selectedEdge !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setSelectedEdge(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            {selectedEdge && (
              <>
                <View style={styles.modalHeader}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.modalEyebrow}>SOCRATIC CONNECTION</Text>
                    <Text style={styles.modalTitle}>
                      {selectedEdge.sourceNode.title} ──▶ {selectedEdge.targetNode.title}
                    </Text>
                  </View>
                  <Pressable
                    style={styles.closeBtn}
                    onPress={() => setSelectedEdge(null)}
                  >
                    <Text style={styles.closeBtnText}>✕</Text>
                  </Pressable>
                </View>

                {isLoadingSocratic ? (
                  <View style={styles.loadingBox}>
                    <ActivityIndicator color={palette.accent} />
                    <Text style={styles.loadingText}>
                      Generating Socratic question for this link...
                    </Text>
                  </View>
                ) : (
                  socraticData && (
                    <>
                      <View style={styles.socraticQuestionCard}>
                        <Text style={styles.socraticQuestionText}>
                          “{socraticData.question}”
                        </Text>
                        {!!socraticData.hint && (
                          <Pressable
                            style={styles.hintToggle}
                            onPress={() => setShowSocraticHint((v) => !v)}
                          >
                            <Text style={styles.hintToggleText}>
                              {showSocraticHint ? `💡 Hint: ${socraticData.hint}` : '💡 Need a hint?'}
                            </Text>
                          </Pressable>
                        )}
                      </View>

                      <TextInput
                        style={styles.modalInput}
                        multiline
                        placeholder="Explain the causal or logical link between these two concepts..."
                        placeholderTextColor={palette.textMuted}
                        value={socraticAnswer}
                        onChangeText={setSocraticAnswer}
                        textAlignVertical="top"
                      />

                      <Pressable
                        style={[
                          styles.primaryModalBtn,
                          (!socraticAnswer.trim() || isCheckingSocratic) && styles.disabledBtn,
                        ]}
                        disabled={!socraticAnswer.trim() || isCheckingSocratic}
                        onPress={handleCheckSocraticAnswer}
                      >
                        {isCheckingSocratic ? (
                          <ActivityIndicator color="#FFFFFF" size="small" />
                        ) : (
                          <Text style={styles.primaryModalBtnText}>
                            Check My Reasoning
                          </Text>
                        )}
                      </Pressable>

                      {socraticFeedback && (
                        <View
                          style={[
                            styles.gradeCard,
                            {
                              borderColor:
                                socraticFeedback.mastery === 'green'
                                  ? palette.green
                                  : socraticFeedback.mastery === 'yellow'
                                  ? palette.yellow
                                  : palette.red,
                            },
                          ]}
                        >
                          <Text style={styles.gradeFeedback}>{socraticFeedback.feedback}</Text>
                          {!!socraticFeedback.missing_point && (
                            <Text style={styles.missingPointText}>
                              🎯 {socraticFeedback.missing_point}
                            </Text>
                          )}
                        </View>
                      )}
                    </>
                  )
                )}
              </>
            )}
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: palette.bg,
  },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: palette.surface,
    borderBottomWidth: 1,
    borderBottomColor: palette.border,
  },
  toolbarLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  fogToggle: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: palette.border,
    backgroundColor: palette.surfaceMuted,
  },
  fogToggleActive: {
    borderColor: palette.primary,
    backgroundColor: palette.primarySoft,
  },
  fogToggleText: {
    color: palette.text,
    fontSize: 12,
    fontWeight: '700',
  },
  resetPill: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: palette.surfaceElevated,
    borderWidth: 1,
    borderColor: palette.borderSubtle,
  },
  resetPillText: {
    color: palette.textSecondary,
    fontSize: 11,
    fontWeight: '600',
  },
  statsBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  dotStat: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
    backgroundColor: palette.surfaceMuted,
  },
  dotStatText: {
    fontSize: 11,
    fontWeight: '800',
  },
  progressFraction: {
    color: palette.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  zoomControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  zoomBtn: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: palette.surfaceElevated,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: palette.border,
  },
  zoomBtnText: {
    color: palette.text,
    fontSize: 16,
    fontWeight: '700',
  },
  zoomReset: {
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  zoomResetText: {
    color: palette.textSecondary,
    fontSize: 12,
    fontWeight: '700',
  },
  tipStrip: {
    backgroundColor: palette.surfaceMuted,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderBottomWidth: 1,
    borderBottomColor: palette.borderSubtle,
  },
  tipText: {
    color: palette.textSecondary,
    fontSize: 12,
  },
  tipBold: {
    color: palette.text,
    fontWeight: '700',
  },
  canvasScroll: {
    flex: 1,
  },
  canvasOuterContent: {
    flexGrow: 1,
  },
  nodeCard: {
    position: 'absolute',
    borderRadius: 14,
    padding: 11,
    justifyContent: 'space-between',
    shadowColor: '#000',
    shadowOpacity: 0.35,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  nodeHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  masteryBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  masteryBadgeText: {
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  nodeTitle: {
    color: palette.text,
    fontWeight: '800',
    marginTop: 3,
  },
  nodeSummary: {
    color: palette.textSecondary,
    lineHeight: 15,
    marginTop: 3,
  },
  fogMaskBox: {
    marginTop: 4,
    backgroundColor: 'rgba(15, 23, 42, 0.85)',
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderWidth: 1,
    borderColor: '#334155',
  },
  fogBlurredPreview: {
    color: '#475569',
    fontSize: 10,
  },
  fogPromptText: {
    color: palette.accent,
    fontWeight: '700',
    marginTop: 2,
  },
  edgePill: {
    position: 'absolute',
    backgroundColor: '#162240',
    borderColor: palette.accent,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 4,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 5,
  },
  edgePillText: {
    color: palette.accent,
    fontWeight: '700',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(5, 8, 18, 0.78)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: palette.surface,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    padding: 20,
    borderTopWidth: 1,
    borderColor: palette.border,
    gap: 14,
    maxWidth: 680,
    width: '100%',
    alignSelf: 'center',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 12,
  },
  modalEyebrow: {
    color: palette.accent,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  modalTitle: {
    color: palette.text,
    fontSize: 19,
    fontWeight: '800',
    marginTop: 3,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: palette.surfaceElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeBtnText: {
    color: palette.textSecondary,
    fontSize: 15,
    fontWeight: '700',
  },
  promptInstruction: {
    color: palette.textSecondary,
    fontSize: 13.5,
    lineHeight: 19,
  },
  modalInput: {
    backgroundColor: palette.surfaceMuted,
    color: palette.text,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: palette.border,
    minHeight: 92,
    padding: 12,
    fontSize: 14,
  },
  modalActionRow: {
    flexDirection: 'row',
    gap: 10,
  },
  primaryModalBtn: {
    flex: 1,
    backgroundColor: palette.primary,
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryModalBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
  secondaryModalBtn: {
    backgroundColor: palette.surfaceElevated,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 13,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: palette.border,
  },
  secondaryModalBtnText: {
    color: palette.textSecondary,
    fontSize: 13,
    fontWeight: '700',
  },
  disabledBtn: {
    opacity: 0.45,
  },
  gradeCard: {
    backgroundColor: palette.surfaceMuted,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1.5,
    gap: 8,
  },
  gradeHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  gradeBadgeTitle: {
    fontSize: 13,
    fontWeight: '800',
  },
  offlineTag: {
    color: palette.textMuted,
    fontSize: 10,
    fontWeight: '700',
    backgroundColor: palette.surfaceElevated,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  gradeFeedback: {
    color: palette.text,
    fontSize: 13.5,
    lineHeight: 19,
  },
  missingPointText: {
    color: palette.yellow,
    fontSize: 12.5,
    lineHeight: 18,
  },
  referenceBox: {
    marginTop: 4,
    backgroundColor: palette.surfaceElevated,
    borderRadius: 10,
    padding: 12,
    borderWidth: 1,
    borderColor: palette.borderSubtle,
  },
  referenceLabel: {
    color: palette.textMuted,
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    marginBottom: 4,
  },
  referenceText: {
    color: palette.text,
    fontSize: 13,
    lineHeight: 19,
  },
  loadingBox: {
    paddingVertical: 28,
    alignItems: 'center',
    gap: 10,
  },
  loadingText: {
    color: palette.textSecondary,
    fontSize: 13,
  },
  socraticQuestionCard: {
    backgroundColor: palette.accentSoft,
    borderColor: palette.accent,
    borderWidth: 1,
    borderRadius: 14,
    padding: 14,
    gap: 8,
  },
  socraticQuestionText: {
    color: palette.text,
    fontSize: 15,
    fontWeight: '700',
    lineHeight: 22,
  },
  hintToggle: {
    alignSelf: 'flex-start',
  },
  hintToggleText: {
    color: palette.accent,
    fontSize: 12.5,
    fontWeight: '600',
  },
});
