import {writeFileSync} from 'node:fs';
import {spawn} from 'node:child_process';
import {join} from 'node:path';
const [mode,marker]=process.argv.slice(2);
writeFileSync(join(process.env.TMPDIR,'fixture.txt'),'temporary');
if(mode==='hang'||mode==='guard'){
 if(mode==='guard') (await import('../parentWatch.ts')).watchParentDisconnect();
 spawn(process.execPath,['-e','require("node:fs").writeFileSync(process.argv[1]+".descendant","started");setTimeout(()=>require("node:fs").writeFileSync(process.argv[1],"orphan"),3000)',marker],{stdio:'ignore'});
 writeFileSync(marker+'.started','started');
 setInterval(()=>{},1000);
}else if(mode==='ok'){
 process.send({status:'done'},()=>process.disconnect());
}else{
 process.exitCode=1;
 process.disconnect();
}
