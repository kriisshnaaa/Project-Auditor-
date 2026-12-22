// Only called by the trusted, detached POSIX coordinator.
export function watchParentDisconnect(){
 const kill=()=>process.kill(-process.pid,'SIGKILL');
 process.once('disconnect',kill);
 if(!process.connected)kill();
 return ()=>process.removeListener('disconnect',kill);
}
