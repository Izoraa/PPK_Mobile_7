import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Platform, Share } from 'react-native';

import type { BulkFlowKind } from './types';

export interface CsvTemplateDefinition {
  kind: BulkFlowKind;
  filename: string;
  title: string;
  description: string;
  headers: readonly string[];
  csvContent: string;
}

export const BULK_CSV_TEMPLATES: Record<BulkFlowKind, CsvTemplateDefinition> = {
  classes: {
    kind: 'classes',
    filename: 'template_bulk_classes.csv',
    title: 'Template Bulk Kelas / Grup Lab',
    description:
      'Kolom: course, name, code, lab_code_or_id, assistant_email_or_uid, grace_period_minutes, fine_amount, time_zone',
    headers: [
      'course',
      'name',
      'code',
      'lab_code_or_id',
      'assistant_email_or_uid',
      'grace_period_minutes',
      'fine_amount',
      'time_zone',
    ],
    csvContent: [
      'course,name,code,lab_code_or_id,assistant_email_or_uid,grace_period_minutes,fine_amount,time_zone',
      'Pemrograman Mobile,Kelas A - Lab A,PPK-A,A,asprak1@lab.ac.id,15,10000,Asia/Jakarta',
      'Pemrograman Mobile,Kelas B - Lab B,PPK-B,B,,15,10000,Asia/Jakarta',
    ].join('\n'),
  },
  students: {
    kind: 'students',
    filename: 'template_bulk_students.csv',
    title: 'Template Bulk Praktikan ke Kelas',
    description:
      'Kolom: class_code_or_id, student_nim, student_email, student_uid (isi minimal salah satu identitas praktikan terdaftar)',
    headers: ['class_code_or_id', 'student_nim', 'student_email', 'student_uid'],
    csvContent: [
      'class_code_or_id,student_nim,student_email,student_uid',
      'PPK-A,24060122120001,praktikan1@students.ac.id,',
      'PPK-A,,praktikan2@students.ac.id,',
    ].join('\n'),
  },
  assistants: {
    kind: 'assistants',
    filename: 'template_bulk_assistants.csv',
    title: 'Template Bulk Penugasan Asprak ke Kelas',
    description:
      'Kolom: class_code_or_id, assistant_email, assistant_uid, aslab_email_or_uid (opsional)',
    headers: ['class_code_or_id', 'assistant_email', 'assistant_uid', 'aslab_email_or_uid'],
    csvContent: [
      'class_code_or_id,assistant_email,assistant_uid,aslab_email_or_uid',
      'PPK-A,asprak1@lab.ac.id,,',
      'PPK-B,asprak2@lab.ac.id,,',
    ].join('\n'),
  },
};

export interface ParsedCsvDocument {
  headers: string[];
  rows: Record<string, string>[];
  delimiter: ',' | ';';
}

function detectDelimiter(headerLine: string): ',' | ';' {
  let commaCount = 0;
  let semicolonCount = 0;
  let inQuotes = false;

  for (let i = 0; i < headerLine.length; i += 1) {
    const ch = headerLine[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (!inQuotes) {
      if (ch === ',') commaCount += 1;
      if (ch === ';') semicolonCount += 1;
    }
  }

  return semicolonCount > commaCount ? ';' : ',';
}

function parseCsvLine(line: string, delimiter: ',' | ';'): string[] {
  const cells: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      cells.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }

  cells.push(current.trim());
  return cells;
}

export function normalizeHeaderKey(header: string): string {
  return header
    .replace(/^\uFEFF/, '')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');
}

export function parseCsvText(rawText: string): ParsedCsvDocument {
  const cleanText = rawText.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const rawLines: string[] = [];
  let buffer = '';
  let inQuotes = false;

  for (let i = 0; i < cleanText.length; i += 1) {
    const ch = cleanText[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
      buffer += ch;
    } else if (ch === '\n' && !inQuotes) {
      if (buffer.trim().length > 0) {
        rawLines.push(buffer);
      }
      buffer = '';
    } else {
      buffer += ch;
    }
  }
  if (buffer.trim().length > 0) {
    rawLines.push(buffer);
  }

  if (rawLines.length === 0) {
    return { headers: [], rows: [], delimiter: ',' };
  }

  const delimiter = detectDelimiter(rawLines[0]);
  const headers = parseCsvLine(rawLines[0], delimiter).map(normalizeHeaderKey);
  const rows: Record<string, string>[] = [];

  for (let i = 1; i < rawLines.length; i += 1) {
    const values = parseCsvLine(rawLines[i], delimiter);
    const hasAnyValue = values.some((val) => val.trim().length > 0);
    if (!hasAnyValue) continue;

    const record: Record<string, string> = {};
    headers.forEach((header, idx) => {
      if (header) {
        record[header] = (values[idx] ?? '').trim();
      }
    });
    rows.push(record);
  }

  return { headers, rows, delimiter };
}

