// Shared vehicle dimensions and masses. The multiplayer hub never accepts client-supplied mass.
const deepFreeze=o=>{Object.values(o).forEach(v=>{if(v&&typeof v==='object')deepFreeze(v)});return Object.freeze(o)};
const presetSpecs={
  sedan:{label:'Sedan',massKg:1320,cog:{x:0,y:-.13,z:.12},inertia:{x:1620,y:2070,z:535},spring:[42,36],compression:[5.2,4.5],relaxation:[6.1,5.3],power:1,brake:1,durability:1},
  suv:{label:'SUV',massKg:1870,cog:{x:0,y:-.04,z:.10},inertia:{x:2380,y:2980,z:825},spring:[46,41],compression:[5.6,5],relaxation:[6.5,5.8],power:1.25,brake:1.18,durability:1.25},
  van:{label:'Delivery van',massKg:2220,cog:{x:0,y:.02,z:-.06},inertia:{x:2680,y:3440,z:990},spring:[48,52],compression:[5.9,6.1],relaxation:[6.9,7],power:1.12,brake:1.25,durability:1.12},
  hatchback:{label:'Hatchback',massKg:1060,cog:{x:0,y:-.15,z:.08},inertia:{x:1030,y:1350,z:350},spring:[39,35],compression:[4.9,4.4],relaxation:[5.9,5],power:.83,brake:.93,durability:.90},
  taxi:{label:'Taxi',massKg:1190,cog:{x:0,y:-.13,z:.1},inertia:{x:1420,y:1800,z:460},spring:[42,36],compression:[5.2,4.5],relaxation:[6,5.1],power:.91,brake:1,durability:1},
  motorcycle:{label:'Motorcycle',massKg:260,cog:{x:0,y:-.12,z:0},inertia:{x:65,y:105,z:40},spring:[38,36],compression:[4.8,4.5],relaxation:[5.8,5.4],power:.30,brake:.70,durability:.68,traction:1.0,steerLimit:.49,bike:true,stabilized:true},
  bus:{label:'Mini-bus',massKg:4400,cog:{x:0,y:-.25,z:-.1},inertia:{x:9200,y:11000,z:2800},spring:[62,70],compression:[6.4,7.2],relaxation:[7.3,8],power:2.0,brake:1.65,durability:1.6,stabilized:true},
  tempo:{label:'Tempo',massKg:670,cog:{x:0,y:-.24,z:-.1},inertia:{x:620,y:720,z:270},spring:[40,46],compression:[5,5.4],relaxation:[5.6,6],power:.48,brake:.78,durability:.78,stabilized:true},
  rickshaw:{label:'Auto-rickshaw',massKg:410,cog:{x:0,y:-.20,z:-.08},inertia:{x:270,y:340,z:125},spring:[35,39],compression:[4.3,4.8],relaxation:[5,5.5],power:.30,brake:.66,durability:.65,stabilized:true},
  'ev-sedan':{label:'Electric sedan',massKg:1860,cog:{x:0,y:-.30,z:.03},inertia:{x:2340,y:2900,z:720},spring:[46,43],compression:[5.8,5.5],relaxation:[6.6,6.3],power:1,brake:1.32,durability:1.14,traction:1.04,maxSpeed:53,electric:true,motorTorque:420,motorReduction:8.7,regen:1.05,steerLimit:.51},
  'ev-suv':{label:'Electric SUV',massKg:2320,cog:{x:0,y:-.26,z:.01},inertia:{x:3480,y:4100,z:1180},spring:[51,49],compression:[6.4,6.1],relaxation:[7.2,6.9],power:1,brake:1.48,durability:1.35,traction:1.08,maxSpeed:48,electric:true,motorTorque:510,motorReduction:9.1,regen:1.25,steerLimit:.46},
  sports:{label:'Sports coupe',massKg:1450,cog:{x:0,y:-.24,z:-.06},inertia:{x:1540,y:1950,z:490},spring:[58,60],compression:[6.2,6.4],relaxation:[7.2,7.5],power:1.76,brake:1.57,durability:.89,traction:1.15,maxSpeed:61,steerLimit:.55},
  luxury:{label:'Luxury saloon',massKg:2010,cog:{x:0,y:-.16,z:.04},inertia:{x:3100,y:3700,z:790},spring:[37,35],compression:[6,5.8],relaxation:[7.7,7.4],power:1.43,brake:1.35,durability:1.17,traction:1.02,maxSpeed:51,steerLimit:.47},
};
const shapes={
 sedan:[1.8,4.2,1.45,.35,.42,.91,1.35,4,.95],
 suv:[1.9,4.45,1.78,.35,.42,.91,1.35,4,.95],
 van:[1.9,4.65,2.15,.35,.42,.91,1.35,4,.95],
 hatchback:[1.65,3.65,1.5,.29,.34,.69,1.12,4,.82],
 taxi:[1.75,4.05,1.5,.29,.36,.75,1.28,4,.85],
 motorcycle:[.78,2.15,1.65,.30,.30,0,.71,2,.86],
 bus:[2.05,5.5,2.65,.34,.42,.88,1.72,4,1.40],
 tempo:[1.35,3.25,1.90,.24,.29,.53,1.02,3,.97],
 rickshaw:[1.15,2.7,1.75,.24,.28,.45,.86,3,.90],
 'ev-sedan':[1.86,4.65,1.48,.34,.37,.80,1.44,4,.90],
 'ev-suv':[1.98,4.8,1.75,.36,.42,.86,1.48,4,1.02],
 sports:[1.94,4.4,1.26,.32,.29,.83,1.31,4,.75],
 luxury:[1.96,4.95,1.53,.35,.43,.84,1.52,4,.98]
};
const settledY={sedan:.895,suv:.901,van:.908,hatchback:.682,taxi:.715,motorcycle:.655,bus:1.289,tempo:.823,rickshaw:.741,'ev-sedan':.773,'ev-suv':.899,sports:.635,luxury:.842};
export const VEHICLE_PRESETS=deepFreeze(Object.fromEntries(Object.entries(presetSpecs).map(([key,spec])=>{
 const [width,length,height,wheelRadius,rest,halfTrack,halfBase,wheelCount,restY]=shapes[key];
 const native=['sedan','suv','van'].includes(key),mountY=native?-.18:-(restY-rest-wheelRadius-.08);
 const points=wheelCount===2?[[0,halfBase,'FL',true],[0,-halfBase,'RL',false]]:
   wheelCount===3?[[0,halfBase,'FL',true],[-halfTrack,-halfBase,'RL',false],[halfTrack,-halfBase,'RR',false]]:
   [[-halfTrack,halfBase,'FL',true],[halfTrack,halfBase,'FR',true],[-halfTrack,-halfBase,'RL',false],[halfTrack,-halfBase,'RR',false]];
 const mounts=points.map(([x,z,corner,front])=>({x,y:mountY,z,corner,front}));
 const collider=native?{halfWidth:.925,halfHeight:.4,halfLength:1.9}:{halfWidth:width*.47,halfHeight:Math.min(height*.39,restY-.18),halfLength:length*.47};
 return [key,{...spec,dimensions:{width,length,height,restY:settledY[key],wheelCount,wheelRadius,wheelbase:halfBase*2},rest,mounts,collider,native,halfTrack}];
})));
