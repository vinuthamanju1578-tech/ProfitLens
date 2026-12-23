import crypto from 'crypto';
import type { Response } from 'express';
import {
  Feedback,
  FEEDBACK_CATEGORIES,
  type FeedbackCategory,
  type FeedbackStatus,
  type IEmailDeliveryRecord,
} from '../models/Feedback.ts';
import { User } from '../models/User.ts';
import type { AuthenticatedRequest } from '../middleware/authMiddleware.ts';
import {
  SENDER_DISPLAY_NAME,
  sendFeedbackReplyEmail,
  sendOwnerFeedbackNotificationEmail,
} from '../services/emailService.ts';
import { isValidObjectId, safeString, validateEmail } from '../utils/validation.ts';

const DUPLICATE_NOTIFICATION_WINDOW_MS = 5 * 60 * 1000;

function computeFeedbackDedupeKey(email: string, category: string, message: string): string {
  const normalized = `${email.trim().toLowerCase()}|${category.trim().toLowerCase()}|${message
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')}`;
  return crypto.createHash('sha256').update(normalized).digest('hex');
}

async function resolveOwnerNotificationRecipient(): Promise<string | null> {
  const configured = process.env.OWNER_NOTIFICATION_EMAIL?.trim().toLowerCase();
  if (configured && validateEmail(configured)) {
    return configured;
  }

  const primaryOwner = await User.findOne({
    role: 'owner',
    isDemo: { $ne: true },
  })
    .sort({ createdAt: 1 })
    .select('email')
    .lean();

  if (primaryOwner?.email && validateEmail(primaryOwner.email)) {
    return primaryOwner.email.toLowerCase();
  }

  const anyOwner = await User.findOne({ role: 'owner' })
    .sort({ createdAt: 1 })
    .select('email')
    .lean();

  if (anyOwner?.email && validateEmail(anyOwner.email)) {
    return anyOwner.email.toLowerCase();
  }

  return null;
}

export async function submitFeedback(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const name = safeString(req.body?.name, 120);
    const email = safeString(req.body?.email, 160).toLowerCase();
    const message = safeString(req.body?.message, 2000);
    const rawCategory = safeString(req.body?.category, 60);
    const category: FeedbackCategory = (FEEDBACK_CATEGORIES as readonly string[]).includes(rawCategory)
      ? (rawCategory as FeedbackCategory)
      : 'Feedback';

    if (name.length < 2) {
      res.status(400).json({ error: 'Please enter your name (at least 2 characters).' });
      return;
    }
    if (!validateEmail(email)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    if (message.length < 10) {
      res.status(400).json({ error: 'Please include a brief message (at least 10 characters).' });
      return;
    }

    const senderRole =
      req.user?.role === 'owner' ? 'owner' : req.user?.role === 'public' ? 'public' : 'guest';
    const dedupeKey = computeFeedbackDedupeKey(email, category, message);
    const windowStart = new Date(Date.now() - DUPLICATE_NOTIFICATION_WINDOW_MS);

    const recentDuplicate = await Feedback.findOne({
      dedupeKey,
      createdAt: { $gte: windowStart },
      'notificationEmail.status': { $in: ['sent', 'skipped_duplicate'] },
    })
      .select('_id')
      .lean();

    // Always persist submitted message in MongoDB first
    const feedback = await Feedback.create({
      userId: req.user?._id,
      senderRole,
      name,
      email,
      category,
      message,
      status: 'unread',
      dedupeKey,
    });

    let notificationRecord: IEmailDeliveryRecord;

    if (recentDuplicate) {
      notificationRecord = {
        delivered: false,
        status: 'skipped_duplicate',
        provider: 'none',
        senderDisplayName: SENDER_DISPLAY_NAME,
        reason: 'Duplicate message notification suppressed within the 5-minute deduplication window.',
        attemptedAt: new Date(),
      };
    } else {
      const ownerRecipient = await resolveOwnerNotificationRecipient();
      if (!ownerRecipient) {
        notificationRecord = {
          delivered: false,
          status: 'not_configured',
          provider: 'none',
          senderDisplayName: SENDER_DISPLAY_NAME,
          reason: 'No business owner email address is configured to receive notifications.',
          attemptedAt: new Date(),
        };
      } else {
        const sendResult = await sendOwnerFeedbackNotificationEmail({
          ownerEmail: ownerRecipient,
          senderName: name,
          senderEmail: email,
          category,
          message,
          submittedAt: feedback.createdAt,
          feedbackId: String(feedback._id),
        });

        notificationRecord = {
          delivered: sendResult.delivered,
          status: sendResult.status,
          provider: sendResult.provider,
          senderDisplayName: sendResult.senderDisplayName,
          recipient: ownerRecipient,
          messageId: sendResult.messageId,
          reason: sendResult.reason,
          attemptedAt: new Date(),
        };
      }
    }

    feedback.notificationEmail = notificationRecord;
    await feedback.save();

    const responseMessage = notificationRecord.delivered
      ? 'Message saved in database and email notification sent to the business owner.'
      : notificationRecord.status === 'skipped_duplicate'
        ? 'Message saved in database. Duplicate email notification was skipped.'
        : notificationRecord.status === 'not_configured'
          ? 'Message saved in the owner inbox database. Email notification is not currently configured on this server.'
          : 'Message saved in the owner inbox database, but email notification delivery failed.';

    res.status(201).json({
      message: responseMessage,
      feedback,
      emailNotification: notificationRecord,
    });
  } catch (error) {
    console.error('[submitFeedback]', error);
    res.status(500).json({ error: 'Unable to submit feedback message right now.' });
  }
}

