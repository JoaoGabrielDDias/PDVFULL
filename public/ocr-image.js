// Tratamento local de imagem: não altera a foto anexada como evidência.
export function preprocessPixels(rgba,width,height,mode='contrast'){
  if(rgba.length!==width*height*4||width<1||height<1)throw Error('Imagem inválida');
  const n=width*height,gray=new Uint8Array(n),hist=new Uint32Array(256);
  for(let i=0;i<n;i++){const k=i*4;const a=rgba[k+3]/255;const g=Math.round((rgba[k]*.299+rgba[k+1]*.587+rgba[k+2]*.114)*a+255*(1-a));gray[i]=g;hist[g]++}
  const quantile=p=>{let sum=0;for(let i=0;i<256;i++){sum+=hist[i];if(sum>=Math.max(1,Math.ceil(p*n)))return i}return 255};
  let low=quantile(.003),high=quantile(.995);if(high-low<12){low=quantile(.0002);high=quantile(.9998)}if(high<=low){low=0;high=255}
  // Otsu/local thresholding variant: integral image compensates illumination gradients.
  const integral=mode==='adaptive'?new Uint32Array((width+1)*(height+1)):null;
  if(integral){const stride=width+1;for(let y=1;y<=height;y++){let row=0;for(let x=1;x<=width;x++){row+=gray[(y-1)*width+x-1];integral[y*stride+x]=integral[(y-1)*stride+x]+row}}}
  const radius=Math.max(8,Math.min(42,Math.round(Math.min(width,height)/36))),range=high-low,stride=width+1;
  const out=new Uint8ClampedArray(rgba.length);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){const i=y*width+x,k=i*4;
    let v=Math.max(0,Math.min(255,(gray[i]-low)*255/range));
    if(integral){const l=Math.max(0,x-radius),r=Math.min(width,x+radius+1),t=Math.max(0,y-radius),b=Math.min(height,y+radius+1);const mean=(integral[b*stride+r]-integral[t*stride+r]-integral[b*stride+l]+integral[t*stride+l])/((r-l)*(b-t));v=gray[i]<mean-Math.max(3,Math.min(15,range*.095))?0:255;}
    out[k]=out[k+1]=out[k+2]=v;out[k+3]=255
  }
  return out;
}
