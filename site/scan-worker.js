// Runs scanner.js beside the page, so that the camera picture stays smooth while a card is looked up.
import{readPrints,recognize}from'./scanner.js';
let prints=null,kin=null;
onmessage=({data:m})=>{
  try{
    if(m.file){prints=readPrints(m.file);kin=m.kin;postMessage({ready:true})}
    else postMessage({found:recognize(m.image,prints,i=>kin[i],m.frame)});
  }catch(e){postMessage({error:String(e)})}
};
