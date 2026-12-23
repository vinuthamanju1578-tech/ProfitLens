import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '../services/api';
import type { ChatMessage } from '../types';

export function useBusinessAssistant() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    apiRequest<{ messages: ChatMessage[] }>('/api/chatbot/history')
      .then((data) => {
        if (active) setMessages(data.messages || []);
      })
      .catch(() => {
        // Empty history fallback
      })
      .finally(() => {
        if (active) setLoadingHistory(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const sendQuestion = useCallback(
    async (questionText: string): Promise<boolean> => {
      const trimmed = questionText.trim();
      if (!trimmed || sending) return false;
      setError(null);
      setSending(true);

      try {
        const data = await apiRequest<{
          userMessage: ChatMessage;
          assistantMessage: ChatMessage;
        }>('/api/chatbot/message', {
          method: 'POST',
          body: JSON.stringify({ message: trimmed }),
        });

        setMessages((prev) => [...prev, data.userMessage, data.assistantMessage]);
        return true;
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to get assistant reply.');
        return false;
      } finally {
        setSending(false);
      }
    },
    [sending]
  );

  const clearHistory = useCallback(async () => {
    try {
      await apiRequest('/api/chatbot/history', { method: 'DELETE' });
      setMessages([]);
      setError(null);
    } catch {
      setError('Could not clear chat history.');
    }
  }, []);

  return {
    messages,
    loadingHistory,
    sending,
    error,
    sendQuestion,
    clearHistory,
  };
}
