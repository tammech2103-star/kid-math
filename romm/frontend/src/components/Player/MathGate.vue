<script setup lang="ts">
import { computed, nextTick, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { focusFromInput } from "@/utils/autofocus";
import type { KidMathChoice, KidMathQuestion } from "@/types/kidMath";
import { RButton, RDialog } from "@/lib";

const props = defineProps<{
  modelValue: boolean;
  question: KidMathQuestion | null;
  level: number;
  questionNumber: number;
  hint: string;
  answerPending?: boolean;
  teleportTarget: string | HTMLElement;
}>();

const emit = defineEmits<{
  (event: "update:modelValue", value: boolean): void;
  (event: "answer", value: number | string): void;
}>();

const { t } = useI18n();
const visualHost = ref<HTMLDivElement | null>(null);
const equationHost = ref<HTMLDivElement | null>(null);
const dialogOpen = computed({
  get: () => props.modelValue,
  set: (value: boolean) => {
    if (value) emit("update:modelValue", true);
  },
});
const spokenPrompt = computed(() => {
  const question = props.question;
  return question && question.say !== question.text ? question.say : "";
});
const progressLabel = computed(() =>
  t("mathGate.progress", {
    level: props.level,
    question: props.questionNumber,
  }),
);

function renderQuestionArt() {
  const question = props.question;
  const engine = window.KM;
  if (visualHost.value) {
    visualHost.value.replaceChildren();
    const visual = question?.visual
      ? engine?.Visuals.render(question.visual)
      : null;
    if (visual) visualHost.value.appendChild(visual);
  }
  if (equationHost.value) {
    equationHost.value.replaceChildren();
    const equation = question?.equation
      ? engine?.Visuals.renderEquation(question.equation)
      : null;
    if (equation) equationHost.value.appendChild(equation);
  }
}

function renderChoiceShape(element: unknown, choice: KidMathChoice) {
  if (!(element instanceof HTMLElement)) return;
  element.replaceChildren();
  const shape = choice.shape
      ? window.KM?.Visuals.shapeSvg(choice.shape, {
        size: 78,
        label: choice.aria || choice.label || "",
      })
    : null;
  if (shape) element.appendChild(shape);
}

function onKeydown(event: KeyboardEvent) {
  if (!props.modelValue || props.answerPending || !props.question) return;
  if (!/^[1-4]$/.test(event.key)) return;
  const choice = props.question.choices[Number(event.key) - 1];
  if (!choice) return;
  event.preventDefault();
  event.stopPropagation();
  emit("answer", choice.value);
}

function listen() {
  if (!props.question?.say || !("speechSynthesis" in window)) return;
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(props.question.say);
  utterance.lang = "vi-VN";
  window.speechSynthesis.speak(utterance);
}

watch(
  () => [props.question, props.modelValue] as const,
  async ([question, open]) => {
    await nextTick();
    renderQuestionArt();
    if (open && question) {
      const firstChoice = document.querySelector<HTMLElement>(
        ".r-math-gate-dialog .math-gate__choice",
      );
      focusFromInput(firstChoice);
      listen();
    }
  },
  { flush: "post", immediate: true },
);
</script>

<template>
  <RDialog
    :model-value="dialogOpen"
    :teleport-target="teleportTarget"
    :width="'100vw'"
    :height="'100dvh'"
    :scroll-content="true"
    :fullscreen-on-mobile="false"
    :full-height-on-mobile="false"
    :persistent="true"
    :aria-label="t('mathGate.title')"
    class="r-math-gate-dialog"
    @update:model-value="dialogOpen = $event"
    @keydown="onKeydown"
  >
    <template #header>
      <div class="math-gate__header">
        <span>{{ t("mathGate.title") }}</span>
        <span class="math-gate__progress">{{ progressLabel }}</span>
      </div>
    </template>
    <template #content>
      <main class="math-gate">
        <p class="math-gate__instruction">{{ t("mathGate.instruction") }}</p>
        <h1 class="math-gate__question">{{ question?.text }}</h1>
        <p v-if="spokenPrompt" class="math-gate__say">{{ spokenPrompt }}</p>
        <div
          ref="equationHost"
          class="math-gate__equation"
          :role="question?.equation ? 'img' : undefined"
          :aria-label="question?.equation?.alt"
        />
        <div
          ref="visualHost"
          class="math-gate__visual"
          :role="question?.visual ? 'img' : undefined"
          :aria-label="question?.visual?.alt"
        />
        <div class="math-gate__choices">
          <RButton
            v-for="(choice, index) in question?.choices ?? []"
            :key="String(choice.value)"
            class="math-gate__choice"
            variant="outlined"
            block
            :disabled="answerPending"
            :aria-label="choice.aria || choice.label || String(choice.value)"
            @click="emit('answer', choice.value)"
          >
            <span
              v-if="choice.shape"
              :ref="(element) => renderChoiceShape(element, choice)"
              class="math-gate__choice-shape"
              aria-hidden="true"
            />
            <span
              v-else-if="choice.glyph || choice.icon"
              class="math-gate__choice-icon"
              aria-hidden="true"
            >{{ choice.glyph || choice.icon }}</span>
            <span class="math-gate__choice-label">
              {{ choice.label ?? choice.value }}
            </span>
            <span class="math-gate__choice-number" aria-hidden="true">
              {{ index + 1 }}
            </span>
          </RButton>
        </div>
        <p
          v-if="hint"
          class="math-gate__hint"
          role="status"
          aria-live="polite"
        >
          {{ hint }}
        </p>
      </main>
    </template>
    <template #footer>
      <RButton variant="outlined" prepend-icon="mdi-volume-high" @click="listen">
        {{ t("mathGate.listen") }}
      </RButton>
    </template>
  </RDialog>
</template>

<style scoped>
.math-gate {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--r-space-4);
  width: 100%;
  min-height: 100%;
  padding: clamp(16px, 4vh, 40px) var(--r-row-pad);
  color: var(--r-color-fg);
  background: var(--r-color-canvas-bg-deep);
  text-align: center;
}

