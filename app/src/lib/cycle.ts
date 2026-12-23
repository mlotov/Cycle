import { P } from "./prediction";
import * as helpers from "./helpers";

// Единый объект для UI: движок прогноза + утилиты состояния/дат/дневника.
export const E: any = { ...P, ...helpers };
