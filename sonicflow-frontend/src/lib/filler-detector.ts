/**
 * Live, context-aware disfluency detection — a port of the backend's
 * app/intelligence/speech/fillers.py so live counts agree with the final
 * analysis. Keep the two in sync when changing rules.
 *
 * The browser's speech recogniser rarely emits punctuation, so callers should
 * pass one utterance at a time: the start of each utterance is treated as a
 * clause boundary, which is where most filler rules key off.
 */

export type DisfluencyKind = "vocal" | "verbal" | "vague" | "hedge" | "repetition";

export interface Disfluency {
  word: string;
  kind: DisfluencyKind;
  /** Token index within the analysed text. */
  index: number;
  length: number;
}

const VOCAL_RE = /^(u+m+|u+h+m*|e+r+m+|er|a+h+|h+m+|m+h+m+|mm+)$/;

const LIKE_REAL_PREV = new Set([
  "i", "you", "we", "they", "he", "she", "would", "do", "does", "did", "don't", "doesn't", "didn't",
  "really", "also", "to", "not", "looks", "look", "looked", "looking", "sounds", "sound", "sounded",
  "seems", "seem", "seemed", "feel", "feels", "felt", "something", "anything", "nothing", "things",
  "more", "less", "much", "just", "exactly", "people", "i'd", "you'd", "we'd", "they'd", "most",
  "least", "taste", "tastes", "smell", "smells", "act", "acts", "acted",
]);
const BE_VERBS = new Set(["was", "is", "were", "am", "are", "be", "been", "it's", "i'm", "he's", "she's", "that's", "they're", "we're", "you're"]);
const PRONOUNS = new Set(["i", "you", "he", "she", "we", "they", "it", "this", "that", "oh", "no", "yes", "what"]);
const YOU_KNOW_OBJECTS = new Set([
  "what", "how", "that", "where", "when", "why", "who", "whom", "whether", "if", "about", "him", "her",
  "them", "it", "this", "these", "those", "the", "a", "an", "my", "your", "his", "their", "our",
  "someone", "somebody", "anything", "something", "everything", "nothing", "me", "us", "each", "which",
]);
const YOU_KNOW_REAL_PREV = new Set(["do", "did", "don't", "didn't", "if", "as", "would", "you'd", "will", "to", "let"]);
const KIND_DETERMINERS = new Set([
  "what", "this", "that", "these", "those", "a", "an", "the", "any", "every", "some", "which", "one",
  "same", "different", "new", "other", "right", "wrong", "my", "your", "our", "their", "his", "her",
  "its", "that's", "what's", "all",
]);
const CLAUSE_STARTERS = new Set(["and", "but", "so", "well", "um", "uh", "like", "yeah", "okay", "ok", "oh"]);
const ALWAYS_VERBAL = new Set(["basically", "literally"]);
const POSITIONAL = new Set(["actually", "honestly", "obviously", "seriously", "essentially", "anyway", "anyways"]);
const ALLOWED_REPEATS = new Set(["that", "had", "very", "really", "so", "no", "bye", "ha", "haha", "yeah", "is", "do", "go"]);

