#pragma once

// Local transforms and procedural mesh builders. The mesh lists contain static, reflective, animated and transparent geometry respectively.
struct Vertex {
    V p, n, c, u;
};
vector<Vertex>D[4];
int group = 0;
V base, rx = X, ry = Y;
float scale = 1;

V pos(V a) {
    return base+(rx*a.x+ry*a.y+Z*a.z)*scale;
}

struct Local {
    V b = base, r = rx, s = ry;
    float h = scale;
    Local(V o, float yaw = 0, float sc = 1) {
        base = pos(o);
        rx = r*cos(yaw)-s*sin(yaw);
        ry = s*cos(yaw)+r*sin(yaw);
        scale*=sc;
    }
    ~Local() {
        base = b;
        rx = r;
        ry = s;
        scale = h;
    }
};

void quad(V a, V b, V c, V d, V color, int m = 0) {
    auto &g = D[(m==7||m==58)?1:(m==56||m==57)?3:group];
    a = pos(a);
    b = pos(b);
    c = pos(c);
    d = pos(d);
    V n = (b-a).cross(d-a).unit();
    float k = m;
    Vertex p{a, n, color, {0, 1, k}}, q{b, n, color, {1, 1, k}}, r{c, n, color, {1, 0, k}}, s{d, n, color, {0, 0, k}};
    for (auto t:{p, q, r, p, r, s})g.push_back(t);
}

void plate(V p, V a, V b, V col, int m = 0) {
    V q = p-(a+b)*.5;
    quad(q, q+a, q+a+b, q+b, col, m);
}

void front(V p, float w, float h, V col, int m = 0) {
    plate(p, X*w, Z*h, col, m);
}

void box(V p, V size, V c, int m = 0) {
    V a = X*size.x, b = Y*size.y, h = Z*size.z;
    plate(p-b*.5, a, h, c, m);
    plate(p+b*.5, a*(-1), h, c, m);
    plate(p+a*.5, b, h, c, m);
    plate(p-a*.5, b*(-1), h, c, m);
    plate(p+h*.5, a, b, c, m);
    plate(p-h*.5, a, b, c, m);
}

void tube(V a, V b, float r, V c, int m = 0, int steps = 7, float end = -1) {
    V h = (b-a).unit(), e = h.cross(abs(h.z)<.9?Z:X).unit(), f = h.cross(e), v = e;
    if (end<0)end = r;
    for (int j = 1;j<=steps;j++) {
        float t = 2*pi*j/steps;
        V u = e*cos(t)+f*sin(t);
        quad(a+v*r, a+u*r, b+u*end, b+v*end, c, m);
        v = u;
    }
}

void ball(V p, V dim, V col, int m = 0, int k = 10) {
    bool face = m>=14&&m<=17;
    int nz = k/2+1;
    auto&g = D[group];
    vector<Vertex> row(k+1);
    Vertex prev{};
    for (int j = 0;j<=nz;j++) {
        float phi = pi*(float(j)/nz-.5f);
        float cp = cos(phi), z = sin(phi);
        Vertex old{};
        for (int i = 0;i<=k;i++) {
            float ang = (2.f*i/k-1)*pi;
            float x = sin(ang)*cp, y = -cos(ang)*cp;
            V n = rx*x+ry*y+Z*z;
            V off = {x*dim.x, y*dim.y, z*dim.z};
            float u = float(i)/k, v = 1.f-float(j)/nz;
            V co = col;
            if (face) {
                u = .50+.43*x;
                v = .48-.496*z;
                float nose = exp(-x*x*50-z*z*15);
                if (y<0)off.y-=nose*.022;
                if (y>-.02)co = black;
            }
            Vertex a = {pos(p+off), n, co, {u, v, float(m)}};
            if (i&&j) {
                for (auto q:{old, row[i], a, old, a, prev})g.push_back(q);
            }
            old = row[i];
            prev = a;
            row[i] = a;
        }
    }
}

void shadow(V p, float w, float h) {
    plate(p+Z*.011, X*w, Y*h, black, 56);
}

void bulb(V p, float r = .07) {
    ball(p, A*r, glow, 18, 8);
}

void pot(V p, float s = 1) {
    Local l(p, 0, s);
    shadow({}, 1., 1.);
    tube({}, Z*.39, .16, wood, 19, 12, .245);
    ball(Z*.39, {.25, .25, .055}, black);
    for (int i = 0;i<20;i++) {
        float a = i*2.4;
        V d{cosf(a), sinf(a), 0};
        V o = Z*.37, b = o+Z*(.4+.028*i)+d*(.18+.18*sin(i*3.87)), e = b-Z*.12+d*.22;
        tube(o, b, .013, {.11, .36, .09}, 0, 4);
        V u = d.cross(Z)*.092;
        V c = {.21f+.006f*i, .42f+.012f*i, .135};
        quad(o, b-u, b, e, c);
        quad(o, b+u, b, e, c*.7);
    }
}

void lamp(V p, float z = 3) {
    tube(p, p+Z*(z-p.z), .011, black);
    tube(p+Z*.02, p+Z*.22, .21, gold, 19, 12, .062);
    bulb(p, .078);
}

float ease(float t, float a, float b) {
    float f = clamp((t-a)/(b-a), 0.f, 1.f);
    return f*f*(3-2*f);
}
V palette[] = {{.6, .07, .12}, {.1, .27, .5}, {.96, .7, .22}, {.22, .46, .35}, {.88, .79, .66}, {.48, .23, .52}, {.91, .38, .12}, {.18, .18, .21}};
