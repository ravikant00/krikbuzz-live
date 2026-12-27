import { logger } from '../config/logger.js';
import { Match } from '../models/Match.js';
import { formatOvers } from '../utils/scoring.js';
import { defaultGroqClient } from './groqClient.js';

const SUMMARY_SYSTEM_PROMPT = `You are a cricket statistician. Given verified completed innings statistics JSON, return EXACTLY 3 concise factual highlights as a JSON object:
{"highlights": ["Highlight 1", "Highlight 2", "Highlight 3"]}
Rules:
1. Use ONLY supplied numbers and player names.
2. Never invent shot descriptions, records, or unsupported events.
3. Each highlight must be a single short sentence.`;

/**
 * Generates EXACTLY 3 deterministic, verified highlights directly from stored innings stats.
 */
export function buildDeterministicInningsHighlights(inningsRecord) {
  const batting = [...(inningsRecord.battingStats || [])].sort(
    (a, b) => b.runs - a.runs || a.balls - b.balls
  );
  const bowling = [...(inningsRecord.bowlingStats || [])].sort(
    (a, b) => b.wickets - a.wickets || a.runsConceded - b.runsConceded
  );

  const totalFours = batting.reduce((s, b) => s + (b.fours || 0), 0);
  const totalSixes = batting.reduce((s, b) => s + (b.sixes || 0), 0);

  const highlights = [];

  // Highlight 1: Highest-scoring batter
  if (batting.length > 0) {
    const top = batting[0];
    highlights.push(
      `Top batter: ${top.name} scored ${top.runs} run${top.runs === 1 ? '' : 's'} off ${top.balls} ball${top.balls === 1 ? '' : 's'} (${top.fours} four${top.fours === 1 ? '' : 's'}, ${top.sixes} six${top.sixes === 1 ? '' : 'es'}).`
    );
  } else {
    highlights.push(
      `${inningsRecord.battingTeam} posted ${inningsRecord.runs}/${inningsRecord.wickets} in ${inningsRecord.overs} overs.`
    );
  }

  // Highlight 2: Most successful bowler
  if (bowling.length > 0 && bowling[0].wickets > 0) {
    const best = bowling[0];
    highlights.push(
      `Top bowler: ${best.name} took ${best.wickets} wicket${best.wickets === 1 ? '' : 's'} for ${best.runsConceded} run${best.runsConceded === 1 ? '' : 's'} in ${formatOvers(best.legalBalls)} overs.`
    );
  } else if (bowling.length > 0) {
    const eco = [...bowling].sort((a, b) => a.runsConceded - b.runsConceded)[0];
    highlights.push(
      `Tightest spell: ${eco.name} conceded ${eco.runsConceded} run${eco.runsConceded === 1 ? '' : 's'} in ${formatOvers(eco.legalBalls)} overs.`
    );
  } else {
    highlights.push(
      `${inningsRecord.bowlingTeam} conceded ${inningsRecord.runs} runs at ${Number(inningsRecord.runRate || 0).toFixed(2)} per over.`
    );
  }

  // Highlight 3: Team scoring achievement / boundary count or match result
  if (inningsRecord.result) {
    highlights.push(
      `${inningsRecord.result} (${totalFours} fours and ${totalSixes} sixes in the innings).`
    );
  } else {
    highlights.push(
      `${inningsRecord.battingTeam} finished on ${inningsRecord.runs}/${inningsRecord.wickets} (${inningsRecord.overs} ov, RR ${Number(inningsRecord.runRate || 0).toFixed(2)}) with ${totalFours} fours and ${totalSixes} sixes.`
    );
  }

  return highlights.slice(0, 3);
}

/**
 * Generates an innings summary asynchronously (never blocks next innings or simulator).
 * Persists the 3 factual highlights on Match.previousInnings and invokes onReady callback.
 */
export function createInningsSummaryService({
  groqClient = defaultGroqClient,
  onSummaryReady = () => {},
} = {}) {
  async function generateHighlights(inningsRecord) {
    const deterministic = buildDeterministicInningsHighlights(inningsRecord);

    if (!groqClient.isConfigured()) {
      return { highlights: deterministic, source: 'fallback' };
    }

    try {
      const raw = await groqClient.chatCompletion({
        messages: [
          { role: 'system', content: SUMMARY_SYSTEM_PROMPT },
          {
            role: 'user',
            content: JSON.stringify({
              battingTeam: inningsRecord.battingTeam,
              bowlingTeam: inningsRecord.bowlingTeam,
              runs: inningsRecord.runs,
              wickets: inningsRecord.wickets,
              overs: inningsRecord.overs,
              runRate: inningsRecord.runRate,
              result: inningsRecord.result,
              topBatters: [...(inningsRecord.battingStats || [])]
                .sort((a, b) => b.runs - a.runs)
                .slice(0, 3),
              topBowlers: [...(inningsRecord.bowlingStats || [])]
                .sort((a, b) => b.wickets - a.wickets || a.runsConceded - b.runsConceded)
                .slice(0, 3),
            }),
          },
        ],
        temperature: 0.1,
        maxTokens: 450,
        responseFormat: { type: 'json_object' },
      });

      const parsed = JSON.parse(raw);
      const list = Array.isArray(parsed?.highlights)
        ? parsed.highlights.filter((s) => typeof s === 'string' && s.trim().length >= 8).map((s) => s.trim())
        : [];

      if (list.length !== 3) {
        return { highlights: deterministic, source: 'fallback' };
      }

      // Reject hallucinated numbers not present in verified innings stats
      const allowedNums = new Set(
        (JSON.stringify(inningsRecord).match(/\d+(?:\.\d+)?/g) || []).map(Number)
      );
      const outNums = (list.join(' ').match(/\d+(?:\.\d+)?/g) || []).map(Number);
      if (outNums.some((n) => !allowedNums.has(n))) {
        return { highlights: deterministic, source: 'fallback' };
      }

      return { highlights: list, source: 'ai' };
    } catch (err) {
      logger.warn('AI innings summary failed; using deterministic highlights', {
        globalInnings: inningsRecord.globalInnings,
        error: err.message,
      });
      return { highlights: deterministic, source: 'fallback' };
    }
  }

  async function processCompletedInnings(matchId, inningsRecord) {
    const { highlights, source } = await generateHighlights(inningsRecord);

    await Match.findOneAndUpdate(
      {
        matchId,
        'previousInnings.globalInnings': inningsRecord.globalInnings,
      },
      {
        $set: {
          'previousInnings.$.summary': highlights,
        },
      }
    ).catch((err) => {
      logger.warn('Failed to persist innings summary', { matchId, error: err.message });
    });

    const payload = {
      type: 'innings_summary',
      matchId,
      innings: inningsRecord.innings,
      globalInnings: inningsRecord.globalInnings,
      matchCycle: inningsRecord.matchCycle,
      battingTeam: inningsRecord.battingTeam,
      runs: inningsRecord.runs,
      wickets: inningsRecord.wickets,
      overs: inningsRecord.overs,
      runRate: inningsRecord.runRate,
      result: inningsRecord.result,
      summary: highlights,
      source,
    };

    onSummaryReady(payload);
    return payload;
  }

  function enqueueInningsSummary(matchId, inningsRecord) {
    // Fire asynchronously outside simulator critical path
    setImmediate(() => {
      processCompletedInnings(matchId, inningsRecord).catch((err) => {
        logger.error('Async innings summary task crashed', { matchId, error: err.message });
      });
    });
  }

  return { generateHighlights, processCompletedInnings, enqueueInningsSummary };
}
