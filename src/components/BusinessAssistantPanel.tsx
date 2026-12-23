import React, { useState } from 'react';
import { MessageSquare, Send, Trash2 } from 'lucide-react';
import { useBusinessAssistant } from '../hooks';

const STARTER_PROMPTS = [
  'Why is my business losing money?',
  'How can I reduce expenses?',
  'Why is my profit decreasing?',
  'Which products are not profitable?',
  'How can I improve sales?',
];

export function BusinessAssistantPanel() {
  const { messages, loadingHistory, sending, error, sendQuestion, clearHistory } =
    useBusinessAssistant();
  const [input, setInput] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const sent = await sendQuestion(input);
    if (sent) {
      setInput('');
    }
  };

  const handleClear = async () => {
    await clearHistory();
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl flex flex-col h-[540px]">
      <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
        <div className="flex items-center gap-2.5">
          <MessageSquare className="w-5 h-5 text-blue-700 shrink-0" />
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Business Assistant – Ask About Your Business
            </h3>
            <p className="text-xs text-slate-500">
              Answers strictly from your authorized business data.
            </p>
          </div>
        </div>
        {messages.length > 0 && (
          <button
            type="button"
            onClick={handleClear}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-rose-700 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Clear
          </button>
        )}
      </div>

      {/* Starter prompts */}
      <div className="px-5 py-3 border-b border-slate-100 bg-slate-50 flex flex-wrap gap-2">
        {STARTER_PROMPTS.map((prompt) => (
          <button
            key={prompt}
            type="button"
            onClick={() => void sendQuestion(prompt)}
            disabled={sending}
            className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:border-blue-400 hover:text-blue-700 transition-colors cursor-pointer"
          >
            {prompt}
          </button>
        ))}
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto p-5 space-y-4">
        {loadingHistory ? (
          <p className="text-xs text-slate-500">Loading conversation history...</p>
        ) : messages.length === 0 ? (
          <div className="text-sm text-slate-500 py-8 text-center space-y-2">
            <p className="font-medium text-slate-700">Ask a question about your financial performance</p>
            <p className="text-xs max-w-md mx-auto">
              Select a starter question above or type your own question below to review revenue,
              expenses, product margins, or loss drivers.
            </p>
          </div>
        ) : (
          messages.map((msg) => (
            <div
              key={msg._id}
              className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              <div
                className={`max-w-[85%] rounded-xl px-4 py-3 text-sm whitespace-pre-line leading-relaxed ${
                  msg.role === 'user'
                    ? 'bg-blue-700 text-white'
                    : 'bg-slate-100 text-slate-800 border border-slate-200'
                }`}
              >
                {msg.message}
              </div>
            </div>
          ))
        )}
        {sending && (
          <div className="flex justify-start">
            <div className="bg-slate-100 border border-slate-200 rounded-xl px-4 py-2.5 text-xs text-slate-500">
              Analyzing your business data...
            </div>
          </div>
        )}
      </div>

      {error && (
        <div className="px-5 py-2 bg-rose-50 border-t border-rose-200 text-xs text-rose-700">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="p-4 border-t border-slate-200 flex items-center gap-3">
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask why profit dropped, which products lose money, or how to cut costs..."
          className="flex-1 px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
        />
        <button
          type="submit"
          disabled={sending || !input.trim()}
          className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer shrink-0"
        >
          <Send className="w-4 h-4" />
          Ask
        </button>
      </form>
    </div>
  );
}
