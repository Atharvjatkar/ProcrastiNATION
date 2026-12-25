import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '../..');

dotenv.config({ path: path.join(rootDir, '.env') });

const PORT = Number(process.env.PORT) || 4000;
const { app } = createApp();

app.listen(PORT, () => {
  console.log(`ProcrastiNATION API listening on http://localhost:${PORT}`);
});
