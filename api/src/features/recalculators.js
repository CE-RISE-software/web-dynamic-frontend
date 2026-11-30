import { Hono } from "hono";
import { getProductById, savePartialAnswers, saveCalculatorAnswers } from "../lib/productsDb.js";
import { getIndicatorConfig } from "../lib/reIndicators.js";
import { currentUser } from "../lib/currentUser.js";

const recalculators = new Hono();

function computeScore(questionnaire, answers) {
  let rawScore = 0;
  let bonusScore = 0;
  let maxRawScore = 0;
  let maxBonusScore = 0;

  for (const param of questionnaire.parameters) {
    // Step 1+2: compute parameter score
    let paramScore = param.fixed_score !== null ? param.fixed_score : 0;
    let maxParamScore = param.fixed_score !== null ? param.fixed_score : 0;

    if (param.fixed_score === null) {
      for (const q of param.questions) {
        const ans = answers[q.id];
        if (ans) paramScore += ans.score * q.weight;
        
        // Max possible for this question
        const maxAnswerScore = Math.max(...q.answers.map(a => a.score));
        maxParamScore += maxAnswerScore * q.weight;
      }
    }

    // Step 3: apply parameter weight
    const weighted = paramScore * param.weight;
    const maxWeighted = maxParamScore * param.weight;

    if (param.is_bonus) {
      bonusScore += weighted;
      maxBonusScore += maxWeighted;
    } else {
      rawScore += weighted;
      maxRawScore += maxWeighted;
    }
  }

  // Normalize to 0-1 scale
  const normalizedScore = maxRawScore > 0 ? rawScore / maxRawScore : 0;
  const normalizedBonus = maxBonusScore > 0 ? bonusScore / maxBonusScore : 0;

  return parseFloat(Math.min(1, normalizedScore + normalizedBonus).toFixed(3));
}

function resolveCalculator(productId, indicatorId, ownerSub) {
  const product = getProductById(productId, ownerSub);
  if (!product) return { error: "Product not found", status: 404 };

  const hasCalc = (product.re_calculators || []).some((e) => e.indicator === indicatorId);
  if (!hasCalc) return { error: "Calculator not applicable to this product", status: 404 };

  const questionnaire = getIndicatorConfig(indicatorId, product.product_group);
  if (!questionnaire) return { error: "Indicator configuration not found", status: 404 };

  return { product, questionnaire };
}

// List calculators for a product
recalculators.get("/:id/recalculators", (c) => {
  const product = getProductById(c.req.param("id"), currentUser(c));
  if (!product) return c.json({ error: "Product not found" }, 404);

  const result = (product.re_calculators || []).map(({ indicator, label, score, data_inputs_status, computation_status }) => ({
    indicator,
    name: label,
    score: score !== null ? Math.round(score * 10) : null,
    dataInputs: data_inputs_status,
    computation: computation_status
  }));

  return c.json(result);
});

// Get questionnaire for a specific calculator
recalculators.get("/:id/recalculators/:indicator", (c) => {
  const { product, questionnaire, error, status } = resolveCalculator(c.req.param("id"), c.req.param("indicator"), currentUser(c));
  if (error) return c.json({ error }, status);
  return c.json({ ...questionnaire, answers: (product.re_calculators || []).find((e) => e.indicator === c.req.param("indicator"))?.answers ?? {} });
});

// Save partial (draft) or final answers
recalculators.post("/:id/recalculators/:indicator", async (c) => {
  const indicatorId = c.req.param("indicator");
  const { product, questionnaire, error, status } = resolveCalculator(c.req.param("id"), indicatorId, currentUser(c));
  if (error) return c.json({ error }, status);

  const { answers, draft } = await c.req.json();

  if (draft) {
    // Calculate partial score even for drafts
    const score = computeScore(questionnaire, answers);
    savePartialAnswers(product.product_id, indicatorId, answers, score);
    return c.json({ indicator: indicatorId, score, data_inputs_status: "In Progress" });
  }

  const score = computeScore(questionnaire, answers);
  saveCalculatorAnswers(product.product_id, indicatorId, answers, score);
  return c.json({ indicator: indicatorId, score, data_inputs_status: "Ready", computation_status: "Ready" });
});

export default recalculators;
