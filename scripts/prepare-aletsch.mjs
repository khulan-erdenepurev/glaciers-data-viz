// Run from the project root. Local SGI2023 polygon + GLAMOS 2020 radar-profile DEM samples (LV95 metres).
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { Delaunay, polygonArea, polygonContains } from 'd3';
const inventory = 'data/inventory_sgi2023_r2026/SGI_2023.gpkg';
const blob = Buffer.from(execFileSync('sqlite3', ['-readonly', inventory,
  "select hex(geom) from SGI_2023_glaciers where [sgi-id]='B36-26'"], {maxBuffer: 8e6}).toString().trim(), 'hex');
// Little-endian GeoPackage XY envelope, followed by WKB MultiPolygon.
let offset = 40;
function header(type) {
  if (blob[offset] !== 1 || blob.readUInt32LE(offset+1) !== type) throw Error('Unexpected WKB geometry');
  offset += 5;
}
function count() { const n = blob.readUInt32LE(offset); offset += 4; return n; }
header(6);
const polygons = Array.from({length: count()}, () => {
  header(3);
  return Array.from({length: count()}, () => {
    const ring = [];
    for (let n = count(); n > 0; n--) {
      const point = [blob.readDoubleLE(offset), blob.readDoubleLE(offset+8)];
      offset += 16;
      if (!ring.length || Math.hypot(point[0]-ring.at(-1)[0],point[1]-ring.at(-1)[1]) > 95) ring.push(point);
    }
    return ring;
  }).filter(r => r.length >= 3);
});
const rings = polygons.sort((a,b) => Math.abs(polygonArea(b[0])) - Math.abs(polygonArea(a[0])))[0];
const inside = p => polygonContains(rings[0], p) && !rings.slice(1).some(r => polygonContains(r,p));
const samples = new Map();
for (const file of ['GlaThiDa','vaw-archiv']) {
  const rows = readFileSync('data/icethickness_2020_r2020/B36-26_aletsch_'+file+'.txt','utf8').split('\n');
  for (const line of rows) {
    if (!/^\d/.test(line)) continue;
    const [, , , x,y,height] = line.trim().split(/\s+/).map(Number);
    if (height > 1500 && height < 4500) samples.set(Math.round(x/160)+','+Math.round(y/160),[x,y,height]);
  }
}
const survey = [...samples.values()];
const xs = rings[0].map(p=>p[0]), ys=rings[0].map(p=>p[1]);
const cx=(Math.max(...xs)+Math.min(...xs))/2, cy=(Math.max(...ys)+Math.min(...ys))/2;
const points = rings.flat();
for(let y=Math.min(...ys);y<Math.max(...ys);y+=215) for(let x=Math.min(...xs);x<Math.max(...xs);x+=215) if(inside([x,y])) points.push([x,y]);
const triangles=Delaunay.from(points).triangles, faces=[];
for(let i=0;i<triangles.length;i+=3) {
  const ids=triangles.slice(i,i+3);
  if(inside([0,1].map(d=>ids.reduce((s,k)=>s+points[k][d]/3,0)))) faces.push(...ids);
}
const vertices=points.map(([x,y])=>{
  const closest=survey.map(([sx,sy,h])=>[1/Math.max(1,(sx-x)**2+(sy-y)**2),h]).sort((a,b)=>b[0]-a[0]).slice(0,6);
  const h=closest.reduce((s,[w,h])=>s+w*h,0)/closest.reduce((s,[w])=>s+w,0);
  return [Math.round(x-cx),Math.round(h-2700),Math.round(cy-y)];
});
writeFileSync('src/assets/aletsch-relief.json',JSON.stringify({vertices,faces}));
console.log(vertices.length,'vertices;',faces.length/3,'triangles;',survey.length,'survey cells');
