const SOURCE_URL = "https://ce-rise-models.codeberg.page/re-indicators-specification/calculation.json";
const CORE_YAML_BASE = "https://codeberg.org/CE-RISE-models/re-indicators-specification/raw/branch/main/model/indicators";

function transformConfig(configKey, raw) {
  return {
    config: configKey,
    indicator_type: raw.indicator_type,
    parameters: raw.parameters.map((p) => ({
      id: p.parameter_ref,
      name: p.name,
      weight: p.weight,
      is_bonus: p.is_bonus ?? false,
      fixed_score: p.fixed_score ?? null,
      questions: (p.questions || []).map((q) => ({
        id: q.question_id,
        text: q.text,
        weight: q.weight,
        answers: q.answers.map((a) => ({
          id: a.answer_id,
          text: a.text,
          score: a.score
        }))
      }))
    }))
  };
}

/**
 * Fetches a _core.yaml and extracts:
 *   - parameter IDs (Set) from `ifabsent: string(P...)`
 *   - question weights (Map<questionId, weight>) from question class definitions
 *     where `ifabsent: string(Q...)` is followed by `ifabsent: float(...)`
 */
async function fetchCoreData(indicatorId) {
  const url = `${CORE_YAML_BASE}/${indicatorId}_core.yaml`;
  try {
    const res = await fetch(url);
    if (!res.ok) return { paramRefs: new Set(), coreQuestionWeights: new Map() };
    const text = await res.text();

    const paramMatches = [...text.matchAll(/ifabsent:\s*string\((P[\w]+)\)/g)];
    const paramRefs = new Set(paramMatches.map((m) => m[1]));

    // Match question ID followed (non-greedily) by its weight float — both in the same class block
    const qMatches = [...text.matchAll(/ifabsent:\s*string\((Q[\w.]+)\)[\s\S]*?ifabsent:\s*float\(([\d.]+)\)/g)];
    const coreQuestionWeights = new Map(qMatches.map((m) => [m[1], parseFloat(m[2])]));

    return { paramRefs, coreQuestionWeights };
  } catch {
    return { paramRefs: new Set(), coreQuestionWeights: new Map() };
  }
}

export async function fetchReIndicators() {
  console.log(`Fetching RE indicators from:\n  ${SOURCE_URL}`);

  const response = await fetch(SOURCE_URL);
  if (!response.ok) throw new Error(`HTTP ${response.status}: ${response.statusText}`);

  const raw = await response.json();
  const configs = raw.indicator_configurations;

  // Collect unique indicator IDs
  const indicatorIds = [...new Set(Object.values(configs).map((c) => c.indicator_type))];

  // Fetch core param refs and question weights for each indicator in parallel
  const coreData = {};
  await Promise.all(
    indicatorIds.map(async (id) => {
      coreData[id] = await fetchCoreData(id);
      const { paramRefs, coreQuestionWeights } = coreData[id];
      console.log(`  ${id} core params: ${[...paramRefs].join(", ") || "(none found)"}`);
      console.log(`  ${id} core questions: ${coreQuestionWeights.size} with weights`);
    })
  );

  const result = {};
  for (const [key, value] of Object.entries(configs)) {
    const config = transformConfig(key, value);
    const { paramRefs: indicatorCoreRefs, coreQuestionWeights } = coreData[value.indicator_type] || { paramRefs: new Set(), coreQuestionWeights: new Map() };
    // Tag each parameter and question with is_general
    config.parameters = config.parameters.map((p) => {
      const paramIsGeneral = indicatorCoreRefs.has(p.id);
      return {
        ...p,
        is_general: paramIsGeneral,
        questions: p.questions.map((q) => {
          // Question is general only if: parameter is general AND its weight matches the core weight
          const coreWeight = coreQuestionWeights.get(q.id);
          const weightMatches = coreWeight !== undefined && Math.abs(q.weight - coreWeight) < 0.0001;
          return { ...q, is_general: paramIsGeneral && weightMatches };
        })
      };
    });
    result[key] = config;
  }

  const keys = Object.keys(result);
  console.log(`  ${keys.length} configurations: ${keys.join(", ")}`);

  return result;
}
