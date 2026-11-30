import test from 'node:test';
import assert from 'node:assert/strict';
import {Ecosystem} from './simulation.js';
import {GameSession} from './game-mode.js';
import {runAutoTrial,analyzeAutoRuns} from './auto-play-core.js';

test('hungry juvenile actually consumes grass without free food creation',()=>{
 const w=new Ecosystem(2026120101);w.headless=true;
 const i=w.tiles.findIndex(t=>t===0);
 const x=(i%60+.5)*20,y=(Math.floor(i/60)+.5)*20;
 const g=w.adaptFounderToTerrain(w.gene(),0);
 const result=w.introduce(x,y,1,g);
 assert.equal(result.types,1);
 const baby=w.units[0];
 w.units=[baby];baby.stage='juvenile';baby.age=65;baby.energy=50;
 w.tiles[i]=0;w.grass[i]=70;
 const before=w.grass[i],success=baby.forageSuccess;
 w.step();
 assert.ok(baby.forageSuccess>success,'juvenile must feed when edible grass touches it');
 assert.ok(w.grass[i]<before,'nutrition must be taken from actual plant biomass');
 assert.ok(Number.isFinite(baby.energy));
});
test('wilderness founder oases scale with initial species count only',()=>{
 const one=new Ecosystem(2026120102);
 one.wildernessMode=true;one.reset();
 assert.equal(one.tiles.filter(t=>t===0).length,3);
 assert.equal(one.tiles.filter(t=>t===1).length,3);
 const many=new Ecosystem(2026120102);
 many.wildernessMode=true;many.reset();
 const session=new GameSession(many);
 const start=many.wildernessOrigin;
 assert.ok(session.start(start.x,start.y,{founderCount:3,founderGenome:many.adaptFounderToTerrain(many.gene(),0)}));
 assert.equal(session.founderCount,3);
 assert.equal(many.units.length,24);
 assert.equal(many.tiles.filter(t=>t===0).length,9);
 assert.equal(many.tiles.filter(t=>t===1).length,5);
});
test('egg-only season is counted without declaring extinction',()=>{
 const w=new Ecosystem(2026120103);w.headless=true;
 const g=w.adaptFounderToTerrain(w.gene(),0);
 w.eggs=[{id:10,x:600,y:400,g,age:0,hatchAt:100000,energy:100,
   heatExposure:0,dead:false}];
 for(let i=0;i<30;i++)w.step();
 assert.equal(w.longestEggOnlySteps,30);
 assert.equal(w.units.length,0);
 assert.equal(w.eggs.length,1);
 assert.ok(w.eggs[0].age>0);
});
test('adaptive unattended intervention obeys costs and is reproducible',()=>{
 const opts={seed:2026120104,map:'wilderness',founders:3,policy:'adaptive',
  steps:180,interval:60,actionInterval:30,run:1};
 const a=runAutoTrial(opts),b=runAutoTrial(opts);
 assert.equal(a.summary.founders,3);
 assert.equal(a.summary.actions,a.interventions.length);
 assert.equal(a.summary.pointsSpent,a.interventions.reduce((sum,row)=>sum+row.cost,0));
 assert.deepEqual(a.interventions,b.interventions);
 assert.equal(a.summary.population,b.summary.population);
 assert.ok(a.summary.juvenileStarvation>=0);
 assert.ok(a.summary.eggOnlyMax>=0);
 assert.equal(analyzeAutoRuns([a.summary]).runs,1);
});
