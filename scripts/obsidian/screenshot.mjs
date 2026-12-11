// Save a PNG screenshot of Obsidian's main window.
//   node scripts/obsidian/screenshot.mjs /tmp/obsidian.png
import { writeFileSync } from 'fs';
import { connect } from './cdp.mjs';

const out = process.argv[2] ?? 'obsidian.png';
const { send, close } = await connect();
const res = await send('Page.captureScreenshot', { format: 'png' });
writeFileSync(out, Buffer.from(res.result.data, 'base64'));
console.log('saved', out);
close();
