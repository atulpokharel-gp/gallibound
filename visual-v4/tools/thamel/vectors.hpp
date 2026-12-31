#pragma once
#include <bits/stdc++.h>
using namespace std;
float T = 0;
struct V {
    float x = 0, y = 0, z = 0;
    V operator+(V a)const {
        return{x+a.x, y+a.y, z+a.z};
    }
    V operator-(V a)const {
        return{x-a.x, y-a.y, z-a.z};
    }
    V operator*(float a)const {
        return{x*a, y*a, z*a};
    }
    float dot(V a) {
        return x*a.x+y*a.y+z*a.z;
    }
    V cross(V a) {
        return{y*a.z-z*a.y, z*a.x-x*a.z, x*a.y-y*a.x};
    }
    float len() {
        return sqrt(dot(*this));
    }
    V unit() {
        return *this*(1/max(1e-8f, len()));
    }
};
V eye, look;
const V X{1, 0, 0}, Y{0, 1, 0}, Z{0, 0, 1}, A{1, 1, 1}, black{.055, .04, .04}, gold{.91, .56, .23}, glow{2.4, 1.32, .55}, cream{.96, .87, .72}, rose{1.65, .12, .32}, blue{.12, .85, 2}, wood{.34, .16, .075};
const float pi = M_PI;

