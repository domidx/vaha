// Pure calculation functions. Nothing here touches the DOM or storage.
export const LIMITS = {
  weight: [20, 400], bodyfat: [1, 70], waist: [30, 250], height: [50, 250],
};
export const PREC = { weight: 1, bodyfat: 1, fat: 2, waist: 1, bmi: 1 };
const KEYS = ['weight', 'bodyfat', 'fat', 'waist', 'bmi'];

export function round(x, d) {
  const f = 10 ** d;
  const r = Math.sign(x) * Math.round(+(Math.abs(x) * f).toFixed(6)) / f;
  return r === 0 ? 0 : r;
}
// Two readings hold the same values (optional fields compare as null when empty).
export const sameReading = (a, b) => (!a && !b) || !!(a && b && a.weight === b.weight && (a.bodyfat ?? null) === (b.bodyfat ?? null) && (a.waist ?? null) === (b.waist ?? null));
export const fatKg = rd => (rd.bodyfat == null ? null : rd.weight * rd.bodyfat / 100);
const bmiOf = (w, hCm) => (!hCm ? null : w / ((hCm / 100) ** 2));
export function bmiCategory(b) {
  const r = round(b, 1);
  return r < 18.5 ? 'Underweight' : r < 25 ? 'Normal' : r < 30 ? 'Overweight' : 'Obese';
}

// readings: array sorted ascending by date. Each result row has
//   v: values of every metric, d: change vs the closest earlier reading that has a value for that metric.
export function enrich(readings, height) {
  const last = { weight: null, bodyfat: null, fat: null, waist: null, bmi: null };
  return readings.map(rd => {
    const v = {
      weight: rd.weight, bodyfat: rd.bodyfat ?? null, fat: fatKg(rd), waist: rd.waist ?? null,
      bmi: bmiOf(rd.weight, height),
    };
    const d = {};
    for (const k of KEYS) {
      if (v[k] != null) { d[k] = last[k] == null ? null : v[k] - last[k]; last[k] = v[k]; } else d[k] = null;
    }
    return { ...rd, v, d };
  });
}

// 'up' | 'down' | 'same' | null (no previous value)
export function dir(key, delta) {
  if (delta == null) return null;
  const r = round(delta, PREC[key]);
  return r > 0 ? 'up' : r < 0 ? 'down' : 'same';
}

// Moving average of the last n non-null values (fewer at the start). Output aligned with input.
export function trend(values, n = 4) {
  const win = []; const out = [];
  for (const v of values) {
    if (v == null) { out.push(null); continue; }
    win.push(v); if (win.length > n) win.shift();
    out.push(win.reduce((a, b) => a + b, 0) / win.length);
  }
  return out;
}

// Returns an object of error messages (empty when valid).
export function validate({ weight, bodyfat, waist }) {
  const e = {};
  const chk = (k, v, req, label) => {
    if (v == null) { if (req) e[k] = `${label} is required`; return; }
    if (Number.isNaN(v)) { e[k] = 'Enter a number'; return; }
    const [lo, hi] = LIMITS[k];
    if (v < lo || v > hi) e[k] = `${label} must be between ${lo} and ${hi}`;
  };
  chk('weight', weight, true, 'Weight'); chk('bodyfat', bodyfat, false, 'Body fat'); chk('waist', waist, false, 'Waist');
  return e;
}