export async function listOwnerFeedback(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const statusFilter = safeString(req.query?.status, 20);
    const filter: Record<string, unknown> = {};
    if (
      statusFilter === 'unread' ||
      statusFilter === 'read' ||
      statusFilter === 'replied' ||
      statusFilter === 'resolved'
    ) {
      filter.status = statusFilter;
    }

    const [items, total, unreadCount, readCount, repliedCount, resolvedCount] = await Promise.all([
      Feedback.find(filter).sort({ createdAt: -1 }).limit(200),
      Feedback.countDocuments(),
      Feedback.countDocuments({ status: 'unread' }),
      Feedback.countDocuments({ status: 'read' }),
      Feedback.countDocuments({ status: 'replied' }),
      Feedback.countDocuments({ status: 'resolved' }),
    ]);

    res.json({
      feedbacks: items,
      counts: {
        total,
        unread: unreadCount,
        read: readCount,
        replied: repliedCount,
        resolved: resolvedCount,
      },
    });
  } catch (error) {
    console.error('[listOwnerFeedback]', error);
    res.status(500).json({ error: 'Failed to load feedback messages.' });
  }
}

export async function getFeedbackById(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const id = String(req.params.id || '');
    if (!isValidObjectId(id)) {
      res.status(400).json({ error: 'Invalid feedback ID.' });
      return;
    }

    const item = await Feedback.findById(id);
    if (!item) {
      res.status(404).json({ error: 'Feedback message not found.' });
      return;
    }

    const shouldMarkRead = req.query?.markRead === 'true';
    if (shouldMarkRead && item.status === 'unread') {
      item.status = 'read';
      item.readAt = new Date();
      await item.save();
    }

    res.json({ feedback: item });
  } catch (error) {
    console.error('[getFeedbackById]', error);
    res.status(500).json({ error: 'Failed to load feedback message.' });
  }
}

