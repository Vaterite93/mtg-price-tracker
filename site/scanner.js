// Finds which card is in a picture, inside the visitor's browser. Pictures are never sent anywhere.
//
// scan_data.py makes a fingerprint of 256 bits from the picture of every card. Here the edges of the card are
// looked for in the photo, the card is straightened, and the same fingerprint is made from it. The card whose
// fingerprint differs in the fewest bits is the answer. fingerprint() must stay the same as in scan_data.py.
const W=32,H=44;    // the size a card is shrunk to
const BITS=256,WORDS=BITS/32;
const NEAR=9,CALM=6;    // as in scan_data.py
const SURE=.21,LEAD=.04;    // a match may differ in this share of the bits, and must beat every other card by this much
const MAYBE=.33;    // below this it is worth lining the card up better

const waves=(n,most)=>Array.from({length:most},(_,k)=>Float32Array.from({length:n},(_,i)=>Math.cos((i+.5)*Math.PI/n*k)));
// The broadest shapes in the picture come first: [down, across] waves, by how fine they are.
const order=n=>{
  const all=[];
  for(let sum=1;all.length<n;sum++)for(let x=0;x<=sum&&all.length<n;x++)all.push([sum-x,x]);
  return all;
};
const WANTED=order(BITS),MOST=Math.max(...WANTED.flat())+1;
const ACROSS=waves(W,MOST),DOWN=waves(H,MOST);
function shapes(plane){
  const half=new Float32Array(H*MOST),out=new Float32Array(BITS);
  for(let y=0;y<H;y++)for(let k=0;k<MOST;k++){
    let sum=0;const wave=ACROSS[k];
    for(let x=0;x<W;x++)sum+=plane[y*W+x]*wave[x];
    half[y*MOST+k]=sum;
  }
  WANTED.forEach(([v,u],i)=>{
    let sum=0;const wave=DOWN[v];
    for(let y=0;y<H;y++)sum+=half[y*MOST+u]*wave[y];
    out[i]=sum;
  });
  return out;
}
// The average around each cell. Past the edge of the card, the outermost cells are repeated.
function surroundings(plane){
  const side=NEAR>>1,half=new Float32Array(W*H),out=new Float32Array(W*H),within=(v,n)=>v<0?0:v>=n?n-1:v;
  for(let y=0;y<H;y++)for(let x=0,sum=0;x<W;x++){
    if(x)sum+=plane[y*W+within(x+side,W)]-plane[y*W+within(x-side-1,W)];else for(let i=-side;i<=side;i++)sum+=plane[y*W+within(i,W)];
    half[y*W+x]=sum;
  }
  for(let x=0;x<W;x++)for(let y=0,sum=0;y<H;y++){
    if(y)sum+=half[within(y+side,H)*W+x]-half[within(y-side-1,H)*W+x];else for(let i=-side;i<=side;i++)sum+=half[within(i,H)*W+x];
    out[y*W+x]=sum/(NEAR*NEAR);
  }
  return out;
}
// cells: W x H x 3 numbers, red, green and blue. limits: what counts as a 1 for each bit.
// Each cell counts as lighter or darker than its surroundings, in proportion to the contrast there. The shine
// and colors of a foil change slowly across the card, so this leaves most of them out.
export function fingerprint(cells,limits){
  const light=new Float32Array(W*H);
  for(let i=0;i<W*H;i++)light[i]=.299*cells[3*i]+.587*cells[3*i+1]+.114*cells[3*i+2];
  const level=surroundings(light),spread=light.map((v,i)=>(v-level[i])**2),contrast=surroundings(spread);
  const found=shapes(light.map((v,i)=>(v-level[i])/(Math.sqrt(Math.max(contrast[i],0))+CALM))),bits=new Uint32Array(WORDS);
  for(let i=0;i<BITS;i++)if(found[i]>limits[i])bits[i>>5]|=1<<(i&31);
  return bits;
}

const ones=v=>{v-=v>>>1&0x55555555;v=(v&0x33333333)+(v>>>2&0x33333333);return Math.imul(v+(v>>>4)&0x0f0f0f0f,0x01010101)>>>24};
const apart=(all,at,bits)=>{let n=0;for(let w=0;w<WORDS;w++)n+=ones(all[at*WORDS+w]^bits[w]);return n};

