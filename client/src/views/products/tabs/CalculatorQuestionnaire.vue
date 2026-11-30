<script setup>
import { ref, computed, onMounted, watch } from "vue";
import { useFetcher } from "../../../composables/useFetcher.js";
import IconClose from "~icons/uil/times";
import IconArrowLeft from "~icons/uil/arrow-left";
import IconCheck from "~icons/uil/check";
import IconSave from "~icons/uil/save";
import IconInfo from "~icons/uil/info-circle";

const props = defineProps({
  indicator: { type: String, required: true },
  label: { type: String, required: true },
  productId: { type: String, required: true },
  calculators: { type: Array, default: () => [] }
});

const emit = defineEmits(["close", "completed", "switch"]);

const { get, post } = useFetcher();
const loading = ref(true);
const error = ref(null);
const questionnaire = ref(null);
const stepIndex = ref(0);
const answers = ref({});
const submitted = ref(false);
const finalScore = ref(null);
const scrollContainer = ref(null);
const savedParameters = ref(new Set());
const parameterScores = ref({});

const calculateScore = (param) => {
  const answeredQuestions = param.questions.filter((q) => answers.value[q.id]);
  if (answeredQuestions.length === 0) return null;
  
  // Step 1+2: parameter_score = Σ (answer_score × question_weight)
  const parameterScore = answeredQuestions.reduce((sum, q) => {
    const answer = answers.value[q.id];
    return sum + (answer.score * q.weight);
  }, 0);
  
  // Calculate max possible score for this parameter
  const maxParameterScore = answeredQuestions.reduce((sum, q) => {
    // Find max answer score for this question
    const maxAnswerScore = Math.max(...q.answers.map(a => a.score));
    return sum + (maxAnswerScore * q.weight);
  }, 0);
  
  // Normalize to 0-10 scale
  return maxParameterScore > 0 ? ((parameterScore / maxParameterScore) * 10).toFixed(1) : null;
};

async function nextStep() {
  // Calculate and store score for current parameter
  if (currentStep.value) {
    const score = calculateScore(currentStep.value);
    if (score !== null) {
      parameterScores.value[currentStep.value.id] = score;
    }
    savedParameters.value.add(currentStep.value.id);
  }
  stepIndex.value++;
  post(`/api/products/${props.productId}/recalculators/${props.indicator}`, { answers: answers.value, draft: true });
}

watch(stepIndex, () => {
  if (scrollContainer.value) scrollContainer.value.scrollTop = 0;
});

async function loadQuestionnaire() {
  loading.value = true;
  error.value = null;
  questionnaire.value = null;
  stepIndex.value = 0;
  answers.value = {};
  submitted.value = false;
  finalScore.value = null;
  savedParameters.value = new Set();
  parameterScores.value = {};

  const data = await get(`/api/products/${props.productId}/recalculators/${props.indicator}`);
  if (data) {
    questionnaire.value = data;
    if (data.answers && Object.keys(data.answers).length > 0) {
      answers.value = data.answers;
      
      // Mark parameters as saved if all their questions are answered and calculate scores
      activeSteps.value.forEach((param) => {
        const answeredCount = param.questions.filter((q) => data.answers[q.id]).length;
        if (answeredCount === param.questions.length) {
          savedParameters.value.add(param.id);
          const score = calculateScore(param);
          if (score !== null) {
            parameterScores.value[param.id] = score;
          }
        }
      });
      
      const firstIncomplete = activeSteps.value.findIndex((p) => stepAnsweredCount(p) < p.questions.length);
      stepIndex.value = firstIncomplete !== -1 ? firstIncomplete : activeSteps.value.length - 1;
    }
  } else {
    error.value = "Failed to load questionnaire.";
  }
  loading.value = false;
}

onMounted(loadQuestionnaire);
watch(() => props.indicator, loadQuestionnaire);

// Only steps that have questions (skip fixed-score parameters during navigation)
const activeSteps = computed(() =>
  (questionnaire.value?.parameters || []).filter((p) => p.questions.length > 0)
);

const currentStep = computed(() => activeSteps.value[stepIndex.value] || null);
const isFirstStep = computed(() => stepIndex.value === 0);
const isLastStep = computed(() => stepIndex.value === activeSteps.value.length - 1);

const stepAnsweredCount = (param) =>
  param.questions.filter((q) => answers.value[q.id]).length;

const stepScore = (param) => {
  // Return stored score if parameter has been saved
  if (savedParameters.value.has(param.id)) {
    return parameterScores.value[param.id] || null;
  }
  return null;
};

const currentStepComplete = computed(() => {
  if (!currentStep.value) return false;
  return stepAnsweredCount(currentStep.value) === currentStep.value.questions.length;
});

const totalQuestions = computed(() =>
  activeSteps.value.reduce((sum, p) => sum + p.questions.length, 0)
);

