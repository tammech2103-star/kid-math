import type { KidMathLesson, KidMathQuestion, KidMathRng } from "@/types/kidMath";

export type KidMathGradePreset = "preschool" | "grade1" | "grade2" | "grade3";

export const KID_MATH_GRADE_PRESETS: KidMathGradePreset[] = [
  "preschool",
  "grade1",
  "grade2",
  "grade3",
];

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

function allLessons(): KidMathLesson[] {
  const chapters = window.KM?.Curriculum.chapters ?? [];
  return chapters.flatMap((chapter) => chapter.lessons);
}

export function lessonsForGrade(
  grade: KidMathGradePreset,
  lessons: KidMathLesson[] = allLessons(),
): KidMathLesson[] {
  if (!lessons.length) return [];
  const ranges: Record<KidMathGradePreset, [number, number]> = {
    preschool: [0, Math.min(6, lessons.length)],
    grade1: [0, lessons.length],
    grade2: [Math.min(7, lessons.length - 1), Math.min(15, lessons.length)],
    grade3: [Math.min(15, lessons.length - 1), lessons.length],
  };
  const [start, end] = ranges[grade];
  const selected = lessons.slice(start, end);
  return selected.length ? selected : lessons;
}

export function kidMathLevelCount(grade: KidMathGradePreset = "grade1"): number {
  return lessonsForGrade(grade).length;
}

export async function questionForLevel(
  level: number,
  previous?: KidMathQuestion | null,
  grade: KidMathGradePreset = "grade1",
): Promise<KidMathQuestion> {
  await ensureKidMathLoaded();
  const kidMath = window.KM;
  if (!kidMath) throw new Error("Kid Math question bank did not load");

  const lessons = lessonsForGrade(grade);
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
