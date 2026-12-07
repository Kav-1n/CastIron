import { parentPort, workerData } from 'node:worker_threads';
import { failureFrom, runBackup, type BackupJob, type BackupReply } from './backup.ts';

function run(): void {
  if (parentPort === null) return;
  let reply: BackupReply;
  try {
    const result = runBackup(workerData as BackupJob);
    reply = { type: 'castiron-backup', ok: true, result };
  } catch (error) {
    reply = { type: 'castiron-backup', ok: false, failure: failureFrom('worker', error) };
  }
  parentPort.postMessage(reply);
}

run();
