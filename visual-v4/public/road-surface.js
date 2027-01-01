// What the ground is made of under a wheel: asphalt, stone paving or dirt. Pure, built once a world from the
// same road list the relief uses; vehicle-physics.js reads it through roadGround.surface (tyre-model.js has the
// grip of each). A grid of one-metre cells, so a lookup is one array read.
const KIND=['dirt','paving','asphalt'];
// Footways and the lanes too narrow for two cars are laid in stone; tracks are earth; the rest is tarmac.
export function roadKind(road){
 if(road.h==='track')return 0;
 if(['pedestrian','footway','path','steps','living_street'].includes(road.h)||road.w<4.2)return 1;
 return 2;
}
// roads: [{p:[[x,z],…],w,h?}]; half: the world reaches ±half; ground: what lies off the roads.
export function buildSurface({roads=[],half=250,cell=1,ground='dirt'}={}){
 const n=Math.max(1,Math.ceil(2*half/cell)),grid=new Uint8Array(n*n).fill(255),rest=Math.max(0,KIND.indexOf(ground));
 for(const road of roads){
  if(!Array.isArray(road.p)||!(road.w>0))continue;
  const kind=roadKind(road),r=road.w/2;
  for(let i=1;i<road.p.length;i++){
   const [ax,az]=road.p[i-1],[bx,bz]=road.p[i],dx=bx-ax,dz=bz-az,q=dx*dx+dz*dz||1;
   const i0=Math.max(0,Math.floor((Math.min(ax,bx)-r+half)/cell)),i1=Math.min(n-1,Math.floor((Math.max(ax,bx)+r+half)/cell));
   const j0=Math.max(0,Math.floor((Math.min(az,bz)-r+half)/cell)),j1=Math.min(n-1,Math.floor((Math.max(az,bz)+r+half)/cell));
   for(let j=j0;j<=j1;j++)for(let k=i0;k<=i1;k++){
    const x=(k+.5)*cell-half,z=(j+.5)*cell-half,t=Math.max(0,Math.min(1,((x-ax)*dx+(z-az)*dz)/q));
    // Tarmac wins where a lane crosses a road.
    const at=j*n+k;if(Math.hypot(x-ax-dx*t,z-az-dz*t)<=r&&(grid[at]===255||kind>grid[at]))grid[at]=kind;
   }
  }
 }
 const count=[0,0,0];for(let i=0;i<grid.length;i++){if(grid[i]===255)grid[i]=rest;count[grid[i]]++;}
 return {grid,n,half,cell,share:Object.fromEntries(KIND.map((k,i)=>[k,count[i]/grid.length])),
  at(x,z){const i=Math.floor((x+half)/cell),j=Math.floor((z+half)/cell);return i<0||j<0||i>=n||j>=n?ground:KIND[grid[j*n+i]];}};
}
