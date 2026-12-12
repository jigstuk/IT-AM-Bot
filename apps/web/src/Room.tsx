import React, {useEffect, useRef, useState} from 'react';
import {api,go} from './api';
import type {ShelfProject} from './GithubPortfolio';
import {Modal} from './ui';

const styles={casual:'Неформальное',cyber:'Киберпанк',gothic:'Готизм'};
type Style=keyof typeof styles;
type Item = {id:string; slot:string; name:string; price:number; owned:boolean; equipped:boolean};
type RoomData = {balance:number; items:Item[];style:Style;remaining:number;carePrice:number;project:ShelfProject|null};

export type RoomPreview={items:Pick<Item,'id'|'name'|'equipped'>[];style:Style;dirty:boolean};
export function Workspace({items,style,dirty}:RoomPreview) {
  const ref = useRef<HTMLCanvasElement>(null);
  const visible = items.filter(item=>item.equipped);
  useEffect(()=>{
    const ctx = ref.current!.getContext('2d')!;
    const has = (id:string)=>items.some(item=>item.id===id && item.equipped);
    const rgb = has('rgb');
    function box(x:number,y:number,w:number,h:number,color:string|CanvasGradient) {
      ctx.fillStyle=color;
      ctx.fillRect(x,y,w,h);
    }
    const gothic=style==='gothic',cyber=style==='cyber';
    const [ink,steel,blue,pink,wall,edge,horizon]=gothic?
      ['#110d1f','#523349','#c9abff','#ff5065','#281d38','#b88354','#a63254']:
      cyber?['#060823','#213668','#29ffe6','#ff40c4','#121342','#478aff','#ff36c1']:
      ['#15152b','#80494d','#83e4de','#ffac75','#343451','#ffb478','#ffa66d'];
    function glow(x:number,y:number,r:number,color:string){
      const light=ctx.createRadialGradient(x,y,0,x,y,r);
      light.addColorStop(0,color+'99');light.addColorStop(1,color+'00');
      box(x-r,y-r,2*r,2*r,light);
    }
    const sky=ctx.createLinearGradient(0,12,0,105);
    sky.addColorStop(0,'#192661');
    sky.addColorStop(.7,gothic?'#572f67':cyber?'#6933ce':'#db758a');
    sky.addColorStop(1,horizon);
    box(0,0,320,180,wall);
    for(let x=0;x<320;x+=16) box(x,0,1,160,ink+'55');
    if(cyber){
      for(let y=0;y<130;y+=16) box(0,y,170,1,ink);
      for(let i=0;i<34;i++) box(106+i,62-i,3,2,pink);
      box(0,9,142,2,blue);box(149,9,14,2,pink);
      glow(64,10,75,blue);
    }else if(!gothic){
      for(let i=0;i<14;i++){
        const x=i*12,y=5+Math.round(10*Math.sin(i/4));
        box(x,y,12,1,ink);box(x,y,3,4,'#ffe9ac');glow(x,y,16,edge);
      }
    }
    // Окно и ночной город
    box(173,8,134,102,ink);
    box(177,12,126,94,sky);
    for(let i=0;i<38;i++) box(178+i*37%124,14+i*17%46,1,1,'#d7eaff');
    for(let y=-10;y<=10;y++) {
      const radius=Math.round(Math.sqrt(100-y*y));
      box(265-radius,33+y,radius*2,1,'#ffefcb');
    }
    for(let i=0;i<12;i++) {
      const top=50+i*29%36;
      const x=177+i*11;
      box(x,top,10,106-top,'#343467');
      box(x+3,top-5,1,6,'#343467');
      for(let y=top+4;y<101;y+=6) box(x+3,y,4,2,(i+y)%3?blue:pink);
    }
    for(let i=0;i<9;i++) {
      const x=177+i*14, top=68+i*11%21;
      box(x,top,14,106-top,'#121d41');
      for(let y=top+3;y<104;y+=5) box(x+3,y,7,1,'#4474bb');
    }
    for(const x of [214,281]) box(x,12,4,94,ink);
    box(177,56,126,3,ink);
    box(169,107,142,5,steel);
    box(169,107,142,1,edge);
    if(gothic){
      for(let i=0;i<3;i++){
        const x=177+42*i;
        for(let j=0;j<21;j++){
          const h=29-Math.floor(Math.sqrt(j)*6);
          box(x+j,12,1,h,ink);box(x+41-j,12,1,h,ink);
          box(x+j,11+h,1,1,edge);box(x+41-j,11+h,1,1,edge);
        }
        box(x,12,3,94,ink);
      }
      for(const x of [6,155,308]){
        box(x,0,9,125,steel);box(x+2,0,2,125,ink);box(x-3,60,15,4,edge);
      }
      for(const x of [24,36,48]){
        box(x,68,4,14,'#f2cdb5');box(x+1,62,2,5,'#ffbe63');glow(x,66,21,'#ff5833');
      }
      box(14,82,45,4,steel);
    }
    // Полка, книги и вывеска
    box(11,46,89,6,ink);
    box(11,46,89,2,edge);
    [blue,'#897bf9',pink,'#ba9edc',steel].forEach((color,i)=>{
      box(19+i*6,27+i%3*3,5,19-i%3*3,color);
      box(20+i*6,40,3,2,ink);
    });
    box(62,30,26,16,steel);
    box(64,32,22,12,ink);
    ctx.font='bold 11px monospace';
    ctx.fillStyle=blue;
    ctx.fillText('</>',65,42);
    box(115,22,42,27,ink);
    ctx.fillStyle=blue;
    ctx.fillText('IT AM',119,39);
    if(rgb) {
      const glow=ctx.createRadialGradient(136,102,10,136,102,130);
      glow.addColorStop(0,'#e963ffcc');
      glow.addColorStop(1,'#a85bff00');
      box(0,0,320,160,glow);
    }
    // Стол и системный блок
    box(0,158,320,22,ink);
    box(27,133,16,36,steel);
    box(258,133,38,36,steel);
    for(const y of [142,154]) box(258,y,38,2,ink);
    box(17,126,288,10,steel);
    box(17,126,288,3,edge);
    if(gothic){
      for(let x=23;x<301;x+=12) box(x,131,5,3,edge);
      for(const x of [24,255]){box(x,136,22,6,edge);box(x,166,22,4,edge)}
    }else if(cyber){
      for(let i=0;i<34;i++) box(47+i,136+i,5,1,blue);
      box(258,158,38,2,pink);box(45,136,210,2,pink);
    }else{
      box(44,139,49,26,steel);
      for(const y of [140,153]){box(46,y,45,11,'#aa6253');box(62,y+2,13,2,edge)}
    }
    glow(145,90,90,cyber?pink:gothic?'#8f51ff':'#ffb45a');
    box(246,76,37,50,ink);
    box(249,79,31,44,'#1b2c51');
    for(const y of [90,111]) {
      ctx.beginPath();
      ctx.arc(264,y,8,0,Math.PI*2);
      ctx.strokeStyle=rgb?pink:blue;
      ctx.lineWidth=2;
      ctx.stroke();
      box(262,y-2,4,4,blue);
    }
    function monitor(x:number,y:number,width:number) {
      box(x+width/2-3,105,6,19,steel);
      box(x+width/2-13,123,26,3,'#5874ab');
      box(x,y,width,113-y,ink);
      box(x+3,y+3,width-6,106-y,'#102753');
      box(x+3,y+3,width-6,5,'#385688');
      for(let i=0;i<7;i++) {
        const offset=i%3*4;
        box(x+8+offset,y+12+i*4,7+i*13%(width-30),2,[blue,pink,'#78efce'][i%3]);
      }
    }
    if(has('wide')){
      monitor(86,62,150);
      for(let i=0;i<22;i++) box(169+i*2,76+i%4*5,2,18-i%4*4,blue);
    }else monitor(96,63,88);
    if(has('monitor')) monitor(186,69,54);
    if(has('lamp')){
      box(66,122,19,4,steel);box(74,83,3,40,edge);
      glow(75,78,59,'#ffbe47');
      for(let y=-10;y<=10;y++){
        const r=Math.round(Math.sqrt(100-y*y));
        box(75-r,78+y,2*r,1,y<5?'#fff5b4':'#ffc872');
      }
    }
    if(has('crystal')){
      glow(42,103,34,'#c272ff');
      for(let i=0;i<34;i++){
        const w=Math.min(11,Math.floor(Math.min(i,34-i)*.8));
        box(42-w,86+i,w,1,'#edc3ff');box(42,86+i,w,1,'#ac60ff');
      }
      box(29,121,26,5,ink);box(31,121,22,1,pink);
    }
    if(has('plant')) {
      box(48,85,3,29,'#39ad87');
      for(let i=0;i<4;i++) {
        const y=77+i*6;
        const x=i%2?49:34;
        box(x,y,15,7,'#2ba888');
        box(x+2,y-2,11,5,'#6ceab2');
      }
      box(37,108,25,6,'#ffb398');
      box(40,114,19,12,'#c96384');
    }
    box(112,122,57,4,ink);
    for(let x=114;x<167;x+=4) box(x,122,3,2,blue);
    box(182,122,9,4,ink);
    if(rgb) {
      const strip=ctx.createLinearGradient(17,0,305,0);
      [blue,'#a789ff',pink,'#54ffdc',blue].forEach((color,i)=>strip.addColorStop(i/4,color));
      ctx.shadowBlur=10;
      ctx.shadowColor='#ec60ff';
      box(17,130,288,3,strip);
      box(11,51,89,2,strip);
      box(96,110,88,2,strip);
      ctx.shadowBlur=0;
    }
    const cup=visible.find(i=>i.id.startsWith('cup-'));
    if(cup){
      const gold='#ffcf54',shade='#c77b25';
      glow(264,63,21,gold);
      for(const x of [251,268]){
        box(x,54,9,9,gold);box(x+2,56,5,5,ink);
      }
      box(262,62,4,10,shade);
      for(let y=0;y<13;y++){
        const w=9-Math.max(0,y-6);
        box(264-w,53+y,w*2,1,gold);box(264+w-3,53+y,3,1,shade);
      }
      box(254,52,20,2,'#fff2bb');box(257,55,2,6,'#fff2bb');
      box(262,56,4,4,[pink,blue,'#a980ff'][Number(cup.id.slice(4))%3]);
      box(257,70,14,2,gold);box(255,72,18,4,ink);box(259,73,10,2,gold);
    }
    if(dirty){
      box(0,0,320,180,'#77655466');
      for(let i=0;i<155;i++) box(i*73%319,i*41%177,1+i%3,1,'#ddd1ab99');
      for(const [x,y,w] of [[17,125,285],[11,45,89],[246,75,37],[96,62,88],[258,154,38]]){
        for(let i=0;i<w;i++) box(x+i,y-i*37%3,1,2+i%3,'#c8bda7');
      }
      const scuffs=[[107,79],[149,88],[251,98]];
      if(has('monitor')||has('wide')) scuffs.push([202,85]);
      if(has('plant')||has('crystal')) scuffs.push([40,99]);
      if(has('lamp')) scuffs.push([70,75]);
      if(rgb) scuffs.push([85,129],[187,129]);
      for(const [x,y] of scuffs){
        for(let i=0;i<10;i++) box(x+i,y+Math.floor(i*.7),2,2,i%3?'#443643':'#cfc2b9');
      }
    }
  },[items,style,dirty]);
  return <canvas ref={ref} width={320} height={180} className="workspace"
    aria-label={['Рабочее место',styles[style],dirty?'Пыль и потёртости':'Чисто',...visible.map(item=>item.name)].join(', ')} role="img"/>;
}

