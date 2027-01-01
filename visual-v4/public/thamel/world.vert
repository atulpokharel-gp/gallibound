#version 300 es
precision highp float;
layout(location = 0) in vec3 pos;
layout(location = 1) in vec3 norm;
layout(location = 2) in vec3 color;
layout(location = 3) in vec3 uv;
uniform vec3 eye, right, up, front;
uniform float focal, mirror, tm, night;
uniform vec3 origin, motion, tint;
uniform float aspect;
out vec3 p, N, col, uvm;
out float depth;

void main() {
    vec3 q=pos;
    float theta=motion.x;
    mat2 R=mat2(cos(theta),sin(theta),-sin(theta),cos(theta));
    float phase=motion.y, mode=motion.z;
    if(mode>0.5){
        float arm=step(.194,abs(q.x))*smoothstep(.7,1.,q.z);
        float side=sign(q.x);
        if(mode<1.5){
            q.y+=side*sin(phase)*(.26*(1.-smoothstep(.0,.93,q.z))-.16*arm);
            q.z+=.084*max(.0,side*cos(phase))*(1.-smoothstep(.14,.65,q.z))+.018*abs(sin(phase));
        }else if(mode<2.5){
            q.z+=.06*sin(phase)+.095*arm*cos(phase*.5);
            q.x+=.093*sin(phase*.5)*q.z;
            q.y+=.08*sin(phase)*arm;
        }else{
            q.z+=.007*sin(phase)*q.z;
            q.x+=.016*sin(phase*.56)*q.z;
        }
    }
    p = vec3(R*q.xy,q.z)+origin;
    N = vec3(R*norm.xy,norm.z);
    col = color*tint;
    uvm = uv;
    vec3 r = p*vec3(1., 1., mirror)-eye;
    float d = dot(r, front);
    depth = d;
    gl_Position = vec4(dot(r, right)*focal, dot(r, up)*aspect*focal, 1.001*d-.12, d);
}