const VAGUE: [string[], boolean][] = [
  [["and", "stuff", "like", "that"], false],
  [["or", "something", "like", "that"], false],
  [["and", "all", "that"], true],
  [["and", "so", "on"], false],
  [["and", "so", "forth"], false],
  [["et", "cetera"], false],
  [["and", "everything"], true],
  [["or", "whatever"], true],
  [["and", "stuff"], true],
  [["or", "something"], true],
  [["and", "things"], true],
];
const HEDGES: string[][] = [
  ["i'm", "not", "sure"], ["i", "am", "not", "sure"], ["i", "don't", "know"], ["i", "feel", "like"],
  ["i", "guess"], ["i", "suppose"], ["i", "think"], ["maybe"], ["perhaps"], ["probably"], ["possibly"],
];
// Indian English / Hinglish (mirrors _INDIAN_PHRASES, _TO_SAY_REAL_PREV, _MATLAB*, _TAG_NA in fillers.py).
const INDIAN: string[][] = [
  ["what", "to", "say"], ["how", "to", "say"], ["what", "do", "you", "call", "it"],
  ["kya", "bolun"], ["kya", "kahun"], ["kya", "bolte", "hain"], ["kya", "kehte", "hain"],
];
const TO_SAY_REAL_PREV = new Set(["know", "knew", "decide", "learn", "tell", "told", "me", "you", "him", "her", "them", "us", "about", "on"]);
const MATLAB = new Set(["matlab", "मतलब"]);
const MATLAB_REAL_PREV = new Set(["iska", "uska", "is", "ka", "kya", "mera", "tumhara", "aapka", "ye", "yeh"]);
const MATLAB_REAL_NEXT = new Set(["hai", "kya", "tha", "hota", "nahi"]);
const TAG_NA = new Set(["na", "naa", "ना"]);
const DISCOURSE: string[][] = [["okay", "so"], ["ok", "so"], ["alright", "so"], ["so", "yeah"], ["yeah", "so"]];

interface Tok { core: string; comma: boolean; end: boolean; question: boolean }

