import { StyleSheet, Text, View } from 'react-native';

import { radius, spacing, type Palette } from '@/theme';
import { usePalette } from '@/theme/styles';
import type { LeaveAiSentiment } from '../types';

type Props = {
  sentiment: LeaveAiSentiment | null | undefined;
  score?: number | null;
  sourceLabel?: string;
  compact?: boolean;
};

function getSentimentConfig(sentiment: LeaveAiSentiment | null | undefined, colors: Palette) {
  switch (sentiment) {
    case 'positive':
      return {
        label: 'Sentimen Positif',
        bg: colors.successBg,
        border: colors.successBorder,
        text: colors.successText,
      };
    case 'neutral':
      return {
        label: 'Sentimen Netral',
        bg: colors.primaryLight,
        border: colors.infoBorder,
        text: colors.primary,
      };
    case 'negative':
      return {
        label: 'Sentimen Negatif',
        bg: colors.warningBg,
        border: colors.warningBorder,
        text: colors.warningText,
      };
    default:
      return {
        label: 'Sentimen Tidak Terdeteksi',
        bg: colors.neutralBg,
        border: colors.neutralBorder,
        text: colors.neutralText,
      };
  }
}

export function AiSentimentBadge({ sentiment, score, sourceLabel, compact = false }: Props) {
  const cfg = getSentimentConfig(sentiment, usePalette());
  const percent =
    typeof score === 'number' && Number.isFinite(score)
      ? ` (${Math.round(score * 100)}%)`
      : '';

  return (
    <View
      accessibilityRole="text"
      style={[
        styles.badge,
        compact && styles.compact,
        { backgroundColor: cfg.bg, borderColor: cfg.border },
      ]}
    >
      <Text style={[styles.label, compact && styles.compactLabel, { color: cfg.text }]}>
        {sourceLabel ? `${sourceLabel}: ` : ''}
        {cfg.label}
        {percent}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    alignSelf: 'flex-start',
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: spacing.xs + 2,
    borderRadius: radius.sm,
    borderWidth: 1,
  },
  compact: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
  },
  compactLabel: {
    fontSize: 11,
  },
});
