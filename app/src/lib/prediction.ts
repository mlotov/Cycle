// Движок прогноза цикла лежит отдельно: public/prediction.js (window.CyclePrediction).
// Он не зависит от DOM, localStorage и React и тестируется в Node: tests/cycle/prediction.test.js.
export interface PredictionEngine {
  predict(input: {
    starts: string[];
    today: string;
    periodLength?: number;
    excludeStarts?: string[];
  }): any;
  CONFIG: any;
  _internals: any;
}

const engine = (globalThis as unknown as { CyclePrediction?: PredictionEngine }).CyclePrediction;
if (!engine) throw new Error("Не загружен prediction.js — движок прогноза Cycle");

export const P: PredictionEngine = engine;
