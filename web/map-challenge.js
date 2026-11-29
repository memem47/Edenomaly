// Deterministic, ecology-grounded competition between founder species.
import {WORLD,terrainFitness,MAP_PROFILES} from './simulation.js';

export const CHALLENGE_PROFILES=Object.freeze(Object.keys(MAP_PROFILES));
export const MAP_PROFILE_LABELS=Object.freeze(Object.fromEntries(
 Object.entries(MAP_PROFILES).map(([key,value])=>[key,value.label])
));
const dist2=(a,b)=>(a.x-b.x)**2+(a.y-b.y)**2;
export function chooseChallengeSites(world,count=3,first=null){
 const choices=[],cell=WORLD.cell,cols=WORLD.columns,rows=WORLD.rows;
 for(let cy=2;cy<rows-2;cy+=2)for(let cx=2;cx<cols-2;cx+=2){
  const id=cy*cols+cx,terrain=world.tiles[id];
  const x=(cx+.5)*cell,y=(cy+.5)*cell;
  const neighbors=[id-1,id+1,id-cols,id+cols];
  const nearWater=neighbors.some(j=>world.tiles[j]===1);
  const grass=world.grass[id],weed=world.waterweed[id];
  const score=(terrain===1?weed:grass)+
   (nearWater?18:0)+(terrain===0||terrain===4?12:0);
  choices.push({x,y,terrain,score});
 }
 choices.sort((a,b)=>b.score-a.score||a.y-b.y||a.x-b.x);
 const sites=[];
 if(first)sites.push({x:first.x,y:first.y,terrain:world.terrain(first.x,first.y)});
 while(sites.length<count){
  const used=new Set(sites.map(p=>p.terrain));
  const candidate=choices.map(c=>({...c,rank:c.score+
   (!used.has(c.terrain)?65:0)+
   (sites.length?Math.min(100,Math.min(...sites.map(p=>Math.sqrt(dist2(p,c))))*.20):0)}))
   .filter(c=>sites.every(p=>dist2(p,c)>125*125))
   .sort((a,b)=>b.rank-a.rank)[0];
  if(!candidate)break;
  sites.push({x:candidate.x,y:candidate.y,terrain:candidate.terrain});
 }
 return sites;
}
export function rankChallengeSpecies(world,limit=6){
 const biomeCounts=new Uint16Array(6);
 for(const t of world.tiles)biomeCounts[t]++;
 return [...world.species.entries()].map(([category,sp])=>{
  const genome=sp.genome;
  const fitness=biomeCounts.reduce((sum,count,t)=>sum+count*terrainFitness(genome,t).fitness,0)/world.tiles.length;
  const generational=sp.maxGeneration-(sp.firstGeneration??0);
  // Score is observed success, not a guarantee of a global optimum.
  const score=Math.round((sp.peakCurrent??0)*3+generational*12+
    Math.min(sp.total??0,2000)*.7+(sp.current??0)*2);
  return {category,name:sp.name,score,current:sp.current??0,total:sp.total??0,
   peak:sp.peakCurrent??0,generations:generational,fitness:+fitness.toFixed(2),
   diet:+Number(genome?.diet??0).toFixed(2),stamina:genome?.dna?.stamina??null};
 }).sort((a,b)=>b.score-a.score||b.total-a.total).slice(0,limit);
}
