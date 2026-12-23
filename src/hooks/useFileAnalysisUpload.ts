import { useCallback, useRef, useState } from 'react';
import { apiRequest } from '../services/api';
import type { LossAnalysisRecord } from '../types';

export interface UploadedAnalysisSummary {
  fileName: string;
  fileType: 'csv' | 'pdf' | 'zip';
  rowCount: number;
  pageCount?: number;
  extractedFiles?: string[];
  summaryNote: string;
}

export interface FileUploadResponse {
  extractedSummary: UploadedAnalysisSummary;
  analysis: LossAnalysisRecord;
}

interface UploadMetadata {
  businessName?: string;
  businessCategory?: string;
  periodLabel?: string;
}

export function useFileAnalysisUpload() {
  const [fileName, setFileName] = useState<string | null>(null);
  const [summaryNote, setSummaryNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [analysis, setAnalysis] = useState<LossAnalysisRecord | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const clearInputValue = useCallback(() => {
    if (inputRef.current) {
      inputRef.current.value = '';
    }
  }, []);

  const resetUpload = useCallback(() => {
    setFileName(null);
    setSummaryNote(null);
    setError(null);
    setAnalysis(null);
    clearInputValue();
  }, [clearInputValue]);

  const uploadFile = useCallback(
    async (file: File, metadata?: UploadMetadata): Promise<FileUploadResponse | null> => {
      const lowerName = (file.name || '').toLowerCase();
      if (
        !lowerName.endsWith('.csv') &&
        !lowerName.endsWith('.pdf') &&
        !lowerName.endsWith('.zip')
      ) {
        setError('Unsupported file format. Please choose a .csv, .pdf, or .zip file.');
        clearInputValue();
        return null;
      }
      if (file.size === 0) {
        setError('The selected file is empty.');
        clearInputValue();
        return null;
      }
      if (file.size > 5 * 1024 * 1024) {
        setError('File is too large. Maximum allowed size is 5 MB.');
        clearInputValue();
        return null;
      }

      setError(null);
      setSummaryNote(null);
      setUploading(true);

      try {
        const formData = new FormData();
        formData.append('file', file);
        if (metadata?.businessName?.trim()) {
          formData.append('businessName', metadata.businessName.trim());
        }
        if (metadata?.businessCategory) {
          formData.append('businessCategory', metadata.businessCategory);
        }
        if (metadata?.periodLabel) {
          formData.append('periodLabel', metadata.periodLabel);
        }

        const res = await apiRequest<FileUploadResponse>('/api/analysis/upload', {
          method: 'POST',
          body: formData,
        });

        setFileName(res.extractedSummary.fileName);
        setSummaryNote(res.extractedSummary.summaryNote);
        setAnalysis(res.analysis);
        return res;
      } catch (err) {
        setFileName(null);
        setAnalysis(null);
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to process the selected CSV, PDF, or ZIP file.'
        );
        clearInputValue();
        return null;
      } finally {
        setUploading(false);
      }
    },
    [clearInputValue]
  );

  return {
    fileName,
    summaryNote,
    error,
    setError,
    uploading,
    analysis,
    inputRef,
    uploadFile,
    resetUpload,
  };
}
