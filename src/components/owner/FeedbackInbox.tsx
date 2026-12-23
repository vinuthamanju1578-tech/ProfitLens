import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Loader2,
  Mail,
  MailCheck,
  MailOpen,
  MessageSquare,
  RefreshCw,
  Reply,
  Send,
  Trash2,
} from 'lucide-react';
import { apiRequest } from '../../services/api';
import type {
  EmailDeliveryRecord,
  FeedbackInboxResponse,
  FeedbackItem,
  FeedbackStatus,
} from '../../types';
import { formatDate } from '../../utils/format';

interface FeedbackInboxProps {
  onUnreadCountChange?: (count: number) => void;
}

function renderDeliveryBadge(delivery?: EmailDeliveryRecord) {
  if (!delivery) return null;
  if (delivery.status === 'sent') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium bg-emerald-50 text-emerald-800 border border-emerald-200 rounded-md">
        <MailCheck className="w-3 h-3" />
        Email Delivered ({delivery.provider.toUpperCase()})
      </span>
    );
  }
  if (delivery.status === 'skipped_duplicate') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium bg-blue-50 text-blue-700 border border-blue-200 rounded-md">
        <Mail className="w-3 h-3" />
        Duplicate Email Skipped
      </span>
    );
  }
  if (delivery.status === 'not_configured') {
    return (
      <span
        title={delivery.reason}
        className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium bg-amber-50 text-amber-800 border border-amber-200 rounded-md"
      >
        <AlertCircle className="w-3 h-3" />
        Email Not Configured (Saved in DB)
      </span>
    );
  }
  return (
    <span
      title={delivery.reason}
      className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium bg-rose-50 text-rose-700 border border-rose-200 rounded-md"
    >
      <AlertCircle className="w-3 h-3" />
      Email Failed (Saved in DB)
    </span>
  );
}

