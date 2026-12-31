// WebGL 2 port of the film's renderer. The camera and actors use metres, Z up.
export async function createRenderer(canvas, resource) {
  const gl = canvas.getContext('webgl2', {alpha:true,antialias:false,powerPreference:'high-performance'});
  if (!gl) throw Error('WebGL 2 is unavailable. Enable hardware acceleration and reload.');
  const text = async path => (await resource(path)).text();
  const [vs,fs,index,packed,...images] = await Promise.all([
    text('world.vert'),text('world.frag'),text('meshes.txt'),resource('district.gz'),
    ...['facades','interiors','faces','signs'].map(async n=>createImageBitmap(await (await resource(n+'.webp')).blob()))
  ]);
  const data=await new Response(packed.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const meshes={};
  let first=0;
  for (const line of index.trim().split('\n')) {
    const [key,count]=line.split(' ');
    meshes[key]=[first,Number(count)];
    first+=Number(count);
  }
  if(first*16!==data.byteLength) throw Error('District mesh and index do not match.');
  const program=gl.createProgram();
  for (const [stage,src] of [[gl.VERTEX_SHADER,vs],[gl.FRAGMENT_SHADER,fs]]) {
    const shader=gl.createShader(stage);
    gl.shaderSource(shader,src); gl.compileShader(shader);
    if (!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program,shader);gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  const un={};
  for(const name of 'eye right up front focal mirror tm night t0 t1 t2 t3 refl res origin motion tint aspect'.split(' '))
    un[name]=gl.getUniformLocation(program,name);
  const view=new DataView(data);
  const vertices=new Float32Array(12*first);
  for(let i=0;i<first;i++){
    const offset=i*16;
    for(let j=0;j<3;j++){
      vertices[i*12+j]=view.getInt16(offset+j*2,true)/640;
      vertices[i*12+j+3]=view.getInt8(offset+6+j)/127;
      vertices[i*12+j+6]=view.getUint8(offset+9+j)/100;
      vertices[i*12+j+9]=view.getUint8(offset+12+j)/(j===2?1:255);
    }
  }
  gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER,vertices,gl.STATIC_DRAW);
  for(let i=0;i<4;i++){
    gl.vertexAttribPointer(i,3,gl.FLOAT,false,48,12*i);gl.enableVertexAttribArray(i);
  }
  function texture(i){
    gl.activeTexture(gl.TEXTURE0+i);
    gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,i===4?gl.LINEAR:gl.LINEAR_MIPMAP_LINEAR);
    gl.uniform1i(un[i===4?'refl':'t'+i],i);
  }
  images.forEach((image,i)=>{
    texture(i);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,image);
    gl.generateMipmap(gl.TEXTURE_2D);image.close();
  });
  texture(4);
  gl.enable(gl.DEPTH_TEST);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
  let width,height,rw,rh;
  // Reduce fill rate and reflections only when sustained frame times require it.
  let level=1,slow=0,fast=0;
  function resize(frameMs){
    if(frameMs>0){
      slow=frameMs>55?slow+1:0;
      fast=frameMs<24?fast+1:0;
      if(slow>=5||frameMs>300){level=Math.max(0,level-1);slow=0}
      if(fast>=90){level=Math.min(2,level+1);fast=0}
    }
    const limit=[540,1080,1440][level];
    const ratio=Math.min(devicePixelRatio,limit/canvas.clientWidth,limit*.7/canvas.clientHeight);
    width=Math.max(2,Math.floor(canvas.clientWidth*ratio));
    height=Math.max(2,Math.floor(canvas.clientHeight*ratio));
    if(canvas.width===width&&canvas.height===height&&rw)return;
    canvas.width=width;canvas.height=height;
    rw=Math.max(1,width>>2);rh=Math.max(1,height>>2);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,rw,rh,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
  }
  const unit=[1,1,1];
  function draw(key,x=0,y=0,z=0,turn=0,phase=0,mode=0,tint=unit) {
    gl.uniform3f(un.origin,x,y,z);gl.uniform3f(un.motion,turn,phase,mode);
    gl.uniform3fv(un.tint,tint);
    gl.drawArrays(gl.TRIANGLES,...meshes[key]);
  }
  function frame(p,t,people,hasHat,dancing,resting,frameMs=0) {
    resize(frameMs);
    const s=Math.sin(p.yaw),c=Math.cos(p.yaw), a=Math.cos(p.pitch), b=Math.sin(p.pitch);
    const night=Math.min(1,Math.max(0,(p.y+3)/25));
    gl.uniform3f(un.eye,p.x,p.y,(resting?1.19:1.57)+p.bob+(dancing?.058*Math.sin(t*12.776):0));
    gl.uniform3f(un.right,c,-s,0);gl.uniform3f(un.front,s*a,c*a,b);gl.uniform3f(un.up,-s*b,-c*b,a);
    gl.uniform3f(un.res,width,height,0);gl.uniform1f(un.focal,Math.max(1.05,1.65*height/width));
    gl.uniform1f(un.aspect,width/height);gl.uniform1f(un.night,night);gl.uniform1f(un.tm,t);
    gl.clearColor(.2-.17*night,.29-.23*night,.47-.31*night,1);
    const reflect=level>0&&(Math.abs(p.x)<4.5||p.y>20||p.x*s<0);
    for(let pass=reflect?0:1;pass<2;pass++){
      gl.viewport(0,0,pass?width:rw,pass?height:rh);
      gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
      gl.uniform1f(un.mirror,pass?1:-1);
      draw('world');
      if(!hasHat)draw('hat',8.01,.47,1.09,-Math.PI/2);
      for(const npc of people){
        const dx=npc.x-p.x,dy=npc.y-p.y;
        const ahead=dx*s+dy*c;
        if(ahead<-.8||dx*dx+dy*dy>625||Math.abs(dx*c-dy*s)>Math.max(0,ahead)+1.5)continue;
        const mode=npc.mode||3;
        const rate=mode===1?5.4:mode===2?12.776:2;
        draw((mode===2?'dance':'actor')+npc.skin,npc.x,npc.y,npc.z||0,
          npc.turn,t*rate+npc.phase,mode,npc.tint);
      }
      if(!pass){
        gl.copyTexSubImage2D(gl.TEXTURE_2D,0,0,0,0,0,rw,rh);
      }else{
        draw('road');
        gl.colorMask(true,true,true,false);gl.enable(gl.BLEND);gl.depthMask(false);draw('shade');gl.depthMask(true);gl.disable(gl.BLEND);gl.colorMask(true,true,true,true);
      }
    }
  }
  return {frame,destroy(){gl.getExtension('WEBGL_lose_context')?.loseContext()}};
}
