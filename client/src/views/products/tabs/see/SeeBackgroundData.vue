<script setup>
import { computed } from "vue";
import { allFlows, bonsaiAffectsClimate, bonsaiContribution, formatImpact } from "./seeCalc.js";

/**
 * The audit trail behind the climate number: which BONSAI record each flow drew on, its raw
 * catalogue intensity, the converted demand, and the activity scale applied.
 *
 * Ported from upstream's renderBonsaiReview. Without this the result is a number you cannot
 * check — this is how a reviewer confirms it.
 */
const props = defineProps({
  model: { type: Object, required: true },
  units: { type: Array, default: () => [] },
  report: { type: Object, default: null },
  meta: { type: Object, default: null }
});

const num = (v, digits = 6) =>
  Number(v).toLocaleString(undefined, { maximumSignificantDigits: digits });

const rows = computed(() => {
  const scaledByFlow = new Map((props.report?.direct ?? []).map((r) => [r.flow.id, r]));

  return allFlows(props.model)
    .filter(({ flow }) => flow.sourceMode === "bonsai")
    .map(({ activity, flow }) => {
      const provider = flow.backgroundProvider ?? null;
      // A ProductFlow *output* mapped to BONSAI is descriptive provenance — counting it would
      // double-count the burden already carried by the inputs.
      const contributes = bonsaiAffectsClimate(props.model, flow);
      const contribution = contributes ? bonsaiContribution(props.units, activity, flow) : null;
      const scaled = scaledByFlow.get(flow.id);

      return { activity, flow, provider, contributes, contribution, scaled };
    });
});
</script>

<template>
  <details class="border border-line rounded bg-white">
    <summary class="px-3 py-2 text-sm font-semibold cursor-pointer select-none">
      Background data and calculation details
    </summary>

    <div class="px-3 pb-3">
      <p class="text-[11px] text-gray-500 mb-2">
        <template v-if="meta">
          {{ meta.providerCodes?.toLocaleString() }} BONSAI provider codes ·
          {{ meta.gwp100Records?.toLocaleString() }} GWP100 records · {{ meta.version }}.
        </template>
        Source intensities are catalogue provenance, not product-system results.
      </p>

      <div v-if="!rows.length" class="text-xs text-gray-400 border border-dashed border-line rounded p-3">
        <div class="font-medium text-gray-500">No BONSAI datasets selected</div>
        BONSAI can supply product inputs, describe product outputs, or model waste treatment.
      </div>

      <div v-else class="overflow-x-auto">
        <table class="w-full text-[11px] border-collapse">
          <thead>
            <tr class="text-left text-gray-500 border-b border-line">
              <th class="py-1 pr-2 font-medium">Foreground flow</th>
              <th class="py-1 pr-2 font-medium">Selected BONSAI provider</th>
              <th class="py-1 pr-2 font-medium">Source intensity</th>
              <th class="py-1 font-medium">Direct contribution</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in rows" :key="row.flow.id" class="border-b border-subtle last:border-0 align-top">
              <td class="py-1.5 pr-2">
                <div class="text-ink">{{ row.flow.label }}</div>
                <div class="text-gray-400">{{ row.activity.name }}</div>
              </td>

              <td class="py-1.5 pr-2">
                <template v-if="row.provider?.code">
                  <div class="text-ink">{{ row.provider.label }}</div>
                  <div class="text-gray-400">
                    {{ row.provider.code }} ·
                    {{ row.provider.region || "region not selected" }} ·
                    {{ row.provider.referenceUnit || "reference unit not selected" }}
                  </div>
                </template>
                <span v-else class="text-gray-400">Provider selection incomplete</span>
              </td>

              <td class="py-1.5 pr-2">
                <span v-if="Number.isFinite(Number(row.provider?.gwp100))" class="text-ink">
                  {{ num(row.provider.gwp100) }} {{ row.provider.emissionUnit }} / {{ row.provider.referenceUnit }}
                </span>
                <span v-else class="text-gray-400">Complete selection</span>
              </td>

              <td class="py-1.5">
                <template v-if="!row.contributes">
                  <div class="text-ink">{{ row.flow.direction === "input" ? "Incoming waste mapping only" : "Output mapping only" }}</div>
                  <div class="text-gray-400">Not added as an environmental burden</div>
                </template>
                <template v-else-if="row.contribution?.ok">
                  <div class="text-ink">
                    {{ formatImpact(row.scaled?.scaledContributionKg ?? row.contribution.contributionKg) }}
                  </div>
                  <div class="text-gray-400">
                    {{ num(row.contribution.conversion.demand) }} {{ row.provider.referenceUnit }} per activity unit ·
                    activity scale ×{{ num(row.scaled?.activityScale ?? 1) }}
                  </div>
                </template>
                <span v-else class="text-warning">{{ row.contribution?.reason }}</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  </details>
</template>