// The file from scan_data.py: "MTG2", the number of cards, a limit per bit, 8 bytes of each Scryfall id, then the bits.
export function readPrints(buffer){
  const head=new DataView(buffer);
  if(head.getUint32(0)!==0x4d544732)throw new Error('Not a scanner file');
  const n=head.getUint32(4,true),ids=8+BITS*4,bits=ids+n*8;
  if(buffer.byteLength!==bits+n*WORDS*4)throw new Error('The scanner file is not complete');
  const bytes=new Uint8Array(buffer,ids,n*8);
  return{n,limits:new Float32Array(buffer,8,BITS),bits:new Uint32Array(buffer,bits,n*WORDS),
    id:i=>Array.from(bytes.subarray(i*8,i*8+8),b=>b.toString(16).padStart(2,'0')).join('')};
}

// ---- Straightening. A quad is the four corners [x, y] of a card: top left, top right, bottom right, bottom left.
function straighten({data,width,height},quad){
  const[[x0,y0],[x1,y1],[x2,y2],[x3,y3]]=quad;
  const dx1=x1-x2,dx2=x3-x2,dy1=y1-y2,dy2=y3-y2,sx=x0-x1+x2-x3,sy=y0-y1+y2-y3,det=dx1*dy2-dx2*dy1;
  const g=(sx*dy2-dx2*sy)/det,h=(dx1*sy-sx*dy1)/det;
  const a=x1-x0+g*x1,b=x3-x0+h*x3,d=y1-y0+g*y1,e=y3-y0+h*y3,cells=new Float32Array(W*H*3),PER=3;
  for(let cy=0,at=0;cy<H;cy++)for(let cx=0;cx<W;cx++,at+=3){
    let r=0,gr=0,bl=0;
    for(let j=0;j<PER;j++)for(let i=0;i<PER;i++){
      const u=(cx+(i+.5)/PER)/W,v=(cy+(j+.5)/PER)/H,z=g*u+h*v+1;
      const x=Math.min(width-1,Math.max(0,(a*u+b*v+x0)/z|0)),y=Math.min(height-1,Math.max(0,(d*u+e*v+y0)/z|0)),p=(y*width+x)*4;
      r+=data[p];gr+=data[p+1];bl+=data[p+2];
    }
    cells[at]=r/9;cells[at+1]=gr/9;cells[at+2]=bl/9;
  }
  return cells;
}

