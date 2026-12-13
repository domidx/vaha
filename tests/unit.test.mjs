import assert from 'node:assert/strict';
import * as calc from '../js/calc.js';
import * as fmt from '../js/format.js';
import { parseCsv, serializeCsv } from '../js/csv.js';

const rd = (date, weight, bodyfat, waist) => ({ date, weight, bodyfat, waist });
const rows = calc.enrich([rd('2026-11-25', 97.8, 25.1, 102), rd('2026-12-03', 96.9, 26.1, 102), rd('2026-12-09', 96.6, 26.4, 101)], 178);
const last = rows[2];
assert.equal(calc.round(last.v.fat, 2), 25.5);
assert.equal(calc.dir('fat', last.d.fat), 'up'); assert.equal(calc.round(last.d.fat, 2), 0.21);
assert.equal(calc.dir('weight', last.d.weight), 'down'); assert.equal(calc.round(last.d.weight, 1), -0.3);
assert.equal(calc.dir('bodyfat', last.d.bodyfat), 'up');
assert.equal(calc.dir('waist', last.d.waist), 'down'); assert.equal(calc.dir('waist', rows[1].d.waist), 'same');
assert.equal(calc.round(last.v.bmi, 1), 30.5); assert.equal(calc.bmiCategory(last.v.bmi), 'Obese');
assert.equal(rows[0].d.weight, null);
// optional body fat: change compares with closest earlier reading that has it
const r2 = calc.enrich([rd('2020-01-01', 80, 20, null), rd('2020-01-08', 79, null, 90), rd('2020-01-15', 78, 19, 89)], null);
assert.equal(r2[1].v.fat, null); assert.equal(calc.round(r2[2].d.bodyfat, 1), -1); assert.equal(r2[1].d.waist, null); assert.equal(calc.round(r2[2].d.waist, 1), -1);
assert.equal(r2[2].v.bmi, null);
// validate: only weight mandatory
assert.deepEqual(calc.validate({ weight: 80, bodyfat: null, waist: null }), {});
assert.ok(calc.validate({ weight: null }).weight); assert.ok(calc.validate({ weight: 80, bodyfat: 90 }).bodyfat);
// trend
assert.deepEqual(calc.trend([1, 2, 3, 4, 5]).map(x => +x.toFixed(2)), [1, 1.5, 2, 2.5, 3.5]);
// dates
assert.equal(fmt.fmtDate('2026-12-09', 'DD-MM-YYYY'), '09-12-2026'); assert.equal(fmt.fmtDate('2026-12-09', 'MM/DD/YYYY'), '12/09/2026');
assert.equal(fmt.parseDate('9-12-2026', 'DD-MM-YYYY'), '2026-12-09'); assert.equal(fmt.parseDate('12/09/2026', 'MM/DD/YYYY'), '2026-12-09');
assert.equal(fmt.parseDate('31-02-2026'), null); assert.equal(fmt.parseDate('2026-12-09'), '2026-12-09'); assert.equal(fmt.parseDate('abc'), null);
assert.equal(fmt.weekday('2026-12-09'), 'Wed');
assert.equal(fmt.fmtSigned(-0.3000000000000114, 1), '−0.3'); assert.equal(fmt.fmtSigned(0.04, 1), '0.0');
// csv
const p = parseCsv('﻿date,weight_kg,bodyfat_pct,waist_cm\r\n2015-03-25,76.8,16.6,86.5\r\n25/04/2016,80,,\r\nbad,1,2,3\r\n2016-01-01,81,,95\r\n');
assert.equal(p.readings.length, 3); assert.equal(p.skipped.length, 1); assert.equal(p.readings[1].date, '2016-01-01'); assert.equal(p.readings[2].bodyfat, null);
assert.equal(serializeCsv(p.readings), 'date,weight_kg,bodyfat_pct,waist_cm\n2015-03-25,76.8,16.6,86.5\n2016-01-01,81,,95\n2016-04-25,80,,\n');
assert.equal(parseCsv('date;weight;fat;waist\n01.02.2020;80,5;20,1;90').readings[0].weight, 80.5);
assert.ok(parseCsv('foo,bar').error);
;

// regressions fixed in review
assert.equal(fmt.fmtNum(7.515, 2), '7.52'); assert.equal(fmt.fmtNum(calc.fatKg({ weight: 50.1, bodyfat: 15 }), 2), '7.52');
assert.ok(calc.sameReading({ weight: 80, bodyfat: null, waist: undefined }, { weight: 80, bodyfat: null, waist: null }));
assert.ok(!calc.sameReading({ weight: 80 }, { weight: 80.1 })); assert.ok(!calc.sameReading({ weight: 80 }, null)); assert.ok(calc.sameReading(null, undefined));
const fut = parseCsv('date,weight_kg\n2015-03-25,76.8\n2999-01-01,80\n');
assert.equal(fut.readings.length, 1); assert.equal(fut.skipped[0].reason, 'date in the future'); assert.equal(fut.skipped[0].line, 3);
assert.equal(parseCsv('\uFEFFdate,weight_kg\r\n2015-03-25,76.8\r\n').readings.length, 1);
console.log('calc/csv/format tests passed');
