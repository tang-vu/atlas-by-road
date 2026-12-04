// Each band touches the next at a shared vertex. On a graded turn, overlapping
// ribbons of different widths can cut through one another even with a small lift.
export function roadDeck(points,ground,edge,finishes=[],profile) {
  const widths=[-edge-.7,-edge,-edge+.23,-edge+.37,-.072,.072,edge-.37,edge-.23,edge,edge+.7];
  const bands=['shoulder','asphalt','edgeLine','asphalt','centreLine','asphalt','edgeLine','asphalt','shoulder'];
  const faces={shoulder:[],asphalt:[],edgeLine:[],centreLine:[],earth:[]},positions=[],uv=[],lane=[],posts=[];
  let walked=0,lastPost=-30;
  for(let i=0;i<points.length;i++){
    const p=points[i],prev=points[Math.max(0,i-1)],next=points[Math.min(points.length-1,i+1)];
    const dx=next.x-prev.x,dz=next.z-prev.z,length=Math.hypot(dx,dz)||1;
    const rx=-dz/length,rz=dx/length,y=(profile?.[i]??ground(p.x,p.z))+.565;
    walked+=Math.hypot(p.x-prev.x,p.z-prev.z);
    for(const offset of widths){
      const x=p.x+rx*offset,z=p.z+rz*offset;
      positions.push(x,y,z);uv.push(x*.24,z*.24);lane.push(offset,walked);
    }
    if(i){
      for(let band=0;band<bands.length;band++){
        let material=bands[band];
        if (finishes[i-1]==="earth") material="earth";
        else if (finishes[i-1]==="unmarked" && material!=="shoulder") material="asphalt";
        const indices=material==='centreLine' && Math.floor(walked/6)%2?faces.asphalt:faces[material];
        const b=i*widths.length+band,a=b-widths.length;
        indices.push(a,b,a+1,b,b+1,a+1);
      }
    }
    if(walked-lastPost>26){
      for(const side of [-1,1])posts.push([p.x+rx*side*4.88,y,p.z+rz*side*4.88]);
      lastPost=walked;
    }
  }
  return {positions,uv,lane,faces,posts};
}
