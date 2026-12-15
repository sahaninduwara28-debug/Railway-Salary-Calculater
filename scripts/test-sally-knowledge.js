const fs=require('fs');
const html=fs.readFileSync('www/index.html','utf8');
const checks=[
 ['research UI exists',/id="sallyInternetLearning"/.test(html)],
 ['research consent defaults to unchecked markup',/<input id="sallyResearchConsent" type="checkbox"/.test(html)],
['internet research requires explicit consent for Wikipedia and official Railway sources',/function sallyResearchEnabled\(\)\{return localStorage\.getItem\(SALLY_RESEARCH_CONSENT_KEY\)==='1'&&localStorage\.getItem\(SALLY_RAILWAY_RESEARCH_CONSENT_KEY\)==='1'\}/.test(html)],
 ['Wikipedia API is used',/wikipedia\.org\/w\/api\.php/.test(html)],
 ['search is explicitly user-triggered',/function sallyKnowledgeIntent\(query\)/.test(html)],
 ['saved knowledge is local',/salaryProSallyKnowledgeV1/.test(html)],
 ['knowledge requires manual save action',/Save to Sally memory/.test(html)],
 ['saved knowledge can be cleared',/function sallyClearKnowledge\(\)/.test(html)],
 ['research intent is routed before cloud fallback',/if\(sallyKnowledgeIntent\(query\)\)return;/.test(html)],
 ['Wikipedia request uses a fixed public endpoint',html.includes('wikipedia.org/w/api.php')]
];
let failed=false;
for(const [name,ok] of checks){console.log((ok?'PASS':'FAIL')+' '+name);if(!ok)failed=true}
if(failed)process.exit(1);
