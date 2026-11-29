import test from 'node:test';
import assert from 'node:assert/strict';
import {Ecosystem,adaptationColor,pigmentClass,visibleSpeciesCategory,speciesNameFromCategory} from './simulation.js';
import {expressDNA,STRATEGY_FIELDS,DNA_KEYS} from './genome-model.js';
import {LINKAGE_GROUPS} from './linkage-model.js';
import {GameSession,INTERVENTIONS} from './game-mode.js';
import {FOUNDER_TRAITS,formatTrait} from './founder-designer.js';

test('white and black are inherited ordinary pigments, not albinism',()=>{
 const w=new Ecosystem(29112026),base=w.gene();
 const colors=[0,1,2].map(pigmentVariant=>expressDNA({dna:{...base.dna,pigmentVariant,albino:0}}));
 assert.deepEqual(colors.map(pigmentClass),[pigmentClass(colors[0]),'white','black']);
 assert.ok(adaptationColor(colors[1]).lightness>85);
 assert.ok(adaptationColor(colors[2]).lightness<20);
 const categories=colors.map(visibleSpeciesCategory);
 assert.equal(new Set(categories).size,3);
 assert.equal(new Set(categories.map((key,i)=>speciesNameFromCategory(key,colors[i]))).size,3);
 const legacy=expressDNA({dna:{...base.dna,pigmentVariant:0,albino:1}});
 assert.notEqual(pigmentClass(legacy),'white','old albino flag does not define skin color');
 assert.equal(LINKAGE_GROUPS.flat().filter(k=>k==='pigmentVariant').length,1);
 assert.equal(new Set(LINKAGE_GROUPS.flat()).size,DNA_KEYS.length);
 assert.ok(STRATEGY_FIELDS.some(s=>s.key==='pigmentVariant'));
 assert.ok(!STRATEGY_FIELDS.some(s=>s.key==='albino'));
 assert.ok(FOUNDER_TRAITS.some(([,fields])=>fields.some(([k])=>k==='pigmentVariant')));
 assert.match(formatTrait('pigmentVariant',2),/ブラック/);
});
test('black is significantly rarer than white in a reproducible founder sample',()=>{
 const w=new Ecosystem(10101),counts=[0,0,0];
 for(let i=0;i<20000;i++)counts[w.gene().dna.pigmentVariant]++;
 assert.ok(counts[1]>=60 && counts[1]<=250,'white population should be uncommon');
 assert.ok(counts[2]<counts[1]/6,'black must be much rarer than white');
 assert.ok(counts[2]>0,'sample should include an occasional black individual');
});
test('emergency regional seeding supplies food without extra soil or water',()=>{
 const w=new Ecosystem(20261129),session=new GameSession(w);
 assert.ok(session.start(400,280,{founderGenome:w.adaptFounderToTerrain(w.gene(),0)}));
 session.points=300;
 const i=w.cell(400,280);w.grass[i]=0;w.soilWater[i]=75;
 const previousSoil=w.soil.slice(),previousMoisture=w.soilWater.slice();
 assert.ok(session.intervene('reserveForest',400,280));
 assert.ok(w.grass[i]>0);
 assert.deepEqual([...w.soil],[...previousSoil]);
 assert.deepEqual([...w.soilWater],[...previousMoisture]);
 assert.equal(session.spent,INTERVENTIONS.reserveForest.cost);
});
test('evolution sanctuary has localized heritable variation bonus',()=>{
 const w=new Ecosystem(20261129);
 w.supportZones.push({kind:'evolutionSanctuary',x:200,y:220,until:800});
 // Same random sequence: local variation should never have a lower chance.
 const [a,b]=[w.gene(),w.gene()];
 let local=0,remote=0;
 for(let i=0;i<200;i++){
  w.rng=3333+i;
  const near=w.recombine(a,b,0,0,{x:200,y:220});
  w.rng=3333+i;
  const far=w.recombine(a,b,0,0,{x:900,y:600});
  if(JSON.stringify(near.dna)!==JSON.stringify(a.dna))local++;
  if(JSON.stringify(far.dna)!==JSON.stringify(a.dna))remote++;
 }
 assert.ok(local>remote,'evolution sanctuary must meaningfully increase mutation opportunities');
});
