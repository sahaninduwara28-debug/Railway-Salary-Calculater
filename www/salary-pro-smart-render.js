/* Salary Pro Smart Rendering Engine · Phase 2B
 * Tracks view invalidation in memory and supports lazy, targeted rendering.
 * No persistence, network access, or user-content capture.
 */
(function installSalaryProSmartRender(root){
 'use strict';
 const VERSION='1.0.0';
 if(root.SalaryProSmartRender?.version===VERSION)return;
 const VIEW_IDS=['dashboard','entries','history','sally','paysheet','profile','settings','about','syncCenter','more','salaryLive','dutyRoster','railwaySalaryTools','railwayOTAdvisor'];
 const dirty=Object.create(null);
 const renderCounts=Object.create(null);
 let activeTab='dashboard';
 for(const id of VIEW_IDS){dirty[id]=true;renderCounts[id]=0;}
 function validView(id){return VIEW_IDS.includes(String(id||''));}
 function setActiveTab(id){if(!validView(id))return false;activeTab=id;return true;}
 function getActiveTab(){return activeTab;}
 function markDirty(...ids){
  for(const id of ids.flat())if(validView(id))dirty[id]=true;
 }
 function markRendered(id){
  if(!validView(id))return false;
  dirty[id]=false;
  renderCounts[id]=(renderCounts[id]||0)+1;
  return true;
 }
 function isDirty(id){return validView(id)&&dirty[id]===true;}
 function invalidateData(){markDirty('dashboard','entries','history','paysheet');}
 function invalidateAll(){markDirty(VIEW_IDS);}
 function snapshot(){
  const flags={},counts={};
  for(const id of VIEW_IDS){flags[id]=dirty[id]===true;counts[id]=renderCounts[id]||0;}
  return {version:VERSION,activeTab,dirty:flags,renderCounts:counts};
 }
 root.SalaryProSmartRender=Object.freeze({
  version:VERSION,
  viewIds:Object.freeze(VIEW_IDS.slice()),
  setActiveTab,getActiveTab,markDirty,markRendered,isDirty,
  invalidateData,invalidateAll,snapshot
 });
})(typeof window!=='undefined'?window:globalThis);
