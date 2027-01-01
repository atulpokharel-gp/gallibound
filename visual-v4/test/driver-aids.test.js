import test from 'node:test';
import assert from 'node:assert/strict';
import {AID_KEYS,AID_HELP,createSwitches,pressSwitch,stepSwitches,indicating,lampLevel,wiperAngle,readout} from '../public/driver-aids.js';
import {buildSurface,roadKind} from '../public/road-surface.js';
import {groundUnder,settle} from '../public/traffic-ground.js';
import {readFileSync} from 'node:fs';

test('the new keys collide with nothing the game already binds',()=>{
 const drive=readFileSync(new URL('../public/drive.js',import.meta.url),'utf8'),walking=readFileSync(new URL('../public/walking.js',import.meta.url),'utf8');
 const taken=new Set([...drive.matchAll(/\b(Key[A-Z]|Digit\d|Space|Arrow\w+|Escape|Backquote|Comma|Period|Slash|Minus|Equal|Quote|Bracket\w+|Shift\w+)\b/g)].map(m=>m[1]));
 for(const code of Object.keys(AID_KEYS))assert.ok(!taken.has(code),code+' is already used by drive.js');
 // Shift is "run" on foot only; the switches are live only in the driver's seat.
 assert.ok(walking.includes("e.key==='Shift'"));
 assert.equal(new Set(Object.values(AID_KEYS)).size,12);assert.equal(AID_HELP.length,10);
});

test('indicators toggle, blink and cancel themselves after the turn; hazards flash both',()=>{
 const sw=createSwitches();
 assert.equal(pressSwitch(sw,'left'),'Indicating left');assert.equal(sw.indicator,-1);
 assert.equal(indicating(sw,-1),true);assert.equal(indicating(sw,1),false);
 let on=0,off=0;for(let i=0;i<90;i++){stepSwitches(sw,1/60,{});indicating(sw,-1)?on++:off++;}
 assert.ok(on>30&&off>30,'about half on, half off over a second and a half: '+on+'/'+off);
 // Turn left (steer +1 is left), straighten: it cancels. A turn the other way does not cancel it.
 pressSwitch(sw,'left');pressSwitch(sw,'left');assert.equal(sw.indicator,-1);
 for(let i=0;i<30;i++)stepSwitches(sw,1/60,{steer:-1});assert.equal(sw.indicator,-1);
 for(let i=0;i<30;i++)stepSwitches(sw,1/60,{steer:1});assert.equal(sw.indicator,-1,'still on during the turn');
 stepSwitches(sw,1/60,{steer:0});assert.equal(sw.indicator,0);
 pressSwitch(sw,'right');assert.equal(sw.indicator,1);pressSwitch(sw,'right');assert.equal(sw.indicator,0);
 pressSwitch(sw,'hazard');sw.blink=0;assert.ok(indicating(sw,-1)&&indicating(sw,1));
});

test('lights and wipers cycle auto, on, off; auto follows the dark and the rain',()=>{
 const sw=createSwitches();
 assert.equal(lampLevel(sw,.7),.7);assert.equal(lampLevel(sw,0),0);
 pressSwitch(sw,'lights');assert.equal(sw.lights,'on');assert.ok(lampLevel(sw,0)>.8);
 pressSwitch(sw,'lights');assert.equal(sw.lights,'off');assert.equal(lampLevel(sw,1),0);
 pressSwitch(sw,'lights');assert.equal(sw.lights,'auto');
 for(let i=0;i<60;i++)stepSwitches(sw,1/60,{rain:0});assert.equal(wiperAngle(sw),0,'dry: parked');
 let far=0;for(let i=0;i<120;i++){stepSwitches(sw,1/60,{rain:.5});far=Math.max(far,wiperAngle(sw));}
 assert.ok(far>.95,'rain: they sweep the glass');
 // The rain stops mid-stroke: the blades finish it and park.
 for(let i=0;i<120;i++)stepSwitches(sw,1/60,{rain:0});assert.equal(sw.sweep,0);assert.equal(wiperAngle(sw),0);
 pressSwitch(sw,'wipers');stepSwitches(sw,.2,{rain:0});assert.ok(wiperAngle(sw)>0,'on: they run without rain');
 pressSwitch(sw,'wipers');for(let i=0;i<120;i++)stepSwitches(sw,1/60,{rain:1});assert.equal(wiperAngle(sw),0,'off: not even in a monsoon');
});

