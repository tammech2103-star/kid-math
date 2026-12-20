import { onScopeDispose, ref, shallowRef, type Ref } from "vue";
import type { KidMathQuestion } from "@/types/kidMath";
import {
  kidMathLevelCount,
  questionForLevel,
  type KidMathGradePreset,
} from "@/views/Player/mathGate";

export type { KidMathGradePreset } from "@/views/Player/mathGate";

type MathGateMessage =
  | {
      type: "question";
      id: number;
      level: number;
      questionNumber: number;
      question: KidMathQuestion;
    }
  | { type: "answer"; id: number; value: number | string }
  | { type: "wrong"; id: number; level: number; questionNumber: number; question: KidMathQuestion }
  | { type: "correct"; id: number; level: number; questionNumber: number };

interface MathGateNetplay {
  owner?: boolean;
  sendMessage?: (message: unknown) => void;
  socket?: {
    on(event: "data-message", handler: (data: unknown) => void): void;
    off?(event: "data-message", handler: (data: unknown) => void): void;
  };
}

interface MathGateEmulator {
  isNetplay?: boolean;
  netplay?: MathGateNetplay;
  pause?: () => void;
  play?: () => void;
}

const DEFAULT_INTERVAL_SECONDS = 300;

export interface UseMathGateOptions {
  intervalSeconds?: Ref<number>;
  gradePreset?: Ref<KidMathGradePreset>;
  onCorrect?: () => void;
  onError?: (error: unknown) => void;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isQuestion(value: unknown): value is KidMathQuestion {
  if (!isRecord(value)) return false;
  return (
    typeof value.text === "string" &&
    typeof value.say === "string" &&
    Array.isArray(value.choices) &&
    value.choices.length >= 2 &&
    (typeof value.answer === "number" || typeof value.answer === "string")
  );
}

function isMathGateMessage(value: unknown): value is MathGateMessage {
  if (!isRecord(value) || typeof value.type !== "string") return false;
  if (value.type === "question" || value.type === "wrong") {
    return (
      typeof value.id === "number" &&
      typeof value.level === "number" &&
      typeof value.questionNumber === "number" &&
      isQuestion(value.question)
    );
  }
  if (value.type === "answer") {
    return (
      typeof value.id === "number" &&
      (typeof value.value === "number" || typeof value.value === "string")
    );
  }
  return (
    value.type === "correct" &&
    typeof value.id === "number" &&
    typeof value.level === "number" &&
    typeof value.questionNumber === "number"
  );
}

function emulator(): MathGateEmulator | null {
  const current = window.EJS_emulator as MathGateEmulator | undefined;
  return current ?? null;
}

export function useMathGate(options: UseMathGateOptions = {}) {
  const open = ref(false);
  const question = shallowRef<KidMathQuestion | null>(null);
  const level = ref(1);
  const questionNumber = ref(0);
  const hint = ref("");
  const answerPending = ref(false);

  let interval: number | null = null;
  let questionId = 0;
  let wrongCount = 0;
  let subscribedSocket: MathGateNetplay["socket"] | null = null;

  function selectedInterval(): number {
    const value = options.intervalSeconds?.value ?? DEFAULT_INTERVAL_SECONDS;
    return Number.isFinite(value) && value > 0 ? Math.floor(value) : DEFAULT_INTERVAL_SECONDS;
  }

  function selectedGrade(): KidMathGradePreset {
    return options.gradePreset?.value ?? "grade1";
  }

  function isGuest(): boolean {
    const current = emulator();
    return !!current?.isNetplay && current.netplay?.owner === false;
  }

  function send(message: MathGateMessage) {
    const current = emulator();
    if (current?.isNetplay && current.netplay?.owner) {
      current.netplay.sendMessage?.({ mathGate: message });
    }
  }

  function pauseGame(notifyPeers: boolean) {
    const current = emulator();
    current?.pause?.();
    if (notifyPeers && current?.isNetplay) {
      current.netplay?.sendMessage?.({ pause: true });
    }
  }

  function resumeGame(notifyPeers: boolean) {
    const current = emulator();
    current?.play?.();
    if (notifyPeers && current?.isNetplay) {
      current.netplay?.sendMessage?.({ play: true });
    }
  }

  function clearIntervalTimer() {
    if (interval !== null) {
      window.clearInterval(interval);
      interval = null;
    }
  }

  function startTimer() {
    clearIntervalTimer();
    if (isGuest()) return;

    let remaining = selectedInterval();
    interval = window.setInterval(() => {
      if (isGuest()) {
        clearIntervalTimer();
        return;
      }
      if (open.value) return;
      remaining -= 1;
      if (remaining <= 0) void showQuestion();
    }, 1000);
  }

  async function makeQuestion(previous?: KidMathQuestion | null) {
    try {
      return await questionForLevel(level.value, previous, selectedGrade());
    } catch (error) {
      console.error("Generating the math gate question failed", error);
      options.onError?.(error);
      return null;
    }
  }

  async function showQuestion() {
    if (isGuest()) return;
    clearIntervalTimer();
    const next = await makeQuestion();
    if (!next) return;

    questionId += 1;
    questionNumber.value += 1;
    wrongCount = 0;
    answerPending.value = false;
    hint.value = "";
    question.value = next;
    open.value = true;
    pauseGame(true);
    send({
      type: "question",
      id: questionId,
      level: level.value,
      questionNumber: questionNumber.value,
      question: next,
    });
  }

  function completeQuestion() {
    const count = Math.max(1, kidMathLevelCount(selectedGrade()));
    level.value = level.value >= count ? 1 : level.value + 1;
    open.value = false;
    answerPending.value = false;
    hint.value = "";
    question.value = null;
    resumeGame(true);
    options.onCorrect?.();
    send({
      type: "correct",
      id: questionId,
      level: level.value,
      questionNumber: questionNumber.value,
    });
    startTimer();
  }

  async function showDifferentQuestion(previous: KidMathQuestion) {
    wrongCount += 1;
    if (wrongCount >= 3) {
      level.value = Math.max(1, level.value - 1);
      wrongCount = 0;
    }

    const next = await makeQuestion(previous);
    if (!next) return;
    questionId += 1;
    questionNumber.value += 1;
    question.value = next;
    hint.value = "wrong";
    answerPending.value = false;
    send({
      type: "wrong",
      id: questionId,
      level: level.value,
      questionNumber: questionNumber.value,
      question: next,
    });
  }

  function resolveAnswer(value: number | string, id: number) {
    if (!open.value || !question.value || id !== questionId) return;
    if (String(value) === String(question.value.answer)) {
      completeQuestion();
      return;
    }
    void showDifferentQuestion(question.value);
  }

  function answer(value: number | string) {
    if (!open.value || !question.value || answerPending.value) return;
    const current = emulator();
    if (current?.isNetplay && current.netplay?.owner !== true) {
      answerPending.value = true;
      current.netplay?.sendMessage?.({
        mathGate: { type: "answer", id: questionId, value },
      });
      return;
    }
    resolveAnswer(value, questionId);
  }

  function receiveNetplayData(data: unknown) {
    if (!isRecord(data) || !isRecord(data.mathGate)) return;
    const message = data.mathGate;
    if (!isMathGateMessage(message)) return;

    if (message.type === "answer") {
      if (!isGuest()) resolveAnswer(message.value, message.id);
      return;
    }
    if (message.type === "question") {
      clearIntervalTimer();
      questionId = message.id;
      level.value = message.level;
      questionNumber.value = message.questionNumber;
      question.value = message.question;
      hint.value = "";
      answerPending.value = false;
      open.value = true;
      pauseGame(false);
      return;
    }
    if (message.type === "wrong") {
      questionId = message.id;
      level.value = message.level;
      questionNumber.value = message.questionNumber;
      question.value = message.question;
      hint.value = "wrong";
      answerPending.value = false;
      return;
    }

    if (message.id !== questionId) return;
    level.value = message.level;
    questionNumber.value = message.questionNumber;
    question.value = null;
    hint.value = "";
    answerPending.value = false;
    open.value = false;
    resumeGame(false);
    startTimer();
  }

  function bindNetplay() {
    const socket = emulator()?.netplay?.socket;
    if (socket === subscribedSocket) return;
    subscribedSocket?.off?.("data-message", receiveNetplayData);
    subscribedSocket = socket ?? null;
    subscribedSocket?.on("data-message", receiveNetplayData);
  }

  function start() {
    bindNetplay();
    startTimer();
  }

  function stop() {
    clearIntervalTimer();
    subscribedSocket?.off?.("data-message", receiveNetplayData);
    subscribedSocket = null;
    open.value = false;
    answerPending.value = false;
    question.value = null;
  }

  onScopeDispose(stop);

  return {
    open,
    question,
    level,
    questionNumber,
    hint,
    answerPending,
    start,
    stop,
    answer,
  };
}
