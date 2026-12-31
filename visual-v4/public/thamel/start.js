import {StreetMemory} from '../street-stories.js';
import {playThamel} from './game.js';
let storage,name;
try{
  storage=localStorage;
  name=sessionStorage.getItem('gb-thamel-name');
  sessionStorage.removeItem('gb-thamel-name');
}catch{}
playThamel({memory:new StreetMemory(storage),name,onExit:()=>location.assign('/')});
