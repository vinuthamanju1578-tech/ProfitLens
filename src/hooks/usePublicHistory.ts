import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '../services/api';
import type { LossAnalysisRecord } from '../types';

export function usePublicHistory() {
  const [history, setHistory] = useState<LossAnalysisRecord[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(true);

  const loadHistory = useCallback(async () => {
    setLoadingHistory(true);
    try {
      const data = await apiRequest<{ analyses: LossAnalysisRecord[] }>(
        '/api/analysis/public/history'
      );
      setHistory(data.analyses || []);
    } catch {
      setHistory([]);
    } finally {
      setLoadingHistory(false);
    }
  }, []);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  const prependHistory = useCallback((record: LossAnalysisRecord) => {
    setHistory((prev) => [record, ...prev]);
  }, []);

  const deleteHistoryItem = useCallback(async (id?: string) => {
    if (!id) return;
    try {
      await apiRequest(`/api/analysis/public/history/${id}`, { method: 'DELETE' });
      setHistory((prev) => prev.filter((item) => item._id !== id));
    } catch {
      // ignore
    }
  }, []);

  return {
    history,
    loadingHistory,
    loadHistory,
    prependHistory,
    deleteHistoryItem,
  };
}
