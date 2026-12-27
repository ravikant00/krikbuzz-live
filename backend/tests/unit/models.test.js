import { describe, expect, it } from 'vitest';
import { Ball, ChatMessage, Match, Prediction, User } from '../../src/models/index.js';

describe('Phase 2 — Mongoose model schemas and indexes', () => {
  it('User model defaults role to fan and strips passwordHash from JSON', async () => {
    const user = new User({
      name: '  Arjun Fan  ',
      email: '  FAN@Example.COM ',
      passwordHash: '$2b$10$secretHashValue',
    });

    await expect(user.validate()).resolves.toBeUndefined();
    expect(user.role).toBe('fan');
    expect(user.email).toBe('fan@example.com');
    expect(user.name).toBe('Arjun Fan');

    const json = user.toJSON();
    expect(json.passwordHash).toBeUndefined();
    expect(json.id).toBeDefined();
    expect(user.toPublicJSON()).not.toHaveProperty('passwordHash');
  });

  it('Match model supports literal string matchId "demo"', async () => {
    const match = new Match({
      matchId: 'demo',
      title: 'Mumbai Mavericks vs Delhi Titans',
      teamA: { name: 'Mumbai Mavericks', shortName: 'MM', players: ['A'] },
      teamB: { name: 'Delhi Titans', shortName: 'DT', players: ['B'] },
      battingTeam: 'Mumbai Mavericks',
      bowlingTeam: 'Delhi Titans',
      striker: 'A',
      nonStriker: 'A2',
      currentBowler: 'B',
    });

    await expect(match.validate()).resolves.toBeUndefined();
    expect(match.matchId).toBe('demo');
    expect(match.lastSeq).toBe(0);
    expect(match.currentOver).toBe(1);
    expect(match.currentOverStarted).toBe(false);
  });

  it('Ball model defines unique compound index { matchId: 1, seq: 1 }', () => {
    const indexes = Ball.schema.indexes();
    const hasUniqueSeqIndex = indexes.some(
      ([fields, opts]) => fields.matchId === 1 && fields.seq === 1 && opts?.unique === true
    );
    expect(hasUniqueSeqIndex).toBe(true);
  });

  it('Prediction model enforces valid buckets and unique { userId, matchId, innings, over } index', async () => {
    const indexes = Prediction.schema.indexes();
    const hasUniquePredIndex = indexes.some(
      ([fields, opts]) =>
        fields.userId === 1 &&
        fields.matchId === 1 &&
        fields.innings === 1 &&
        fields.over === 1 &&
        opts?.unique === true
    );
    expect(hasUniquePredIndex).toBe(true);

    const invalid = new Prediction({
      userId: '507f1f77bcf86cd799439011',
      userName: 'Fan',
      matchId: 'demo',
      innings: 1,
      displayInnings: 1,
      matchCycle: 1,
      over: 2,
      bucket: '99+',
    });
    await expect(invalid.validate()).rejects.toThrow();
  });

  it('ChatMessage model defines matchId + createdAt descending index', () => {
    const indexes = ChatMessage.schema.indexes();
    const hasChatIndex = indexes.some(
      ([fields]) => fields.matchId === 1 && fields.createdAt === -1
    );
    expect(hasChatIndex).toBe(true);
  });
});
