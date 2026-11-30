import { db } from "./db.js";

export function getIndicatorConfig(indicatorId, productGroup) {
  const params = db.prepare(`
    SELECT id, name, weight, is_bonus, fixed_score, is_general, description
    FROM parameters
    WHERE indicator_id = ? AND product_group = ?
    ORDER BY sort_order
  `).all(indicatorId, productGroup);

  if (params.length === 0) return null;

  return {
    indicator: indicatorId,
    parameters: params.map((p) => ({
      id: p.id,
      name: p.name,
      weight: p.weight,
      is_bonus: !!p.is_bonus,
      is_general: !!p.is_general,
      description: p.description ?? null,
      fixed_score: p.fixed_score,
      questions: db.prepare(`
        SELECT id, text, weight, is_general, description FROM questions WHERE parameter_id = ? ORDER BY sort_order
      `).all(p.id).map((q) => ({
        ...q,
        is_general: !!q.is_general,
        answers: db.prepare(`
          SELECT id, text, score FROM answer_options WHERE question_id = ? ORDER BY rowid
        `).all(q.id)
      }))
    }))
  };
}

export function listConfigs() {
  return db.prepare(`
    SELECT DISTINCT indicator_id || '_' || product_group AS config
    FROM parameters
    ORDER BY config
  `).all().map((r) => r.config);
}
