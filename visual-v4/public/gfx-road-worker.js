// Works out the road's crack lines off the main thread (gfx-road.js). In: the texture size. Out: its bytes.
import {crackBaker} from './road-relief.js';
self.onmessage=({data})=>{const baker=crackBaker(data);baker.step();self.postMessage(baker.bytes,[baker.bytes.buffer]);};
