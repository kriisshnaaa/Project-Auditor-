import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {readlink} from 'node:fs/promises';
import {expect,test} from 'vitest';
import {offlineToolCommand,verifyOfflineTools} from './offlineTool';
const execute=promisify(execFile);
test('coordinator requires the fixed namespace launcher; development tools retain direct execution',()=>{
 expect(offlineToolCommand('/bin/true',['--'],{AUDITOR_SCAN_PROCESS:'1'})).toEqual({binary:'/usr/bin/unshare',args:['--user','--map-current-user','--net','--','/bin/true','--']});
 expect(offlineToolCommand('/bin/true',[],{})).toEqual({binary:'/bin/true',args:[]});
});
test.skipIf(process.env.AUDITOR_TEST_NETNS!=='1')('real offline launcher creates a distinct network namespace',async()=>{
 await verifyOfflineTools();
 const cmd=offlineToolCommand('/usr/bin/readlink',['/proc/self/ns/net'],{AUDITOR_SCAN_PROCESS:'1'});
 const {stdout}=await execute(cmd.binary,cmd.args,{timeout:5000});
 expect(stdout.trim()).toMatch(/^net:\[\d+\]$/);
 expect(stdout.trim()).not.toBe(await readlink('/proc/self/ns/net'));
});

test.skipIf(process.env.AUDITOR_TEST_NETNS!=='unavailable')('worker refuses startup when network namespace creation is unavailable',async()=>{
 await expect(verifyOfflineTools()).rejects.toThrow('Offline scanner');
});
