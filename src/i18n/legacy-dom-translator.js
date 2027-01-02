(function attachSalaryProLegacyDomTranslator(root,factory){
 'use strict';
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 if(root)root.SalaryProLegacyDomTranslator=api;
})(typeof window!=='undefined'?window:null,function createLegacyDomTranslatorModule(){
 'use strict';
 const ATTRIBUTE_SELECTOR='[placeholder], [title], [aria-label]';
 const ATTRIBUTES=['placeholder','title','aria-label'];
 const SKIP_TEXT_TAGS=new Set(['SCRIPT','STYLE','TEXTAREA','INPUT','OPTION']);
 const SKIP_TEXT_ANCESTORS='[data-i18n], [data-i18n-placeholder], [data-i18n-title], [data-i18n-aria-label], [data-i18n-dynamic="true"], [contenteditable="true"]';
 const SKIP_ATTRIBUTE_ANCESTORS='[data-i18n], [data-i18n-placeholder], [data-i18n-title], [data-i18n-aria-label], [data-i18n-dynamic="true"], [contenteditable="true"]';

 function create(options){
  options=options||{};
  const dictionary=options.dictionary||{};
  const doc=options.document||(typeof document!=='undefined'?document:null);
  const win=options.window||(typeof window!=='undefined'?window:null);
  const batchSize=Math.max(80,Math.min(800,Number(options.batchSize)||320));
  if(!doc||!doc.body)throw new Error('A document with a body is required for legacy translation indexing.');

  const textNodes=new Set();
  const attributeElements=new Set();
  const textOriginal=new WeakMap();
  const attributeOriginal=new WeakMap();
  let currentLanguage=options.initialLanguage==='si'?'si':'en';
  let started=false,indexComplete=false,applying=false;
  let textWalker=null,attributeCandidates=null,attributeCursor=0,observer=null;
  let indexedTextCount=0,indexedAttributeCount=0,lastIndexBatchSize=0;

  function owns(key){return Object.prototype.hasOwnProperty.call(dictionary,key);}
  function lookup(value){
   const original=String(value==null?'':value);
   const trimmed=original.trim();
   if(!trimmed)return null;
   const normalized=trimmed.replace(/\s+/g,' ');
   if(owns(normalized))return {key:normalized,value:dictionary[normalized]};
   if(owns(trimmed))return {key:trimmed,value:dictionary[trimmed]};
   return null;
  }
  function translatedValue(original,language){
   if(language!=='si')return original;
   const found=lookup(original);
   if(!found)return original;
   const leading=String(original).match(/^\s*/)?.[0]||'';
   const trailing=String(original).match(/\s*$/)?.[0]||'';
   return leading+found.value+trailing;
  }
  function eligibleText(node){
   const parent=node&&node.parentElement;
   if(!parent||SKIP_TEXT_TAGS.has(parent.tagName))return false;
   if(typeof parent.closest==='function'&&parent.closest(SKIP_TEXT_ANCESTORS))return false;
   return true;
  }
  function eligibleAttribute(element){
   if(!element||element.tagName==='SCRIPT'||element.tagName==='STYLE')return false;
   if(typeof element.closest==='function'&&element.closest(SKIP_ATTRIBUTE_ANCESTORS))return false;
   return !element.hasAttribute?.('data-i18n')&&
    !element.hasAttribute?.('data-i18n-placeholder')&&
    !element.hasAttribute?.('data-i18n-title')&&
    !element.hasAttribute?.('data-i18n-aria-label');
  }
  function applyTextNode(node){
   const original=textOriginal.get(node);
   if(original===undefined)return false;
   const next=translatedValue(original,currentLanguage);
   if(node.nodeValue!==next){node.nodeValue=next;return true;}
   return false;
  }
  function applyAttributeElement(element){
   const saved=attributeOriginal.get(element);
   if(!saved)return false;
   let changed=false;
   for(const attr of ATTRIBUTES){
    if(!Object.prototype.hasOwnProperty.call(saved,attr))continue;
    const next=translatedValue(saved[attr],currentLanguage);
    if(element.getAttribute(attr)!==next){
     element.setAttribute(attr,next);
     changed=true;
    }
   }
   return changed;
  }
  function indexTextNode(node){
   if(!node||node.nodeType!==3||textOriginal.has(node)||!eligibleText(node))return false;
   const original=String(node.nodeValue||'');
   if(!lookup(original))return false;
   textOriginal.set(node,original);
   textNodes.add(node);
   indexedTextCount++;
   if(currentLanguage==='si'&&!applying)applyTextNode(node);
   return true;
  }
  function indexAttributeElement(element){
   if(!element||element.nodeType!==1||attributeOriginal.has(element)||!eligibleAttribute(element))return false;
   const saved={};
   for(const attr of ATTRIBUTES){
    if(!element.hasAttribute(attr))continue;
    const value=element.getAttribute(attr);
    if(lookup(value))saved[attr]=value;
   }
   if(!Object.keys(saved).length)return false;
   attributeOriginal.set(element,saved);
   attributeElements.add(element);
   indexedAttributeCount++;
   if(currentLanguage==='si'&&!applying)applyAttributeElement(element);
   return true;
  }
  function walkText(rootNode,callback){
   if(!rootNode)return;
   if(rootNode.nodeType===3){callback(rootNode);return;}
   if(typeof doc.createTreeWalker!=='function')return;
   const walker=doc.createTreeWalker(rootNode,4);
   let node;
   while((node=walker.nextNode()))callback(node);
  }
  function walkAttributeElements(rootNode,callback){
   if(!rootNode||rootNode.nodeType!==1)return;
   if(typeof rootNode.matches==='function'&&rootNode.matches(ATTRIBUTE_SELECTOR))callback(rootNode);
   if(typeof rootNode.querySelectorAll==='function'){
    rootNode.querySelectorAll(ATTRIBUTE_SELECTOR).forEach(callback);
   }
  }
  function registerSubtree(rootNode){
   const beforeText=indexedTextCount,beforeAttributes=indexedAttributeCount;
   if(!rootNode)return {text:0,attributes:0};
   walkText(rootNode,indexTextNode);
   if(rootNode.nodeType===1)walkAttributeElements(rootNode,indexAttributeElement);
   return {text:indexedTextCount-beforeText,attributes:indexedAttributeCount-beforeAttributes};
  }
  function removeSubtree(rootNode){
   if(!rootNode)return;
   const removeText=node=>{
    if(textOriginal.has(node)){textNodes.delete(node);textOriginal.delete(node);indexedTextCount=Math.max(0,indexedTextCount-1);}
   };
   const removeElement=element=>{
    if(attributeOriginal.has(element)){attributeElements.delete(element);attributeOriginal.delete(element);indexedAttributeCount=Math.max(0,indexedAttributeCount-1);}
   };
   if(rootNode.nodeType===3)removeText(rootNode);
   else if(rootNode.nodeType===1){
    removeElement(rootNode);
    walkText(rootNode,removeText);
    if(typeof rootNode.querySelectorAll==='function'){
     rootNode.querySelectorAll(ATTRIBUTE_SELECTOR).forEach(removeElement);
    }
   }
  }
  function reindexTextNode(node){
   if(applying||!node||node.nodeType!==3)return;
   const original=textOriginal.get(node);
   if(original!==undefined){
    if(node.nodeValue===original||node.nodeValue===translatedValue(original,currentLanguage))return;
    textNodes.delete(node);textOriginal.delete(node);indexedTextCount=Math.max(0,indexedTextCount-1);
   }
   if(indexTextNode(node)&&currentLanguage==='si')applyTextNode(node);
  }
  function reindexAttributeElement(element,attributeName){
   if(applying||!element||element.nodeType!==1||!ATTRIBUTES.includes(attributeName))return;
   const saved=attributeOriginal.get(element);
   if(saved&&Object.prototype.hasOwnProperty.call(saved,attributeName)){
    const current=element.getAttribute(attributeName),original=saved[attributeName];
    if(current===original||current===translatedValue(original,currentLanguage))return;
    delete saved[attributeName];
   }
   if(!eligibleAttribute(element))return;
   const current=element.getAttribute(attributeName);
   if(current==null||!lookup(current))return;
   let next=attributeOriginal.get(element);
   if(!next){next={};attributeOriginal.set(element,next);attributeElements.add(element);indexedAttributeCount++;}
   next[attributeName]=current;
   if(currentLanguage==='si')applyAttributeElement(element);
  }
  function onMutations(records){
   for(const record of records){
    if(record.type==='childList'){
     record.removedNodes&&record.removedNodes.forEach(removeSubtree);
     record.addedNodes&&record.addedNodes.forEach(registerSubtree);
    }else if(record.type==='characterData'){
     reindexTextNode(record.target);
    }else if(record.type==='attributes'){
     reindexAttributeElement(record.target,record.attributeName);
    }
   }
  }
  function schedule(callback){
   if(win&&typeof win.requestIdleCallback==='function'){
    win.requestIdleCallback(callback,{timeout:350});
   }else if(win&&typeof win.setTimeout==='function'){
    win.setTimeout(()=>callback({didTimeout:true,timeRemaining:()=>50}),0);
   }else{
    setTimeout(()=>callback({didTimeout:true,timeRemaining:()=>50}),0);
   }
  }
  function indexBatch(deadline){
   if(!started||indexComplete)return;
   let processed=0;
   while(processed<batchSize&&(deadline.didTimeout||deadline.timeRemaining()>3)){
    if(textWalker){
     const node=textWalker.nextNode();
     if(node){indexTextNode(node);processed++;continue;}
     textWalker=null;
     attributeCandidates=doc.querySelectorAll(ATTRIBUTE_SELECTOR);
     attributeCursor=0;
    }
    if(attributeCandidates&&attributeCursor<attributeCandidates.length){
     indexAttributeElement(attributeCandidates[attributeCursor++]);
     processed++;
     continue;
    }
    indexComplete=true;
    break;
   }
   lastIndexBatchSize=processed;
   if(indexComplete)return;
   schedule(indexBatch);
  }
  function start(){
   if(started)return indexComplete;
   started=true;
   if(typeof win?.MutationObserver==='function'){
    observer=new win.MutationObserver(onMutations);
    observer.observe(doc.body,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:ATTRIBUTES});
   }
   textWalker=doc.createTreeWalker(doc.body,4);
   schedule(indexBatch);
   return true;
  }
  function apply(language,rootNode){
   currentLanguage=language==='si'?'si':'en';
   if(rootNode)registerSubtree(rootNode);
   applying=true;
   let changedText=0,changedAttributes=0,pruned=0;
   try{
    for(const node of textNodes){
     if(node.isConnected===false){textNodes.delete(node);textOriginal.delete(node);indexedTextCount=Math.max(0,indexedTextCount-1);pruned++;continue;}
     if(applyTextNode(node))changedText++;
    }
    for(const element of attributeElements){
     if(element.isConnected===false){attributeElements.delete(element);attributeOriginal.delete(element);indexedAttributeCount=Math.max(0,indexedAttributeCount-1);pruned++;continue;}
     if(applyAttributeElement(element))changedAttributes++;
    }
    const button=doc.getElementById&&doc.getElementById('langBtn');
    if(button)button.textContent=currentLanguage==='en'?'සිංහල':'English';
    if(doc.documentElement)doc.documentElement.lang=currentLanguage;
   }finally{applying=false}
   return {language:currentLanguage,changedText,changedAttributes,pruned,indexedText:indexedTextCount,indexedAttributes:indexedAttributeCount,indexComplete};
  }
  function getStats(){
   return {started,indexComplete,indexedText:indexedTextCount,indexedAttributes:indexedAttributeCount,lastIndexBatchSize,observerInstalled:!!observer};
  }
  function disconnect(){
   if(observer)observer.disconnect();
   observer=null;
   started=false;
   indexComplete=false;
   textWalker=null;
   attributeCandidates=null;
   attributeCursor=0;
   textNodes.clear();
   attributeElements.clear();
   return true;
  }
  return Object.freeze({start,apply,registerSubtree,getStats,disconnect});
 }
 return Object.freeze({create});
});