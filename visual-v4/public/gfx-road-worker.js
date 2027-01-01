// Works out the road's crack lines and a world's road-edge map off the main thread (gfx-road.js).
// In: the crack texture's size, or {field:{id,roads,half,opts}}. Out: the bytes, or {id,bytes,size,rect,span,ms}.
import {crackBaker,bakeRoadField} from './road-relief.js';
self.onmessage=({data})=>{
 if(data?.field){const t0=performance.now(),{id,roads,half,opts}=data.field,out=bakeRoadField(roads,half,opts);self.postMessage({id,...out,ms:performance.now()-t0},[out.bytes.buffer]);return;}
 const baker=crackBaker(data);baker.step();self.postMessage(baker.bytes,[baker.bytes.buffer]);
};
