// Where residents can walk: a graph over the pavement lines place-life.js already traces, with short
// links across a street or a corner where nothing stands in between. Pure; no drawing.
const hyp=Math.hypot;

export function buildNav(walks,index,{gap=5,link=8,bridge=32}={}){
 const nodes=[],adj=[];
 const add=(x,z,route)=>{nodes.push({x,z,route});adj.push([]);return nodes.length-1;};
 const join=(a,b)=>{const d=hyp(nodes[a].x-nodes[b].x,nodes[a].z-nodes[b].z);adj[a].push(b,d);adj[b].push(a,d);};
 walks.forEach((w,ri)=>{
  let prev=-1,last=-Infinity;
  w.points.forEach((p,i)=>{
   if(p.s-last<gap&&i!==w.points.length-1)return;
   const n=add(p.x,p.z,ri);if(prev>=0)join(prev,n);prev=n;last=p.s;
  });
 });
 const cell=link,grid=new Map(),key=(x,z)=>Math.floor(x/cell)+','+Math.floor(z/cell);
 nodes.forEach((n,i)=>{const k=key(n.x,n.z);(grid.get(k)??grid.set(k,[]).get(k)).push(i);});
 const around=(x,z,rings=1)=>{const out=[],ci=Math.floor(x/cell),cj=Math.floor(z/cell);for(let i=ci-rings;i<=ci+rings;i++)for(let j=cj-rings;j<=cj+rings;j++){const list=grid.get(i+','+j);if(list)for(const n of list)out.push(n);}return out;};
 const clear=(a,b)=>{const n=Math.ceil(hyp(b.x-a.x,b.z-a.z)/1.1);for(let k=1;k<n;k++)if(index.clearance(a.x+(b.x-a.x)*k/n,a.z+(b.z-a.z)*k/n,2)<.45)return false;return true;};
 // One link to the nearest point of each other pavement line within reach.
 nodes.forEach((a,i)=>{
  const best=new Map();
  for(const j of around(a.x,a.z)){const b=nodes[j];if(b.route===a.route)continue;const d=hyp(a.x-b.x,a.z-b.z);if(d<link&&d>.05&&(!best.has(b.route)||d<best.get(b.route).d))best.set(b.route,{j,d});}
  for(const {j} of best.values()){let has=false;for(let k=0;k<adj[i].length;k+=2)if(adj[i][k]===j)has=true;if(!has&&clear(a,nodes[j]))join(i,j);}
 });
 // Pavement lines stop short of junctions and squares. Join what is still separate by the shortest clear crossings,
 // shortest first, each one only if it connects two parts that had no way between them.
 const root=new Int32Array(nodes.length).map((_,i)=>i),find=i=>{while(root[i]!==i)i=root[i]=root[root[i]];return i;};
 adj.forEach((list,i)=>{for(let k=0;k<list.length;k+=2)root[find(i)]=find(list[k]);});
 const pairs=[],rings=Math.ceil(bridge/cell);
 nodes.forEach((a,i)=>{for(const j of around(a.x,a.z,rings)){if(j<=i||find(i)===find(j))continue;const d=hyp(a.x-nodes[j].x,a.z-nodes[j].z);if(d<bridge)pairs.push([d,i,j]);}});
 pairs.sort((a,b)=>a[0]-b[0]);
 for(const [,i,j] of pairs){if(find(i)!==find(j)&&clear(nodes[i],nodes[j])){root[find(i)]=find(j);join(i,j);}}
 // Only the largest connected part is used, so a way always exists between any two places chosen on it.
 const tally=new Map();let main=-1,size=0;
 const part=new Int32Array(nodes.length);
 for(let i=0;i<nodes.length;i++){const c=part[i]=find(i),n=(tally.get(c)??0)+1;tally.set(c,n);if(n>size){size=n;main=c;}}
 function nearest(x,z,reach=24){
  let best=-1,bd=reach;
  for(const i of around(x,z,Math.ceil(reach/cell))){if(part[i]!==main)continue;const d=hyp(nodes[i].x-x,nodes[i].z-z);if(d<bd){bd=d;best=i;}}
  return best;
 }
 // A*: the search arrays are kept and stamped so a query allocates only its answer.
 const g=new Float32Array(nodes.length),from=new Int32Array(nodes.length),seen=new Uint32Array(nodes.length);let stamp=0;
 function path(a,b,avoid=-1){
  if(a<0||b<0)return null;if(a===b)return [a];
  stamp++;const heap=[],hx=nodes[b].x,hz=nodes[b].z;
  const push=(n,f)=>{let i=heap.length;heap.push([f,n]);while(i>0){const p=(i-1)>>1;if(heap[p][0]<=f)break;[heap[p],heap[i]]=[heap[i],heap[p]];i=p;}};
  const pop=()=>{const top=heap[0],last=heap.pop();if(heap.length){heap[0]=last;let i=0;for(;;){let l=2*i+1,r=l+1,m=i;if(l<heap.length&&heap[l][0]<heap[m][0])m=l;if(r<heap.length&&heap[r][0]<heap[m][0])m=r;if(m===i)break;[heap[m],heap[i]]=[heap[i],heap[m]];i=m;}}return top;};
  g[a]=0;seen[a]=stamp;from[a]=-1;push(a,0);
  while(heap.length){
   const [,n]=pop();
   if(n===b){const out=[];for(let k=b;k>=0;k=from[k])out.push(k);return out.reverse();}
   for(let k=0;k<adj[n].length;k+=2){
    const m=adj[n][k];if(m===avoid)continue;
    const cost=g[n]+adj[n][k+1];
    if(seen[m]!==stamp||cost<g[m]){seen[m]=stamp;g[m]=cost;from[m]=n;push(m,cost+hyp(nodes[m].x-hx,nodes[m].z-hz));}
   }
  }
  return null;
 }
 return {nodes,adj,size,nearest,path,inMain:i=>part[i]===main};
}

// Length of a way given as points.
export const wayLength=pts=>{let d=0;for(let i=1;i<pts.length;i++)d+=hyp(pts[i].x-pts[i-1].x,pts[i].z-pts[i-1].z);return d;};
// The point `d` metres along a way, and which leg it is on.
export function alongWay(pts,d){
 for(let i=1;i<pts.length;i++){
  const len=hyp(pts[i].x-pts[i-1].x,pts[i].z-pts[i-1].z);
  if(d<=len||i===pts.length-1){const t=len?Math.min(1,d/len):1;return {x:pts[i-1].x+(pts[i].x-pts[i-1].x)*t,z:pts[i-1].z+(pts[i].z-pts[i-1].z)*t,i};}
  d-=len;
 }
 return {x:pts[0].x,z:pts[0].z,i:1};
}
