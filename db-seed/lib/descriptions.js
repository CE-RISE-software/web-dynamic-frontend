/**
 * Human-readable descriptions for parameters and questions.
 * These are displayed in the UI to help users understand what they are answering.
 *
 * PARAMETER_DESCRIPTIONS  — keyed by parameter_ref (e.g. "P1_documentation")
 * QUESTION_DESCRIPTIONS   — keyed by "{configKey}_{questionId}" (most specific)
 *                           or "{indicatorId}_{questionId}" (shared fallback)
 *
 * Add new keys here; the seed script will pick them up on the next run.
 */

// ─── Parameter descriptions ────────────────────────────────────────────────────

const PARAMETER_DESCRIPTIONS = {
  // ── REcycle ──────────────────────────────────────────────────────────────────
  P1_documentation:
    "Assesses the availability and accessibility of product documentation needed by professional recyclers, including product identification, material lists, safety instructions, and disassembly guidance.",

  P2_material_composition:
    "Evaluates how thoroughly the product's material makeup is disclosed — completeness of the Bill of Materials (BoM), location of critical raw materials (CRM), and identification of hazardous substances.",

  P3_depollution:
    "Covers the identification, accessibility, and safe removal of hazardous or polluting components before material recovery begins. Proper depollution is a legal requirement in most recycling frameworks.",

  P4_dismantling:
    "Measures how easily a professional recycler can physically disassemble the product, considering the number of required steps, type of fasteners and joints, and the tools needed.",

  P5_recyclability_rate:
    "Evaluates the proportion of the product's key materials that can be effectively recovered and recycled at end of life, based on current industrial recycling processes.",

  P6_takeback_scheme:
    "Bonus parameter — assesses whether the manufacturer offers a take-back programme for collecting the product at end of life and ensuring it is properly recycled or recovered.",

  // ── REpair ───────────────────────────────────────────────────────────────────
  P1_repair_documentation:
    "Evaluates the availability of repair-relevant documentation such as service manuals, exploded-view diagrams, and error code references accessible to independent repairers.",

  P2_spare_parts:
    "Assesses whether spare parts (components likely to fail or wear) are available to independent repair providers at a reasonable cost and for an adequate period after market release.",

  P3_repair_dismantling:
    "Measures how easily the product can be disassembled for repair purposes, including the number of steps, fastener types, and tools required to access key components.",

  P4_repair_tools:
    "Assesses whether repairs can be performed with standard tools, or whether specialised, proprietary, or single-use tools are required, which can limit independent repairability.",

  P5_software_access:
    "Evaluates whether software diagnostics, firmware updates, and calibration tools needed to complete repairs are accessible to independent service providers.",

  // ── REuse ─────────────────────────────────────────────────────────────────────
  P1_reuse_documentation:
    "Covers documentation that supports safe and effective reuse of the product, including functional specifications, known defects, and handling instructions.",

  P2_data_erasure:
    "Assesses whether the product supports reliable and verifiable data erasure procedures, which is a prerequisite for safe reuse of devices that store personal or sensitive data.",

  P3_functionality_testing:
    "Evaluates whether standardised testing procedures exist to verify full product functionality before reuse, ensuring quality assurance in the second-hand market.",

  P4_reuse_lifespan:
    "Measures the expected remaining useful life of the product and any critical components at end of first use, informing the viability and value of reuse.",

  // ── REfurbish ─────────────────────────────────────────────────────────────────
  P1_refurbish_dismantling:
    "Measures how easily the product can be disassembled to the component level for inspection, cleaning, replacement of worn parts, and reassembly during refurbishment.",

  P2_cosmetic_restoration:
    "Evaluates the feasibility of restoring the product's cosmetic condition — including housing, displays, and external parts — to a like-new or grade-A standard.",

  P3_component_availability:
    "Assesses the availability of replacement components needed during refurbishment, including batteries, screens, connectors, and other high-wear or easily damaged parts.",

  // ── REmanufacture ─────────────────────────────────────────────────────────────
  P1_remanufacture_dismantling:
    "Assesses how easily the product can be fully disassembled to the individual component level, which is necessary for sorting, inspection, reconditioning, and reassembly in remanufacturing.",

  P2_component_reconditioning:
    "Evaluates whether key components can be reconditioned to meet original performance specifications, including cleaning, surface treatment, wear correction, and functional testing.",

  P3_remanufacture_documentation:
    "Covers access to technical documentation (assembly drawings, tolerances, test specifications) needed by remanufacturers to restore the product to as-new condition.",
};