// ---- Finding the card: strong straight edges first, then the sets of four that are shaped like a card.
const SHAPE=63/88,TURN=180,SMALL=240;
function edges(image){
  const f=Math.max(1,Math.max(image.width,image.height)/SMALL),w=Math.floor(image.width/f),h=Math.floor(image.height/f),rgb=[0,1,2].map(()=>new Float32Array(w*h));
  const hits=new Float32Array(w*h),{data,width,height}=image;
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const cx=x/f|0,cy=y/f|0;if(cx>=w||cy>=h)continue;
    const to=cy*w+cx,p=(y*width+x)*4;
    hits[to]++;rgb[0][to]+=data[p];rgb[1][to]+=data[p+1];rgb[2][to]+=data[p+2];
  }
  for(const c of rgb)for(let i=0;i<c.length;i++)c[i]/=hits[i]||1;
  const strong=new Float32Array(w*h),angle=new Float32Array(w*h);
  for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){
    const p=y*w+x;
    for(const c of rgb){
      const gx=c[p-w+1]+2*c[p+1]+c[p+w+1]-c[p-w-1]-2*c[p-1]-c[p+w-1],gy=c[p+w-1]+2*c[p+w]+c[p+w+1]-c[p-w-1]-2*c[p-w]-c[p-w+1],m=Math.hypot(gx,gy);
      if(m>strong[p]){strong[p]=m;angle[p]=Math.atan2(gy,gx)}
    }
  }
  return{w,h,f,strong,angle};
}
const between=(a,b)=>{const d=Math.abs(a-b)%Math.PI;return Math.min(d,Math.PI-d)};
export function findQuads(image,most=24){
  const{w,h,f,strong,angle}=edges(image),far=Math.ceil(Math.hypot(w,h)),votes=new Float32Array(TURN*2*far);
  const levels=Float32Array.from(strong).sort(),limit=14;
  // Only the peak across an edge votes, and each vote counts the same however strong the edge is.
  const peak=new Uint8Array(w*h);
  for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){
    const p=y*w+x;if(strong[p]<limit)continue;
    const sx=Math.round(Math.cos(angle[p])),sy=Math.round(Math.sin(angle[p]));
    if(strong[p]<strong[p+sy*w+sx]||strong[p]<strong[p-sy*w-sx])continue;
    peak[p]=1;
    const t0=Math.round(angle[p]/Math.PI*TURN);
    for(let t=t0-4;t<=t0+4;t++){
      const turn=((t%TURN)+TURN)%TURN,a=turn*Math.PI/TURN,rho=Math.round((x-w/2)*Math.cos(a)+(y-h/2)*Math.sin(a))+far;
      votes[turn*2*far+rho]+=1;
    }
  }
  const lines=[];
  const smooth=(t,r)=>votes[t*2*far+r]+.5*(votes[t*2*far+r-1]+votes[t*2*far+r+1]);
  const all=[];
  for(let t=0;t<TURN;t++)for(let r=1;r<2*far-1;r++){const v=smooth(t,r);if(v>18)all.push([v,t,r])}
  all.sort((a,b)=>b[0]-a[0]);
  for(const[v,t,r]of all){
    if(lines.length>=40)break;
    const a=t*Math.PI/TURN,rho=r-far;
    if(lines.some(l=>{const d=Math.abs(l.t-t),wrap=d>TURN/2;return Math.min(d,TURN-d)<=4&&Math.abs(l.rho-(wrap?-rho:rho))<=3}))continue;
    lines.push({t,a,rho,v});
  }
  const cross=(p,q)=>{
    const d=Math.sin(q.a-p.a);
    return[(p.rho*Math.sin(q.a)-q.rho*Math.sin(p.a))/d+w/2,(q.rho*Math.cos(p.a)-p.rho*Math.cos(q.a))/d+h/2];
  };
  // The share of a side that lies on an edge running the same way.
  const support=(p,q)=>{
    const n=24,way=Math.atan2(q[1]-p[1],q[0]-p[0])+Math.PI/2;let on=0,inside=0;
    for(let i=1;i<n;i++){
      const x=Math.round(p[0]+(q[0]-p[0])*i/n),y=Math.round(p[1]+(q[1]-p[1])*i/n);
      if(x<2||y<2||x>=w-2||y>=h-2)continue;
      inside++;
      search:for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){const k=(y+dy)*w+x+dx;if(peak[k]&&between(angle[k],way)<.3){on++;break search}}
    }
    return inside<n/2?0:on/(n-1);
  };
  const pairs=[];
  for(let i=0;i<lines.length;i++)for(let j=i+1;j<lines.length;j++)if(between(lines[i].a,lines[j].a)<.22)pairs.push([lines[i],lines[j]]);
  const quads=[];
  for(let i=0;i<pairs.length;i++)for(let j=i+1;j<pairs.length;j++){
    const[a,b]=pairs[i],[c,d]=pairs[j];
    if(between(a.a,c.a)<1.2||between(b.a,d.a)<1.2)continue;
    let q=[cross(a,c),cross(a,d),cross(b,d),cross(b,c)];
    if(q.some(([x,y])=>!(x>-.08*w&&x<1.08*w&&y>-.08*h&&y<1.08*h)))continue;
    const side=k=>Math.hypot(q[k][0]-q[(k+1)%4][0],q[k][1]-q[(k+1)%4][1]);
    let one=(side(0)+side(2))/2,two=(side(1)+side(3))/2;
    if(one>two){q=[q[1],q[2],q[3],q[0]];[one,two]=[two,one]}
    if(two<h*.25||Math.abs(one/two/SHAPE-1)>.2)continue;
    // Clockwise, starting so that the card is upright rather than upside down.
    if((q[1][0]-q[0][0])*(q[2][1]-q[1][1])-(q[1][1]-q[0][1])*(q[2][0]-q[1][0])<0)q=[q[1],q[0],q[3],q[2]];
    if(q[0][1]+q[1][1]>q[2][1]+q[3][1])q=[q[2],q[3],q[0],q[1]];
    const sides=[0,1,2,3].map(k=>support(q[k],q[(k+1)%4])),least=Math.min(...sides);
    if(least<.25)continue;
    quads.push({q,score:sides.reduce((x,y)=>x+y)/4+least/2+.5*Math.sqrt(one*two/(w*h))});
  }
  quads.sort((a,b)=>b.score-a.score);
  const kept=[];
  for(const{q}of quads){
    if(kept.length>=most)break;
    if(!kept.some(k=>k.every((c,i)=>Math.hypot(c[0]-q[i][0],c[1]-q[i][1])<6)))kept.push(q);
  }
  return kept.map(q=>q.map(([x,y])=>[x*f,y*f]));
}

