/* Mounts the remaining Salary Pro roadmap pages into the existing tab shell. */
(function(global){
 'use strict';
 async function mount(){
  const more=document.getElementById('more'),host=more?.parentElement;
  if(!host||document.getElementById('publicHolidayCalendar'))return;
  try{
   const response=await fetch('./railway-roadmap-pages.html',{cache:'no-store'});
   if(!response.ok)throw new Error('Roadmap pages unavailable: '+response.status);
   const template=document.createElement('template');
   template.innerHTML=await response.text();
   host.appendChild(template.content);
   const grid=document.querySelector('#more .more-grid');
   const about=grid?.querySelector('button[onclick*="about"]');
   if(grid&&about){
    const cards=[
     ['publicHolidayCalendar','🗓','Public Holiday Calendar','Official 2027 holiday and Poya dates'],
     ['leavePlanner','🌿','Smart Leave Planner','Preview leave dates and balances'],
     ['salaryArrears','🧮','Increment & Arrears Planner','Estimate basic salary arrears scenarios'],
     ['careerHub','🎓','Career & Research Hub','Service history, EB, recruitment and training']
    ];
    cards.forEach(([id,icon,title,description])=>{
     if(document.getElementById('more').querySelector('[data-roadmap-card="'+id+'"]'))return;
     const button=document.createElement('button');
     button.type='button';button.className='more-link-card';button.dataset.roadmapCard=id;
     button.setAttribute('onclick',"tab('"+id+"')");
     button.innerHTML='<span class="more-link-icon">'+icon+'</span><span><b>'+title+'</b><small>'+description+'</small></span><span class="more-chevron">›</span>';
     grid.insertBefore(button,about);
    });
   }
   global.SalaryProRoadmapPagesReady=true;
   global.dispatchEvent(new CustomEvent('salarypro:roadmap-pages-ready'));
  }catch(error){
   console.error('Salary Pro Roadmap pages:',error);
   global.SalaryProDiagnostics?.record?.('warn','roadmap.pages.mount_failed',{message:error.message||'Unknown error'});
  }
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount,{once:true});else mount();
})(window);
