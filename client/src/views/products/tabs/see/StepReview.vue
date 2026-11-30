<script setup>
import { ref, computed } from "vue";
import { toJson, toTtl, activityConnections, slug } from "./seeExport.js";
import { formatImpact, unitLabel } from "./seeCalc.js";
import SeeClimateFigures from "./SeeClimateFigures.vue";
import SeeBackgroundData from "./SeeBackgroundData.vue";
import SeeSemanticTree from "./SeeSemanticTree.vue";

const props = defineProps({
  model: { type: Object, required: true },
  options: { type: Object, required: true },
  report: { type: Object, default: null },
  issues: { type: Array, default: () => [] }
});

const previewMode = ref("");
const copied = ref("");

const links = computed(() => activityConnections(props.model));
const results = computed(() => ({ report: props.report, climateMeta: props.options.meta?.climate }));
const jsonText = computed(() => toJson(props.model, results.value));
const ttlText = computed(() => toTtl(props.model, results.value));
const maxKg = computed(() => Math.max(...(props.report?.byActivity ?? []).map((r) => Math.abs(r.kg)), 0));
const num = (v) => Number(v).toLocaleString(undefined, { maximumSignificantDigits: 4 });

function download(text, extension, mime) {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${slug(props.model.dataset.title)}.${extension}`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

const downloadJson = () => download(jsonText.value, "jsonld", "application/ld+json");
const downloadTtl = () => download(ttlText.value, "ttl", "text/turtle");

function downloadBoth() {
  downloadJson();
  // Two programmatic downloads back to back get collapsed by some browsers; a tick apart is enough.
  setTimeout(downloadTtl, 150);
}

async function copy(mode) {
  try {
    await navigator.clipboard.writeText(mode === "json" ? jsonText.value : ttlText.value);
    copied.value = mode;
    setTimeout(() => (copied.value = ""), 1500);
  } catch {
    copied.value = "error";
  }
}
</script>

<template>
  <div class="w-full max-w-4xl xl:max-w-6xl 2xl:max-w-[110rem] mx-auto flex flex-col gap-4">
    <div>
      <h2 class="text-lg font-semibold text-ink">Review, calculate and export</h2>
      <p class="text-sm text-gray-500">Inspect how activities are connected, review the climate-change results and export the dataset.</p>
    </div>

    <!-- Summary tiles -->
    <div class="grid grid-cols-3 gap-3">
      <div class="border border-line rounded bg-white p-3">
        <div class="text-[10px] uppercase tracking-wide text-gray-400">Product system</div>
        <div class="text-lg text-ink">
          {{ model.dataset.activities.length }} {{ model.dataset.activities.length === 1 ? "activity" : "activities" }} ·
          {{ links.length }} {{ links.length === 1 ? "connection" : "connections" }}
        </div>
      </div>

      <div class="border-2 rounded bg-white p-3" :class="report?.calculated ? 'border-secondary' : 'border-line'">
        <div class="text-[10px] uppercase tracking-wide text-gray-400">Climate change</div>
        <SeeClimateFigures :report="report" compact />
      </div>

      <div class="border border-line rounded bg-white p-3">
        <div class="text-[10px] uppercase tracking-wide text-gray-400">Semantic dataset</div>
        <div class="text-lg text-ink">JSON-LD + Turtle</div>
        <div class="text-[10px] text-gray-500">{{ model.dataset.complianceLevel }}</div>
      </div>
    </div>

    <!-- Blocking issues -->
    <div v-if="issues.length" class="border border-pending bg-warning/10 rounded p-3">
      <div class="text-sm font-semibold text-body mb-1">{{ issues.length }} thing(s) still need attention</div>
      <ul class="text-xs text-body list-disc pl-4 space-y-0.5">
        <li v-for="issue in issues" :key="issue">{{ issue }}</li>
      </ul>
    </div>

    <!-- Activity network -->
    <div class="border border-line rounded bg-white p-3">
      <div class="text-sm font-semibold mb-2">Product-system connections</div>
      <div v-if="!model.dataset.activities.length" class="text-xs text-gray-400">No activities modelled.</div>
      <div v-else class="flex flex-col gap-2">
        <div
          v-for="activity in model.dataset.activities"
          :key="activity.id"
          class="border border-line rounded p-2"
        >
          <div class="flex items-baseline justify-between">
            <div>
              <div class="text-[10px] uppercase tracking-wide text-gray-400">
                {{ options.lifeCycleStages?.find((s) => s.uri === activity.lifeCycleStageUri)?.label ?? "—" }}
              </div>
              <div class="text-sm text-ink">{{ activity.name }}</div>
            </div>
            <div class="text-[11px] text-gray-500">
              {{ activity.geographyUri?.split("#").pop() }} ·
              scale ×{{ (report?.activityScales.get(activity.id) ?? 0).toLocaleString(undefined, { maximumSignificantDigits: 4 }) }}
            </div>
          </div>

          <div class="mt-1.5 grid grid-cols-2 gap-2">
            <div v-for="dir in ['input', 'output']" :key="dir">
              <div class="text-[10px] uppercase text-gray-400">{{ dir }}s</div>
              <div
                v-for="flow in activity.flows.filter((f) => f.direction === dir)"
                :key="flow.id"
                class="text-[11px] border-l-2 pl-1.5 my-0.5"
                :class="flow.determining ? 'border-highlight' : 'border-subtle'"
              >
                {{ flow.label }} · {{ flow.amount }} {{ unitLabel(options.units, flow.unitUri) }}
                <span v-if="flow.sourceMode === 'bonsai'" class="text-secondary">← BONSAI {{ flow.backgroundProvider?.code }}</span>
                <span v-else-if="flow.sourceMode === 'activity'" class="text-primary">← internal</span>
                <span v-else-if="flow.determining" class="text-gray-400">reference output</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Climate impact -->
    <div class="border border-line rounded bg-white p-3">
      <div class="text-sm font-semibold mb-2">Climate impact</div>

      <div class="border-l-4 border-secondary bg-surface px-3 py-2 mb-3">
        <SeeClimateFigures :report="report" :bonsai-version="options.meta?.bonsai?.version" />
      </div>

      <div v-if="report?.byActivity.length" class="flex flex-col gap-1.5">
        <div class="text-xs font-medium text-gray-500">BONSAI background contribution by activity</div>
        <div v-for="row in report.byActivity" :key="row.activity.id" class="flex items-center gap-2">
          <div class="w-48 text-xs truncate">{{ row.activity.name }}</div>
          <div class="flex-1 h-3 bg-subtle rounded overflow-hidden">
            <div class="h-full" :class="row.kg < 0 ? 'bg-success' : 'bg-primary'" :style="{ width: `${maxKg ? (Math.abs(row.kg) / maxKg) * 100 : 0}%` }" />
          </div>
          <div class="w-32 text-right text-xs">
            {{ formatImpact(row.kg) }}
            <span class="text-gray-400">{{ report.directTotal ? ((row.kg / report.directTotal) * 100).toFixed(1) : "0.0" }}%</span>
          </div>
        </div>
      </div>

      <div v-if="report && !report.calculated" class="mt-2 text-xs text-gray-500">
        <div class="font-medium mb-1">Why this is not a complete result:</div>
        <ul class="list-disc pl-4 space-y-0.5 max-h-48 overflow-auto">
          <li v-for="reason in report.reasons" :key="reason">{{ reason }}</li>
        </ul>
      </div>
    </div>

    <!-- Direct elementary characterisation — the audit trail behind the second figure -->
    <details v-if="report?.elementaryRows.length" class="border border-line rounded bg-white">
      <summary class="px-3 py-2 text-sm font-semibold cursor-pointer select-none">Direct elementary-flow characterisation</summary>
      <div class="px-3 pb-3">
        <p class="text-[11px] text-gray-500 mb-2">
          {{ options.meta?.climate?.method?.profile }} · method {{ options.meta?.climate?.method?.version }} ·
          {{ options.meta?.climate?.source?.filename }}. Only a published zero factor counts as no
          contribution; a flow without a factor stays unresolved. Activity scale is applied once.
        </p>
        <div class="overflow-x-auto">
          <table class="w-full text-[11px] border-collapse">
            <thead>
              <tr class="text-left text-gray-500 border-b border-line">
                <th class="py-1 pr-2 font-medium">Exchange</th>
                <th class="py-1 pr-2 font-medium">Amount</th>
                <th class="py-1 pr-2 font-medium">Factor (kg CO2e / unit)</th>
                <th class="py-1 pr-2 font-medium">Activity scale</th>
                <th class="py-1 font-medium">Contribution</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in report.elementaryRows" :key="row.flow.id" class="border-b border-subtle last:border-0 align-top">
                <td class="py-1.5 pr-2">
                  <div class="text-ink">{{ row.flow.label }}</div>
                  <div class="text-gray-400">{{ row.activity.name }} · {{ row.flow.direction }}</div>
                </td>
                <template v-if="row.ok">
                  <td class="py-1.5 pr-2">{{ row.flow.amount }} {{ unitLabel(options.units, row.flow.unitUri) }}</td>
                  <td class="py-1.5 pr-2">
                    {{ num(row.factor) }} · {{ row.region }}<span v-if="row.verifiedZero" class="text-gray-400"> · published zero</span>
                  </td>
                  <td class="py-1.5 pr-2">×{{ num(row.activityScale) }}</td>
                  <td class="py-1.5">{{ formatImpact(row.scaledContributionKg) }}</td>
                </template>
                <td v-else colspan="4" class="py-1.5 text-warning">Unresolved: {{ row.reason }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </details>

    <!-- Export -->
    <div class="border border-line rounded bg-white p-3 flex flex-col gap-3">
      <div class="text-sm font-semibold">Export files</div>
      <div class="grid grid-cols-2 gap-3">
        <div class="border border-line rounded p-2 flex items-center justify-between">
          <span class="text-sm">JSON-LD</span>
          <div class="flex gap-2">
            <button class="button text-xs" @click="downloadJson">Download</button>
            <button class="button text-xs" @click="copy('json')">{{ copied === 'json' ? 'Copied' : 'Copy' }}</button>
            <button class="button text-xs" @click="previewMode = previewMode === 'json' ? '' : 'json'">Preview</button>
          </div>
        </div>
        <div class="border border-line rounded p-2 flex items-center justify-between">
          <span class="text-sm">Turtle</span>
          <div class="flex gap-2">
            <button class="button text-xs" @click="downloadTtl">Download</button>
            <button class="button text-xs" @click="copy('ttl')">{{ copied === 'ttl' ? 'Copied' : 'Copy' }}</button>
            <button class="button text-xs" @click="previewMode = previewMode === 'ttl' ? '' : 'ttl'">Preview</button>
          </div>
        </div>
      </div>

      <div class="flex items-center gap-3">
        <button class="button text-xs" @click="downloadBoth">Download both formats</button>
        <span v-if="copied === 'error'" class="text-[11px] text-danger">Clipboard unavailable — use Preview and copy manually.</span>
      </div>

      <textarea
        v-if="previewMode"
        readonly
        rows="16"
        class="input text-[11px] font-mono w-full"
        :value="previewMode === 'json' ? jsonText : ttlText"
      />

      <p class="text-[10px] text-gray-400">
        Model:
        <a href="https://github.com/Giterborista/PEFDPP_Dataset_builder" target="_blank">PEFDPP Dataset Builder</a>
        · elementary flows {{ options.meta?.elementary?.entryCount?.toLocaleString() }} (EF 3.1)
        · BONSAI {{ options.meta?.bonsai?.version }}
      </p>
    </div>

    <SeeBackgroundData :model="model" :units="options.units ?? []" :report="report" :meta="options.meta?.bonsai ?? null" />
    <SeeSemanticTree :model="model" />
  </div>
</template>
