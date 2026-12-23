import { useCallback, useEffect, useState } from 'react';
import { ApiError, apiRequest } from '../services/api';
import type { LossAnalysisRecord, OwnerDashboardSnapshot } from '../types';

export type DashboardPeriod = 'all' | 'daily' | 'weekly' | 'monthly' | 'yearly' | 'custom';

export function useOwnerDashboard() {
  const [period, setPeriod] = useState<DashboardPeriod>('all');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');

  const [snapshot, setSnapshot] = useState<OwnerDashboardSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [needsBusinessSetup, setNeedsBusinessSetup] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [unreadFeedbackCount, setUnreadFeedbackCount] = useState(0);
  const [activeWarningCount, setActiveWarningCount] = useState(0);

  const [latestAudit, setLatestAudit] = useState<LossAnalysisRecord | null>(null);
  const [runningAudit, setRunningAudit] = useState(false);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (period !== 'all') qs.set('period', period);
      if (period === 'custom' && customStart && customEnd) {
        qs.set('startDate', customStart);
        qs.set('endDate', customEnd);
      }
      const data = await apiRequest<OwnerDashboardSnapshot>(
        `/api/analysis/owner/dashboard?${qs.toString()}`
      );
      setSnapshot(data);
      setNeedsBusinessSetup(false);
    } catch (err) {
      if (err instanceof ApiError && err.data?.needsBusinessSetup) {
        setNeedsBusinessSetup(true);
      } else {
        setError(err instanceof Error ? err.message : 'Unable to load dashboard.');
      }
    } finally {
      setLoading(false);
    }
  }, [period, customStart, customEnd]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  useEffect(() => {
    let active = true;
    apiRequest<{ counts: { unread: number } }>('/api/feedback?status=unread')
      .then((res) => {
        if (active) setUnreadFeedbackCount(res.counts.unread);
      })
      .catch(() => {
        // Non-blocking unread count load
      });
    apiRequest<{ counts: { active: number } }>('/api/analysis/owner/trends?sync=true')
      .then((res) => {
        if (active) setActiveWarningCount(res.counts.active);
      })
      .catch(() => {
        // Non-blocking warning count load
      });
    return () => {
      active = false;
    };
  }, []);

  const runAudit = useCallback(async () => {
    setRunningAudit(true);
    try {
      const data = await apiRequest<{ audit: LossAnalysisRecord; usedGemini: boolean }>(
        '/api/analysis/owner/audit',
        {
          method: 'POST',
          body: JSON.stringify({
            period,
            startDate: period === 'custom' ? customStart : undefined,
            endDate: period === 'custom' ? customEnd : undefined,
          }),
        }
      );
      setLatestAudit({ ...data.audit, usedGemini: data.usedGemini });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to run business loss audit.');
    } finally {
      setRunningAudit(false);
    }
  }, [period, customStart, customEnd]);

  return {
    period,
    setPeriod,
    customStart,
    setCustomStart,
    customEnd,
    setCustomEnd,
    snapshot,
    loading,
    needsBusinessSetup,
    setNeedsBusinessSetup,
    error,
    setError,
    unreadFeedbackCount,
    setUnreadFeedbackCount,
    activeWarningCount,
    setActiveWarningCount,
    latestAudit,
    runningAudit,
    loadDashboard,
    runAudit,
  };
}
