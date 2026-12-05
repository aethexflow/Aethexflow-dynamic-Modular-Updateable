import { planCommand, runDataTask } from './tasks.mjs';

self.onmessage = ({ data }) => {
  try { self.postMessage({ result: runDataTask(planCommand(data.command), data.input) }); }
  catch (error) { self.postMessage({ error: error instanceof Error ? error.message : 'Aethi could not finish this task.' }); }
};
