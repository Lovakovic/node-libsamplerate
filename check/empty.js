// LD_PRELOAD=... node empty.js <build dir> <bytes>   As overlap.js, but every fifth chunk has only
// <bytes> bytes: 0 for an empty one, 1 for less than a sample.
const {SampleRate}=require(process.argv[2]+'/index.js');const B=+process.argv[3];let mid=0,end=0,m='';
(async()=>{for(let n=0;n<1500;n++){const s=new SampleRate({type:1+n%4,channels:2,fromRate:8000,toRate:16000,fromDepth:16,toDepth:16});let e=false;s.on('data',()=>{});
s.on('error',x=>{e?end++:mid++;m=x.message});const c=new Promise(r=>s.on('close',r));
for(let i=0;i<50&&!s.destroyed;i++){s.write(Buffer.alloc(i%5==4?B:640,i));if(i%10==0)await new Promise(setImmediate)}
if(!s.destroyed){e=true;s.end()}await c}console.log(process.argv[2].split('/').pop(),process.env.LD_PRELOAD.split('/').pop(),'streams 1500, every 5th chunk of',B,'bytes: errors in the middle',mid,'at the end',end,m)})()