export async function replyToFeedback(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    const id = String(req.params.id || '');
    if (!isValidObjectId(id)) {
      res.status(400).json({ error: 'Invalid feedback ID.' });
      return;
    }

    const body = safeString(req.body?.body, 3000);
    if (body.length < 2) {
      res.status(400).json({ error: 'Please enter a reply message (at least 2 characters).' });
      return;
    }

    const existing = await Feedback.findById(id);
    if (!existing) {
      res.status(404).json({ error: 'Feedback message not found.' });
      return;
    }

    const rawSubject = safeString(req.body?.subject, 200);
    const subject = rawSubject || `Re: Your ${existing.category} — ${SENDER_DISPLAY_NAME}`;

    const sendResult = await sendFeedbackReplyEmail({
      toEmail: existing.email,
      recipientName: existing.name,
      ownerName: req.user.name,
      ownerEmail: req.user.email,
      subject,
      replyBody: body,
      originalMessage: existing.message,
      category: existing.category,
    });

    const emailDelivery: IEmailDeliveryRecord = {
      delivered: sendResult.delivered,
      status: sendResult.status,
      provider: sendResult.provider,
      senderDisplayName: sendResult.senderDisplayName,
      recipient: existing.email,
      messageId: sendResult.messageId,
      reason: sendResult.reason,
      attemptedAt: new Date(),
    };

    const now = new Date();
    existing.replies.push({
      ownerId: req.user._id,
      ownerName: req.user.name,
      ownerEmail: req.user.email,
      subject,
      body,
      sentAt: now,
      emailDelivery,
    });

    if (!existing.readAt) existing.readAt = now;
    existing.repliedAt = now;
    if (existing.status !== 'resolved') {
      existing.status = 'replied';
    }

    await existing.save();

    const responseMessage = emailDelivery.delivered
      ? `Reply saved and emailed to ${existing.email}.`
      : emailDelivery.status === 'not_configured'
        ? 'Reply saved in MongoDB. Outbound email is not configured on this server, so no email was dispatched.'
        : 'Reply saved in MongoDB, but outbound email delivery failed.';

    res.status(201).json({
      message: responseMessage,
      feedback: existing,
      emailDelivery,
    });
  } catch (error) {
    console.error('[replyToFeedback]', error);
    res.status(500).json({ error: 'Failed to send reply.' });
  }
}

export async function updateFeedbackStatus(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const id = String(req.params.id || '');
    if (!isValidObjectId(id)) {
      res.status(400).json({ error: 'Invalid feedback ID.' });
      return;
    }

    const existing = await Feedback.findById(id);
    if (!existing) {
      res.status(404).json({ error: 'Feedback message not found.' });
      return;
    }

    if (req.body?.status !== undefined) {
      const nextStatus = safeString(req.body.status, 20) as FeedbackStatus;
      if (
        nextStatus !== 'unread' &&
        nextStatus !== 'read' &&
        nextStatus !== 'replied' &&
        nextStatus !== 'resolved'
      ) {
        res.status(400).json({ error: 'Invalid feedback status.' });
        return;
      }
      existing.status = nextStatus;
      const now = new Date();
      if (nextStatus === 'read' && !existing.readAt) existing.readAt = now;
      if (nextStatus === 'replied' && !existing.repliedAt) existing.repliedAt = now;
      if (nextStatus === 'resolved') existing.resolvedAt = now;
    }

    if (req.body?.ownerNote !== undefined) {
      existing.ownerNote = safeString(req.body.ownerNote, 1000) || undefined;
    }

    await existing.save();
    res.json({ feedback: existing });
  } catch (error) {
    console.error('[updateFeedbackStatus]', error);
    res.status(500).json({ error: 'Failed to update feedback status.' });
  }
}

export async function deleteFeedback(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const id = String(req.params.id || '');
    if (!isValidObjectId(id)) {
      res.status(400).json({ error: 'Invalid feedback ID.' });
      return;
    }

    const deleted = await Feedback.findByIdAndDelete(id);
    if (!deleted) {
      res.status(404).json({ error: 'Feedback message not found.' });
      return;
    }

    res.json({ message: 'Feedback entry deleted.' });
  } catch (error) {
    console.error('[deleteFeedback]', error);
    res.status(500).json({ error: 'Failed to delete feedback entry.' });
  }
}
