import express from "express";
import {
  InitResponse,
  GuessRequest,
  GuessResponse,
  GuessResult,
  LetterStatus,
} from "../shared/types/api";
import {
  createServer,
  context,
  getServerPort,
  reddit,
  redis,
} from "@devvit/web/server";
import { createPost } from "./core/post";

// --- Simple dictionary and helpers for Wordle ---
const WORDS = [
  "APPLE",
  "BRAIN",
  "CRANE",
  "PLANT",
  "ROBOT",
  "SPACE",
  "EARTH",
  "SMILE",
  "HEART",
  "LIGHT",
  "NERVE",
  "SHARE",
  "GRAPE",
  "CLOUD",
  "WATER",
];

const STATUS_TO_EMOJI: Record<LetterStatus, string> = {
  correct: "🟩",
  present: "🟨",
  absent: "⬛",
};

const MAX_GUESSES = 6;

function getTargetKey(postId: string): string {
  return `wordemoji:${postId}:target`;
}

function getGuessesKey(postId: string, username: string): string {
  return `wordemoji:${postId}:user:${username}:guesses`;
}

function chooseDeterministicWordId(seed: string): number {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return hash % WORDS.length;
}

async function ensureTargetWord(postId: string): Promise<string> {
  const key = getTargetKey(postId);
  const existing = await redis.get(key);
  if (existing) return existing.toUpperCase();
  const word = WORDS[chooseDeterministicWordId(postId)];
  await redis.set(key, word);
  return word;
}

function scoreGuess(guessRaw: string, targetRaw: string): {
  statuses: LetterStatus[];
  emojis: string[];
} {
  const guess = guessRaw.toUpperCase();
  const target = targetRaw.toUpperCase();
  const length = target.length;
  const statuses: LetterStatus[] = new Array(length).fill("absent");

  // Tally of remaining target letters not matched as correct
  const remaining: Record<string, number> = {};
  for (let i = 0; i < length; i++) {
    if (guess[i] === target[i]) {
      statuses[i] = "correct";
    } else {
      const ch = target[i];
      remaining[ch] = (remaining[ch] ?? 0) + 1;
    }
  }
  // Second pass for present
  for (let i = 0; i < length; i++) {
    if (statuses[i] === "correct") continue;
    const ch = guess[i];
    if (remaining[ch] && remaining[ch] > 0) {
      statuses[i] = "present";
      remaining[ch]!--;
    } else {
      statuses[i] = "absent";
    }
  }

  const emojis = statuses.map((s) => STATUS_TO_EMOJI[s]);
  return { statuses, emojis };
}

const app = express();

// Middleware for JSON body parsing
app.use(express.json());
// Middleware for URL-encoded body parsing
app.use(express.urlencoded({ extended: true }));
// Middleware for plain text body parsing
app.use(express.text());

const router = express.Router();

router.get<
  { postId: string },
  InitResponse | { status: string; message: string }
>("/api/init", async (_req, res): Promise<void> => {
  const { postId } = context;

  if (!postId) {
    console.error("API Init Error: postId not found in devvit context");
    res.status(400).json({
      status: "error",
      message: "postId is required but missing from context",
    });
    return;
  }

  try {
    const [usernameRaw, target] = await Promise.all([
      reddit.getCurrentUsername(),
      ensureTargetWord(postId),
    ]);
    const username = usernameRaw ?? "anonymous";
    const guessesKey = getGuessesKey(postId, username);
    const guessesJson = await redis.get(guessesKey);
    const guesses: GuessResult[] = guessesJson ? JSON.parse(guessesJson) : [];

    const wordLength = target.length;
    const solved = guesses.some(
      (g) => g.statuses.every((s) => s === "correct")
    );
    const gameOver = solved || guesses.length >= MAX_GUESSES;

    res.json({
      type: "init",
      postId,
      username,
      wordLength,
      maxGuesses: MAX_GUESSES,
      guesses,
      solved,
      gameOver,
    });
  } catch (error) {
    console.error(`API Init Error for post ${postId}:`, error);
    let errorMessage = "Unknown error during initialization";
    if (error instanceof Error) {
      errorMessage = `Initialization failed: ${error.message}`;
    }
    res.status(400).json({ status: "error", message: errorMessage });
  }
});

router.post<
  { postId: string },
  GuessResponse | { status: string; message: string },
  GuessRequest
>("/api/guess", async (req, res): Promise<void> => {
  const { postId } = context;
  if (!postId) {
    res.status(400).json({ status: "error", message: "postId is required" });
    return;
  }

  try {
    const [usernameRaw, target] = await Promise.all([
      reddit.getCurrentUsername(),
      ensureTargetWord(postId),
    ]);
    const username = usernameRaw ?? "anonymous";
    const guessesKey = getGuessesKey(postId, username);
    const guessesJson = await redis.get(guessesKey);
    const guesses: GuessResult[] = guessesJson ? JSON.parse(guessesJson) : [];

    const wordLength = target.length;
    const currentSolved = guesses.some(
      (g) => g.statuses.every((s) => s === "correct")
    );
    if (currentSolved || guesses.length >= MAX_GUESSES) {
      res.status(400).json({
        status: "error",
        message: "Game is over",
      });
      return;
    }

    const body = (req.body ?? {}) as Partial<GuessRequest>;
    const guessRaw = (body.guess ?? "").toString();
    const guess = guessRaw.trim().toUpperCase();

    if (!/^[A-Z]+$/.test(guess)) {
      res.status(400).json({ status: "error", message: "Guess must be letters" });
      return;
    }
    if (guess.length !== wordLength) {
      res.status(400).json({
        status: "error",
        message: `Guess must be ${wordLength} letters`,
      });
      return;
    }
    // Optional dictionary validation; comment out to accept any string
    // if (!WORDS.includes(guess)) {
    //   res.status(400).json({ status: "error", message: "Not in word list" });
    //   return;
    // }

    const { statuses, emojis } = scoreGuess(guess, target);
    const result: GuessResult = { guess, statuses, emojis };
    const updatedGuesses = [...guesses, result];
    await redis.set(guessesKey, JSON.stringify(updatedGuesses));

    const solved = result.statuses.every((s) => s === "correct");
    const gameOver = solved || updatedGuesses.length >= MAX_GUESSES;

    res.json({
      type: "guess",
      postId,
      result,
      guesses: updatedGuesses,
      solved,
      gameOver,
    });
  } catch (error) {
    console.error(`API Guess Error for post ${postId}:`, error);
    let errorMessage = "Unknown error during guess";
    if (error instanceof Error) {
      errorMessage = `Guess failed: ${error.message}`;
    }
    res.status(400).json({ status: "error", message: errorMessage });
  }
});

router.post("/internal/on-app-install", async (_req, res): Promise<void> => {
  try {
    const post = await createPost();

    res.json({
      status: "success",
      message: `Post created in subreddit ${context.subredditName} with id ${post.id}`,
    });
  } catch (error) {
    console.error(`Error creating post: ${error}`);
    res.status(400).json({
      status: "error",
      message: "Failed to create post",
    });
  }
});

router.post("/internal/menu/post-create", async (_req, res): Promise<void> => {
  try {
    const post = await createPost();

    res.json({
      navigateTo: `https://reddit.com/r/${context.subredditName}/comments/${post.id}`,
    });
  } catch (error) {
    console.error(`Error creating post: ${error}`);
    res.status(400).json({
      status: "error",
      message: "Failed to create post",
    });
  }
});

app.use(router);

const server = createServer(app);
server.on("error", (err) => console.error(`server error; ${err.stack}`));
server.listen(getServerPort());
