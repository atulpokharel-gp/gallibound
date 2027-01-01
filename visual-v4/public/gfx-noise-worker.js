// Bakes surface maps off the main thread so start-up and district loads never hitch on them (see gfx-surface.js).
import {bakeRecipe,bakeMacro} from '/gfx-noise.js';
onmessage=({data:{id,name,size}})=>{
 const t0=performance.now(),out=name?bakeRecipe(name,size):{packed:bakeMacro(size)};
 postMessage({id,ms:performance.now()-t0,...out},[out.packed.buffer,...(name?[out.normal.buffer,out.rough.buffer]:[])]);
};
