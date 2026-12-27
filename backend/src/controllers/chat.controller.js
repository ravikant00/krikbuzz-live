import { chatService as defaultChatService } from '../services/chat.service.js';

export function createChatController({
  chatService = defaultChatService,
  broadcast = () => {},
} = {}) {
  return {
    async post(req, res, next) {
      try {
        const result = await chatService.postMessage({
          matchId: req.params.id,
          user: req.user,
          rawText: req.validatedBody.text,
        });

        if (!result.accepted) {
          // Required HTTP 422 response contract for abusive/blocked messages
          return res.status(422).json({
            allowed: false,
            reason: result.reason,
          });
        }

        broadcast(req.params.id, {
          type: 'chat',
          matchId: req.params.id,
          message: result.message,
        });

        return res.status(201).json({ message: result.message });
      } catch (err) {
        return next(err);
      }
    },

    async history(req, res, next) {
      try {
        const limit = Number(req.query.limit) || 50;
        const messages = await chatService.getRecentMessages(req.params.id, { limit });
        return res.status(200).json({ messages });
      } catch (err) {
        return next(err);
      }
    },
  };
}