.math-gate__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  gap: var(--r-space-4);
  font-weight: var(--r-font-weight-bold);
}

.math-gate__progress {
  color: var(--r-color-fg-secondary);
  font-size: var(--r-font-size-sm);
  font-weight: var(--r-font-weight-medium);
}

.math-gate__instruction {
  margin: 0;
  color: var(--r-color-fg-secondary);
  font-size: var(--r-font-size-md);
}

.math-gate__question {
  max-width: 28ch;
  margin: 0;
  font-size: clamp(1.7rem, 5vw, 3.5rem);
  line-height: 1.15;
  overflow-wrap: anywhere;
}

.math-gate__say {
  max-width: 70ch;
  margin: 0;
  color: var(--r-color-fg-muted);
  font-size: clamp(1rem, 2vw, 1.25rem);
  line-height: var(--r-line-height-relaxed);
}

.math-gate__equation {
  display: flex;
  justify-content: center;
  width: 100%;
}

.math-gate__equation :deep(.equation) {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  align-items: center;
  gap: clamp(8px, 2vw, 22px);
}

.math-gate__equation :deep(.token),
.math-gate__equation :deep(.slot) {
  display: inline-grid;
  place-items: center;
  min-width: 1.2em;
  font-size: clamp(2.4rem, 8vw, 5.5rem);
  font-weight: var(--r-font-weight-extrabold);
  line-height: 1.1;
}

.math-gate__equation :deep(.token-op) {
  color: var(--r-color-brand-primary);
}

.math-gate__equation :deep(.slot) {
  min-width: 1.15em;
  border-bottom: 4px solid var(--r-color-brand-primary);
}

.math-gate__visual {
  display: flex;
  align-items: center;
  justify-content: center;
  max-width: 100%;
}

.math-gate__visual :deep(.visual-group) {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: var(--r-space-4);
}

.math-gate__visual :deep(.group-panel) {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--r-space-2);
  min-width: 120px;
  padding: var(--r-space-3);
  border: 1px solid var(--r-color-border);
  border-radius: var(--r-radius-lg);
  background: var(--r-color-bg-elevated);
}

.math-gate__visual :deep(.group-label) {
  display: flex;
  align-items: center;
  gap: var(--r-space-2);
}

.math-gate__visual :deep(.group-badge) {
  display: inline-grid;
  place-items: center;
  width: 28px;
  height: 28px;
  border-radius: var(--r-radius-pill);
  background: var(--r-color-bg);
  color: var(--r-color-fg);
}

.math-gate__visual :deep(.glyph-row) {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: var(--r-space-1);
}

.math-gate__visual :deep(.glyph) {
  font-size: clamp(1.8rem, 4vw, 3rem);
}

