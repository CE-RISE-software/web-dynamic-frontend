// Registry of available chart widgets for the DPP dashboard.
import { defineAsyncComponent } from "vue";

export const CHART_WIDGETS = [
  {
    id: "material-breakdown",
    label: "Material Breakdown",
    description: "Pie chart of material composition by percentage",
    colSpan: 2,
    component: defineAsyncComponent(() => import("./MaterialBreakdownWidget.vue")),
    hasData: (p) => (p?.dpp?.["material-composition"]?.material_identification ?? []).length > 0
  },
  {
    id: "content-origin",
    label: "Content Origin",
    description: "Recycled vs renewable vs virgin content",
    colSpan: 1,
    component: defineAsyncComponent(() => import("./ContentOriginWidget.vue")),
    hasData: (p) => {
      const g = p?.dpp?.["material-composition"]?.material_origin ?? {};
      return g.recycled_content_percentage != null || g.renewable_content_percentage != null;
    }
  },
  {
    id: "circularity-health",
    label: "Circularity Health",
    description: "Recyclability score, repairability index and reused components",
    colSpan: 2,
    component: defineAsyncComponent(() => import("./CircularityHealthWidget.vue")),
    hasData: (p) => p?.dpp?.circularity?.design_for_circularity != null
  },
  {
    id: "maintenance-by-type",
    label: "Maintenance by Type",
    description: "Count of maintenance actions by type",
    colSpan: 1,
    component: defineAsyncComponent(() => import("./MaintenanceByTypeWidget.vue")),
    hasData: (p) => (p?.dpp?.["instructions-maintenance"]?.maintenance_records ?? []).length > 0
  },
  {
    id: "re-scores",
    label: "R-Strategy Indicators",
    description: "Repairability, recyclability and the other R-strategy scores, 0-10",
    colSpan: 2,
    component: defineAsyncComponent(() => import("./ReScoresWidget.vue")),
    // Which indicators apply comes from the product group, so an empty list means none do.
    hasData: (p) => (p?.re_calculators ?? []).length > 0
  },
  {
    id: "see-result",
    label: "Environmental Impacts",
    description: "Climate-change footprint and the activities contributing to it",
    colSpan: 2,
    component: defineAsyncComponent(() => import("./SeeResultWidget.vue")),
    // Derived from the saved dataset; without one there is nothing to show.
    hasData: (p) => Boolean(p?.see_data)
  },
  {
    id: "compliance-status",
    label: "Compliance Status",
    description: "Standards breakdown by compliance status",
    colSpan: 1,
    component: defineAsyncComponent(() => import("./ComplianceStatusWidget.vue")),
    hasData: (p) => (p?.dpp?.compliance?.applicable_standards ?? []).length > 0
  }
];