// ─── Question descriptions ─────────────────────────────────────────────────────
//
// Key format:
//   "{configKey}_{questionId}"   — product-group-specific (highest priority)
//   "{indicatorId}_{questionId}" — shared across all product groups for that indicator

const QUESTION_DESCRIPTIONS = {
  // ── REcycle — Documentation (Q1.x) ───────────────────────────────────────────
  // Shared across all REcycle product groups
  "REcycle_Q1.1":
    "A unique product identifier (type, brand, model, serial number) allows recyclers to quickly match the product to its technical documentation and material data sheets.",

  "REcycle_Q1.2":
    "A Bill of Materials lists all components and materials in the product. A complete BoM is essential for recyclers to plan material recovery and identify valuable or hazardous substances.",

  "REcycle_Q1.3":
    "A safety manual describes handling precautions, hazardous materials, and safety risks relevant to disassembly and recycling. It protects workers and ensures regulatory compliance.",

  "REcycle_Q1.4":
    "A disassembly manual provides step-by-step instructions for taking apart the product, directly improving the efficiency and completeness of the recycling process.",

  // ── REcycle — Material composition (Q2.x) ────────────────────────────────────
  // Q2.1 text differs by product group — use configKey-specific keys
  "REcycle_Battery_Q2.1":
    "Indicates how completely the battery's material composition is documented in the BoM, expressed as a percentage of total product mass. Higher completeness supports better material sorting.",

  "REcycle_Heatpump_Q2.1":
    "Indicates how completely the heat pump's material composition is documented in the BoM, expressed as a percentage of total product mass. Higher completeness supports better material sorting.",

  "REcycle_Laptop_Q2.1":
    "The material composition disclosure score reflects the overall quality and completeness of material reporting, assessed against a standardised framework used in eco-design evaluations.",

  "REcycle_PV_Q2.1":
    "Indicates how completely the PV panel's material composition is documented in the BoM, expressed as a percentage of total product mass. Higher completeness supports better material sorting.",

  "REcycle_Printer_Q2.1":
    "Indicates how completely the printer's material composition is documented in the BoM, expressed as a percentage of total product mass. Higher completeness supports better material sorting.",

  // Q2.2 and Q2.3 are shared core questions
  "REcycle_Q2.2":
    "Critical raw materials (CRMs) are economically strategic materials with high supply risk. Knowing their presence and location in the product enables targeted recovery during recycling.",

  "REcycle_Q2.3":
    "Hazardous materials require special handling during recycling. Knowing their concentration and location allows recyclers to safely manage, segregate, and treat these substances.",

  // Q2.4 is Laptop-specific
  "REcycle_Laptop_Q2.4":
    "Classifying materials by recyclability helps prioritise material choices in design and enables targeted recovery of high-value or priority materials during end-of-life processing.",

  // ── REcycle — Depollution (Q3.x) ─────────────────────────────────────────────
  "REcycle_Q3.1":
    "A published list of pollutant components helps recyclers quickly identify which parts must be removed and treated separately before the product can be shredded or processed for bulk material recovery.",

  "REcycle_Q3.2":
    "Clear marking or labelling of pollutant components allows recyclers to quickly locate and segregate hazardous parts, reducing the risk of contamination in recovered material streams.",

  "REcycle_Q3.3":
    "The number of disassembly steps required to access and remove pollutant components directly affects how efficiently and cost-effectively depollution can be performed at industrial scale.",

  "REcycle_Q3.4":
    "The type of tools required to remove pollutant components affects accessibility for independent and small-scale recyclers who may not have specialist equipment.",

  "REcycle_Q3.5":
    "The fastener type connecting pollutant components determines whether they can be removed non-destructively and with standard tools, supporting safe and clean separation.",

  // ── REcycle — Dismantling (Q4.x) ─────────────────────────────────────────────
  // Battery-specific
  "REcycle_Battery_Q4.1.1":
    "The number of steps required to separate the battery pack into modules indicates overall disassembly complexity. Fewer steps mean faster, more cost-effective recycling.",

  "REcycle_Battery_Q4.1.2":
    "The type of joints connecting pack to modules determines whether components can be separated without damage, preserving material quality for downstream recovery.",

  "REcycle_Battery_Q4.1.3":
    "Tools required to dismantle the pack into modules affect whether independent recyclers can perform this step without investing in specialised equipment.",

  "REcycle_Battery_Q4.2.1":
    "The number of steps required to separate modules into individual cells determines the depth of disassembly achievable in industrial recycling operations.",

  "REcycle_Battery_Q4.2.2":
    "Joint type between modules and cells affects the feasibility of non-destructive cell-level disassembly, which is important for second-life battery applications.",

  "REcycle_Battery_Q4.2.3":
    "Tool requirements for module-to-cell disassembly determine whether this level of dismantling is accessible to independent or specialised recyclers.",

  // Generic dismantling question fallbacks (for Heatpump, Laptop, PV, Printer)
  "REcycle_Q4.1.1":
    "The number of disassembly steps required to access this major assembly indicates overall dismantling complexity. Fewer steps mean more efficient recycling.",

  "REcycle_Q4.1.2":
    "The type of joints connecting this assembly determines whether it can be separated cleanly and non-destructively, preserving material purity.",

  "REcycle_Q4.1.3":
    "The tools required for this disassembly step affect whether independent recyclers can perform it without specialist equipment.",

  // ── REcycle — Recyclability rate (Q5.x) ──────────────────────────────────────
  // Battery-specific component recyclability
  "REcycle_Battery_Q5.1":
    "The recyclability rate of the active cathode material indicates what percentage can be recovered through current industrial hydrometallurgical or pyrometallurgical processes.",

  "REcycle_Battery_Q5.2":
    "The recyclability rate of the cathode current collector (typically aluminium foil) reflects the recovery efficiency for this component in industrial battery recycling.",

  "REcycle_Battery_Q5.3":
    "The recyclability rate of the active anode material (typically graphite) indicates how effectively this high-mass component can be recovered at end of life.",

  "REcycle_Battery_Q5.4":
    "The recyclability rate of the anode current collector (typically copper foil) reflects the recovery efficiency for this component in current industrial processes.",

  "REcycle_Battery_Q5.5":
    "The recyclability rate of lithium salt in the electrolyte reflects how effectively this critical raw material can be recovered and reintroduced into the supply chain.",

  // Generic recyclability rate fallback for other product groups
  "REcycle_Q5.1":
    "The overall recyclability rate indicates what percentage of the product's total mass can be effectively recovered and recycled through currently available industrial processes.",

  // ── REcycle — Take-back scheme (Q6.x) ────────────────────────────────────────
  "REcycle_Q6.1.1":
    "A manufacturer take-back scheme supports circular economy goals by ensuring products are collected from end users and properly recycled or recovered, rather than entering general waste streams.",

  "REcycle_Q6.1.2":
    "The collection system describes how end users return products under the take-back scheme. Convenient, free-of-charge collection systems significantly improve participation rates.",
};

