export type ToolFailure = 'binary not found' | 'timed out' | 'output exceeded limit' | 'failed to launch' | 'scan failed';
export class ScannerToolError extends Error {
 readonly reason:ToolFailure;
 constructor(tool:string,reason:ToolFailure){
  super(tool+' '+reason);
  this.name='ScannerToolError';
  this.reason=reason;
 }
}
