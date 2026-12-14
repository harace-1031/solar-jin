// Resolve only official parcel identifiers. Manual land facts remain untouched.
const manualPnuJobs=new WeakMap();
const validParcelPnu=value=>/^\d{19}$/.test(String(value??'').trim());
function manualParcelAddress(parcel){
  const address=String(parcel.address||parcel.query||'').trim();
  return Number.isFinite(+parcel.area)&&+parcel.area>0&&/[가-힣].*\d(?:-\d+)?(?:번지)?$/.test(address)?address:'';
}
function startManualPnuResolution(parcels){
  for(const parcel of parcels){
    if(validParcelPnu(parcel.pnu)){
      parcel.pnu=String(parcel.pnu).trim();
      const old=manualPnuJobs.get(parcel);if(old?.timer)clearTimeout(old.timer);
      manualPnuJobs.delete(parcel);continue;
    }
    const address=manualParcelAddress(parcel);
    if(!address)continue;
    const old=manualPnuJobs.get(parcel);
    if(old?.address===address&&old.status!=='resolved')continue;
    if(old?.timer)clearTimeout(old.timer);
    const job={address,status:'scheduled',message:'수기 입력값을 유지하고 필지번호만 확인합니다.'};
    manualPnuJobs.set(parcel,job);
    const active=()=>state.parcels.includes(parcel)&&manualPnuJobs.get(parcel)===job&&manualParcelAddress(parcel)===address&&!validParcelPnu(parcel.pnu);
    job.timer=setTimeout(async()=>{
      if(!active())return;
      job.status='loading';calculate();
      try{
        const response=await lookupApi('/api/search?q='+encodeURIComponent(address));
        if(!active())return;
        const norm=value=>String(value).replace(/\s|번지/g,'');
        const matches=new Map((response.results||[]).filter(item=>norm(item.address)===norm(address)&&validParcelPnu(item.pnu)).map(item=>[String(item.pnu).trim(),item]));
        if(matches.size!==1)throw Error(matches.size?'주소가 같은 필지번호가 여러 개입니다. PNU를 직접 확인해 입력하세요.':'주소 검색에서도 필지번호를 찾지 못했습니다. PNU를 직접 입력하거나 필지 경계를 확인해야 합니다.');
        const item=[...matches.values()][0];
        parcel.pnu=String(item.pnu).trim();
        if(!String(parcel.address||'').trim())parcel.address=item.address;
        parcel.pnuSource='토지이음 주소 검색 · 필지번호만 확인';
        parcel.pnuResolvedAddress=item.address;
        job.status='resolved';job.message='수기 입력값 유지 · 필지번호 확인 완료';
        if(typeof updateParcelCard==='function')updateParcelCard(parcel);
        try{localStorage.setItem('solar-site-v1',JSON.stringify(state,(key,value)=>key==='layout'?undefined:value))}catch{}
      }catch(error){
        if(!active())return;
        job.status='error';job.message=error.message||'필지번호 조회 실패';
      }
      calculate();
    },600);
  }
}
function manualPnuWaitingHtml(parcels){
  const missing=parcels.filter(parcel=>!validParcelPnu(parcel.pnu));
  if(!missing.length)return '';
  return '<div class="check warn"><strong>필지 경계 확인 대기</strong><p>수기 입력 필지는 토지 기본정보 조회에 성공하지 않아도, 필지번호(PNU)와 실제 경계가 확인되면 통합 배치에 포함됩니다.</p>'+missing.map(parcel=>{
    const address=String(parcel.address||parcel.query||'').trim(),job=manualPnuJobs.get(parcel),current=job?.address===manualParcelAddress(parcel)?job:null;
    const message=current?current.message:'지번과 면적을 입력하면 필지번호를 자동 확인합니다. PNU를 알고 있으면 직접 입력할 수 있습니다.';
    return '<p><b>'+esc(address||'지번 미입력 필지')+'</b><br>'+esc(current?.status==='loading'?'필지번호 확인 중…':message)+(current?.status==='error'?' <button type="button" data-manual-pnu-retry="'+state.parcels.indexOf(parcel)+'">필지번호 다시 확인</button>':'')+'</p>';
  }).join('')+'</div>';
}
document.addEventListener('click',event=>{
  const button=event.target.closest?.('[data-manual-pnu-retry]');if(!button)return;
  const parcel=state.parcels[+button.dataset.manualPnuRetry];if(!parcel)return;
  const job=manualPnuJobs.get(parcel);if(job?.timer)clearTimeout(job.timer);
  manualPnuJobs.delete(parcel);calculate();
});
