// Checklist items live in the note text itself, as in the Android app, so search and backups need no migration.
export const UNCHECKED='\u2610',CHECKED='\u2611';
export const COFFINS=[['BLOOD','Blood red','#b3122e'],['LIME','Witch lime','#a4f02a'],['PURPLE','Royal purple','#8332c9'],['BLUE','Night blue','#2f58db'],['BONE','Bone white','#f4eadb'],['BLACK','Crypt black','#030203']];
const LINE=/^[ \t]*([\u2610\u2611])(?: |$)/,PREFIX=/^([ \t]*)(?:(?:\d+\.|[-\u2022\u2610\u2611]) )?/;
export function checklistItems(text){
  const items=[];let start=0;
  for(const line of text.split('\n')){const m=line.match(LINE);if(m){const marker=start+m[0].indexOf(m[1]);items.push({start,marker,end:start+line.length,checked:m[1]===CHECKED});}start+=line.length+1;}
  return items;
}
export const inChecklist=(text,caret)=>checklistItems(text).some(i=>caret>=i.start&&caret<=i.end);
/** Turns the caret's line, or every selected line, into checklist items; does the reverse if they all are already. */
export function toggleChecklist(text,start,end){
  const first=start===0?0:text.lastIndexOf('\n',start-1)+1,next=text.indexOf('\n',end),last=next<0?text.length:next;
  const lines=text.slice(first,last).split('\n'),skipBlank=lines.length>1&&lines.some(l=>l.trim());
  const removing=lines.filter(l=>!skipBlank||l.trim()).every(l=>LINE.test(l));
  let from=first,to=first,newStart=start,newEnd=end;
  const changed=lines.map(line=>{
    let result=line;
    if(!skipBlank||line.trim()){const prefix=line.match(PREFIX),old=removing?Math.max(prefix[0].length,line.match(LINE)[0].length):prefix[0].length;result=prefix[1]+(removing?'':UNCHECKED+' ')+line.slice(old);}
    const moved=(offset,current)=>offset>=from&&offset<=from+line.length?to+Math.min(result.length,Math.max(0,offset-from+result.length-line.length)):current;
    newStart=moved(start,newStart);newEnd=moved(end,newEnd);from+=line.length+1;to+=result.length+1;return result;
  }).join('\n');
  return{text:text.slice(0,first)+changed+text.slice(last),start:newStart,end:newEnd};
}
/** Backspacing over the gap after a coffin removes the whole marker instead of leaving a stray symbol. */
export function removeMarker(before,after,oldStart,oldEnd,caret){
  if(oldStart!==oldEnd||oldEnd<2||caret!==oldEnd-1||before.slice(0,caret)+before.slice(oldEnd)!==after||!checklistItems(before).some(i=>i.marker===oldEnd-2&&i.end>=oldEnd))return null;
  return{text:after.slice(0,caret-1)+after.slice(caret),caret:caret-1};
}
export function coffinSVG(){
  const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox','0 0 28 44');svg.setAttribute('aria-hidden','true');
  for(const [cls,d] of [['coffin-shape','M7.8 0H20.2L28 12.3 20.7 44H7.3L0 12.3Z'],['coffin-cross','M14 8.8V32.6M7.6 16.3H20.4']]){const p=document.createElementNS(ns,'path');p.setAttribute('class',cls);p.setAttribute('d',d);svg.append(p);}
  return svg;
}
/** Lays a drawn copy of the text over the field while it has checklist items, so coffins can be filled and tapped. */
export function mountChecklist(field,onToggle){
  const wrap=document.createElement('div'),layer=document.createElement('div');wrap.className='check-field';layer.className='check-layer '+field.className;wrap.append(field,layer);
  const draw=()=>{
    const text=field.value,items=checklistItems(text),parts=[];let at=0;wrap.classList.toggle('has-items',items.length>0);
    for(const item of items){
      const row=document.createElement('span'),coffin=document.createElement('span');row.className=item.checked?'done':'';coffin.className='coffin'+(item.checked?' filled':'');
      coffin.setAttribute('role','checkbox');coffin.setAttribute('aria-checked',item.checked);coffin.setAttribute('aria-label',text.slice(item.marker+1,item.end).trim()||'Empty item');coffin.tabIndex=0;coffin.dataset.marker=item.marker;
      coffin.append(UNCHECKED,coffinSVG());row.append(coffin,text.slice(item.marker+1,item.end));parts.push(text.slice(at,item.marker),row);at=item.end;
    }
    layer.replaceChildren(...parts,items.length?text.slice(at):'');
  };
  const toggle=(coffin,refocus)=>{const marker=Number(coffin.dataset.marker);field.setRangeText(field.value[marker]===CHECKED?UNCHECKED:CHECKED,marker,marker+1,'preserve');onToggle(field.value);draw();if(refocus)layer.querySelector(`[data-marker="${marker}"]`)?.focus();};
  // Keeps the caret, and the keyboard if it is open, where they were.
  layer.addEventListener('mousedown',e=>e.preventDefault());
  layer.addEventListener('click',e=>{const coffin=e.target.closest('.coffin');if(coffin)toggle(coffin,false);});
  layer.addEventListener('keydown',e=>{const coffin=e.target.closest('.coffin');if(coffin&&(e.key===' '||e.key==='Enter')){e.preventDefault();toggle(coffin,true);}});
  draw();return{wrap,draw};
}
