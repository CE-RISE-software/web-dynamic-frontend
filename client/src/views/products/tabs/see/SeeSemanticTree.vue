<script setup>
import { computed } from "vue";
import { getFlowType } from "./seeCalc.js";
import { activityConnections, graphUris, slug } from "./seeExport.js";

/**
 * The shape of the graph that will be exported: PEFStudy → Goal / Scope / ProductSystem →
 * ActivityLink → Activity → Flow, plus the supplier references between activities.
 *
 * Ported from upstream's renderSemanticTree. Shows the ontology structure rather than the form
 * layout, so a user can see what the Turtle will actually contain.
 */
const props = defineProps({
  model: { type: Object, required: true }
});

const localName = (uri) => String(uri || "").split(/[#/]/).pop() ?? "";

const flowsByUri = computed(() => {
  const { namespace } = graphUris(props.model);
  return new Map(
    props.model.dataset.activities.flatMap((a) =>
      a.flows.map((f) => [f.uri || `${namespace}${slug(f.id)}`, f])
    )
  );
});

const links = computed(() =>
  activityConnections(props.model).map((link) => ({
    from: flowsByUri.value.get(link.outputFlowUri)?.label ?? localName(link.outputFlowUri),
    to: flowsByUri.value.get(link.inputFlowUri)?.label ?? localName(link.inputFlowUri)
  }))
);

const typeLabel = (flow) => getFlowType(props.model, flow.flowTypeUri)?.className ?? "Flow";
</script>

<template>
  <details class="border border-line rounded bg-white">
    <summary class="px-3 py-2 text-sm font-semibold cursor-pointer select-none">Semantic dataset structure</summary>

    <div class="px-3 pb-3 text-[11px]">
      <ul class="pl-3 border-l border-line space-y-0.5">
        <li>
          <span class="text-ink font-medium">PEFStudy</span>
          <span class="text-gray-500"> · {{ model.study.title }}</span>
          <ul class="pl-3 border-l border-line mt-0.5 space-y-0.5">
            <li><span class="text-ink font-medium">Goal</span></li>
            <li>
              <span class="text-ink font-medium">Scope</span>
              <ul class="pl-3 border-l border-line mt-0.5 space-y-0.5">
                <li>
                  <span class="text-ink font-medium">FunctionalUnit</span>
                  <span class="text-gray-500"> · {{ model.study.functionalUnit.whatProvided }}</span>
                </li>
                <li><span class="text-ink font-medium">SystemBoundary</span></li>
              </ul>
            </li>
            <li>
              <span class="text-ink font-medium">ProductSystem</span>
              <span class="text-gray-500"> · {{ model.productSystem.name }}</span>
              <ul class="pl-3 border-l border-line mt-0.5 space-y-0.5">
                <li v-for="activity in model.dataset.activities" :key="activity.id">
                  <span class="text-ink font-medium">ActivityLink → Activity</span>
                  <span class="text-gray-500"> · {{ activity.name }}</span>
                  <ul class="pl-3 border-l border-line mt-0.5 space-y-0.5">
                    <li v-for="flow in activity.flows" :key="flow.id" class="text-gray-500">
                      Flow · {{ flow.label }} · {{ typeLabel(flow) }}
                    </li>
                  </ul>
                </li>
                <li v-for="(link, i) in links" :key="`link-${i}`">
                  <span class="text-ink font-medium">Supplier reference</span>
                  <span class="text-gray-500"> · {{ link.from }} → {{ link.to }} (shared FlowType, dcterms:source)</span>
                </li>
              </ul>
            </li>
          </ul>
        </li>
      </ul>
    </div>
  </details>
</template>
