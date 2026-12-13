/** Filename-based staging. SKU stays text, including leading zeroes. */
export const BULK_MEDIA_LIMIT=100;
export const BULK_MEDIA_MAX_BYTES=4*1024*1024;
export type MediaName={sku:string;position:number;path:string};
export function parseMediaName(name:string):MediaName|null{
  const match=/^([A-Za-z0-9][A-Za-z0-9_-]{0,100})_([0-9]{1,8})\.webp$/i.exec(name);
  if(!match||/^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])$/i.test(match[1]))return null;
  const sku=match[1],position=Number(match[2]);
  if(!Number.isSafeInteger(position)||position<1)return null;
  return {sku,position,path:sku+"/"+sku+"_"+String(position).padStart(2,"0")+".webp"};
}
export type MediaInput={name:string;size:number};
export type MediaPlan=MediaInput & {sku:string|null;path:string|null;problem:string|null};
export function planMedia(inputs:readonly MediaInput[]):MediaPlan[]{
  const parsed=inputs.map(input=>{
    const match=parseMediaName(input.name);
    return {...input,sku:match?.sku??null,path:match?.path??null,problem:!match?"ფაილის სახელი უნდა იყოს SKU_01.webp":!Number.isSafeInteger(input.size)||input.size<1||input.size>BULK_MEDIA_MAX_BYTES?"ფაილის ზომა უნდა იყოს 0–4 MiB":null};
  });
  const counts=new Map<string,number>();
  for(const row of parsed)if(row.path){const key=row.path.toLowerCase();counts.set(key,(counts.get(key)??0)+1);}
  return parsed.map(row=>({...row,problem:row.path&&(counts.get(row.path.toLowerCase())??0)>1?"დუბლირებული ფაილის მისამართი":row.problem}));
}
/** Basic container validation, not a full image decoder. No SVG or HTML. */
export function isWebpContainer(bytes:Uint8Array):boolean{
  if(bytes.length<20||bytes.length>BULK_MEDIA_MAX_BYTES)return false;
  const ascii=(at:number,n:number)=>String.fromCharCode(...bytes.subarray(at,at+n));
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  if(ascii(0,4)!=="RIFF"||ascii(8,4)!=="WEBP"||view.getUint32(4,true)!==bytes.length-8)return false;
  let at=12,hasImage=false;
  while(at+8<=bytes.length){
    const kind=ascii(at,4),size=view.getUint32(at+4,true);
    if(kind==="ANIM"||kind==="ANMF")return false;
    if(kind==="VP8 "||kind==="VP8L")hasImage=hasImage||size>0;
    at+=8+size+(size%2);
    if(at>bytes.length)return false;
  }
  return hasImage&&at===bytes.length;
}
