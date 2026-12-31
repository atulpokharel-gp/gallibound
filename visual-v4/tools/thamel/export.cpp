// Rebuild the compact web mesh with bash tools/thamel/build.sh from visual-v4.
#include "vectors.hpp"
#include "geometry.hpp"
#include "people.hpp"
#include "neighbourhood.hpp"

void summit(){
    Local inside({-3.5,6,0},-pi/2);
    box({0,4.3,.5},{3.8,.75,1},A,6);
    front({0,3.91,.51},2.4,.72,A,23);
    front({0,6.96,1.85},3.2,1.8,A,9);
    for(int i=-2;i<=2;i++){
        if (i == 0) continue;
        Local backpack({i*.653f,4.25,1.0});
        V fabric=palette[i+2];
        ball(Z*.267,{.204,.156,.281},fabric,0,14);
        ball({0,-.115,.201},{.164,.099,.141},fabric*.75);
        for(int a:{-1,1})tube({a*.108f,-.128,.12},{a*.09f,-.102,.46},.014,black);
        front({0,-.215,.221},.075,.045,cream);
    }
}

void bake(const char*label,int batch=0){
    auto &mesh=D[batch];
    // x,y,z in signed units of 1/640 m, signed normals, RGB * 100,
    // UV in normalized bytes and one material byte. Sixteen bytes per vertex.
    cerr<<label<<" "<<mesh.size()<<"\n";
    for(auto &v:mesh){
        int16_t xyz[3]={int16_t(round(v.p.x*640)),int16_t(round(v.p.y*640)),int16_t(round(v.p.z*640))};
        fwrite(xyz,2,3,stdout);
        for(float n:{v.n.x,v.n.y,v.n.z})putchar(int(round(n*127))&255);
        for(float c:{v.c.x,v.c.y,v.c.z})putchar(clamp(int(round(c*100)),0,255));
        for(float u:{v.u.x,v.u.y})putchar(clamp(int(round(u*255)),0,255));
        putchar(int(v.u.z));putchar(0);
    }
    mesh.clear();
}
int main(){
    shop();summit();spa();club();
    for(int i:{0,1,2,4})room(i);
    street();
    for(int d:{-1,1}){
        Local arch({0,d<0?-11.f:35.f,0},d<0?pi:0);
        front({0,.1,2},7,4,A*.65,4);
        front({0,0,3.5},5,.86,A,50);
        for(int j=-3;j<=3;j++)pot({j*.94f,-.52,0},.84);
    }
    bake("world");bake("road",1);bake("shade",3);
    // Dynamic props can be drawn at any world transform.
    ball(Z*.083,{.151,.146,.129},palette[0],0,18);
    tube(Z*.014,Z*.087,.156,A,5,16);ball(Z*.223,A*.043,cream);
    bake("hat");
    for(int i=0;i<4;i++){
        person({},0,i,palette[(i+1)%8],0);
        bake(("actor"+to_string(i)).c_str());
        D[3].clear();
    }
    for(int i=0;i<4;i++){
        person({},0,i,palette[(i+3)%8],2);
        bake(("dance"+to_string(i)).c_str());
        D[3].clear();
    }
}
