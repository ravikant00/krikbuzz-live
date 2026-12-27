import { ChatMessage } from '../models/ChatMessage.js';
import { Match } from '../models/Match.js';
import { AppError } from '../utils/errors.js';
import { sanitizePlainText } from '../utils/sanitize.js';
import { moderationService as defaultModerationService } from './moderation.service.js';

export function createChatService({ moderationService = defaultModerationService } = {}) {
  async function postMessage({ matchId, user, rawText }) {
    const matchExists = await Match.exists({ matchId });
    if (!matchExists) {
      throw new AppError(404, `Match '${matchId}' not found`);
    }

    const sanitizedText = sanitizePlainText(rawText);
    if (!sanitizedText) {
      throw new AppError(400, 'Message cannot be empty or contain only markup');
    }
    if (sanitizedText.length > 500) {
      throw new AppError(400, 'Message must not exceed 500 characters');
    }

    const moderation = await moderationService.moderateMessage(sanitizedText);
    if (!moderation.allowed) {
      return {
        accepted: false,
        reason: moderation.reason || 'Message rejected by moderation',
      };
    }

    const created = await ChatMessage.create({
      matchId,
      userId: user.id,
      userName: user.name,
      text: sanitizedText,
      moderationStatus: 'approved',
      moderationSource: moderation.source === 'deterministic+ai' ? 'deterministic+ai' : 'ai',
    });

    return {
      accepted: true,
      message: created.toJSON(),
    };
  }

  async function getRecentMessages(matchId, { limit = 50 } = {}) {
    const matchExists = await Match.exists({ matchId });
    if (!matchExists) {
      throw new AppError(404, `Match '${matchId}' not found`);
    }

    const boundedLimit = Math.min(100, Math.max(1, Number(limit) || 50));
    const docs = await ChatMessage.find({ matchId, moderationStatus: 'approved' })
      .sort({ createdAt: -1 })
      .limit(boundedLimit)
      .lean();

    return docs.reverse().map((doc) => ({
      id: doc._id.toString(),
      matchId: doc.matchId,
      userId: doc.userId.toString(),
      userName: doc.userName,
      text: doc.text,
      moderationStatus: doc.moderationStatus,
      createdAt: doc.createdAt,
    }));
  }

  return { postMessage, getRecentMessages };
}

export const chatService = createChatService();
