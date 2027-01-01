// Fictional shopfronts. The first two trades and the accent colour belong to
// this district. These are scenery, separate from named businesses and doors.
const profiles={
 'kathmandu-thamel':['night','#251838','LIVE MUSIC','TREKKING'],
 'kathmandu-asan':['carved','#95362a','SPICES','COPPER'],
 'kathmandu-durbar':['carved','#78372a','WOODCARVING','MASKS'],
 'kathmandu-boudha':['canopy','#963d21','INCENSE','THANGKA'],
 'kathmandu-newroad':['arcade','#253b69','CAMERAS','WATCHES'],
 'patan-durbar':['carved','#80511e','METALWORK','ART STUDIO'],
 'bhaktapur-durbar':['carved','#a24b30','POTTERY','CURD SHOP'],
 'pokhara-lakeside':['veranda','#126671','BOAT HIRE','LAKE CAFE'],
 'pokhara-mahendrapul':['arcade','#3c557e','BOOKS','REPAIRS'],
 'butwal-centre':['arcade','#954c26','MOTORS','HARDWARE'],
 'janakpur-dham':['canopy','#992451','MITHILA ART','SWEETS'],
 'biratnagar-centre':['arcade','#185247','FABRICS','MACHINERY'],
 'chitwan-sauraha':['veranda','#476232','NATURE TOURS','LODGE'],
 'dhangadhi-chauraha':['canopy','#904323','CYCLE SHOP','GRAIN STORE'],
 'mahendranagar-centre':['arcade','#175949','BUS TICKETS','FRUIT STALL'],
 'dadeldhura-amargadhi':['ridge','#275444','HILL LODGE','PINE CRAFTS'],
 'doti-dipayal':['ridge','#834537','RIVER CAFE','TAILOR'],
 'achham-mangalsen':['ridge','#794b30','GRAIN MILL','FARM TOOLS'],
 'bajura-martadi':['ridge','#3c4e67','WOOL','TRAIL GEAR'],
 'bajhang-chainpur':['ridge','#62402f','BASKETS','RIVER INN'],
 'baitadi-gothalapani':['ridge','#7f3027','ORCHARD','DAIRY'],
 'darchula-khalanga':['ridge','#215067','WOOLLENS','TRADERS'],
 'delhi-chandni-chowk':['carved','#873333','SILVER','SPICES'],
 'delhi-connaught':['arcade','#274338','TAILORS','BOOKSTORE'],
 'mumbai-colaba':['veranda','#235b80','ANTIQUES','SEA CAFE'],
 'varanasi-ghats':['canopy','#ab501d','SILK','BOAT RIDES'],
 'jaipur-hawa-mahal':['carved','#ab5044','GEMS','BLOCK PRINT'],
 'kolkata-park-street':['arcade','#5e2b35','BAKERY','RECORDS'],
 'bengaluru-mg-road':['arcade','#264857','FILTER COFFEE','TECH SHOP'],
 'darjeeling-chowk':['ridge','#2b5545','HILL TEA','WOOL SHOP'],
 'agra-taj-ganj':['carved','#853626','MARBLE','PETHA'],
 'udaipur-city-palace':['veranda','#275989','MINIATURES','LAKE VIEW'],
 'pipal-danda':['ridge','#405936','FARM SHOP','HILL TEA']
};
const neon=[
 ['चिया','TEA ROOM','#274338','#ffda86'],['मोमो','MOMO BAR','#a22324','#ffedb4'],
 ['ठमेल','LIVE MUSIC','#251838','#ff83ba'],['यात्रा','TREKKING','#153b50','#77e6ef'],
 ['कफी','COFFEE','#40231e','#ffc387'],['हस्तकला','CRAFTS','#1e2c57','#e7dcfa'],
 ['खाजा','KITCHEN','#683926','#ffc983'],['पसल','TEXTILES','#224642','#afffd9']
];
export function districtStyle({id,country,name,local}){
 const [kind,accent,one,two]=profiles[id]??['canopy','#425566','MARKET','CAFE'];
 const night=kind==='night',india=country==='India';
 const title=local||name.split(',')[0];
 const labels=night?neon:[
  [title,one],[india?'चाय':'चिया','TEA ROOM'],[title,two],
  [india?'कपड़े':'कपडा','TEXTILES'],[title,one],['कला','CRAFTS'],
  [india?'भोजन':'खाजा','KITCHEN'],[title,two]
 ].map(([title,trade],i)=>[title,trade,[accent,'#374936',accent,'#493938'][i%4],'#ffe6b0']);
 return {title,kind,accent,labels,festoon:night||kind==='canopy',density:night||id==='pipal-danda'?1:kind==='ridge'?.42:.63};
}

// Index once on district entry. Iterate only cells intersecting the search
// rectangle. The circular check also handles negative coordinates at seams.
export function streetGrid(size=24){
 const cells=new Map();
 return {
  add(x,z,value){
   const key=Math.floor(x/size)+':'+Math.floor(z/size);
   if(!cells.has(key))cells.set(key,[]);
   cells.get(key).push({x,z,value});
  },
  *near(x,z,r){
   for(let i=Math.floor((x-r)/size);i<=Math.floor((x+r)/size);i++){
    for(let j=Math.floor((z-r)/size);j<=Math.floor((z+r)/size);j++){
     const list=cells.get(i+':'+j);
     if(list)for(const item of list){
      if((x-item.x)**2+(z-item.z)**2<=r*r)yield item.value;
     }
    }
   }
  }
 };
}
