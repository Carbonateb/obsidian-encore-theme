// Run JavaScript inside Obsidian and print the result as JSON.
//   node scripts/obsidian/eval.mjs 'app.vault.getName()'
//   node scripts/obsidian/eval.mjs "$(cat some-test.js)"
// Wrap async code in an async IIFE: (async () => { ... })()
import { connect } from './cdp.mjs';

const { send, close } = await connect();
const res = await send('Runtime.evaluate', { expression: process.argv[2], returnByValue: true, awaitPromise: true });
const r = res.result;
console.log(r?.exceptionDetails
  ? 'EXCEPTION: ' + (r.exceptionDetails.exception?.description ?? r.exceptionDetails.text)
  : JSON.stringify(r?.result?.value ?? r?.result, null, 2));
close();
