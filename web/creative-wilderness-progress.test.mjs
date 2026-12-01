import test from 'node:test';
import assert from 'node:assert/strict';
import {Ecosystem} from './simulation.js';
import {GameSession,INTERVENTIONS,CREATIVE_ONLY_INTERVENTIONS} from './game-mode.js';
import {runAutoTrial} from './auto-play-core.js';

function wilderness(seed=202612031){
 const w=new Ecosystem(seed);w.wildernessMode=true;w.reset();w.headless=true;
 const s=new GameSession(w);
 const p=w.wildernessOrigin;
 assert.ok(s.start(p.x,p.y,{founderGenome:w.adaptFounderToTerrain(w.gene(),0)}));
 return {w,s,p};
}
test('bare dryland expands through water retention, planting and soil improvement',()=>{
 const {w,s,p}=wilderness();
 const x=p.x+180,y=p.y,i=w.cell(x,y);
 assert.equal(w.tiles[i],2);
 w.soilWater[i]=0;w.grass[i]=0;w.soil[i]=0;
 // Clear all neighboring tiles so other cells cannot satisfy planting.
 for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++){
  if(dx*dx+dy*dy>4)continue;
  const j=w.cell(x+dx*20,y+dy*20);
  w.tiles[j]=2;w.soilWater[j]=0;w.grass[j]=0;
 }
 const initialPoints=s.points;
 assert.equal(s.intervene('seed',x,y),false,'no seeds germinate on bone-dry ground');
 assert.equal(s.points,initialPoints,'failed action costs nothing');
 assert.equal(s.intervene('moistureRetention',x,y),true);
 assert.equal(w.tiles[i],2,'water treatment must not directly rewrite terrain');
 assert.equal(w.grass[i],0,'water treatment must not conjure plants');
 assert.ok(w.soilWater[i]>=38);
 assert.equal(s.intervene('fertilize',x,y),true);
 assert.equal(w.grass[i],0,'fertility does not spawn plants');
 assert.ok(w.soil[i]>0);
 assert.equal(s.intervene('seed',x,y),true);
 assert.equal(w.tiles[i],0,'landscape changes only when plants successfully take hold');
 assert.ok(w.grass[i]>0);
 assert.equal(s.points,initialPoints-INTERVENTIONS.moistureRetention.cost-
  INTERVENTIONS.fertilize.cost-INTERVENTIONS.seed.cost);
});
test('creative terrain commands cannot spend game points or alter map',()=>{
 const {w,s,p}=wilderness(202612032);
 const x=p.x+200,y=p.y,i=w.cell(x,y),before=w.tiles[i],points=s.points;
 for(const kind of CREATIVE_ONLY_INTERVENTIONS){
  assert.equal(s.canIntervene(kind,x,y),false,kind);
  assert.equal(s.intervene(kind,x,y),false,kind);
 }
 assert.equal(w.tiles[i],before);
 assert.equal(s.points,points);
});
test('water retention slows local evaporation, expires, and allows remote sites',()=>{
 const a=wilderness(202612033),b=wilderness(202612033);
 const x=a.p.x+200,y=a.p.y,i=a.w.cell(x,y);
 for(const world of [a.w,b.w]){
  world.soilWater[i]=38;
  world.weather='sunny';world.weatherUntil=1000;
 }
 assert.ok(a.s.intervene('moistureRetention',x,y));
 // Reset to identical starting water values after the intervention to
 // measure retention rather than the immediate +30 boost.
 a.w.soilWater[i]=b.w.soilWater[i]=38;
 for(let t=0;t<120;t++){a.w.step();b.w.step();}
 assert.ok(a.w.soilWater[i]>b.w.soilWater[i]+2,'retained soil must stay wetter');
 assert.equal(a.w.moistureRetentionZones.length,1);
 for(let t=0;t<200;t++)a.w.step();
 assert.equal(a.w.moistureRetentionZones.length,0,'treatment should expire');
});
test('headless random and adaptive policies never perform creative edits',()=>{
 for(const policy of ['random','adaptive']){
  const run=runAutoTrial({seed:202612034,steps:300,interval:100,
   map:'wilderness',founders:1,policy,run:1,actionInterval:30});
  assert.ok(run.interventions.every(action=>!CREATIVE_ONLY_INTERVENTIONS.includes(action.kind)));
  assert.equal(run.summary.pointsSpent,run.interventions.reduce((n,a)=>n+a.cost,0));
 }
});
