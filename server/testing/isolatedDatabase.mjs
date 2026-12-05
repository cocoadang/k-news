import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const directory = mkdtempSync(path.join(tmpdir(), 'k-news-test-'));
process.env.KNEWS_DATA_DIR = directory;
process.env.NODE_ENV = 'test';
process.once('exit', () => rmSync(directory, {recursive: true, force: true}));