export function Room({token,name}:{token:string;name:string}) {
  const [data,setData]=useState<RoomData>();
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [preview,setPreview]=useState<'dust'|'clean'|null>(null);
  const [showProject,setShowProject]=useState(false);
  const project=preview?null:data?.project;
  async function load(path='',method='GET',body?:unknown) {
    setBusy(true);
    setError('');
    try {
      setData(await api<RoomData>('/room'+path,token,method,body));
    } catch (e) {
      setError(e instanceof Error?e.message:'Не удалось загрузить комнату');
    } finally {setBusy(false)}
  }
  useEffect(()=>{void load()},[token]);
  useEffect(()=>{
    if(!data?.remaining || busy) return;
    const timer=setTimeout(()=>void load(),Math.min(3600,data.remaining)*1000);
    return ()=>clearTimeout(timer);
  },[data,busy]);
  const view=data && preview?{
    ...data,style:'cyber' as const,remaining:preview==='dust'?0:604800,
    balance:preview==='dust'?100:100-data.carePrice,
    items:data.items.map(item=>({...item,equipped:['lamp','crystal','wide'].includes(item.id)}))
  }:data;
  return <>
    <button className="link" onClick={()=>go('profile')}>← Профиль</button>
    <p className="eyebrow">{preview?'Демо · Тестовые коины':name}</p>
    <h1>{preview?'Демокомната':'Моя комната'}<span>.</span></h1>
    {error && <p role="alert">{error} <button className="link" onClick={()=>load()}>Обновить</button></p>}
    {!view && busy && <p>Загружаем комнату…</p>}
    {view && <div className="roomLayout">
      <div>
        {!preview && <div className="roomStyles" role="group" aria-label="Стиль комнаты">
          {Object.entries(styles).map(([style,label])=><button key={style} disabled={busy}
            aria-pressed={view.style===style} onClick={()=>load('/style','PUT',{style})}>{label}</button>)}
        </div>}
        <div className="roomScene">
          <Workspace items={view.items} style={view.style} dirty={!view.remaining}/>
          {project && <button className="miniServer" aria-label={'Открыть проект '+project.name}
            onClick={()=>setShowProject(true)}>
            <svg viewBox="0 0 32 26" aria-hidden="true" shapeRendering="crispEdges">
              <path fill="#061025" d="M0 0h32v26H0z"/>
              {[2,10,18].map(y=><g key={y} transform={'translate(2 '+y+')'}>
                <path fill="#406a9c" d="M0 0h28v6H0z"/>
                <path fill="#87eaff" d="M0 0h28v1H0zM2 2h3v3H2z"/>
                <path fill="#66ffc8" d="M7 2h2v3H7z"/>
                <path fill="#101c30" d="M13 2h13v3H13z"/>
              </g>)}
            </svg>
          </button>}
        </div>
        <div className="duelHead">
          <strong aria-live="polite">{view.balance} коинов</strong>
          {!preview && <button className="link" onClick={()=>go('battle')}>В Code Battle ↗</button>}
        </div>
        {!preview && <button className="shelfEntry" onClick={()=>project?setShowProject(true):go('github')}>
          <small>Полка проектов{project?.profileId===0?' · Демо':''}</small>
          <b>{project?project.name:'Выбрать проект GitHub'} ↗</b>
        </button>}
        {showProject && project && <Modal title="Полка проектов" close={()=>setShowProject(false)}>
          <div className="shelfDetails">
            <small>{project.profileId===0?'Демопример · вымышленные данные':'Публичный проект GitHub'} · @{project.login}</small>
            <h3>{project.name}</h3>
            <p>{project.description||'Без описания'}</p>
            <b>{project.language||'Язык не указан'} · ★ {project.stargazers_count}</b>
            {project.profileId!==0 && <a className="solid" target="_blank" rel="noopener noreferrer"
              href={'https://github.com/'+project.login+'/'+project.name}>Открыть на GitHub ↗</a>}
            <button className="link" onClick={()=>go('github')}>Изменить выбор</button>
          </div>
        </Modal>}
        <div className="roomCare" aria-live="polite">
          {view.remaining?<><b>В комнате чисто</b>
            <small>До уборки — {Math.ceil(view.remaining/3600)} ч. Покупка обновляет срок ухода на 7 суток.</small></>:
            <><b>За неделю накопилась пыль</b>
              <small>Вещи потёрлись, но остались на месте. Уборка или новая покупка вернёт им прежний вид.</small>
              <button className="solid" disabled={busy||view.balance<view.carePrice}
                onClick={()=>preview?setPreview('clean'):load('/care','POST')}>Прибраться и починить · {view.carePrice} коинов</button>
              {view.balance<view.carePrice && <small>Не хватает коинов. Заработайте их в дуэли.</small>}
            </>}
        </div>
        <button className="link" disabled={busy} onClick={()=>setPreview(preview?null:'dust')}>
          {preview?'← Вернуться в свою комнату':'Демо · Показать комнату через неделю'}
        </button>
      </div>
      {preview?<div><h2>Пример ухода</h2>
        <p>Здесь тестовые предметы и баланс. Уборка не затрагивает вашу комнату.</p>
        {preview==='clean' && <button className="outline" onClick={()=>setPreview('dust')}>Показать ещё раз</button>}
      </div>:<div>
        <h2>Улучшения</h2>
        <small>Чекин приносит 50 коинов, победа в дуэли — 100, подтверждение курса — 150 и кубок, одобрение достижения — 75. Покупки общие, расстановка у каждого стиля своя.</small>
        {Object.entries({trophy:'Кубки за курсы',decor:'Декор',lamp:'Свет',screen:'Монитор'}).filter(([slot])=>view.items.some(i=>i.slot===slot)).map(([slot,title])=>
          <div className="roomGroup" key={slot}><h3>{title}</h3>
            {view.items.filter(item=>item.slot===slot).map(item=><article className="shopItem" key={item.id}>
              <div><b>{item.name}</b>
                <small>{item.owned ? item.equipped?'В комнате':'В инвентаре' : item.price+' коинов'}</small>
              </div>
              <button className={item.owned?'outline':'solid'} disabled={busy||(!item.owned&&view.balance<item.price)}
                onClick={()=>load('/'+item.id,item.owned?'PATCH':'PUT',item.owned?{equipped:!item.equipped}:undefined)}>
                {item.owned ? item.equipped?'Убрать':'Поставить' : 'Купить'}</button>
            </article>)}
          </div>)}
      </div>}
    </div>}
  </>;
}
