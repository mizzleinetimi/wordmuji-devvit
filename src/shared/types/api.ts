export type LetterStatus = "correct" | "present" | "absent";

export type GuessResult = {
  guess: string;
  statuses: LetterStatus[]; // length = wordLength
  emojis: string[]; // same length; emoji representation of statuses (🟩🟨⬛)
};

export type InitResponse = {
  type: "init";
  postId: string;
  username: string;
  wordLength: number; // default 5
  maxGuesses: number; // default 6
  guesses: GuessResult[]; // prior guesses for this user in this post
  solved: boolean;
  gameOver: boolean;
};

export type GuessRequest = {
  guess: string;
};

export type GuessResponse = {
  type: "guess";
  postId: string;
  result: GuessResult;
  guesses: GuessResult[];
  solved: boolean;
  gameOver: boolean;
};
