// One north-to-south grid for Three, Rapier, and the road users. Local Y is relative to the centre.
export function createTerrain(place,data){
 const record=data.places[place.id];
 if(!record)return null;
 const {heights,lat,lon}=record,{spacing}=data,half=record.half??data.half,n=2*half/spacing+1;
 if(lat!==place.origin.lat||lon!==place.origin.lon||half<place.half||!Number.isInteger(n)||n<3||n>257||
    !Array.isArray(heights)||heights.length!==n*n||!heights.every(Number.isFinite))throw Error('Invalid terrain for '+place.id);
 const base=heights[Math.floor(heights.length/2)],vertices=new Float32Array(n*n*3),indices=[];
 let grade=0;
 for(let row=0;row<n-1;row++)for(let col=0;col<n-1;col++){
  const a=row*n+col,b=a+1,c=a+n,d=c+1;
  indices.push(a,c,b,b,c,d);
  for(const i of [a,d])grade=Math.max(grade,Math.hypot(heights[i]-heights[b],heights[i]-heights[c])/spacing);
 }
 // A DEM does not resolve road cuttings. Compress very steep sites uniformly for playable grades.
 const scale=Math.min(1,.18/(grade||1e-9));
 const y=i=>vertices[3*i+1];
 heights.forEach((h,i)=>vertices.set([(i%n)*spacing-half,(h-base)*scale,Math.floor(i/n)*spacing-half],3*i));
 const cell=t=>Math.max(0,Math.min(n-1.000001,(t+half)/spacing));
 function surface(x,z){
  const u=cell(x),v=cell(z),i=Math.floor(u),j=Math.floor(v),a=j*n+i,fx=u-i,fz=v-j;
  const first=fx+fz<=1,b=y(a+1),c=y(a+n),corner=y(first?a:a+n+1);
  const dx=first?b-corner:corner-c,dz=first?c-corner:corner-b;
  return {height:corner+dx*(first?fx:fx-1)+dz*(first?fz:fz-1),gx:dx/spacing,gz:dz/spacing};
 }
 function rotation(x,z,heading){
  const {gx,gz}=surface(x,z),k=Math.hypot(1,gx,gz),w=Math.sqrt((1+1/k)/2);
  const a=-gz/(2*w*k),b=gx/(2*w*k),s=Math.sin(heading/2),c=Math.cos(heading/2);
  return {x:a*c-b*s,y:w*s,z:b*c+a*s,w:w*c};
 }
 return {vertices,indices:new Uint32Array(indices),spacing,half,base,scale,
  min:(Math.min(...heights)-base)*scale,max:(Math.max(...heights)-base)*scale,
  height:(x,z)=>surface(x,z).height,rotation};
}

// Split overlay triangles at grid edges and diagonals before lifting them.
// This keeps long roads, paths, parks and markings flush even at a ridge.
export function drape(geometry,terrain){
 const {position:p,uv}=geometry.attributes,idx=geometry.index.array,xyz=[],tex=[];
 const {spacing:s,half}=terrain;
 function clip(poly,axis,limit,sign){
  const out=[];
  if(!poly.length)return out;
  let a=poly.at(-1),da=sign*(axis(a)-limit);
  for(const b of poly){
   const db=sign*(axis(b)-limit);
   if((da<0)!==(db<0))out.push(a.map((q,k)=>q+(b[k]-q)*da/(da-db)));
   if(db>=0)out.push(b);
   a=b;da=db;
  }
  return out;
 }
 const x=q=>q[0],z=q=>q[1],diag=q=>x(q)+z(q);
 const start=v=>Math.floor((v+half)/s)*s-half;
 for(let k=0;k<idx.length;k+=3){
  const tri=[idx[k],idx[k+1],idx[k+2]].map(i=>[p.getX(i),p.getZ(i),p.getY(i),uv.getX(i),uv.getY(i)]);
  const xs=tri.map(x);
  for(let u=start(Math.min(...xs));u<Math.max(...xs);u+=s){
   const strip=clip(clip(tri,x,u,1),x,u+s,-1),zs=strip.map(z);
   for(let v=start(Math.min(...zs));v<Math.max(...zs);v+=s){
    const square=clip(clip(strip,z,v,1),z,v+s,-1);
    for(const side of [-1,1]){
     const poly=clip(square,diag,u+v+s,side);
     for(let j=2;j<poly.length;j++){
      const a=poly[0],b=poly[j-1],c=poly[j];
      if(Math.abs((x(b)-x(a))*(z(c)-z(a))-(x(c)-x(a))*(z(b)-z(a)))<1e-8)continue;
      for(const [px,pz,offset,tu,tv] of [a,b,c]){
       xyz.push(px,terrain.height(px,pz)+offset,pz);tex.push(tu,tv);
      }
     }
    }
   }
  }
 }
 geometry.setIndex(null);
 geometry.setAttribute('position',new p.constructor(new Float32Array(xyz),3));
 geometry.setAttribute('uv',new uv.constructor(new Float32Array(tex),2));
 geometry.deleteAttribute('normal');geometry.computeVertexNormals();
 return geometry;
}
