import type { KidMathLesson, KidMathQuestion, KidMathRng } from "@/types/kidMath";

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

export function questionForLevel(
  level: number,
  previous?: KidMathQuestion | null,
): KidMathQuestion {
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