test('held keys, gear requests and aid toggles reach the physics as they should',()=>{
 const sw=createSwitches();
 pressSwitch(sw,'handbrake',true);assert.equal(sw.handbrake,true);pressSwitch(sw,'handbrake',false);assert.equal(sw.handbrake,false);
 pressSwitch(sw,'horn',true);assert.equal(sw.horn,true);pressSwitch(sw,'horn',false);assert.equal(sw.horn,false);
 assert.match(pressSwitch(sw,'up'),/manual/);assert.equal(sw.shift,0,'the automatic ignores the paddles');
 pressSwitch(sw,'manual');assert.equal(sw.manual,true);pressSwitch(sw,'up');assert.equal(sw.shift,1);pressSwitch(sw,'down');assert.equal(sw.shift,-1);
 const ev=createSwitches();assert.match(pressSwitch(ev,'manual',true,{electric:true}),/One gear/);assert.equal(ev.manual,false);
 assert.match(pressSwitch(sw,'abs'),/off/);assert.equal(sw.abs,false);assert.match(pressSwitch(sw,'tc'),/off/);assert.equal(sw.tc,false);
 const r=readout(sw,{engine:{gear:-1,manual:true,fuel:{level:.4,unit:'L',empty:false}},handling:{handbrake:true,abs:false,tc:true,brakePressure:.5}},.9);
 assert.deepEqual([r.reverse,r.handbrake,r.brake,r.absOff,r.tcOff,r.tc,r.manual,r.fuel,r.lights],[true,true,true,true,true,true,true,.4,true]);
});

test('the surface map: tarmac on roads, stone in the narrow lanes and footways, earth on tracks and off the road',()=>{
 const s=buildSurface({half:60,roads:[{w:8,p:[[-50,0],[50,0]],h:'primary'},{w:3,p:[[0,-50],[0,50]],h:'residential'},{w:4,p:[[20,5],[20,50]],h:'footway'},{w:5,p:[[-30,5],[-30,50]],h:'track'}]});
 assert.equal(s.at(10,0),'asphalt');assert.equal(s.at(10,3.4),'asphalt');assert.equal(s.at(10,8),'dirt');
 assert.equal(s.at(0,20),'paving');assert.equal(s.at(0,0),'asphalt','tarmac wins where they cross');
 assert.equal(s.at(20,30),'paving');assert.equal(s.at(-30,30),'dirt');assert.equal(s.at(500,0),'dirt');
 assert.equal(buildSurface({half:20,ground:'paving'}).at(3,3),'paving');
 assert.ok(s.share.asphalt>0&&s.share.paving>0&&Math.abs(s.share.asphalt+s.share.paving+s.share.dirt-1)<1e-9);
 assert.equal(roadKind({w:6,h:'pedestrian'}),1);assert.equal(roadKind({w:6,h:'secondary'}),2);
});

test('traffic sits on the road relief: it drops into a pothole and leans towards the wheel that is in it',()=>{
 const flat={height:()=>0},v={x:0,z:0,heading:0,length:4.2,width:1.8};
 assert.deepEqual([groundUnder(v,flat).dip,groundUnder(v,flat).pitch,groundUnder(v,flat).roll],[0,0,0]);
 assert.equal(settle(v,flat),v,'flat road: left alone');
 // A 6 cm hole under the front wheel on the +x side.
 const w=groundUnder(v,flat).wheels.find(w=>w.lx>0&&w.lz>0),hole={height:(x,z)=>Math.hypot(x-w.x,z-w.z)<.4?-.06:0,water:(x,z)=>Math.hypot(x-w.x,z-w.z)<.4?.02:0};
 const g=groundUnder(v,hole);
 assert.ok(Math.abs(g.dip+.015)<1e-9,'a quarter of the hole: '+g.dip);assert.ok(g.pitch<0,'nose down');assert.ok(g.roll<0,'+x side down');
 assert.equal(g.wheels.filter(x=>x.depth>0).length,1);
 const s=settle({...v,yOffset:2},hole);assert.ok(Math.abs(s.yOffset-1.985)<1e-9);
 // The tilt puts that corner lower than the opposite one.
 const up=(q,p)=>{const {x,y,z,w}=q;return 2*(x*y+w*z)*p[0]+(1-2*(x*x+z*z))*p[1]+2*(y*z-w*x)*p[2];};
 assert.ok(up(s.rotation,[w.lx,0,w.lz])<up(s.rotation,[-w.lx,0,-w.lz]));
 // Turned a quarter, the wheels are found where the renderer draws them.
 const turned=groundUnder({...v,heading:Math.PI/2},flat).wheels.find(x=>x.lx>0&&x.lz>0);
 assert.ok(Math.abs(turned.x-w.lz)<1e-9&&Math.abs(turned.z+w.lx)<1e-9);
 // A motorcycle has two contact points and does not roll.
 assert.equal(groundUnder({...v,width:.78},hole).wheels.length,2);
});