export function pickCell(row: Record<string, string>, aliases: readonly string[]): string {
  for (const alias of aliases) {
    const key = normalizeHeaderKey(alias);
    const val = row[key];
    if (typeof val === 'string' && val.trim().length > 0) {
      return val.trim();
    }
  }
  return '';
}

export async function downloadCsvTemplate(
  kind: BulkFlowKind,
): Promise<{ ok: true; method: 'web' | 'file_share' | 'text_share'; uri?: string } | { ok: false; message: string }> {
  const template = BULK_CSV_TEMPLATES[kind];
  const payload = `\uFEFF${template.csvContent}\n`;

  try {
    if (Platform.OS === 'web') {
      if (typeof document !== 'undefined' && typeof Blob !== 'undefined' && typeof URL !== 'undefined') {
        const blob = new Blob([payload], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = template.filename;
        document.body.appendChild(anchor);
        anchor.click();
        document.body.removeChild(anchor);
        URL.revokeObjectURL(url);
        return { ok: true, method: 'web' };
      }
      await Share.share({ message: template.csvContent, title: template.filename });
      return { ok: true, method: 'text_share' };
    }

    const file = new File(Paths.cache, template.filename);
    file.create({ intermediates: true, overwrite: true });
    await file.write(payload, { encoding: 'utf8' });

    const canShare = await Sharing.isAvailableAsync();
    if (canShare) {
      await Sharing.shareAsync(file.uri, {
        mimeType: 'text/csv',
        dialogTitle: `Unduh ${template.filename}`,
        UTI: 'public.comma-separated-values-text',
      });
      return { ok: true, method: 'file_share', uri: file.uri };
    }

    await Share.share({ message: template.csvContent, title: template.filename });
    return { ok: true, method: 'text_share', uri: file.uri };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Gagal membuat file template CSV.';
    return { ok: false, message };
  }
}

export async function pickAndReadCsvFile(): Promise<
  | { ok: true; canceled: true }
  | { ok: true; canceled: false; fileName: string; content: string }
  | { ok: false; message: string }
> {
  try {
    const result = await DocumentPicker.getDocumentAsync({
      type: [
        'text/csv',
        'text/comma-separated-values',
        'application/csv',
        'application/vnd.ms-excel',
        'text/plain',
        '*/*',
      ],
      copyToCacheDirectory: true,
      multiple: false,
    });

    if (result.canceled || !result.assets || result.assets.length === 0) {
      return { ok: true, canceled: true };
    }

    const asset = result.assets[0];
    const fileName = asset.name || 'bulk.csv';
    const lowerName = fileName.toLowerCase();
    const isAllowedExt =
      lowerName.endsWith('.csv') ||
      lowerName.endsWith('.txt') ||
      (asset.mimeType?.includes('csv') ?? false) ||
      (asset.mimeType?.includes('text/plain') ?? false);

    if (!isAllowedExt) {
      return {
        ok: false,
        message: `File "${fileName}" bukan format CSV. Gunakan file .csv dari template yang tersedia.`,
      };
    }

    let content = '';
    if (Platform.OS === 'web') {
      if (asset.file) {
        content = await asset.file.text();
      } else {
        const res = await fetch(asset.uri);
        content = await res.text();
      }
    } else {
      const file = new File(asset.uri);
      content = await file.text();
    }

    if (!content.trim()) {
      return { ok: false, message: 'File CSV kosong dan tidak memiliki baris data.' };
    }

    return { ok: true, canceled: false, fileName, content };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Gagal membaca file CSV yang dipilih.';
    return { ok: false, message };
  }
}
