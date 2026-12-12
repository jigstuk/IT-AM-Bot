import React,{useEffect,useState} from 'react';
import {api,go,jury} from './api';

type Repository = {
  name:string;
  description:string|null;
  language:string|null;
  stargazers_count:number;
};
export type Portfolio = {id:number;login:string;name:string|null;bio:string|null;repos:Repository[]};

export type ShelfProject=Repository & {login:string;profileId:number};

export function Card({profile,shelf,busy,pin}:{profile:Portfolio;shelf:ShelfProject|null;busy?:boolean;pin?:(name:string)=>void}) {
  const [failed,setFailed]=useState(false);
  const url='https://github.com/'+profile.login;
  return <section className="portfolioCard">
    <small>{profile.id?'Публичные данные GitHub':'Демопример · вымышленные данные'}</small>
    <div className="person">
      {profile.id && !failed ?
        <img className="avatar big" alt="" src={'https://avatars.githubusercontent.com/u/'+profile.id+'?s=160'} onError={()=>setFailed(true)}/> :
        <b className="avatar big">{(profile.name||profile.login)[0]}</b>}
      <div>
        <h2>{profile.name||profile.login}</h2>
        {profile.id ? <a href={url} target="_blank" rel="noreferrer">@{profile.login} ↗</a> : <span>@{profile.login}</span>}
      </div>
    </div>
    {profile.bio && <p>{profile.bio}</p>}
    <div className="courses">
      {profile.repos.map(repo=><article key={repo.name}>
        <h3>{profile.id ? <a href={url+'/'+repo.name} target="_blank" rel="noreferrer">{repo.name} ↗</a> : repo.name}</h3>
        <p>{repo.description||'Без описания'}</p>
        <small>{repo.language||'Язык не указан'} · ★ {repo.stargazers_count}</small>
        {!pin ? (shelf?.profileId===profile.id && shelf.name===repo.name && <small>На полке</small>) :
          shelf?.profileId===profile.id && shelf.name===repo.name?
          <button className="link" onClick={()=>go('room')}>На полке · В комнату ↗</button>:
          <button className="outline" disabled={busy} onClick={()=>pin(repo.name)}>
            {shelf?'Заменить проект на полке':'На полку в комнате'}
          </button>}
      </article>)}
    </div>
    {!profile.repos.length && <p>Пока нет выбранных проектов.</p>}
  </section>;
}

export function GithubPortfolio({token}:{token:string}) {
  const [saved,setSaved]=useState<Portfolio|null>(null);
  const [preview,setPreview]=useState<Portfolio|null>(null);
  const [login,setLogin]=useState('');
  const [selected,setSelected]=useState<string[]>([]);
  const [busy,setBusy]=useState(true);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const [shelf,setShelf]=useState<ShelfProject|null>(null);

  async function request(mode:'load'|'search'|'save'|'demo'|'pin'|'remove',repo?:string) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      if(mode==='demo') {
        setPreview(await api<Portfolio>('/portfolio/example',token));
      } else if(mode==='pin'||mode==='remove'){
        const pin=mode==='pin';
        const project=await api<ShelfProject|undefined>('/portfolio/shelf',token,pin?'PUT':'DELETE',
          pin?{profileId:(preview||saved)?.id,name:repo}:undefined);
        setShelf(project??null);
        setNotice(pin?'Проект на полке в комнате':'Проект снят с полки');
      } else if(mode==='search') {
        const name=login.trim().replace(/^@/,'');
        if(name.length>39 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/i.test(name)) throw Error('Введите имя пользователя GitHub, например octocat.');
        const found=await api<Portfolio>('/portfolio/search?login='+encodeURIComponent(name),token);
        const names=found.repos.map(repo=>repo.name);
        setSelected(saved?.id===found.id ? saved.repos.map(repo=>repo.name).filter(name=>names.includes(name)) : names.slice(0,3));
        setPreview(found);
      } else {
        const profile=mode==='save' ?
          await api<Portfolio>('/portfolio',token,'PUT',{login:preview?.login,selected}) :
          await api<Portfolio|null>('/portfolio',token);
        setSaved(profile);
        setShelf(await api<ShelfProject|null>('/portfolio/shelf',token));
        setLogin(profile?.login||'');
        setPreview(null);
        if(mode==='save') setNotice('Портфолио сохранено');
      }
    } catch (e) {
      setError(e instanceof Error?e.message:'Ошибка загрузки');
    } finally {setBusy(false)}
  }
  useEffect(()=>{void request('load').then(()=>{if(jury)void request('demo')})},[token]);
  return <>
    <button className="link" onClick={()=>go('profile')}>← Профиль</button>
    <p className="eyebrow">GitHub</p>
    <h1>Портфолио<span>.</span></h1>
    {!jury&&<><form className="githubSearch" onSubmit={event=>{event.preventDefault();void request('search')}}>
      <label>Имя пользователя GitHub
        <input required placeholder="octocat" value={login} disabled={busy} autoCapitalize="none" spellCheck={false}
          onChange={event=>{setLogin(event.target.value);setPreview(null);setError('');setNotice('')}}/>
      </label>
      <button className="solid" disabled={busy}>{busy?'Загрузка…':'Найти'}</button>
    </form>
    <div className="buttons">
      {preview && <button className="link" disabled={busy} onClick={()=>{setPreview(null);setLogin(saved?.login||'');setError('')}}>Назад</button>}
      {preview?.id!==0 && <button className="link" disabled={busy} onClick={()=>request('demo')}>Показать демопример</button>}
    </div>
    </>}
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status" className="success">{notice}</p>}
    <section className="shelfPanel">
      <h2>Полка проектов</h2>
      {shelf?<><b>{shelf.profileId===0?'Демо · ':''}{shelf.login}/{shelf.name}</b>
        <div className="buttons">
          <button className="solid" onClick={()=>go('room')}>В комнату ↗</button>
          <button className="link" disabled={busy} onClick={()=>request('remove')}>Снять с полки</button>
        </div></>:<small>Сохраните портфолио и поставьте один проект на полку. Для показа без GitHub выберите демопример.</small>}
    </section>
    {preview && preview.id!==0 ? <>
      <h2>{preview.name||preview.login}</h2>
      <p>@{preview.login} · Выбрано {selected.length} из 3</p>
      {preview.repos.length ? <>
        <small>До 30 последних обновлённых публичных репозиториев</small>
        <div className="repoChoices">
          {preview.repos.map(repo=>{
            const checked=selected.includes(repo.name);
            return <label key={repo.name} className="checkbox">
              <input type="checkbox" checked={checked} disabled={busy||(!checked&&selected.length>=3)}
                onChange={()=>setSelected(checked?selected.filter(name=>name!==repo.name):[...selected,repo.name])}/>
              {repo.name}
            </label>;
          })}
        </div>
      </> : <p>У профиля нет публичных репозиториев. Можно сохранить только профиль.</p>}
      <button className="solid" disabled={busy} onClick={()=>request('save')}>Сохранить портфолио</button>
    </> : (preview||saved) && <Card key={(preview||saved)!.id} profile={(preview||saved)!}
      shelf={shelf} busy={busy} pin={name=>request('pin',name)}/>}
  </>;
}
