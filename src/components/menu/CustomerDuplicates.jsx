import {useRef,useState} from 'react';
import PropTypes from 'prop-types';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import api from '../../lib/api';

// Unificar clientes duplicados: en cada grupo se elige cuál conservar y cuáles
// unir a él. Las órdenes y cuentas por cobrar de los repetidos pasan al que se
// conserva; los repetidos se desactivan (no se borra ningún historial).
const mergeErrors={NOT_DUPLICATES:'Esos clientes tienen teléfonos o identificaciones distintas; no son la misma persona.',CUSTOMER_NOT_FOUND:'Uno de los clientes ya no existe o fue desactivado. Actualiza la lista.',INVALID_MERGE_REQUEST:'Elige al menos un cliente para unir.'};

function DuplicateGroup({group,onMerged}) {
 const lock=useRef(false);
 const [keepId,setKeepId]=useState(group.suggestedKeepId);
 const [selected,setSelected]=useState(()=>new Set(group.members.map(m=>m._id)));
 const [confirming,setConfirming]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const mergeIds=group.members.filter(m=>m._id!==keepId&&selected.has(m._id)).map(m=>m._id);
 const keeper=group.members.find(m=>m._id===keepId);
 const toggle=id=>setSelected(s=>{const n=new Set(s);n.has(id)?n.delete(id):n.add(id);return n;});
 const merge=async()=>{if(lock.current)return;lock.current=true;setBusy(true);setError('');try{
   const r=(await api.post('/api/customer/merge',{keepId,mergeIds})).data.data;onMerged(r);
 }catch(e){setConfirming(false);setError(mergeErrors[e.response?.data?.code]||(e.response?.status===403?'Solo el dueño o un administrador puede unificar clientes.':'No se pudo unificar. Vuelve a intentarlo.'));}finally{setBusy(false);lock.current=false;}};
 return <li className="rounded-lg border border-white/10 p-3 space-y-2">
  <p className="font-semibold">{group.name} <span className="text-xs text-white/50">({group.members.length} registros)</span></p>
  <ul className="space-y-1">{group.members.map(m=><li key={m._id} className="flex items-start gap-2 text-sm">
   <input type="checkbox" aria-label={`Unir ${m.name}`} disabled={busy||m._id===keepId} checked={m._id===keepId||selected.has(m._id)} onChange={()=>toggle(m._id)} className="mt-1"/>
   <div className="flex-1"><p>{m.name} {m._id===keepId&&<span className="ml-1 rounded bg-emerald-700/60 px-1 text-xs">Se conserva</span>}</p>
    <p className="text-xs text-white/50">{[m.phone,m.taxValue,m.address].filter(Boolean).join(' · ')||'Sin teléfono ni identificación'} — {m.orders} órdenes, {m.receivables} cuentas por cobrar</p></div>
   {m._id!==keepId&&<button type="button" disabled={busy} className="text-xs text-sky-300" onClick={()=>{setKeepId(m._id);setConfirming(false);}}>Conservar este</button>}
  </li>)}</ul>
  {error&&<p role="alert" className="text-red-300 text-sm">{error}</p>}
  {confirming?<div className="rounded bg-white/5 p-2 text-sm space-y-2"><p>Se unirán {mergeIds.length} registro(s) a <b>{keeper?.name}</b>. Sus órdenes y cuentas por cobrar pasarán a ese cliente y los repetidos dejarán de aparecer.</p><div className="flex gap-4"><button type="button" disabled={busy} onClick={()=>setConfirming(false)}>Cancelar</button><button type="button" disabled={busy} onClick={merge} className="rounded bg-emerald-700 px-3 py-1">{busy?'Unificando…':'Confirmar'}</button></div></div>
  :<button type="button" disabled={!mergeIds.length} onClick={()=>setConfirming(true)} className="rounded bg-emerald-800 px-3 py-1 text-sm disabled:opacity-40">Unificar {mergeIds.length||''}</button>}
 </li>;
}
DuplicateGroup.propTypes={group:PropTypes.object.isRequired,onMerged:PropTypes.func.isRequired};

export default function CustomerDuplicates({onBack}) {
 const qc=useQueryClient();
 const [done,setDone]=useState('');
 const list=useQuery({queryKey:['customers','duplicates'],queryFn:async()=>(await api.get('/api/customer/duplicates')).data.data,staleTime:0,gcTime:0});
 const onMerged=async r=>{setDone(`Listo: ${r.merged.length} registro(s) unificados (${r.ordersMoved} órdenes y ${r.receivablesMoved} cuentas por cobrar movidas).`);await qc.invalidateQueries({queryKey:['customers']});};
 return <div className="space-y-3">
  <div className="flex justify-between"><h3 className="font-semibold">Clientes duplicados</h3><button type="button" onClick={onBack}>Volver</button></div>
  <p className="text-xs text-white/60">Se agrupan clientes con el mismo nombre cuyos teléfonos e identificaciones no se contradicen. Revisa cada grupo antes de unificar.</p>
  {done&&<p role="status" className="text-emerald-300 text-sm">{done}</p>}
  {list.isError&&<p role="alert">{list.error?.response?.status===403?'Solo el dueño o un administrador puede ver los duplicados.':'No se pudo cargar.'} <button type="button" onClick={()=>list.refetch()}>Reintentar</button></p>}
  {list.isLoading?<p>Buscando duplicados…</p>:list.data&&(list.data.length?<ul className="space-y-3">{list.data.map(g=><DuplicateGroup key={g.members.map(m=>m._id).join('-')} group={g} onMerged={onMerged}/>)}</ul>:<p className="text-sm">No hay clientes duplicados.</p>)}
 </div>;
}
CustomerDuplicates.propTypes={onBack:PropTypes.func.isRequired};
