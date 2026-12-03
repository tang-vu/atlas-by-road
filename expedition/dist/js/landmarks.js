import {routeLeg} from './itinerary-geo.js';
import {compassDirection} from './itinerary-overview.js';
import {cueDistance,routeGuide} from './route-guide.js';

// Bounding-box centres of the same OSM footprints used by monuments.js.
// verify-landmarks checks these coordinates against the distributed extracts.
const buildings = {
  pyramids: [
    [4420397,31.1342122,29.97917,'Kim tự tháp Khufu','Pyramid of Khufu'],
    [4420396,31.13073655,29.97598955,'Kim tự tháp Khafre','Pyramid of Khafre'],
    [4420398,31.12826095,29.97250955,'Kim tự tháp Menkaure','Pyramid of Menkaure'],
  ],
  'taj-mahal': [[383059882,78.04208025,27.1750363,'Vòm chính Taj Mahal','Taj Mahal main dome']],
};

export function landmarkTargets(scene,place,en) {
  const parts=buildings[place.id];
  const coordinates=parts?parts.map(([way,lon,lat,vi,english])=>({way,lon,lat,name:en?english:vi})):
    [{lon:place.lon,lat:place.lat,name:place.name}];
  const [west,south,east,north]=scene.bounds;
  return coordinates.map(target=>{
    const u=(target.lon-west)/(east-west),v=(north-target.lat)/(north-south);
    return {...target,u,v,inside:u>=0 && u<=1 && v>=0 && v<=1};
  });
}

function coordinatesAt(scene,u,v) {
  const [west,south,east,north]=scene.bounds;
  return {lon:west+u*(east-west),lat:north-v*(north-south)};
}

export function vehicleMarker(scene,checkpoint) {
  const [width,depth]=scene.size;
  if(checkpoint.pose) {
    const {x,z,heading}=checkpoint.pose;
    return {u:0.5+x/width,v:0.5+z/depth,heading};
  }
  const track=routeGuide(scene).track;
  const {x,y,heading}=track.at(checkpoint.fraction*track.total);
  return {u:x/width,v:y/depth,heading};
}

export function nearestLandmarkPercent(scene,target) {
  const track=routeGuide(scene).track;
  let nearest=0,min=Infinity;
  for(let step=0;step<=400;step++) {
    const point=track.at(track.total*step/400);
    const from=coordinatesAt(scene,point.x/scene.size[0],point.y/scene.size[1]);
    const {km}=routeLeg(from,target);
    if(km<min){min=km;nearest=step/4;}
  }
  return nearest;
}

export function sightText(scene,marker,target,en) {
  const {km,bearing}=routeLeg(coordinatesAt(scene,marker.u,marker.v),target);
  if(km<0.001 || bearing===null)return en?'At the map pin':'Ngay tại tọa độ đánh dấu';
  const relative=((bearing-marker.heading*180/Math.PI)%360+360)%360;
  const directions=en?['ahead','ahead on the right','to the right','behind on the right','behind','behind on the left','to the left','ahead on the left']:
    ['phía trước','chếch trước bên phải','bên phải','chếch sau bên phải','phía sau','chếch sau bên trái','bên trái','chếch trước bên trái'];
  return cueDistance(km*1000,en)+(en?' in a straight line':' theo đường chim bay')+' · '+
    compassDirection(bearing,en)+' '+(Math.round(bearing)%360)+'° · '+directions[Math.round(relative/45)%8];
}