// ─── Lookup helpers ────────────────────────────────────────────────────────────

/**
 * Returns a description for a parameter by its parameter_ref.
 * Falls back to a placeholder using the parameter name if no match is found.
 * @param {string} parameterRef  e.g. "P1_documentation"
 * @param {string} paramName     the parameter's display name, used as fallback
 * @returns {string}
 */
export function getParamDescription(parameterRef, paramName) {
  return PARAMETER_DESCRIPTIONS[parameterRef] ?? `Assessment of ${paramName.toLowerCase()} for this product.`;
}

/**
 * Returns a description for a question.
 * Tries configKey-specific key first, then indicator-level fallback,
 * then generates a placeholder from the question text so the field is never empty.
 * @param {string} configKey    e.g. "REcycle_Battery"
 * @param {string} indicatorId  e.g. "REcycle"
 * @param {string} questionId   e.g. "Q1.1"
 * @param {string} questionText the question's display text, used as fallback
 * @returns {string}
 */
export function getQuestionDescription(configKey, indicatorId, questionId, questionText) {
  return (
    QUESTION_DESCRIPTIONS[`${configKey}_${questionId}`] ??
    QUESTION_DESCRIPTIONS[`${indicatorId}_${questionId}`] ??
    `Rate the following for this product: "${questionText}"`
  );
}
