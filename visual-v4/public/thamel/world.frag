#version 300 es
precision highp float;
in vec3 p, N, col, uvm;
in float depth;
uniform vec3 eye;
uniform float night, tm, mirror;
uniform sampler2D t0, t1, t2, t3, refl;
uniform vec3 res;
out vec4 frag;

float sat(float x) {
    return clamp(x, 0., 1.);
}

float pulse(float x) {
    return .5+.5*cos(x);
}

vec3 pic(sampler2D s, vec2 uv, float id, float side) {
    return texture(s, (vec2(mod(id, side), floor(id/side))+.012+.976*uv)/side).rgb;
}

void main() {
    vec2 uv = uvm.xy;
    int m = int(uvm.z+.5);
    float f = float(m);
    vec3 n = normalize(N), v = normalize(eye-p);
    if (dot(n, v)<0.) n = -n;
    bool club = p.x>3.41&&p.y>20.99&&p.y<27.01;
    bool room = abs(p.x)>3.42&&!club;
    vec3 b = col;
    float alpha = 1.;
    if (m>=1&&m<=4)b*=pic(t0, uv, f-1., 2.);
    if (m>=5&&m<=13)b*=pic(t1, uv, f-5., 3.);
    if (m>=14&&m<=17)b*=pic(t2, uv, f-14., 2.);
    if (m>=20&&m<56)b*=pic(t3, uv, f-20., 6.);
    float side = abs(p.x);
    float lamp = smoothstep(.0, 1., .5+.5*cos(p.y*1.0472))*(1.-smoothstep(2.3, 5., p.z));
    float beat = pulse(tm*12.776-1.2);
    vec3 li = mix(vec3(.41, .47, .65), vec3(.18, .21, .35), night)+vec3(.55, .32, .14)*lamp;
    if (room)li = vec3(1.06, .89, .72)*(.83+.17*cos(3.*p.x));
    if (club)li = vec3(.24, .11, .32)+vec3(.04, .5, 1.)*pulse(p.x*1.3+p.y*.9+tm*2.5)*(.4+.6*beat)+vec3(.85, .02, .28)*pulse(p.y-p.x+tm*2.);
    vec3 L = normalize(vec3(-.4, -.32, 1.));
    vec3 rgb = b*(li*(.61+.46*max(0., dot(n, L))+.09*n.z));
    if (m==1||m==2)rgb+=b*b*.5;
    if (m==3||m==4||m==8||m==10||m==11||m==12)rgb = b*(.54+.52*b);
    if (m>=14&&m<=17)rgb = b*(.79+.16*n.z+.075*abs(dot(n, v)))*vec3(1., .94, .85)*(club?vec3(.55, .35, .72):(room?vec3(1.):vec3(.7, .66, .79)));
    if (m==18||m>=20&&m<56)rgb = b;
    if (m==19)rgb+=vec3(.48, .31, .17)*pow(max(0., dot(reflect(-v, n), L)), 32.)+vec3(.24, .19, .125)*pow(1.-abs(dot(v, n)), 3.);
    if (m==56) {
        alpha = .62*pow(max(0., 1.-length(uv*2.-1.)), 1.3);
        rgb = vec3(.012, .005, .006);
    }
    if (m==57) {
        alpha = col.z*.0+.238*pow(1.-abs(uv.x*2.-1.), 1.5)*uv.y;
        rgb = b;
    }
    if (m==7||m==58) {
        vec2 u = gl_FragCoord.xy/res.xy;
        float a = dot(b, vec3(.33));
        float rough = m==7?a:.04;
        vec2 off = vec2(sin(p.y*198.+p.x*55.)*.011+rough*.062, rough*.17+.012*sin(p.y*350.));
        vec3 r = texture(refl, clamp(u+off-vec2(.012, .018), .002, .998)).rgb;
        float wet = .22+.21*(1.-v.z)+.15*sin(11.*p.x+3.*p.y+rough*6.);
        rgb = rgb*.66+r*wet;
    }
    if (m==59) {
        vec2 q = uv-.5;
        float d = length(q)*62.-tm*3.;
        float az = atan(q.x, q.y);
        float k = pow(pulse(d+cos(az*6.+tm)*2.4), 6.);
        rgb = mix(vec3(.05, .01, .16), mix(vec3(.08, 1., 1.5), vec3(1.6, .05, .47), pulse(az*4.+tm)), k)*(.72+.27*beat);
    }
    if (m!=18&&m<20) {
        float ao = .61+.39*smoothstep(.0, .57, p.z);
        if (room) {
            ao*=.88+.12*cos((p.x-4.6)*2.3);
            if (p.z<.04)ao*=.74+.26*cos(p.y*1.06);
            if (m==0||m==19)rgb*=.93+.055*sin(640.*p.z)*sin(940.*(p.y+p.x));
        }
        if (m==7)ao = .94;
        rgb*=ao;
    }
    float fog = 1.-exp(-max(0., depth-1.)*(club?.033:room?.006:.026));
    rgb = mix(rgb, club?vec3(.29, .07, .44):mix(vec3(.23, .26, .36), vec3(.09, .1, .23), night), fog);
    rgb=mix(vec3(dot(rgb,vec3(.26,.65,.09))),rgb,.94);
    frag = vec4(1.075*rgb+vec3(-.01,-.006,.012),alpha);
}
