/* Apply blur to an unused, safely positioned native background pseudo-element. */
(() => {
 'use strict';
 let blurSurface=null,blurClass=null;
 function clear(){
  if(blurSurface){
   blurSurface.removeAttribute('data-fc-art-blur');
   blurSurface.removeAttribute('data-fc-art-blur-position');
  }
  blurSurface=null;blurClass=null;
 }
 function rect(el,allowDecorative=false){
  try{if(!el||el.hidden||el.isConnected===false||(!allowDecorative&&el.getAttribute('aria-hidden')==='true')||(el.getClientRects&&!el.getClientRects().length))return null;
   const style=globalThis.getComputedStyle?.(el);if(style&&(style.display==='none'||style.visibility==='hidden'||Number(style.opacity)===0))return null;
   const {left,top,width,height}=el.getBoundingClientRect();if(![left,top,width,height].every(Number.isFinite)||width<1||height<1)return null;
   return {left,top,width,height,right:left+width,bottom:top+height};
  }catch{return null}
 }
 const viewport=()=>({left:0,top:0,right:innerWidth,bottom:innerHeight});
 function sameArea(a,b){return !!a&&!!b&&Math.abs(a.left-b.left)<=4&&Math.abs(a.top-b.top)<=4&&Math.abs(a.right-b.right)<=4&&Math.abs(a.bottom-b.bottom)<=4}
 function canBlur(el){
  try{
   const r=rect(el),st=globalThis.getComputedStyle?.(el);if(!r||!st||r.width<300||r.height<240||r.width>innerWidth*1.35||r.height>innerHeight*1.35||r.width*r.height>innerWidth*innerHeight*1.5)return false;
   // Existing native pseudo content is never replaced. Once our own marker is
   // active its generated pseudo is expected; class changes force revalidation.
   if(el!==blurSurface){const pseudo=globalThis.getComputedStyle?.(el,'::before');const value=pseudo?.content;if(value&&value!=='none'&&value!=='normal')return false;}
   const transformed=ps=>!!(ps.transform&&ps.transform!=='none'||ps.filter&&ps.filter!=='none'||ps.perspective&&ps.perspective!=='none'||/(?:layout|paint|strict|content)/.test(ps.contain||''));
   if(['relative','absolute','fixed','sticky'].includes(st.position)||transformed(st))return 'absolute';
   if(st.position!=='static')return false;
   // A static native shell can use a fixed pseudo only for a viewport-sized
   // surface with a matching fixed containing block; do not make it relative.
   let absBlock=null,fixedBlock=null;
   for(let p=el.parentElement||el.parentNode,pn=0;p&&pn<12;p=p.parentElement||p.parentNode,pn++){
    const ps=globalThis.getComputedStyle?.(p);if(!ps)break;
    if(!fixedBlock&&transformed(ps))fixedBlock=p;
    if(!absBlock&&(ps.position&&ps.position!=='static'||transformed(ps)))absBlock=p;
   }
   if(sameArea(r,viewport())&&(!fixedBlock||sameArea(r,rect(fixedBlock))))return 'fixed';
   return absBlock&&sameArea(r,rect(absBlock))?'absolute':false;
  }catch{return false}
 }

 function sync(desired){
  if(blurSurface&&(blurSurface!==desired||blurClass!==String(desired.className||'')))clear();
  const placement=desired&&canBlur(desired);
  if(!placement){clear();return false}
  if(blurSurface!==desired){
   desired.setAttribute('data-fc-art-blur','on');
   blurSurface=desired;blurClass=String(desired.className||'');
  }
  if(desired.getAttribute('data-fc-art-blur-position')!==placement)desired.setAttribute('data-fc-art-blur-position',placement);
  return true;
 }
 globalThis.FKArtBlur=Object.freeze({sync,clear});
})();
