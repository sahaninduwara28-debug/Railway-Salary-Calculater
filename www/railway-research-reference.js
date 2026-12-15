/* Offline loader for the compressed Railway Research Centre module. */
(function (global) {
  'use strict';
  const MODULE_URL = './data/railway-research-reference-core.js.gz.b64';
  async function start() {
    const response = await fetch(MODULE_URL, { cache: 'no-store' });
    if (!response.ok) throw new Error('HTTP ' + response.status);
    if (typeof DecompressionStream !== 'function') throw new Error('Android System WebView needs gzip decompression support.');
    const encoded = (await response.text()).trim();
    const binary = Uint8Array.from(atob(encoded), character => character.charCodeAt(0));
    const stream = new Blob([binary]).stream().pipeThrough(new DecompressionStream('gzip'));
    const source = await new Response(stream).text();
    const url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
    const script = document.createElement('script');
    script.src = url;
    script.onload = () => URL.revokeObjectURL(url);
    script.onerror = () => { URL.revokeObjectURL(url); throw new Error('Research module could not be executed.'); };
    (document.head || document.documentElement).appendChild(script);
  }
  start().catch(error => {
    console.error('Salary Pro Railway Research loader:', error);
    const report = global.SalaryProDiagnostics;
    report?.record?.('warn', 'railway_reference.loader.failed', { errorName: error?.name || 'Error', errorMessage: error?.message || 'Unknown error' });
    global.setTimeout?.(() => {
      const page = document.getElementById('railwayReferenceContent');
      if (page && !global.SalaryProRailwayResearch?.ready) page.innerHTML = '<div class="rref-empty">Railway Reference could not be loaded. Update Android System WebView and reopen the app. Salary and attendance features remain available.</div>';
    }, 0);
  });
})(window);