function tokenise(text: string): Tok[] {
  return text.split(/\s+/).filter(Boolean).map((raw) => {
    const trimmed = raw.replace(/["')\]]+$/, "");
    return {
      core: raw.toLowerCase().replace(/’/g, "'").replace(/^[.,!?;:"()[\]{}…—–।-]+|[.,!?;:"()[\]{}…—–।-]+$/g, ""),
      comma: /[,;:—–…]$/.test(trimmed),
      end: /[.!?।]$/.test(trimmed),
      question: /\?$/.test(trimmed),
    };
  });
}

export function detectDisfluencies(text: string): Disfluency[] {
  const toks = tokenise(text);
  const out: Disfluency[] = [];
  const consumed = new Set<number>();
  const at = (j: number) => (j >= 0 && j < toks.length ? toks[j].core : "");
  const clauseStart = (i: number) => i === 0 || toks[i - 1].comma || toks[i - 1].end;
  const clauseEnd = (i: number) => i === toks.length - 1 || toks[i].comma || toks[i].end;
  const fillerish = (j: number) => j >= 0 && j < toks.length && (consumed.has(j) || VOCAL_RE.test(toks[j].core));
  const match = (i: number, phrase: string[]) => {
    if (i + phrase.length > toks.length) return false;
    for (let k = 0; k < phrase.length; k++) {
      if (toks[i + k].core !== phrase[k]) return false;
      if (k < phrase.length - 1 && toks[i + k].end) return false;
    }
    return true;
  };
  const add = (i: number, len: number, kind: DisfluencyKind) => {
    out.push({ word: toks.slice(i, i + len).map((t) => t.core).join(" "), kind, index: i, length: len });
    for (let k = i; k < i + len; k++) consumed.add(k);
  };

  let i = 0;
  outer: while (i < toks.length) {
    const t = toks[i];
    const core = t.core;
    if (consumed.has(i) || !core) { i++; continue; }

    if (VOCAL_RE.test(core)) { add(i, 1, "vocal"); i++; continue; }

    if (i > 0 && /^[a-z]+$/.test(core) && core === toks[i - 1].core && !ALLOWED_REPEATS.has(core) && !toks[i - 1].end) {
      add(i, 1, "repetition"); i++; continue;
    }

    for (const [phrase, needsEnd] of VAGUE) {
      if (match(i, phrase) && (!needsEnd || clauseEnd(i + phrase.length - 1))) {
        add(i, phrase.length, "vague"); i += phrase.length; continue outer;
      }
    }
    for (const phrase of DISCOURSE) {
      if (match(i, phrase) && (clauseStart(i) || clauseEnd(i + phrase.length - 1))) {
        add(i, phrase.length, "verbal"); i += phrase.length; continue outer;
      }
    }

    for (const phrase of INDIAN) {
      const realUse = phrase[1] === "to" && !clauseStart(i) && TO_SAY_REAL_PREV.has(at(i - 1));
      if (match(i, phrase) && !realUse) { add(i, phrase.length, "verbal"); i += phrase.length; continue outer; }
    }
    if (MATLAB.has(core) && !MATLAB_REAL_PREV.has(at(i - 1)) && !MATLAB_REAL_NEXT.has(at(i + 1))) {
      add(i, 1, "verbal"); i++; continue;
    }
    if (i > 0 && clauseEnd(i) && (TAG_NA.has(core) || (core === "no" && t.question && toks[i - 1].comma))) {
      add(i, 1, "verbal"); i++; continue;
    }

    if (match(i, ["you", "know"])) {
      const know = toks[i + 1];
      const punctuated = know.comma || know.end || i + 2 >= toks.length;
      if (!YOU_KNOW_REAL_PREV.has(at(i - 1)) && (punctuated || !YOU_KNOW_OBJECTS.has(at(i + 2)))) {
        add(i, 2, "verbal"); i += 2; continue;
      }
    }

    if (match(i, ["i", "mean"])) {
      const starts = clauseStart(i) || CLAUSE_STARTERS.has(at(i - 1)) || fillerish(i - 1);
      if (toks[i + 1].comma || (starts && !["it", "that", "to", "what", "this"].includes(at(i + 2)))) {
        add(i, 2, "verbal"); i += 2; continue;
      }
    }

    for (const phrase of HEDGES) {
      if (match(i, phrase)) { add(i, phrase.length, "hedge"); i += phrase.length; continue outer; }
    }

    if ((core === "kind" || core === "sort") && at(i + 1) === "of" && !t.end && !KIND_DETERMINERS.has(at(i - 1))) {
      add(i, 2, "hedge"); i += 2; continue;
    }

    if (core === "like") {
      const prev = at(i - 1);
      const nxt = at(i + 1);
      const isFiller =
        t.comma ||
        (i > 0 && toks[i - 1].comma) ||
        clauseStart(i) ||
        fillerish(i - 1) ||
        CLAUSE_STARTERS.has(prev) ||
        /^\d/.test(nxt) ||
        (BE_VERBS.has(prev) && (PRONOUNS.has(nxt) || t.comma));
      // "I, um, like cricket": the word before the "um" decides.
      let k = i - 1;
      while (k > 0 && !t.comma && VOCAL_RE.test(at(k)) && !toks[k - 1].end) k--;
      if (isFiller && !LIKE_REAL_PREV.has(at(k))) { add(i, 1, "verbal"); i++; continue; }
    }

    if (ALWAYS_VERBAL.has(core)) { add(i, 1, "verbal"); i++; continue; }

    if (POSITIONAL.has(core) || core === "well") {
      const prevComma = i > 0 && toks[i - 1].comma;
      if ((clauseStart(i) && (t.comma || core !== "well")) || (prevComma && t.comma)) {
        add(i, 1, "verbal"); i++; continue;
      }
    }

    if (core === "so") {
      const nxt = at(i + 1);
      if ((clauseStart(i) || fillerish(i - 1)) && (t.comma || VOCAL_RE.test(nxt || "-") || ["like", "basically", "anyway"].includes(nxt))) {
        add(i, 1, "verbal"); i++; continue;
      }
    }

    if (core === "right") {
      const prevComma = i > 0 && toks[i - 1].comma;
      if ((t.question && prevComma) || (clauseStart(i) && t.comma)) { add(i, 1, "verbal"); i++; continue; }
    }

    i++;
  }
  return out.sort((a, b) => a.index - b.index);
}

export const isFillerKind = (k: DisfluencyKind) => k === "vocal" || k === "verbal" || k === "vague";
