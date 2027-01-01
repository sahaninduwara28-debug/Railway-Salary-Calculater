import './sally-e5-engine.js';
import { installSallyE5Worker } from './sally-e5-worker-core.mjs';
installSallyE5Worker(globalThis, globalThis.SalaryProE5Model);