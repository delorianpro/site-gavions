import { readFile } from 'node:fs/promises';

// Decode screenshots with the browser's own canvas. No image package or new
// dependency is needed, and assertions inspect rendered glyph pixels.
export async function inspectIndicatorPixels(h, sid, name, captures, referenceDir) {
  const ids=['inicio','cameras','alertas','protecao','imoveis'];
  const references=await Promise.all(ids.map(async id=>(await readFile(referenceDir+'/'+name+'-'+id+'.png')).toString('base64')));
  const frames=await Promise.all(captures.filter(c=>c.name===name).map(async c=>({...c,png:(await readFile(h.output+'/'+c.file)).toString('base64')})));
  return h.evaluate(sid,`(async()=>{
    const data=${JSON.stringify({references,frames})};
    async function decode(png){const image=new Image();image.src='data:image/png;base64,'+png;await image.decode();const canvas=document.createElement('canvas');canvas.width=image.width;canvas.height=image.height;const ctx=canvas.getContext('2d');ctx.drawImage(image,0,0);return {width:canvas.width,height:canvas.height,pixels:ctx.getImageData(0,0,canvas.width,canvas.height).data}}
    const refs=await Promise.all(data.references.map(decode));
    const color=value=>{const canvas=document.createElement('canvas');canvas.width=canvas.height=1;const ctx=canvas.getContext('2d');ctx.fillStyle=value;ctx.fillRect(0,0,1,1);return [...ctx.getImageData(0,0,1,1).data].slice(0,3)};
    const surface=color(getComputedStyle(document.querySelector('[role=tablist]')).backgroundColor);
    const luminance=rgb=>rgb.slice(0,3).map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4}).reduce((s,v,i)=>s+v*[.2126,.7152,.0722][i],0);
    const contrast=(a,b)=>{a=luminance(a);b=luminance(b);return (Math.max(a,b)+.05)/(Math.min(a,b)+.05)};
    const failures=[];let samples=0,minContrast=Infinity;const coverage=Array.from({length:5},()=>({text:0,icon:0}));
    for(const frame of data.frames){
      const image=await decode(frame.png),s=frame.state,g=s.indicator;
      for(let button=0;button<5;button++)for(const kind of ['text','icon']){
        const r=s.buttons[button][kind];
        for(let y=Math.max(0,Math.ceil(r.top-s.list.top));y<Math.min(image.height,Math.floor(r.top-s.list.top+r.height));y++)
        for(let x=Math.max(0,Math.ceil(r.left-s.list.left));x<Math.min(image.width,Math.floor(r.left-s.list.left+r.width));x++){
          const index=(y*image.width+x)*4,original=refs[button].pixels;
          // Thin mobile glyphs need not contain a perfectly unblended pixel.
          // Require a settled core above 7:1, excluding faint antialias edges.
          if(contrast([...original.slice(index,index+3)],g.background)<7)continue;
          const dx=x+.5+s.list.left-g.left,dy=y+.5+s.list.top-g.top,radius=parseFloat(g.radius);
          const inside=dx>3&&dx<g.width-3&&dy>3&&dy<g.height-3
            && ((dx>radius+3&&dx<g.width-radius-3)||(dy>radius+3&&dy<g.height-radius-3));
          const outside=dx< -3||dx>g.width+3||dy< -3||dy>g.height+3;
          if(!inside&&!outside)continue; // The moving rounded edge may cut a glyph.
          const foreground=[...image.pixels.slice(index,index+3)];
          const ratio=contrast(foreground,inside?g.background:surface);
          samples++;coverage[button][kind]++;minContrast=Math.min(minContrast,ratio);
          if(ratio<4.5&&failures.length<20)failures.push({time:frame.time,button,kind,x,y,foreground,inside,ratio});
        }
      }
    }
    return {frames:data.frames.length,samples,minContrast,coverage,failures};
  })()`);
}
