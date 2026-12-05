import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

const directory = process.env.KNEWS_DATA_DIR || path.join(process.cwd(), 'data');
const snapshotPath = path.join(directory, 'db.json');

export function readLocalSnapshot() {
  try {
    return JSON.parse(fs.readFileSync(snapshotPath, 'utf-8'));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    return null;
  }
}

export function writeLocalSnapshot(snapshot: unknown) {
  fs.mkdirSync(directory, {recursive: true});
  const temporary = path.join(directory, `.db-${randomUUID()}.tmp`);
  try {
    fs.writeFileSync(temporary, JSON.stringify(snapshot, null, 2), {encoding: 'utf-8', mode: 0o600});
    fs.renameSync(temporary, snapshotPath);
  } finally {
    fs.rmSync(temporary, {force: true});
  }
}
