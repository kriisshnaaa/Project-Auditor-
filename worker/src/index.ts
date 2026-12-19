import { CONTRACT_VERSION } from '@auditor/shared';
export function workerHealth() {
  return { component: 'worker', contract: CONTRACT_VERSION, status: 'scaffold' } as const;
}
if (import.meta.url === new URL(process.argv[1] ?? '', 'file:').href) {
  console.log(workerHealth());
}
