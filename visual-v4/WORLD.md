# GalliBound driving circuit

Each of the 34 areas has two signed gates. The gold arches on the minimap mark their positions. Follow the gold arrows and drive between the posts. To return, turn around and drive back through the matching gate. Reverse gear also works.

## Use the map

Press **M** or tap the radar for a north-up map. Drag to pan, use the wheel or **+ / −** to zoom, and use the target button to return to your car. Tap a road or search for its name. The purple line follows connected streets and updates when you turn. Press **M** or **Esc** to return to driving.

Choose a town to follow the signed gates along the shorter direction of the circuit. The distance shown is to the next gate. Each crossing loads the next area and updates the route. The 32 OpenStreetMap districts use their local road geometry. Asan and Pipal Danda are fictional.

See [a turn onto Bazaar Road](../docs/bazaar-road.jpg) and [the next gate in Dhangadhi](../docs/dhangadhi-navigation.jpg).

## Start in Asan

- Turn onto Bazaar Road just ahead of the car or continue to Temple Road beyond the travel stop. Both join the ring road. Walking works throughout the district. The local characters stay near the original main street.

- Hold **S** to back through the Dhangadhi gate eight metres behind the starting car.
- Hold **W** to drive past the travel stop toward Pipal Danda. In the village, turn east at the pavilion and follow Patan Road straight past the fork for the lake.
- Open **H → Roads from here** to see local destinations. The turquoise stop lets you pick any other place when you brake and press **E**.

## Follow the signs

Read each row from left to right, then continue to the next row. The entire circuit works in reverse.

| Leg | Destinations |
| --- | --- |
| Far-Western Nepal | Asan → Dhangadhi (Kailali) → Dipayal Silgadhi (Doti) → Mangalsen (Achham) → Martadi (Bajura) → Chainpur (Bajhang) → Amargadhi (Dadeldhura) → Gothalapani (Baitadi) → Khalanga (Darchula) → Mahendranagar (Kanchanpur) |
| India | Chandni Chowk → Connaught Place → Hawa Mahal → Udaipur City Palace → Colaba → MG Road → Park Street → Chowk Bazaar, Darjeeling |
| Eastern Nepal and northern India | Biratnagar → Janakpur → Dashashwamedh Ghat → Taj Ganj |
| Return to Asan | Butwal → Lakeside → Mahendra Pul → Sauraha → Bhaktapur → Boudhanath → Thamel → Asan Bazaar → New Road → Basantapur → Patan → Pipal Danda → Asan |

## Travel and arrival

The circuit is a game itinerary. A short fade loads the next area, skipping the intercity highway. Gate arrivals face into the destination 18 metres beyond the matching arch. The game preserves the vehicle and its damage, clears speed and changes the multiplayer room. Clock time advances at 45 km/h using straight-line distances, capped at five hours per trip.

The 32 OpenStreetMap areas also support geographic shortcuts. Drive outward within 12 metres of an edge at 2 m/s or more. When a connection exists, you enter the next map from the opposite side. The geographic network uses two nearest neighbours and a minimum spanning tree. The two hand-built areas use gates and stops.

## Maintaining routes

`public/road-network.js` contains the signed circuit in driving order. Each mapped entry specifies two gate centres in local metres and the opening width. The geometry drives the signs, collision boxes, crossing checks, stop and arrival poses. After changing a map, run `node --test visual-v4/test/world.test.js` from the project root to check connectivity and clearance. The browser smoke test is `python tools/check-travel-stops.py`.
