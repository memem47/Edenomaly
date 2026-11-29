import test from 'node:test';
import assert from 'node:assert/strict';
import {Ecosystem} from './simulation.js';
import {GameSession} from './game-mode.js';

function setup(){
 const w=new Ecosystem(2026112901);
 w.wildernessMode=true;w.reset();
 const s=new GameSession(w);
 const site=w.wildernessOrigin;
 assert.ok(s.start(site.x,site.y,{founderGenome:w.adaptFounderToTerrain(w.gene(),0)}));
 return {w,s,site};
}
test('planting creates food without adding fertility or water',()=>{
 const {w,s,site}=setup();
 const i=w.cell(site.x,site.y);
 w.grass[i]=0;
 const soil=w.soil.slice(),moisture=w.soilWater.slice();
 assert.ok(s.intervene('seed',site.x,site.y));
 assert.ok(w.grass[i]>0);
 assert.deepEqual([...w.soil],[...soil]);
 assert.deepEqual([...w.soilWater],[...moisture]);
});
test('soil improvement adds fertility but no biomass, biome change or water',()=>{
 const {w,s,site}=setup();
 const grass=w.grass.slice(),tiles=w.tiles.slice(),waterweed=w.waterweed.slice(),water=w.water.slice();
 const before=w.soil.reduce((a,b)=>a+b,0);
 assert.ok(s.intervene('fertilize',site.x,site.y));
 assert.ok(w.soil.reduce((a,b)=>a+b,0)>before);
 assert.deepEqual([...w.grass],[...grass]);
 assert.deepEqual([...w.tiles],[...tiles]);
 assert.deepEqual([...w.waterweed],[...waterweed]);
 assert.deepEqual([...w.water],[...water]);
});
test('dry, infertile seedless land needs water and seeds as separate inputs',()=>{
 const {w,s,site}=setup();
 const i=w.cell(site.x,site.y);
 for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++){
  if(dx*dx+dy*dy>4)continue;
  const j=w.cell(site.x+dx*20,site.y+dy*20);
  w.tiles[j]=2;w.soilWater[j]=0;w.grass[j]=0;w.waterweed[j]=0;
 }
 const pts=s.points;
 assert.equal(s.intervene('seed',site.x,site.y),false);
 assert.equal(s.points,pts);
 assert.ok(s.intervene('fertilize',site.x,site.y));
 assert.equal(w.grass[i],0,'fertility does not spontaneously make plants');
 w.soilWater[i]=45;
 assert.ok(s.intervene('seed',site.x,site.y));
 assert.equal(w.tiles[i],0);
 assert.ok(w.grass[i]>0);
});
