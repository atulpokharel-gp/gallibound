#pragma once

// Articulated characters in local coordinates. Modes 0 to 3 are idle, walk, dance and greet.
void person(V p, float yaw, int id, V shirt, int mode = 0, float sz = 1) {
    Local l(p, yaw, sz);
    float a = T*5.35+p.x+id*2, b = sin(a);
    bool walk = mode==1, dance = mode==2, hi = mode==3;
    float nod = dance?.05*sin(T*12.776+id*.4):walk?.024*cos(a*2):.006*sin(T*2);
    V hip = Z*(.908+nod), sh = hip+Z*.51+X*(dance?.075*b:0), skin = {.84, .53, .39}, hair = {.056, .037, .032}, pants = {.09, .12, .17};
    int k = hi?20:10;
    shadow({}, .99, .67);
    for (int s:{-1, 1}) {
        V h = hip+X*(s*.098), foot = {.11f*s, walk?.265f*b*s:0, .086f+(walk?.145f*max(0.f, -cosf(a)*s):0.f)}, knee = (h+foot)*.5-Y*(.065+.04*cos(a*s)-(dance?nod*1.5:0));
        tube(h, knee, .097, pants, 0, 8, .076);
        ball(knee, {.08, .083, .084}, pants, 0, 6);
        tube(knee, foot, .077, pants, 0, 8, .054);
        ball(foot-Y*.068, {.068, .15, .065}, black, 0, 8);
        ball(foot-Y*.073-Z*.037, {.069, .152, .026}, cream*.46, 0, 8);
    }
    ball(hip, {.195, .13, .156}, pants, 0, k);
    tube(hip, sh, .178, shirt, 0, k, .206);
    ball(sh, {.232, .173, .096}, shirt, 0, k);
    for (int i = 0;i<3;i++)tube(hip+Z*(i*.034), hip+Z*(.038+i*.034), .19+i*.0006, shirt*.91, 0, k, .182);
    for (int m:{-1, 1}) {
        V edge = sh+V{.194f*m, -.074, -.012};
        tube(edge, hip+V{.163f*m, -.063, 0}, .027, shirt*.84, 0, 6, .018);
    }
    tube(sh+Z*.03, sh+Z*.19, .067, skin);
    tube(sh+Z*.063, sh+Z*.102, .111, shirt*.52, 0, 12, .089);
    if (hi||mode==0) {
        for (int s:{-1, 1}) {
            V a = sh+V{.063f*s, -.101, .083}, b = sh+V{.142f*s, -.139, .042}, c = sh+V{.089f*s, -.206, -.034}, d = sh+V{0, -.176, .025};
            quad(a, b, c, d, shirt*1.53);
            tube(a, b, .005, gold, 19);
        }
        for (int i = 0;i<5;i++)ball(sh-Y*(.213-i*.003)-Z*(i*.085+.054), A*.006, gold, 19, 8);
        tube(sh-Y*.21-Z*.043, sh-Y*.192-Z*.48, .009, shirt*.6);
        front(sh+V{.117, -.181, -.115}, .094, .045, cream);
        front(sh+V{.117, -.183, -.108}, .074, .018, wood);
    }
    for (int s:{-1, 1}) {
        V shoulder = sh+X*(s*.197);
        V e = shoulder+V{.062f*s, walk?-s*b*.094f:0, -.294};
        V hand = e+V{.015f*s, walk?-.09f-s*b*.17f:-.123f, -.247};
        if (dance&&((id%3)&&s==1||id%3==0)) {
            e = shoulder+V{.26f*s, -.12f, .12f+.12f*b};
            hand = e+V{.12f*b, -.04, .296};
        }
        if (hi) {
            e = shoulder+V{.073f*s, -.132, -.267};
            hand = e+V{-.113f*s, -.293f, -.039f+.008f*b};
            float wave = (id==0?ease(T, 18.7, 19.6)*(1-ease(T, 20, 20.8)):ease(T, 37.35, 38.18)*(1-ease(T, 39.1, 39.92)));
            if (s<0) {
                hand = hand+V{-.127f*wave, .10f*wave, .433f*wave};
                e = e+V{-.141f*wave, 0, .078f*wave};
            }
            tube(hand, hand+V{0, -.069f+.076f*wave, .078f*wave}, .043, skin, 0, 10, .031);
        }
        ball(shoulder, A*.091, shirt, 0, k);
        tube(shoulder, e, .094, shirt, 0, k, .073);
        ball(e, A*.072, shirt, 0, 8);
        tube(e, hand, .072, shirt, 0, k, .046);
        ball(hand, {.045, .074, .041}, skin, 0, 8);
    }
    Local head(sh+Z*.235, hi?.064*sin(T*1.2):.13*sin(a*.35));
    ball({0, .022, .013}, {.111, .117, .146}, hair, 0, k);
    ball({0, -.029, 0}, {.108, .107, .144}, A, 14+id%4, hi?32:14);
    ball({0, .012, .112}, {.109, .111, .051}, hair, 0, k);
    if (id%2)ball({0, .104, .074}, {.08, .088, .086}, hair, 0, 10);
    for (int i:{-1, 1})ball({i*.102f, -.022, -.008}, {.017, .022, .034}, skin, 0, 6);
}