export function FeedbackInbox({ onUnreadCountChange }: FeedbackInboxProps) {
  const [filter, setFilter] = useState<'all' | FeedbackStatus>('all');
  const [feedbacks, setFeedbacks] = useState<FeedbackItem[]>([]);
  const [counts, setCounts] = useState({ total: 0, unread: 0, read: 0, replied: 0, resolved: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [replyOpenId, setReplyOpenId] = useState<string | null>(null);
  const [replySubjects, setReplySubjects] = useState<Record<string, string>>({});
  const [replyBodies, setReplyBodies] = useState<Record<string, string>>({});

  const loadFeedbacks = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = filter === 'all' ? '' : `?status=${filter}`;
      const res = await apiRequest<FeedbackInboxResponse>(`/api/feedback${qs}`);
      setFeedbacks(res.feedbacks);
      setCounts(res.counts);
      onUnreadCountChange?.(res.counts.unread);

      const drafts: Record<string, string> = {};
      for (const item of res.feedbacks) {
        drafts[item._id] = item.ownerNote || '';
      }
      setNoteDrafts(drafts);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load feedback messages.');
    } finally {
      setLoading(false);
    }
  }, [filter, onUnreadCountChange]);

  useEffect(() => {
    void loadFeedbacks();
  }, [loadFeedbacks]);

  const handleOpenMessage = async (item: FeedbackItem) => {
    if (expandedId === item._id) {
      setExpandedId(null);
      return;
    }
    setExpandedId(item._id);
    setNotice(null);

    if (item.status === 'unread') {
      try {
        await apiRequest<{ feedback: FeedbackItem }>(`/api/feedback/${item._id}?markRead=true`);
        await loadFeedbacks();
      } catch {
        // Non-blocking auto mark-read
      }
    }
  };

  const handleUpdate = async (
    id: string,
    payload: { status?: FeedbackStatus; ownerNote?: string }
  ) => {
    setBusyId(id);
    setError(null);
    setNotice(null);
    try {
      await apiRequest<{ feedback: FeedbackItem }>(`/api/feedback/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      await loadFeedbacks();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update feedback message.');
    } finally {
      setBusyId(null);
    }
  };

  const handleSendReply = async (item: FeedbackItem) => {
    const body = (replyBodies[item._id] || '').trim();
    const subject =
      (replySubjects[item._id] || '').trim() ||
      `Re: Your ${item.category} on ProfitLens (Business Loss Detector)`;

    if (body.length < 2) {
      setError('Please enter a reply message before sending.');
      return;
    }

    setBusyId(item._id);
    setError(null);
    setNotice(null);
    try {
      const res = await apiRequest<{
        message: string;
        feedback: FeedbackItem;
        emailDelivery: EmailDeliveryRecord;
      }>(`/api/feedback/${item._id}/reply`, {
        method: 'POST',
        body: JSON.stringify({ subject, body }),
      });

      setReplyBodies((prev) => ({ ...prev, [item._id]: '' }));
      setReplyOpenId(null);
      setNotice(
        res.emailDelivery.delivered
          ? `Reply saved and emailed to ${item.email} via ${res.emailDelivery.provider.toUpperCase()}.`
          : `${res.message}${res.emailDelivery.reason ? ` (${res.emailDelivery.reason})` : ''}`
      );
      await loadFeedbacks();
      setExpandedId(item._id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send reply.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id: string) => {
    setBusyId(id);
    setError(null);
    setNotice(null);
    try {
      await apiRequest<{ message: string }>(`/api/feedback/${id}`, {
        method: 'DELETE',
      });
      if (expandedId === id) setExpandedId(null);
      await loadFeedbacks();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete feedback message.');
    } finally {
      setBusyId(null);
    }
  };

  const statusBadgeClass = (status: FeedbackStatus) => {
    if (status === 'unread') return 'bg-blue-50 text-blue-800 border-blue-200';
    if (status === 'replied') return 'bg-indigo-50 text-indigo-800 border-indigo-200';
    if (status === 'resolved') return 'bg-emerald-50 text-emerald-800 border-emerald-200';
    return 'bg-slate-100 text-slate-700 border-slate-200';
  };

  const roleBadgeLabel = (role: FeedbackItem['senderRole']) => {
    if (role === 'public') return 'Public User';
    if (role === 'owner') return 'Business Owner';
    return 'Visitor';
  };

  return (
    <div className="space-y-6">
      {/* Header & Summary Strip */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Customer &amp; Public User Feedback Details
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Open messages, track email notification delivery, and send replies directly to the
              sender&apos;s email as &ldquo;Business Loss Detector&rdquo;.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadFeedbacks()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg">
            <p className="text-xs text-slate-500">Total Messages</p>
            <p className="text-xl font-bold font-mono-tabular text-slate-900 mt-1">
              {counts.total}
            </p>
          </div>
          <div className="p-3.5 bg-blue-50 border border-blue-200 rounded-lg">
            <p className="text-xs text-blue-700 font-medium">Unread</p>
            <p className="text-xl font-bold font-mono-tabular text-blue-900 mt-1">
              {counts.unread}
            </p>
          </div>
          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg">
            <p className="text-xs text-slate-600">Read</p>
            <p className="text-xl font-bold font-mono-tabular text-slate-900 mt-1">
              {counts.read}
            </p>
          </div>
          <div className="p-3.5 bg-indigo-50 border border-indigo-200 rounded-lg">
            <p className="text-xs text-indigo-700 font-medium">Replied</p>
            <p className="text-xl font-bold font-mono-tabular text-indigo-900 mt-1">
              {counts.replied}
            </p>
          </div>
          <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-lg col-span-2 sm:col-span-1">
            <p className="text-xs text-emerald-700 font-medium">Resolved</p>
            <p className="text-xl font-bold font-mono-tabular text-emerald-900 mt-1">
              {counts.resolved}
            </p>
          </div>
        </div>

        {/* Filter Tabs */}
        <div className="flex flex-wrap gap-2 pt-1">
          {(
            [
              { id: 'all', label: `All (${counts.total})` },
              { id: 'unread', label: `Unread (${counts.unread})` },
              { id: 'read', label: `Read (${counts.read})` },
              { id: 'replied', label: `Replied (${counts.replied})` },
              { id: 'resolved', label: `Resolved (${counts.resolved})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                filter === tab.id
                  ? 'bg-blue-700 text-white border-blue-700'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-700 font-medium">
          {error}
        </div>
      )}

      {notice && (
        <div className="p-3 bg-blue-50 border border-blue-200 rounded-xl text-xs text-blue-900 font-medium">
          {notice}
        </div>
      )}

      {/* Message List */}
      {loading ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 flex items-center justify-center gap-2 text-sm text-slate-600">
          <Loader2 className="w-4 h-4 animate-spin text-blue-700" />
          Loading feedback details...
        </div>
      ) : feedbacks.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2">
          <MessageSquare className="w-8 h-8 text-slate-400 mx-auto" />
          <p className="text-sm font-semibold text-slate-800">
            {filter === 'all' ? 'No feedback or contact messages yet' : `No ${filter} messages`}
          </p>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            When Public Users or visitors submit a message in the Contact &amp; Feedback section on
            the Home page, every detail will appear here for you to review and reply.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {feedbacks.map((item) => {
            const isBusy = busyId === item._id;
            const isExpanded = expandedId === item._id;
            const isReplyOpen = replyOpenId === item._id;
            const replies = item.replies || [];

            return (
              <div
                key={item._id}
                className={`bg-white border rounded-xl p-5 space-y-4 ${
                  item.status === 'unread' ? 'border-blue-300 shadow-sm' : 'border-slate-200'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => void handleOpenMessage(item)}
                    className="space-y-1 text-left flex-1 min-w-0 cursor-pointer"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-bold text-slate-900">{item.name}</h3>
                      <span className="px-2 py-0.5 text-[11px] font-medium bg-slate-100 text-slate-700 rounded-md">
                        {roleBadgeLabel(item.senderRole)}
                      </span>
                      <span className="px-2 py-0.5 text-[11px] font-medium bg-blue-50 text-blue-700 rounded-md">
                        {item.category}
                      </span>
                      {replies.length > 0 && (
                        <span className="px-2 py-0.5 text-[11px] font-medium bg-indigo-50 text-indigo-700 rounded-md">
                          {replies.length} {replies.length === 1 ? 'reply' : 'replies'}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-600">
                      {item.email} · {formatDate(item.createdAt)}
                    </p>
                    {!isExpanded && (
                      <p className="text-xs text-slate-700 line-clamp-2 pt-1">{item.message}</p>
                    )}
                  </button>

                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`px-2.5 py-1 text-xs font-semibold rounded-md border capitalize ${statusBadgeClass(
                        item.status
                      )}`}
                    >
                      {item.status}
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleOpenMessage(item)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
                    >
                      {isExpanded ? (
                        <>
                          <ChevronUp className="w-3.5 h-3.5" />
                          Close
                        </>
                      ) : (
                        <>
                          <ChevronDown className="w-3.5 h-3.5" />
                          Open
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {isExpanded && (
                  <>
                    <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-800 whitespace-pre-wrap leading-relaxed">
                      {item.message}
                    </div>

                    {/* Owner Email Notification Status */}
                    {item.notificationEmail && (
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-600">
                        <span className="font-semibold text-slate-700">Owner Alert Email:</span>
                        {renderDeliveryBadge(item.notificationEmail)}
                        {item.notificationEmail.recipient && (
                          <span className="text-slate-500">
                            to {item.notificationEmail.recipient}
                          </span>
                        )}
                        {item.notificationEmail.reason &&
                          item.notificationEmail.status !== 'sent' && (
                            <span className="text-slate-500">
                              — {item.notificationEmail.reason}
                            </span>
                          )}
                      </div>
                    )}

                    {/* Reply History */}
                    {replies.length > 0 && (
                      <div className="space-y-2.5 pt-2 border-t border-slate-100">
                        <p className="text-xs font-bold text-slate-800">
                          Reply History ({replies.length})
                        </p>
                        <div className="space-y-2">
                          {replies.map((rep, rIdx) => (
                            <div
                              key={rep._id || rIdx}
                              className="p-3 bg-indigo-50/60 border border-indigo-200 rounded-lg space-y-1.5"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="text-xs">
                                  <span className="font-semibold text-slate-900">
                                    {rep.ownerName}
                                  </span>{' '}
                                  <span className="text-slate-500">
                                    → {item.email} · {formatDate(rep.createdAt)}
                                  </span>
                                </div>
                                {renderDeliveryBadge(rep.emailDelivery)}
                              </div>
                              <p className="text-xs font-semibold text-slate-700">
                                Subject: {rep.subject}
                              </p>
                              <p className="text-xs text-slate-800 whitespace-pre-wrap leading-relaxed">
                                {rep.body}
                              </p>
                              {rep.emailDelivery.reason && rep.emailDelivery.status !== 'sent' && (
                                <p className="text-[11px] text-amber-800">
                                  Note: {rep.emailDelivery.reason}
                                </p>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Reply Composer */}
                    {isReplyOpen && (
                      <div className="p-4 bg-slate-50 border border-blue-200 rounded-lg space-y-3">
                        <div className="flex items-center justify-between">
                          <p className="text-xs font-bold text-slate-900">
                            Reply to {item.name} ({item.email})
                          </p>
                          <button
                            type="button"
                            onClick={() => setReplyOpenId(null)}
                            className="text-xs text-slate-500 hover:text-slate-800 cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-slate-700 mb-1">
                            Email Subject
                          </label>
                          <input
                            type="text"
                            value={
                              replySubjects[item._id] ??
                              `Re: Your ${item.category} on ProfitLens (Business Loss Detector)`
                            }
                            onChange={(e) =>
                              setReplySubjects((prev) => ({
                                ...prev,
                                [item._id]: e.target.value,
                              }))
                            }
                            className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-slate-700 mb-1">
                            Reply Message *
                          </label>
                          <textarea
                            rows={3}
                            value={replyBodies[item._id] ?? ''}
                            onChange={(e) =>
                              setReplyBodies((prev) => ({
                                ...prev,
                                [item._id]: e.target.value,
                              }))
                            }
                            placeholder={`Write your response to ${item.name}...`}
                            className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                          />
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[11px] text-slate-500">
                            Saved in MongoDB and sent via configured email service as &ldquo;Business
                            Loss Detector&rdquo;.
                          </span>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleSendReply(item)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white rounded-lg cursor-pointer"
                          >
                            {isBusy ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Send className="w-3.5 h-3.5" />
                            )}
                            {isBusy ? 'Sending...' : 'Send Reply'}
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Internal Owner Note & Actions */}
                    <div className="pt-2 border-t border-slate-100 space-y-3">
                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          type="text"
                          value={noteDrafts[item._id] ?? ''}
                          onChange={(e) =>
                            setNoteDrafts((prev) => ({ ...prev, [item._id]: e.target.value }))
                          }
                          placeholder="Add internal follow-up note (optional, not emailed)..."
                          className="flex-1 px-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                        />
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            void handleUpdate(item._id, {
                              ownerNote: noteDrafts[item._id] ?? '',
                              status: item.status === 'unread' ? 'read' : item.status,
                            })
                          }
                          className="px-3 py-1.5 text-xs font-semibold bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white rounded-lg cursor-pointer shrink-0"
                        >
                          Save Note
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              setReplyOpenId(isReplyOpen ? null : item._id)
                            }
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-blue-700 hover:bg-blue-800 text-white rounded-lg cursor-pointer"
                          >
                            <Reply className="w-3.5 h-3.5" />
                            {isReplyOpen ? 'Hide Reply Box' : 'Reply by Email'}
                          </button>
                          {item.status !== 'read' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleUpdate(item._id, { status: 'read' })}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg cursor-pointer"
                            >
                              <MailOpen className="w-3.5 h-3.5" />
                              Mark as Read
                            </button>
                          )}
                          {item.status !== 'unread' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleUpdate(item._id, { status: 'unread' })}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-blue-50 hover:bg-blue-100 text-blue-800 rounded-lg cursor-pointer"
                            >
                              <Mail className="w-3.5 h-3.5" />
                              Mark Unread
                            </button>
                          )}
                          {item.status !== 'resolved' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleUpdate(item._id, { status: 'resolved' })}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-emerald-50 hover:bg-emerald-100 text-emerald-800 rounded-lg cursor-pointer"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Mark Resolved
                            </button>
                          )}
                        </div>

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleDelete(item._id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50 rounded-lg cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Delete
                        </button>
                      </div>
                    </div>
                  </>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
