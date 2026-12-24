// Builds assets/coffins.ttf: the two checklist symbols (U+2610, U+2611) drawn as an empty and a filled coffin.
// Both have the same width, so checking an item never moves the text, and no phone swaps in an emoji checkbox.
// Run: node scripts/notesferatu/make-coffin-font.mjs
import {writeFile} from 'node:fs/promises';
const ADVANCE=1000,LEFT=110,WIDTH=660,BOTTOM=-190,HEIGHT=1060,LINE=75;
const shape=[[.28,1],[.72,1],[1,.72],[.74,0],[.26,0],[0,.72]];
const outer=shape.map(([x,y])=>[Math.round(LEFT+WIDTH*x),Math.round(BOTTOM+HEIGHT*y)]);
const cx=LEFT+WIDTH/2,cy=BOTTOM+HEIGHT/2;
const inner=outer.map(([x,y])=>[Math.round(cx+(x-cx)*(1-2*LINE/WIDTH)),Math.round(cy+(y-cy)*(1-2*LINE/HEIGHT))]).reverse();
const u16=(...v)=>{const b=Buffer.alloc(v.length*2);v.forEach((n,i)=>b.writeUInt16BE(n&0xffff,i*2));return b;};
const u32=(...v)=>{const b=Buffer.alloc(v.length*4);v.forEach((n,i)=>b.writeUInt32BE(n>>>0,i*4));return b;};
const pad=b=>Buffer.concat([b,Buffer.alloc((4-b.length%4)%4)]);
const box=[LEFT,BOTTOM,LEFT+WIDTH,BOTTOM+HEIGHT];
function glyph(contours){let end=-1,x=0,y=0;const points=contours.flat(),dx=[],dy=[];for(const p of points){dx.push(p[0]-x);dy.push(p[1]-y);[x,y]=p;}
  return pad(Buffer.concat([u16(contours.length,...box,...contours.map(c=>end+=c.length),0),Buffer.alloc(points.length,1),u16(...dx),u16(...dy)]));}
const glyphs=[Buffer.alloc(0),Buffer.alloc(0),glyph([outer,inner]),glyph([outer])];
const offsets=[0];glyphs.forEach(g=>offsets.push(offsets.at(-1)+g.length));
const cmap=Buffer.concat([u16(0,1,3,1),u32(12),u16(4,40,0,6,4,1,2,0x20,0x2611,0xffff,0,0x20,0x2610,0xffff,1-0x20,2-0x2610,1,0,0,0)]);
cmap.writeUInt16BE(cmap.length-12,14);
const names=[[1,'Coffins'],[2,'Regular'],[3,'Notesferatu Coffins 1'],[4,'Coffins'],[5,'Version 1.0'],[6,'Coffins']].map(([id,s])=>[id,Buffer.from(s,'utf16le').swap16()]);
let at=0;const records=names.map(([id,b])=>{const r=u16(3,1,0x409,id,b.length,at);at+=b.length;return r;});
const os2=Buffer.concat([u16(4,ADVANCE,400,5,0,650,600,0,75,650,600,0,350,50,300,0),Buffer.alloc(10),u32(0,0x4000,0,0),Buffer.from('NTSF'),u16(0x40,0x20,0x2611,880,-200,0,900,200),u32(1,0),u16(500,700,0,0x20,1)]);
const tables={
  'OS/2':os2,cmap,glyf:Buffer.concat(glyphs),
  head:Buffer.concat([u32(0x10000,0x10000,0,0x5f0f3cf5),u16(3,1000),Buffer.alloc(16),u16(...box,0,8,2,1,0)]),
  hhea:Buffer.concat([u32(0x10000),u16(900,-200,0,ADVANCE,LEFT,ADVANCE-LEFT-WIDTH,LEFT+WIDTH,1,0,0,0,0,0,0,0,4)]),
  hmtx:u16(ADVANCE,0,250,0,ADVANCE,LEFT,ADVANCE,LEFT),loca:u32(...offsets),
  maxp:Buffer.concat([u32(0x10000),u16(4,12,2,0,0,1,0,0,0,0,0,0,0,0)]),
  name:Buffer.concat([u16(0,names.length,6+records.length*12),...records,...names.map(n=>n[1])]),
  post:Buffer.concat([u32(0x30000,0),u16(-100,50),u32(0,0,0,0,0)])};
const sum=b=>{let s=0;const p=pad(b);for(let i=0;i<p.length;i+=4)s=(s+p.readUInt32BE(i))>>>0;return s;};
const tags=Object.keys(tables);let offset=12+tags.length*16;
const directory=tags.map(t=>{const r=Buffer.concat([Buffer.from(t.padEnd(4)),u32(sum(tables[t]),offset,tables[t].length)]);offset+=pad(tables[t]).length;return r;});
const font=Buffer.concat([u32(0x10000),u16(tags.length,128,3,tags.length*16-128),...directory,...tags.map(t=>pad(tables[t]))]);
const headAt=directory[tags.indexOf('head')].readUInt32BE(8);
font.writeUInt32BE((0xb1b0afba-sum(font))>>>0,headAt+8);
await writeFile(new URL('../../public/notesferatu/assets/coffins.ttf',import.meta.url),font);
