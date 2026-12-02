const clamp=(value,low,high)=>Math.max(low,Math.min(high,value));
const minZoom=1,maxZoom=8;

// The centre is a fraction of the original photograph. Letterboxed axes stay
// centred, and the edge of a zoomed photograph can't be dragged past the frame.
export function photoFrame(width,height,naturalWidth,naturalHeight,zoom,center){
  const scale=Math.min(width/naturalWidth,height/naturalHeight)*zoom;
  const size=[naturalWidth*scale,naturalHeight*scale],stage=[width,height];
  const focus=center.map((v,i)=>{
    const edge=Math.min(.5,stage[i]/(2*size[i]));
    return clamp(v,edge,1-edge);
  });
  return {size,center:focus,offset:stage.map((n,i)=>n/2-focus[i]*size[i])};
}

export function installPhotoInspection({en,goToMap}){
  const id=name=>document.getElementById(name);
  const dialog=id('photo-inspector'),stage=id('inspector-stage'),image=id('inspector-image');
  const trigger=id('inspect-photo'),draftTrigger=id('inspect-draft'),original=id('photo'),out=id('inspector-out'),zoomIn=id('inspector-in');
  const format=new Intl.NumberFormat(en?'en':'vi',{maximumFractionDigits:1});
  out.setAttribute('aria-label',en?'Zoom out of photo':'Thu nhỏ ảnh');
  zoomIn.setAttribute('aria-label',en?'Zoom in on photo':'Phóng to ảnh');
  stage.setAttribute('aria-label',en?'Explore the photograph':'Quan sát ảnh');
  let photoKey=null,zoom=1,center=[.5,.5],frame=null,gesture=null,lastTap=null,lastTouch=-Infinity;
  let opener=trigger;
  const fingers=new Map();
  function measure(){
    if(!dialog.open||!stage.clientWidth||!stage.clientHeight||!original.naturalWidth||!original.naturalHeight)return null;
    return photoFrame(stage.clientWidth,stage.clientHeight,original.naturalWidth,original.naturalHeight,zoom,center);
  }
  function paint(){
    frame=measure();if(!frame)return;
    center=frame.center;
    image.style.width=frame.size[0]+'px';image.style.height=frame.size[1]+'px';
    image.style.transform='translate('+frame.offset[0]+'px,'+frame.offset[1]+'px)';
    stage.dataset.zoomed=String(zoom>1);
    const active=document.activeElement,fit=id('inspector-fit');
    const atLimit=(active===out&&zoom<=minZoom)||(active===zoomIn&&zoom>=maxZoom)||(active===fit&&zoom===1);
    out.disabled=zoom<=minZoom;zoomIn.disabled=zoom>=maxZoom;
    fit.disabled=zoom===1;
    const scale=format.format(zoom)+'×';
    if(id('inspector-scale').textContent!==scale)id('inspector-scale').textContent=scale;
    if(atLimit)stage.focus({preventScroll:true});
  }
  function localPoint(event){
    const box=stage.getBoundingClientRect();
    return [event.clientX-box.left,event.clientY-box.top];
  }
  function fraction(point){
    return point.map((v,i)=>(v-frame.offset[i])/frame.size[i]);
  }
  function setZoom(value,point,anchor,announce=true){
    id('inspector-scale').setAttribute('aria-live',announce?'polite':'off');
    zoom=clamp(value,minZoom,maxZoom);
    const next=measure();if(!next)return;
    if(point&&anchor){
      const mid=[stage.clientWidth/2,stage.clientHeight/2];
      center=anchor.map((f,i)=>f-(point[i]-mid[i])/next.size[i]);
    }
    paint();
  }
  const midpoint=(a,b)=>a.map((v,i)=>(v+b[i])/2);
  const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
  function startGesture(canTap){
    const [a,b]=fingers.values();
    if(!a||!frame){gesture=null;return;}
    const point=b?midpoint(a,b):a;
    gesture={point,anchor:fraction(point),zoom,span:b?Math.max(1,distance(a,b)):0,canTap};
  }
  function toggleAt(point){
    if(frame)setZoom(zoom>1?1:2,point,fraction(point));
  }
  stage.onpointerdown=event=>{
    if(event.button!==0||fingers.size>=2||!frame)return;
    fingers.set(event.pointerId,localPoint(event));
    stage.setPointerCapture(event.pointerId);stage.focus({preventScroll:true});
    if(fingers.size===2)lastTap=null;
    startGesture(fingers.size===1);
  };
  stage.onpointermove=event=>{
    if(!fingers.has(event.pointerId)||!gesture)return;
    fingers.set(event.pointerId,localPoint(event));
    const [a,b]=fingers.values(),point=b?midpoint(a,b):a;
    if(gesture.canTap&&distance(point,gesture.point)<4)return;
    gesture.canTap=false;lastTap=null;
    setZoom(b?gesture.zoom*distance(a,b)/gesture.span:zoom,point,gesture.anchor,false);
  };
  function endPointer(event){
    if(!fingers.has(event.pointerId))return;
    if(event.type==='pointerup'&&gesture?.canTap&&event.pointerType!=='mouse'){
      const point=localPoint(event),at=performance.now();
      if(lastTap&&at-lastTap.at<350&&distance(point,lastTap.point)<26){toggleAt(point);lastTap=null;}
      else lastTap={point,at};
    }
    fingers.delete(event.pointerId);startGesture(false);
  }
  stage.onpointerup=endPointer;stage.onpointercancel=endPointer;stage.onlostpointercapture=endPointer;
  stage.addEventListener('dblclick',event=>{
    // Touch double-taps are handled by the pointer stream on both Safari and Chromium.
    if(event.pointerType==='touch'||event.sourceCapabilities?.firesTouchEvents||performance.now()-lastTouch<450)return;
    event.preventDefault();toggleAt(localPoint(event));
  });
  stage.addEventListener('pointerup',event=>{if(event.pointerType!=='mouse')lastTouch=performance.now();});
  stage.addEventListener('wheel',event=>{
    if(!frame||event.ctrlKey||event.metaKey||!event.deltaY)return;
    event.preventDefault();
    const point=localPoint(event),dy=event.deltaY*(event.deltaMode===1?16:event.deltaMode===2?stage.clientHeight:1);
    setZoom(zoom*Math.exp(-clamp(dy,-240,240)/350),point,fraction(point),false);
  },{passive:false});
  stage.onkeydown=event=>{
    if(!frame||event.ctrlKey||event.metaKey||event.altKey)return;
    const move={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[event.key];
    if(move){
      const step=event.shiftKey?12:64;
      center=center.map((v,i)=>v+move[i]*step/frame.size[i]);paint();
    }else if(['+','='].includes(event.key))setZoom(zoom*2);
    else if(event.key==='-')setZoom(zoom/2);
    else if(event.key==='Home')setZoom(1);
    else return;
    event.preventDefault();
  };
  out.onclick=()=>setZoom(zoom/2);zoomIn.onclick=()=>setZoom(zoom*2);
  id('inspector-fit').onclick=()=>setZoom(1);
  function close(focus=true){
    if(!dialog.open)return;
    fingers.clear();gesture=null;lastTap=null;
    dialog.close();
    if(focus)(opener.getClientRects().length?opener:trigger).focus({preventScroll:true});
  }
  dialog.addEventListener('cancel',event=>{event.preventDefault();close();});
  id('inspector-close').onclick=()=>close();
  id('inspector-map').onclick=()=>{close(false);goToMap();};
  function open(event){
    if(dialog.open||!original.complete||!original.naturalWidth||!photoKey)return;
    opener=event.currentTarget;
    image.src=original.currentSrc||original.src;
    dialog.showModal();paint();stage.focus({preventScroll:true});
  }
  trigger.onclick=open;draftTrigger.onclick=open;id('inspect-result').onclick=open;
  function resize(){if(dialog.open){paint();startGesture(false);}}
  if(typeof ResizeObserver!=='undefined')new ResizeObserver(resize).observe(stage);
  else window.addEventListener('resize',resize);
  return {
    close,
    update(key,title,description,mapLabel){
      if(key!==photoKey){close(false);photoKey=key;zoom=1;center=[.5,.5];frame=null;}
      id('inspector-title').textContent=title;image.alt=description;
      id('inspector-map').textContent=mapLabel;
    }
  };
}
