import type { KidMathLesson, KidMathQuestion, KidMathRng } from "@/types/kidMath";

const KID_MATH_SCRIPTS = [
  "/kid-math/vi-numbers.js",
  "/kid-math/tuning.js",
  "/kid-math/curriculum.js",
  "/kid-math/questions.js",
  "/kid-math/components.js",
  "/kid-math/visuals.js",
] as const;

let loadPromise: Promise<void> | null = null;

async function loadScript(src: string): Promise<void> {
  const existing = document.querySelector(`script[data-kid-math-src="${src}"]`);
  if (existing) return;
  const response = await fetch(src);
  if (!response.ok) throw new Error(`Failed to load ${src}`);
  const source = await response.text();
  (0, eval)(source);
  const marker = document.createElement("script");
  marker.dataset.kidMathSrc = src;
  marker.type = "application/json";
  document.head.append(marker);
}

export async function ensureKidMathLoaded(): Promise<void> {
  if (window.KM?.Curriculum?.chapters?.length) return;
  if (!loadPromise) {
    loadPromise = (async () => {
      for (const src of KID_MATH_SCRIPTS) await loadScript(src);
    })().catch((error) => {
      loadPromise = null;
      throw error;
    });
  }
  await loadPromise;
}

function createRng(): KidMathRng {
  return {
    int: (min, max) => Math.floor(Math.random() * (max - min + 1)) + min,
    shuffle: <T>(values: T[]) => values.slice().sort(() => Math.random() - 0.5),
    pick: <T>(values: T[]) => values[Math.floor(Math.random() * values.length)]!,
    chance: (probability) => Math.random() < probability,
  };
}

export function kidMathQuestionKey(question: KidMathQuestion): string {
  return `${question.kind}|${question.text}|${question.say}|${question.answer}`;
}

export function kidMathLevelCount(): number {
  const chapters = window.KM?.Curriculum.chapters ?? [];
  return chapters.reduce((count, chapter) => count + chapter.lessons.length, 0);
}

export async function questionForLevel(
  level: number,
  previous?: KidMathQuestion | null,
): Promise<KidMathQuestion> {
  await ensureKidMathLoaded();
  const kidMath = window.KM;
  if (!kidMath) throw new Error("Kid Math question bank did not load");

  const lessons: KidMathLesson[] = kidMath.Curriculum.chapters.flatMap((chapter) =>
    chapter.lessons,
  );
  if (!lessons.length) throw new Error("Kid Math curriculum is empty");

  const lesson = lessons[(Math.max(1, level) - 1) % lessons.length]!;
  const generated = kidMath.Questions.forLesson(
    lesson,
    createRng(),
    kidMath.Tuning,
  );
  if (!generated.length) throw new Error("No questions were generated");

  const previousKey = previous ? kidMathQuestionKey(previous) : "";
  return (
    generated.find((question) => kidMathQuestionKey(question) !== previousKey) ??
    generated[0]!
  );
}
