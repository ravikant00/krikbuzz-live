import { aiService as defaultAiService } from '../services/ai.service.js';

export function createAskController({ aiService = defaultAiService } = {}) {
  return {
    async ask(req, res, next) {
      try {
        const { question } = req.validatedBody;
        const result = await aiService.askMatch({
          matchId: req.params.id,
          question,
        });
        // Exact required response contract: { "answer": "..." }
        return res.status(200).json({ answer: result.answer });
      } catch (err) {
        return next(err);
      }
    },
  };
}
