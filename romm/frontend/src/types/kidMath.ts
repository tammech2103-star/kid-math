export interface KidMathChoice {
  value: number | string;
  label?: string;
  icon?: string;
  glyph?: string;
  shape?: string;
  aria?: string;
}

export interface KidMathEquationToken {
  type: "num" | "op" | "slot";
  value?: string;
}

export interface KidMathEquation {
  tokens: KidMathEquationToken[];
  alt: string;
}

export interface KidMathVisualGroup {
  glyph?: string;
  count?: number;
  name?: string;
  label?: string;
  badge?: string;
  badgeBg?: string;
  color?: string;
  masked?: boolean;
  crossedOut?: number;
}

export interface KidMathVisual {
  kind: "group" | "groups" | "shapes" | "scene" | "sequence";
  alt?: string;
  operator?: string;
  groups?: KidMathVisualGroup[];
  items?: Array<{
    shape: string;
    x: number;
    y: number;
    size?: number;
    color?: string;
  }>;
  base?: { glyph: string; name: string };
  item?: { glyph: string; name: string };
  rel?: "on" | "under" | "left" | "right";
  values?: Array<number | null>;
}

export interface KidMathQuestion {
  kind: string;
  text: string;
  say: string;
  visual: KidMathVisual | null;
  equation: KidMathEquation | null;
  choices: KidMathChoice[];
  choiceRender: "number" | "sign" | "text" | "glyph" | "shape";
  answer: number | string;
  cheer: string;
}

export interface KidMathLesson {
  activity?: string;
  config?: Record<string, unknown>;
  parts?: Array<{ activity: string; config?: Record<string, unknown> }>;
}

export interface KidMathRng {
  int(min: number, max: number): number;
  shuffle<T>(values: T[]): T[];
  pick<T>(values: T[]): T;
  chance(probability: number): boolean;
}

export interface KidMathApi {
  Tuning: Record<string, unknown>;
  Curriculum: {
    chapters: Array<{ lessons: KidMathLesson[] }>;
  };
  Questions: {
    forLesson(
      lesson: KidMathLesson,
      rng: KidMathRng,
      tuning: Record<string, unknown>,
    ): KidMathQuestion[];
  };
  Visuals: {
    render(visual: KidMathVisual | null): HTMLElement | null;
    renderEquation(equation: KidMathEquation | null): HTMLElement | null;
    shapeSvg(
      shape: string,
      options?: { size?: number; color?: string; label?: string },
    ): SVGElement;
  };
}

declare global {
  interface Window {
    KM?: KidMathApi;
  }
}
