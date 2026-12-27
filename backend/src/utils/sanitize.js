/**
 * Deterministic sanitization and abuse screening helpers.
 * Never allows HTML/script injection into stored chat history.
 */
export function sanitizePlainText(input) {
  return String(input ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/<[^>]*>/g, '')
    .replace(/[<>]/g, '')
    .trim();
}

// Early deterministic screening for common English, Hindi, and Hinglish abusive words/phrases.
// Works alongside Groq AI moderation (fail-closed) — never replaces AI moderation when configured.
const BLOCKED_PATTERNS = [
  // English severe abuse / harassment / threats
  /\b(fuck|fucking|fucker|motherfucker|bitch|asshole|bastard|dickhead|slut|whore|cunt)\b/i,
  /\b(kill\s+yourself|i\s+will\s+kill\s+you|go\s+die|rape|terrorist\s+scum)\b/i,
  /\b(nigger|faggot|retard)\b/i,
  // Common Hindi / Hinglish abuse (transliterated + Devanagari)
  /\b(madarchod|mc|bhenchod|bc|behenchod|chutiya|chut|bhosdike|bsdk|harami|kamina|kutte|kutta|gandu|randi|lodu|laude|saala|sala\s+kutta)\b/i,
  /(मादरचोद|बहनचोद|चूतिया|भोसड़ीके|हरामी|कमीना|रंडी|गांडू)/,
];

export function runDeterministicAbuseCheck(text) {
  const normalized = String(text ?? '')
    .toLowerCase()
    .replace(/[\.\-\_\*]+/g, ' ')
    .replace(/[@4]/g, 'a')
    .replace(/0/g, 'o')
    .replace(/1/g, 'i')
    .replace(/3/g, 'e');

  for (const pattern of BLOCKED_PATTERNS) {
    if (pattern.test(text) || pattern.test(normalized)) {
      return {
        flagged: true,
        reason: 'Abusive or inappropriate language detected',
      };
    }
  }

  return { flagged: false, reason: null };
}
