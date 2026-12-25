// LD_PRELOAD=... node middle.js <build dir> <frames of a chunk>   As overlap.js, but the ratio
// goes up and down with every chunk, so that the output gets full in the middle.
const {SampleRate}=require(process.argv[2]+'/index.js');const F=+process.argv[3];let mid=0,end=0,chunks=0,m='';
(async()=>{for(let n=0;n<600;n++){const s=new SampleRate({type:1+n%4,channels:2,fromRate:8000,toRate:16000,fromDepth:16,toDepth:16});let e=false;s.on('data',()=>{});
s.on('error',x=>{e?end++:mid++;m=x.message});const c=new Promise(r=>s.on('close',r));
for(let i=0;i<50&&!s.destroyed;i++){s.setRatio(i%2?1:1.02);s.write(Buffer.alloc(F*4,i));chunks++;if(i%10==0)await new Promise(setImmediate)}
if(!s.destroyed){e=true;s.end()}await c}console.log(process.env.LD_PRELOAD.split('/').pop(),'frames',F,'chunks',chunks,'errors in the middle',mid,'at the end',end,m)})()
