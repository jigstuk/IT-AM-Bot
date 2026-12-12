export type User={access:"none"|"admin"|"owner"|"organizer";id:number;publicId:string;name:string;group:string;role:'student'|'organizer'|'mentor'};
export type Session={token:string;user:User};
export type EventItem={id:number;organizerId:number;title:string;description:string;type:string;location:string;date:string;time:string;speakers:string[];requiresRegistration:boolean;registered:boolean;checkedIn:boolean;reward:number};
export type Course={id:number;title:string;description:string;kind:string;mentor:string;schedule:string;enrolled:boolean;completedAt:number|null;reward:number|null};
type TelegramApp={initData:string;ready():void;expand():void;isVersionAtLeast?(v:string):boolean;showScanQrPopup?(p:{text:string},cb:(s:string)=>boolean):void;closeScanQrPopup?():void;BackButton?:{show():void;hide():void;onClick(f:()=>void):void;offClick(f:()=>void):void}};
export const tg=()=> (window as Window & {Telegram?:{WebApp:TelegramApp}}).Telegram?.WebApp;
export const jury=document.documentElement.dataset.jury==='true';
export const localDemo=()=>jury||!tg()?.initData && ['localhost','127.0.0.1','[::1]'].includes(location.hostname);
export async function api<T>(path:string,token='',method='GET',data?:unknown):Promise<T>{
 const visit=jury&&sessionStorage.getItem('jury-visit');
 const res=await fetch((jury?'/api':import.meta.env.VITE_API_URL||'/api')+path,{method,signal:AbortSignal.timeout(15000),headers:{...(visit?{'X-Visit':visit}:{}),...(token?{Authorization:'Bearer '+token}:{}),...(data?{'Content-Type':'application/json'}:{})},body:data?JSON.stringify(data):undefined});
 if(jury && path==='/auth/demo' && res.headers.has('X-Visit')) sessionStorage.setItem('jury-visit',res.headers.get('X-Visit')!);
 if(!res.ok){const error=await res.json().catch(()=>({}));throw Error(error.error||'Сервер недоступен. Проверьте подключение.');}
 if(res.status===204)return undefined as T;
 return res.json();
}
export const moscowDate=(offset=0)=>new Date(Date.now()+10800000+offset*86400000).toISOString().slice(0,10);
export const dateLabel=(date:string)=>new Intl.DateTimeFormat('ru',{day:'numeric',month:'long'}).format(new Date(date+'T12:00:00'));
export type Act=(task:()=>Promise<void>)=>Promise<void>;
export const go=(page:string)=>{location.hash='/'+page};
