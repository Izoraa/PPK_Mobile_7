import type { LeaveAiSentiment } from '../types';

const { createSentimentClassifier } = require('./sentiment');
const model = require('./model-edom.json');

type RawLabel = 'positif' | 'netral' | 'negatif' | null;
type RawStatus = 'predicted' | 'unknown_vocabulary' | 'empty_input';

type RawPrediction = {
  label: RawLabel;
  status: RawStatus;
  scores: number[] | null;
};

const classifyText: (text: string) => RawPrediction = createSentimentClassifier(model);

export type LocalSentimentResult =
  | {
      status: 'predicted';
      sentiment: LeaveAiSentiment;
      rawLabel: 'positif' | 'netral' | 'negatif';
    }
  | {
      status: 'unrecognized';
      sentiment: null;
      message: string;
    };

function mapLabel(label: 'positif' | 'netral' | 'negatif'): LeaveAiSentiment {
  switch (label) {
    case 'positif':
      return 'positive';
    case 'negatif':
      return 'negative';
    case 'netral':
      return 'neutral';
  }
}


export function analyzeLocalSentiment(reason: string): LocalSentimentResult {
  const trimmed = reason.trim();
  if (!trimmed) {
    return {
      status: 'unrecognized',
      sentiment: null,
      message: 'Alasan belum dapat dianalisis. Tuliskan alasan izin dengan lebih jelas.',
    };
  }

  try {
    const prediction = classifyText(trimmed);
    if (prediction.label === null || prediction.status !== 'predicted') {
      return {
        status: 'unrecognized',
        sentiment: null,
        message: 'Alasan belum dikenali model lokal. Tuliskan alasan yang lebih jelas.',
      };
    }

    return {
      status: 'predicted',
      sentiment: mapLabel(prediction.label),
      rawLabel: prediction.label,
    };
  } catch {
    return {
      status: 'unrecognized',
      sentiment: null,
      message: 'Analisis sentimen lokal sementara belum tersedia.',
    };
  }
}