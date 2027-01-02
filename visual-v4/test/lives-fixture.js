// The real Thamel map as the lives tests use it, built once.
import {readFileSync} from 'node:fs';
import {validatePlace,clearCarriageways,buildColliders,nearestRoadName} from '../public/places.js';
import {planBlock,shopFronts} from '../public/street-block.js';
import {buildRoutes} from '../public/place-life.js';
import {circuitStop} from '../public/road-network.js';
import {buildNav} from '../public/lives-nav.js';
import {buildTown} from '../public/lives.js';
let cached=null;
export function thamel(){
 if(cached)return cached;
 const place=validatePlace(JSON.parse(readFileSync(new URL('../../data/geo/places/kathmandu-thamel.json',import.meta.url))));
 clearCarriageways(place);
 const boxes=buildColliders(place).boxes,{walks,index}=buildRoutes(place,boxes),nav=buildNav(walks,index);
 const stalls=(planBlock(place)?.furn.stalls??[]).map(s=>({id:s.id,kind:s.kind,x:s.keeper.x,z:s.keeper.z,heading:s.keeper.heading,sx:s.x,sz:s.z}));
 const town=buildTown(place,nav,{stalls,shops:shopFronts(place),street:(x,z)=>nearestRoadName(place,x,z),index,start:circuitStop(place.id)});
 return cached={place,boxes,walks,index,nav,town};
}
