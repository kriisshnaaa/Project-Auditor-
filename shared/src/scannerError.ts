export type ToolFailure = 'binary not found' | 'timed out' | 'output exceeded limit' | 'failed to launch' | 'scan failed';
export class ScannerToolError extends Error {
 constructor(tool:string,readonly reason:ToolFailure){
  super(tool+' '+reason);
  this.name='ScannerToolError';
 }
}
