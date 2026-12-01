import test from 'node:test';
import assert from 'node:assert/strict';
import {DERIVED_FIELDS,derivedDashboardHTML,formatDerivedValue} from './founder-derived-dashboard.js';
import {GENOME_DERIVATION_FORMULAS} from './founder-formulas.js';
import {expressDNA,STRATEGY_FIELDS} from './genome-model.js';

test('all founder derived dashboard fields are backed by actual genome formulas',()=>{
 const formulas=new Map(GENOME_DERIVATION_FORMULAS.map(row=>[row[0],row]));
 assert.equal(DERIVED_FIELDS.length,37);
 for(const field of DERIVED_FIELDS)assert.ok(formulas.has(field.key),'formula missing for '+field.key);
 assert.ok(DERIVED_FIELDS.some(field=>field.key==='pigmentVariant'));
 assert.ok(!DERIVED_FIELDS.some(field=>field.key==='albino'));
});
test('rare white and black display as ordinary heritable colors',()=>{
 const html=derivedDashboardHTML();
 assert.match(html,/data-derived-value="pigmentVariant"/);
 assert.doesNotMatch(html,/data-derived-value="albino"/);
 assert.match(formatDerivedValue('pigmentVariant',1),/ホワイト/);
 assert.match(formatDerivedValue('pigmentVariant',2),/ブラック/);
 const base={dna:{pigmentVariant:2,albino:0}};
 const value=expressDNA(base);
 assert.equal(value.pigmentVariant,2);
 assert.ok(STRATEGY_FIELDS.some(row=>row.key==='pigmentVariant'));
});