.math-gate__visual :deep(.glyph.is-crossed) {
  opacity: 0.48;
  text-decoration: line-through;
}

.math-gate__visual :deep(.mask-box),
.math-gate__visual :deep(.empty-tray) {
  display: grid;
  place-items: center;
  width: 94px;
  height: 70px;
  border: 2px dashed var(--r-color-brand-primary);
  border-radius: var(--r-radius-md);
  color: var(--r-color-brand-primary);
  font-size: var(--r-font-size-3xl);
  font-weight: var(--r-font-weight-bold);
}

.math-gate__visual :deep(.group-op) {
  font-size: var(--r-font-size-4xl);
}

.math-gate__visual :deep(.stage) {
  position: relative;
  width: min(80vw, 720px);
  height: clamp(180px, 30vh, 340px);
}

.math-gate__visual :deep(.stage-item) {
  position: absolute;
  transform: translate(-50%, -50%);
}

.math-gate__visual :deep(.shape-svg) {
  max-width: 100%;
  height: auto;
}

.math-gate__visual :deep(.scene) {
  position: relative;
  width: min(80vw, 640px);
  height: clamp(180px, 28vh, 300px);
}

.math-gate__visual :deep(.scene-base) {
  position: absolute;
  left: 50%;
  bottom: 18%;
  transform: translateX(-50%);
  font-size: clamp(3rem, 8vw, 5rem);
}

.math-gate__visual :deep(.scene-item) {
  position: absolute;
  font-size: clamp(2.5rem, 7vw, 4.5rem);
}

.math-gate__visual :deep(.scene-item-on) {
  left: 50%;
  top: 3%;
  transform: translateX(-50%);
}

.math-gate__visual :deep(.scene-item-under) {
  left: 50%;
  top: 61%;
  transform: translateX(-50%);
}

.math-gate__visual :deep(.scene-item-left) {
  left: 20%;
  top: 40%;
}

.math-gate__visual :deep(.scene-item-right) {
  right: 20%;
  top: 40%;
}

.math-gate__visual :deep(.scene-floor) {
  position: absolute;
  left: 10%;
  right: 10%;
  bottom: 17%;
  height: 3px;
  background: var(--r-color-border);
}

.math-gate__visual :deep(.sequence) {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: var(--r-space-3);
}

.math-gate__visual :deep(.seq-chip) {
  display: grid;
  place-items: center;
  min-width: clamp(54px, 9vw, 88px);
  min-height: clamp(54px, 9vw, 88px);
  border-radius: var(--r-radius-lg);
  background: var(--r-color-bg-elevated);
  font-size: clamp(1.8rem, 5vw, 3.2rem);
  font-weight: var(--r-font-weight-bold);
}

.math-gate__visual :deep(.seq-slot) {
  outline: 2px dashed var(--r-color-brand-primary);
}

.math-gate__choices {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--r-space-3);
  width: min(100%, 1120px);
}

.math-gate__choice {
  min-height: clamp(76px, 12vh, 120px);
}

.math-gate__choice-label {
  white-space: normal;
  overflow-wrap: anywhere;
}

.math-gate__choice-icon {
  font-size: clamp(2rem, 5vw, 3.5rem);
  line-height: 1;
}

.math-gate__choice-number {
  color: var(--r-color-fg-muted);
  font-size: var(--r-font-size-xs);
}

.math-gate__hint {
  margin: 0;
  color: var(--r-color-status-base-danger);
  font-size: var(--r-font-size-lg);
  font-weight: var(--r-font-weight-semibold);
}

:global(html[data-bp~="xs"]) .math-gate {
  padding: var(--r-space-4) var(--r-row-pad);
}

:global(html[data-bp~="xs"]) .math-gate__choices {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}
</style>

<style>
</style>

<style>
.r-math-gate-dialog {
  padding: 0;
  z-index: 10020 !important;
}

.r-math-gate-dialog .r-dialog__panel {
  width: 100vw;
  max-width: 100vw;
  height: 100dvh;
  min-height: 100dvh;
  max-height: 100dvh;
  border-radius: 0;
}

.r-math-gate-dialog .r-dialog__close {
  display: none;
}

.r-math-gate-dialog .r-dialog__header {
  flex-shrink: 0;
}

.r-math-gate-dialog .r-dialog__body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 0;
}

#game > .r-math-gate-dialog {
  z-index: 10020 !important;
}
</style>
