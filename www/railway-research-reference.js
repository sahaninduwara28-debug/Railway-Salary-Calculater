/* Lazy offline loader for the compressed Railway Research Centre module. */
(function (global) {
  'use strict';
  const MODULE_URL = './data/railway-research-reference-core.js.gz.b64';
  let loadPromise = null;

  async function start() {
    const startedAt = global.performance?.now?.() ?? Date.now();
    const response = await fetch(MODULE_URL, { cache: 'no-store' });
    if (!response.ok) throw new Error('HTTP ' + response.status);
    if (typeof DecompressionStream !== 'function') {
      throw new Error('Android System WebView needs gzip decompression support.');
    }
    const encoded = (await response.text()).trim();
    const binary = Uint8Array.from(atob(encoded), character => character.charCodeAt(0));
    const stream = new Blob([binary]).stream().pipeThrough(new DecompressionStream('gzip'));
    const source = await new Response(stream).text();
    const url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));

    await new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = url;
      script.onload = () => {
        URL.revokeObjectURL(url);
        resolve();
      };
      script.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error('Research module could not be executed.'));
      };
      (document.head || document.documentElement).appendChild(script);
    });

    const api = global.SalaryProRailwayResearch;
    if (!api || typeof api.handleSallyQuery !== 'function') {
      throw new Error('Research module loaded without its expected offline interface.');
    }
    global.SalaryProPerformance?.record?.(
      'lazy.railway_research_core_ready',
      (global.performance?.now?.() ?? Date.now()) - startedAt,
      'observed'
    );
    return api;
  }

  function load() {
    if (global.SalaryProRailwayResearch &&
        typeof global.SalaryProRailwayResearch.handleSallyQuery === 'function') {
      return Promise.resolve(global.SalaryProRailwayResearch);
    }
    if (loadPromise) return loadPromise;
    loadPromise = start().catch(error => {
      loadPromise = null;
      console.error('Salary Pro Railway Research loader:', error);
      global.SalaryProDiagnostics?.record?.('warn', 'railway_reference.loader.failed', {
        errorName: error?.name || 'Error',
        errorMessage: error?.message || 'Unknown error'
      });
      global.setTimeout?.(() => {
        const page = document.getElementById('railwayReferenceContent');
        if (page && !global.SalaryProRailwayResearch?.ready) {
          page.innerHTML = '<div class="rref-empty">Railway Reference could not be loaded. Update Android System WebView and reopen the app. Salary and attendance features remain available.</div>';
        }
      }, 0);
      throw error;
    });
    return loadPromise;
  }

  global.SalaryProRailwayResearchLoader = Object.freeze({ load });
})(window);
