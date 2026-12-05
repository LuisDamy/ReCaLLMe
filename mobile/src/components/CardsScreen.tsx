import React, { useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { palette } from '../theme';
import { CardRating, StudyCard } from '../types';

interface CardsScreenProps {
  cards: StudyCard[];
  cardRatings: Record<number, CardRating>;
  onRateCard: (cardIndex: number, rating: CardRating) => void;
}

export function CardsScreen({ cards, cardRatings, onRateCard }: CardsScreenProps) {
  const [filter, setFilter] = useState<'all' | 'flashcard' | 'mcq'>('all');
  const [currentIndex, setCurrentIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [selectedOption, setSelectedOption] = useState<string | null>(null);
  const [streak, setStreak] = useState(0);

  const filtered = useMemo(() => {
    return cards
      .map((card, originalIndex) => ({ card, originalIndex }))
      .filter((item) => filter === 'all' || item.card.type === filter);
  }, [cards, filter]);

  const safeIndex = filtered.length ? Math.min(currentIndex, filtered.length - 1) : 0;
  const activeItem = filtered[safeIndex];

  function goToCard(nextIdx: number) {
    setCurrentIndex(nextIdx);
    setFlipped(false);
    setSelectedOption(null);
  }

  function handleSelectMcq(option: string) {
    if (!activeItem || selectedOption !== null) return;
    setSelectedOption(option);
    const isCorrect =
      option.trim().toLowerCase() === activeItem.card.answer.trim().toLowerCase();
    if (isCorrect) {
      setStreak((s) => s + 1);
      onRateCard(activeItem.originalIndex, 'good');
    } else {
      setStreak(0);
      onRateCard(activeItem.originalIndex, 'again');
    }
  }

  function handleRateFlashcard(rating: CardRating) {
    if (!activeItem) return;
    onRateCard(activeItem.originalIndex, rating);
    if (rating === 'good' || rating === 'easy') {
      setStreak((s) => s + 1);
    } else {
      setStreak(0);
    }
    if (safeIndex + 1 < filtered.length) {
      goToCard(safeIndex + 1);
    }
  }

  const masteredCount = Object.values(cardRatings).filter(
    (r) => r === 'good' || r === 'easy'
  ).length;

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {/* Filter & Streak Header */}
      <View style={styles.topRow}>
        <View style={styles.filterPills}>
          {(['all', 'flashcard', 'mcq'] as const).map((mode) => (
            <Pressable
              key={mode}
              style={[styles.filterPill, filter === mode && styles.filterPillActive]}
              onPress={() => {
                setFilter(mode);
                goToCard(0);
              }}
            >
              <Text
                style={[
                  styles.filterPillText,
                  filter === mode && styles.filterPillTextActive,
                ]}
              >
                {mode === 'all'
                  ? `All (${cards.length})`
                  : mode === 'flashcard'
                  ? 'Flashcards'
                  : 'Quiz (MCQ)'}
              </Text>
            </Pressable>
          ))}
        </View>

        <View style={styles.scoreRow}>
          <Text style={styles.streakBadge}>🔥 Streak: {streak}</Text>
          <Text style={styles.masteredBadge}>
            ✓ {masteredCount}/{cards.length} confident
          </Text>
        </View>
      </View>

      {!activeItem ? (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyText}>No cards in this category yet.</Text>
        </View>
      ) : (
        <View style={styles.cardStage}>
          <View style={styles.cardMetaRow}>
            <Text style={styles.cardTypeTag}>
              {activeItem.card.type === 'mcq' ? 'MULTIPLE CHOICE' : 'FLASHCARD'}
            </Text>
            <Text style={styles.cardCounter}>
              Card {safeIndex + 1} of {filtered.length}
            </Text>
          </View>

          <Text style={styles.questionText}>{activeItem.card.question}</Text>

          {activeItem.card.type === 'flashcard' ? (
            <>
              {!flipped ? (
                <Pressable style={styles.revealBox} onPress={() => setFlipped(true)}>
                  <Text style={styles.revealIcon}>👆</Text>
                  <Text style={styles.revealPrompt}>
                    Think of the answer first, then tap to flip
                  </Text>
                </Pressable>
              ) : (
                <View style={styles.answerBox}>
                  <Text style={styles.answerLabel}>ANSWER</Text>
                  <Text style={styles.answerText}>{activeItem.card.answer}</Text>
                  {!!activeItem.card.explanation && (
                    <Text style={styles.explanationText}>
                      💡 {activeItem.card.explanation}
                    </Text>
                  )}

                  <Text style={styles.ratePrompt}>How well did you know it?</Text>
                  <View style={styles.ratingRow}>
                    <Pressable
                      style={[styles.rateBtn, { borderColor: palette.red }]}
                      onPress={() => handleRateFlashcard('again')}
                    >
                      <Text style={[styles.rateBtnText, { color: palette.red }]}>Again</Text>
                    </Pressable>
                    <Pressable
                      style={[styles.rateBtn, { borderColor: palette.yellow }]}
                      onPress={() => handleRateFlashcard('hard')}
                    >
                      <Text style={[styles.rateBtnText, { color: palette.yellow }]}>Hard</Text>
                    </Pressable>
                    <Pressable
                      style={[styles.rateBtn, { borderColor: palette.accent }]}
                      onPress={() => handleRateFlashcard('good')}
                    >
                      <Text style={[styles.rateBtnText, { color: palette.accent }]}>Good</Text>
                    </Pressable>
                    <Pressable
                      style={[styles.rateBtn, { borderColor: palette.green }]}
                      onPress={() => handleRateFlashcard('easy')}
                    >
                      <Text style={[styles.rateBtnText, { color: palette.green }]}>Easy</Text>
                    </Pressable>
                  </View>
                </View>
              )}
            </>
          ) : (
            <View style={styles.optionsList}>
              {activeItem.card.options.map((opt, idx) => {
                const isAnswer =
                  opt.trim().toLowerCase() ===
                  activeItem.card.answer.trim().toLowerCase();
                const isPicked = selectedOption === opt;

                let borderColor = palette.border;
                let bgColor = palette.surfaceMuted;
                if (selectedOption !== null) {
                  if (isAnswer) {
                    borderColor = palette.green;
                    bgColor = palette.greenSoft;
                  } else if (isPicked) {
                    borderColor = palette.red;
                    bgColor = palette.redSoft;
                  }
                }

                return (
                  <Pressable
                    key={`${idx}-${opt}`}
                    style={[styles.optionBtn, { borderColor, backgroundColor: bgColor }]}
                    onPress={() => handleSelectMcq(opt)}
                  >
                    <Text style={styles.optionLetter}>
                      {String.fromCharCode(65 + idx)}
                    </Text>
                    <Text style={styles.optionText}>{opt}</Text>
                  </Pressable>
                );
              })}

              {selectedOption !== null && (
                <View style={styles.mcqFeedbackBox}>
                  <Text
                    style={[
                      styles.mcqFeedbackTitle,
                      {
                        color:
                          selectedOption.trim().toLowerCase() ===
                          activeItem.card.answer.trim().toLowerCase()
                            ? palette.green
                            : palette.red,
                      },
                    ]}
                  >
                    {selectedOption.trim().toLowerCase() ===
                    activeItem.card.answer.trim().toLowerCase()
                      ? '✓ Correct!'
                      : `✕ Correct answer: ${activeItem.card.answer}`}
                  </Text>
                  {!!activeItem.card.explanation && (
                    <Text style={styles.explanationText}>
                      {activeItem.card.explanation}
                    </Text>
                  )}
                </View>
              )}
            </View>
          )}

          {/* Previous / Next Navigation */}
          <View style={styles.navRow}>
            <Pressable
              style={[styles.navBtn, safeIndex === 0 && styles.disabled]}
              disabled={safeIndex === 0}
              onPress={() => goToCard(safeIndex - 1)}
            >
              <Text style={styles.navBtnText}>← Previous</Text>
            </Pressable>

            <Pressable
              style={[
                styles.navBtn,
                safeIndex >= filtered.length - 1 && styles.disabled,
              ]}
              disabled={safeIndex >= filtered.length - 1}
              onPress={() => goToCard(safeIndex + 1)}
            >
              <Text style={styles.navBtnText}>Next →</Text>
            </Pressable>
          </View>
        </View>
      )}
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
    gap: 16,
    maxWidth: 760,
    width: '100%',
    alignSelf: 'center',
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 10,
  },
  filterPills: {
    flexDirection: 'row',
    gap: 8,
  },
  filterPill: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: palette.surface,
    borderWidth: 1,
    borderColor: palette.border,
  },
  filterPillActive: {
    backgroundColor: palette.primarySoft,
    borderColor: palette.primary,
  },
  filterPillText: {
    color: palette.textSecondary,
    fontSize: 12,
    fontWeight: '700',
  },
  filterPillTextActive: {
    color: palette.primaryLight,
  },
  scoreRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  streakBadge: {
    color: palette.yellow,
    fontSize: 12.5,
    fontWeight: '800',
  },
  masteredBadge: {
    color: palette.green,
    fontSize: 12.5,
    fontWeight: '700',
  },
  emptyCard: {
    backgroundColor: palette.surface,
    borderRadius: 16,
    padding: 32,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: palette.border,
  },
  emptyText: {
    color: palette.textSecondary,
    fontSize: 14,
  },
  cardStage: {
    backgroundColor: palette.surface,
    borderRadius: 18,
    padding: 20,
    borderWidth: 1,
    borderColor: palette.border,
    gap: 16,
  },
  cardMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  cardTypeTag: {
    color: palette.accent,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  cardCounter: {
    color: palette.textMuted,
    fontSize: 12,
    fontWeight: '600',
  },
  questionText: {
    color: palette.text,
    fontSize: 19,
    fontWeight: '800',
    lineHeight: 27,
  },
  revealBox: {
    backgroundColor: palette.surfaceElevated,
    borderRadius: 14,
    paddingVertical: 38,
    paddingHorizontal: 20,
    alignItems: 'center',
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: palette.primary,
    gap: 8,
  },
  revealIcon: {
    fontSize: 28,
  },
  revealPrompt: {
    color: palette.textSecondary,
    fontSize: 14,
    fontWeight: '600',
    textAlign: 'center',
  },
  answerBox: {
    backgroundColor: palette.surfaceMuted,
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: palette.border,
    gap: 10,
  },
  answerLabel: {
    color: palette.green,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  answerText: {
    color: palette.text,
    fontSize: 16,
    fontWeight: '700',
    lineHeight: 23,
  },
  explanationText: {
    color: palette.textSecondary,
    fontSize: 13,
    lineHeight: 19,
  },
  ratePrompt: {
    color: palette.textMuted,
    fontSize: 12,
    fontWeight: '600',
    marginTop: 6,
  },
  ratingRow: {
    flexDirection: 'row',
    gap: 8,
  },
  rateBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1.5,
    backgroundColor: palette.surfaceElevated,
    alignItems: 'center',
  },
  rateBtnText: {
    fontSize: 12.5,
    fontWeight: '800',
  },
  optionsList: {
    gap: 10,
  },
  optionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 12,
    borderWidth: 1.5,
  },
  optionLetter: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: palette.surfaceElevated,
    color: palette.text,
    fontSize: 12,
    fontWeight: '800',
    textAlign: 'center',
    lineHeight: 26,
  },
  optionText: {
    color: palette.text,
    fontSize: 14,
    fontWeight: '600',
    flex: 1,
  },
  mcqFeedbackBox: {
    backgroundColor: palette.surfaceElevated,
    borderRadius: 12,
    padding: 14,
    gap: 6,
    borderWidth: 1,
    borderColor: palette.border,
  },
  mcqFeedbackTitle: {
    fontSize: 14,
    fontWeight: '800',
  },
  navRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  navBtn: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: palette.surfaceElevated,
    borderWidth: 1,
    borderColor: palette.border,
  },
  navBtnText: {
    color: palette.text,
    fontSize: 13,
    fontWeight: '700',
  },
  disabled: {
    opacity: 0.4,
  },
});
