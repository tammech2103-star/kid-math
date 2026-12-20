import { afterEach, describe, expect, it, vi } from "vitest";
import type { KidMathApi, KidMathQuestion } from "@/types/kidMath";
import { kidMathLevelCount, kidMathQuestionKey, lessonsForGrade, questionForLevel } from "./mathGate";

function question(text: string, answer: number): KidMathQuestion {
  return {
    kind: "count",
    text,
    say: text,
    visual: null,
    equation: null,
    choices: [
      { value: answer, label: String(answer) },
      { value: answer + 1, label: String(answer + 1) },
    ],
    choiceRender: "number",
    answer,
    cheer: "",
  };
}

const originalKidMath = window.KM;

afterEach(() => {
  if (originalKidMath) window.KM = originalKidMath;
  else delete window.KM;
});

describe("Kid Math question source", () => {
  it("uses the level's lesson and skips the current question after a wrong answer", async () => {
    const firstLesson = { activity: "count" };
    const secondLesson = { activity: "add" };
    const repeated = question("Same question", 1);
    const fresh = question("Fresh question", 2);
    const forLesson = vi.fn(() => [repeated, fresh]);
    window.KM = {
      Tuning: {},
      Curriculum: {
        chapters: [{ lessons: [firstLesson, secondLesson] }],
      },
      Questions: { forLesson },
      Visuals: {
        render: () => null,
        renderEquation: () => null,
        shapeSvg: () => document.createElementNS("http://www.w3.org/2000/svg", "svg"),
      },
    } satisfies KidMathApi;

    expect(kidMathLevelCount()).toBe(2);
    expect(await questionForLevel(2, repeated)).toEqual(fresh);
    expect(forLesson).toHaveBeenCalledWith(
      secondLesson,
      expect.objectContaining({
        int: expect.any(Function),
        shuffle: expect.any(Function),
        pick: expect.any(Function),
        chance: expect.any(Function),
      }),
      {},
    );
    expect(kidMathQuestionKey(repeated)).not.toBe(kidMathQuestionKey(fresh));
  });

  it("selects lessons by grade preset", () => {
    const lessons = Array.from({ length: 21 }, (_, i) => ({ activity: `a${i}` }));
    expect(lessonsForGrade("preschool", lessons)).toHaveLength(6);
    expect(lessonsForGrade("grade1", lessons)).toHaveLength(21);
    expect(lessonsForGrade("grade2", lessons)).toHaveLength(8);
    expect(lessonsForGrade("grade3", lessons)).toHaveLength(6);
  });
});