// ---- Matching
const flip=q=>[q[2],q[3],q[0],q[1]];
const grow=(q,by)=>{const cx=(q[0][0]+q[1][0]+q[2][0]+q[3][0])/4,cy=(q[0][1]+q[1][1]+q[2][1]+q[3][1])/4;return q.map(([x,y])=>[cx+(x-cx)*by,cy+(y-cy)*by])};
// On a dark table a black border can't be seen, and the quad is then only what is inside the border.
const addBorder=q=>{
  const at=(u,v)=>[0,1].map(k=>(q[0][k]*(1-u)+q[1][k]*u)*(1-v)+(q[3][k]*(1-u)+q[2][k]*u)*v);
  return[at(-.055,-.045),at(1.055,-.045),at(1.055,1.075),at(-.055,1.075)];
};
// Moves the corners a little at a time for as long as that makes the picture more like card number `at`.
function lineUp(image,prints,quad,at){
  const score=q=>apart(prints.bits,at,fingerprint(straighten(image,q),prints.limits));
  let best=quad,least=score(quad);const size=Math.hypot(quad[0][0]-quad[3][0],quad[0][1]-quad[3][1]);
  for(const step of[.025,.012,.006]){
    const tries=[q=>grow(q,1+2*step),q=>grow(q,1-2*step)];
    for(const[dx,dy]of[[step,0],[-step,0],[0,step],[0,-step]]){
      tries.push(q=>q.map(([x,y])=>[x+dx*size,y+dy*size]));
      for(let c=0;c<4;c++)tries.push(q=>q.map(([x,y],i)=>i===c?[x+dx*size,y+dy*size]:[x,y]));
    }
    for(let round=0;round<2;round++){
      const before=least;
      for(const move of tries){const q=move(best),n=score(q);if(n<least){least=n;best=q}}
      if(least===before)break;
    }
  }
  return{quad:best,n:least};
}
// kin(i): something that is the same for all printings of one card.
// frame: where the visitor was asked to hold the card, tried as well as the quads that were found.
export function recognize(image,prints,kin,frame){
  const{n,bits,limits}=prints,seen=findQuads(image),quads=[...seen,...frame?[frame]:[],...seen.slice(0,12).map(addBorder)];
  let looks=[];
  // The nearest cards to one straightened picture, at most one printing of each.
  const look=quad=>{
    const print=fingerprint(straighten(image,quad),limits),near=[];
    for(let i=0;i<n;i++){
      let d=0;const limit=near.length<4?BITS:near[3].d;for(let w=0,p=i*WORDS;w<WORDS&&d<limit;w++)d+=ones(bits[p+w]^print[w]);
      if(near.length<4||d<near.at(-1).d){
        const who=kin(i),same=near.findIndex(x=>x.who===who);
        if(same>=0){if(near[same].d<=d)continue;near.splice(same,1)}
        near.push({d,i,who});near.sort((a,b)=>a.d-b.d);near.length=Math.min(near.length,4);
      }
    }
    return near.map(x=>({...x,quad}));
  };
  // Most cards are held upright, so only look at them upside down when that finds nothing.
  const clear=tries=>tries.some(q=>{
    const[a,b]=look(q);looks.push(a,b);
    return a.d<BITS*.16&&b.d-a.d>BITS*.08;    // no doubt about this one
  });
  if(!clear(quads))clear(seen.slice(0,10).map(flip));
  if(!looks.length)return null;
  looks.sort((a,b)=>a.d-b.d);
  const tried=new Map();
  for(const x of looks){
    if(tried.size>=6||x.d>BITS*MAYBE)break;
    if(!tried.has(x.who))tried.set(x.who,{...x,...lineUp(image,prints,x.quad,x.i)});
  }
  const[best,next]=[...tried.values()].sort((a,b)=>a.n-b.n);
  if(!best)return null;
  const off=best.n/BITS,lead=next?(next.n-best.n)/BITS:1;
  // Other printings often have the same picture, so say how well each of them fits.
  const print=fingerprint(straighten(image,best.quad),limits),prints2=[];
  for(let i=0;i<n;i++)if(kin(i)===best.who)prints2.push({i,off:apart(bits,i,print)/BITS});
  prints2.sort((a,b)=>a.off-b.off);
  return{sure:off<=SURE&&lead>=LEAD,off,lead,quad:best.quad,printings:prints2};
}