const answeredQuestions = computed(() =>
  Object.keys(answers.value).length
);

const progressPercent = computed(() =>
  totalQuestions.value ? Math.round((answeredQuestions.value / totalQuestions.value) * 100) : 0
);

function selectAnswer(questionId, answer) {
  answers.value = { ...answers.value, [questionId]: { id: answer.id, score: answer.score } };
}

async function submit() {
  // Calculate and store score for current parameter before submitting
  if (currentStep.value) {
    const score = calculateScore(currentStep.value);
    if (score !== null) {
      parameterScores.value[currentStep.value.id] = score;
    }
    savedParameters.value.add(currentStep.value.id);
  }
  const result = await post(`/api/products/${props.productId}/recalculators/${props.indicator}`, { answers: answers.value });
  if (result) {
    finalScore.value = result.score;
    submitted.value = true;
    emit("completed", { indicator: props.indicator, score: result.score });
  }
}
</script>

<template>
  <div class="absolute inset-0 bg-gray-50 z-10 flex flex-col">
    <!-- Header -->
    <div class="flex items-center justify-between px-6 py-3 border-b border-line bg-white shrink-0">
      <div class="flex items-center gap-3">
        <button @click="emit('close')" class="text-gray-500 hover:text-body transition cursor-pointer">
          <icon-arrow-left class="text-lg" />
        </button>
        <div>
          <h2 class="font-semibold text-gray-800 text-base">{{ label }} Questionnaire</h2>
          <p class="text-xs text-gray-500">{{ answeredQuestions }} / {{ totalQuestions }} questions answered</p>
        </div>
      </div>
      <!-- Calculator switcher -->
      <div v-if="calculators.length > 1" class="flex items-center gap-1">
        <button
          v-for="calc in calculators"
          :key="calc.indicator"
          @click="emit('switch', calc.indicator)"
          :class="['px-3 py-1 rounded-full text-xs font-medium transition cursor-pointer', calc.indicator === indicator ? 'bg-primary text-white' : 'bg-gray-100 text-gray-500 hover:bg-gray-200']"
        >{{ calc.label }}</button>
      </div>
      <button v-else @click="emit('close')" class="text-gray-400 hover:text-body transition cursor-pointer">
        <icon-close class="text-lg" />
      </button>
    </div>

    <!-- Progress bar -->
    <div class="h-1 bg-gray-200 shrink-0">
      <div class="h-full bg-secondary transition-all duration-300" :style="{ width: progressPercent + '%' }"></div>
    </div>

    <!-- Loading / Error -->
    <div v-if="loading" class="flex-1 flex items-center justify-center text-gray-500">Loading questionnaire…</div>
    <div v-else-if="error" class="flex-1 flex items-center justify-center text-red-500">{{ error }}</div>

    <!-- Submitted result -->
    <div v-else-if="submitted" class="flex-1 flex flex-col items-center justify-center gap-6 p-8">
      <div class="flex items-center justify-center w-24 h-24 rounded-full bg-secondary/10 border-4 border-secondary">
        <icon-check class="text-secondary text-4xl" />
      </div>
      <div class="text-center">
        <p class="text-gray-500 text-sm mb-1">{{ indicator }} score</p>
        <p class="text-5xl font-bold text-secondary">{{ Math.round(finalScore * 10) }}</p>
        <p class="text-gray-400 text-xs mt-1">out of 10</p>
      </div>
      <button @click="emit('close')" class="px-8 py-2.5 bg-primary text-white rounded-lg text-sm font-medium hover:bg-primary-dark transition cursor-pointer">
        Done
      </button>
    </div>

    <!-- Questionnaire steps -->
    <template v-else-if="questionnaire && currentStep">
      <!-- Step indicator -->
      <div class="flex items-start px-6 py-2 border-b border-gray-100 bg-white shrink-0 overflow-x-auto">
        <template v-for="(step, i) in activeSteps" :key="step.id">
          <div class="flex flex-col items-center gap-1 w-16 shrink-0">
            <div class="flex gap-0.5 justify-center">
              <div v-if="step.questions.some(q => q.is_general)" class="w-1.5 h-1.5 rounded-full bg-primary"></div>
              <div v-if="step.questions.some(q => !q.is_general)" class="w-1.5 h-1.5 rounded-full bg-amber-400"></div>
            </div>
            <button @click="stepIndex = i" :class="['flex items-center justify-center w-7 h-7 rounded-full text-xs font-semibold transition cursor-pointer border', i === stepIndex ? 'bg-primary text-white border-primary' : stepAnsweredCount(step) === step.questions.length ? 'bg-secondary text-white border-secondary' : 'bg-white text-gray-500 border-gray-300 hover:border-gray-400']">
              <span v-if="stepScore(step)">{{ Math.round(stepScore(step)) }}</span>
              <span v-else>-</span>
            </button>
            <div class="flex flex-col items-center gap-0.5">
              <span class="text-[10px] text-gray-500 leading-tight text-center w-full break-words">{{ step.name }}</span>
            </div>
          </div>
          <div v-if="i < activeSteps.length - 1" class="w-4 h-px bg-gray-200 shrink-0 mt-5"></div>
        </template>
      </div>

      <!-- Questions -->
      <div ref="scrollContainer" class="flex-1 overflow-auto p-6">
        <div class="flex items-start gap-2 mb-1">
          <h3 class="text-lg font-semibold text-gray-800 flex-1">{{ currentStep.name }}</h3>
          <div v-if="currentStep.description" class="relative group shrink-0 mt-1">
            <icon-info class="text-gray-400 hover:text-secondary transition cursor-help text-base" />
            <div class="absolute right-0 top-6 z-20 hidden group-hover:block w-72 bg-white text-gray-700 text-xs rounded-lg px-3 py-2 shadow-lg border border-gray-200 leading-relaxed">
              {{ currentStep.description }}
              <div class="absolute -top-1.5 right-1.5 w-3 h-3 bg-white border-l border-t border-gray-200 rotate-45"></div>
            </div>
          </div>
        </div>
        <p class="text-xs text-gray-400 mb-5">Parameter weight: {{ (currentStep.weight * 100).toFixed(0) }}%</p>

        <div class="flex flex-col gap-6">
          <div v-for="question in currentStep.questions" :key="question.id" class="bg-white border border-gray-200 rounded-xl p-5 shadow-sm">
            <div class="flex items-start gap-2 mb-3">
              <p class="text-sm font-medium text-gray-700 flex-1">
                <span class="text-xs text-gray-400 font-mono mr-2">{{ question.id.split('_').pop() }}</span>
                <span :class="['text-xs font-medium mr-2 px-1.5 py-0.5 rounded', question.is_general ? 'bg-primary/5 text-primary' : 'bg-amber-50 text-amber-600']">
                  {{ question.is_general ? 'General' : 'Product specific' }}
                </span>{{ question.text }}
              </p>
              <div v-if="question.description" class="relative group shrink-0 mt-0.5">
                <icon-info class="text-gray-400 hover:text-secondary transition cursor-help text-base" />
                <div class="absolute right-0 top-6 z-20 hidden group-hover:block w-72 bg-white text-gray-700 text-xs rounded-lg px-3 py-2 shadow-lg border border-gray-200 leading-relaxed">
                  {{ question.description }}
                  <div class="absolute -top-1.5 right-1.5 w-3 h-3 bg-white border-l border-t border-gray-200 rotate-45"></div>
                </div>
              </div>
            </div>
            <div class="flex flex-col gap-2">
              <label v-for="answer in question.answers" :key="answer.id" :class="['flex items-center gap-3 p-3 rounded-lg border cursor-pointer transition', answers[question.id]?.id === answer.id ? 'border-primary bg-primary/5' : 'border-gray-200 hover:border-gray-300 hover:bg-gray-50']">
                <input type="radio" :name="question.id" :value="answer.id" :checked="answers[question.id]?.id === answer.id" @change="selectAnswer(question.id, answer)" class="accent-primary shrink-0" />
                <span class="text-sm text-gray-700 flex-1">{{ answer.text }}</span>
                <span class="text-xs text-gray-400 shrink-0">{{ answer.score.toFixed(1) }}</span>
              </label>
            </div>
          </div>
        </div>
      </div>

      <!-- Footer navigation -->
      <div class="flex items-center justify-between px-6 py-3 border-t border-line bg-white shrink-0">
        <button @click="stepIndex--" :disabled="isFirstStep" :class="['flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition', isFirstStep ? 'text-gray-300 cursor-not-allowed' : 'text-gray-600 hover:bg-gray-100 cursor-pointer']">
          <icon-arrow-left /> Previous
        </button>
        <span class="text-xs text-gray-400">Step {{ stepIndex + 1 }} of {{ activeSteps.length }}</span>
        <button v-if="!isLastStep" @click="nextStep" :disabled="!currentStepComplete" :class="['flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition', currentStepComplete ? 'bg-primary text-white hover:bg-primary-dark cursor-pointer' : 'bg-gray-200 text-gray-400 cursor-not-allowed']">
          <icon-save /> Save & Next
        </button>
        <button v-else @click="submit" :disabled="answeredQuestions < totalQuestions" :class="['flex items-center gap-2 px-5 py-2 rounded-lg text-sm font-medium transition', answeredQuestions < totalQuestions ? 'bg-gray-200 text-gray-400 cursor-not-allowed' : 'bg-secondary text-white hover:bg-secondary-dark cursor-pointer']">
          <icon-check /> Submit
        </button>
      </div>
    </template>
  </div>
</template>
