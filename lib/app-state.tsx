import AsyncStorage from "@react-native-async-storage/async-storage";
import React,{createContext,useCallback,useContext,useEffect,useMemo,useRef,useState} from "react";
import {hydrateBus,routeStopIds,STOPS,type LiveBus,type BusSeed,type Route,type Trip} from "./transport-data";
import {getAdminPin} from "./driver-auth";
type Alert={id:string;busId:string;stopName:string;threshold:number;enabled:boolean};
function normalizeStopName(value:string){return value.trim().toLowerCase().replace(/padil junction/g,"padil").replace(/[^a-z0-9]/g,"");}
function cleanTripStopTimes<T extends Trip>(trip:T):T{if(!Array.isArray(trip.stopTimes))return trip;const cleaned:{stopName:string;time:string}[]=[];for(const item of trip.stopTimes){const previous=cleaned[cleaned.length-1];if(previous&&normalizeStopName(previous.stopName)===normalizeStopName(item.stopName)){if(normalizeStopName(item.stopName)==="padil")previous.time=item.time;continue;}cleaned.push({...item,stopName:item.stopName.replace(/Padil Junction/gi,"Padil")});}return {...trip,stopTimes:cleaned};}
type AppStateValue={buses:LiveBus[];routes:Route[];trips:Trip[];savedBuses:string[];savedRoutes:string[];savedStops:string[];alerts:Alert[];isOffline:boolean;demoLocation:boolean;toggleSaved:(kind:"bus"|"route"|"stop",id:string)=>void;addAlert:(busId:string,stopName:string)=>void;removeAlert:(id:string)=>void;setOffline:(v:boolean)=>void;setDemoLocation:(v:boolean)=>void;addRoute:(x:{id:string;label:string;origin:string;destination:string;stopNames:string[]})=>void;updateRoute:(id:string,x:{origin:string;destination:string;stopNames:string[];routePath?:{latitude:number;longitude:number}[];routeStops?:{name:string;latitude:number;longitude:number}[]})=>void;removeRoute:(id:string)=>void;addTrip:(x:{routeId:string;busId:string;direction:"FORWARD"|"REVERSE";departureTime:string;arrivalTime:string;breakMinutes?:number;stopTimes?:{stopName:string;time:string}[]})=>void;updateTrip:(id:string,x:{routeId:string;busId:string;direction:"FORWARD"|"REVERSE";departureTime:string;arrivalTime:string;breakMinutes?:number;stopTimes?:{stopName:string;time:string}[]})=>void;removeTrip:(id:string)=>void;removeBus:(id:string)=>void;updateBusTelemetry:(id:string,p:{latitude:number;longitude:number;speed:number;heading:number;updatedAt?:number;offRoute?:boolean;nearestStop?:LiveBus["nearestStop"]})=>void};
const C=createContext<AppStateValue|null>(null);const KEY="find-my-bus-local-state-v2";
const API_BASE_URL=(process.env.EXPO_PUBLIC_API_BASE_URL||"https://find-my-bus-api-8yqn.onrender.com").replace(/\/$/,"");
const GPS_API_BASE_URL="https://find--my--bus.vercel.app";
function clockMinutes(value:string){const m=value.trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)?$/i);if(!m)return null;let h=Number(m[1])%12;if(m[3]?.toUpperCase()==="PM")h+=12;return h*60+Number(m[2]);}

// Published 61K timetable supplied by the project owner. Times are checkpoints,
// not guessed arrivals. Intermediate stops are interpolated only between checkpoints.
const SIXTY_ONE_K_TIMETABLE={
 FORWARD:{
  stops:["KSRTC","Nanthoor","Pumpwell"],
  times:[["7:25 AM","7:35 AM","7:45 AM"],["9:15 AM","9:25 AM","9:35 AM"],["11:20 AM","11:30 AM","11:40 AM"],["2:45 PM","3:00 PM","3:10 PM"],["4:50 PM","5:00 PM","5:10 PM"]]
 },
 REVERSE:{
  stops:["Padil","Pumpwell","Nanthoor","Lalbagh"],
  times:[["7:55 AM","8:10 AM","8:25 AM","8:35 AM"],["9:55 AM","10:10 AM","10:25 AM","10:35 AM"],["12:20 PM","12:35 PM","12:45 PM","1:00 PM"],["3:30 PM","3:40 PM","3:55 PM","3:05 PM"],["5:30 PM","5:40 PM","5:55 PM","6:05 PM"]]
 }
} as const;
function timetableProgressMinutes(routeId:string,direction:"FORWARD"|"REVERSE",departureTime:string,orderedStopNames:string[],progress:number){
 if(routeId!=="61K")return null;
 const chart=SIXTY_ONE_K_TIMETABLE[direction],departure=clockMinutes(departureTime);
 if(departure===null)return null;
 const row=chart.times.find(item=>clockMinutes(item[0])===departure);
 if(!row)return null;
 const aliases=(name:string)=>{const n=normalizeStopName(name);return n==="lalbagh"||n==="lalbagh ksrtc bus stand"?"ksrtc":n==="nantoor"?"nanthoor":n;};
 const anchors=chart.stops.map((name,index)=>({index:orderedStopNames.findIndex(value=>aliases(value)===aliases(name)),minutes:clockMinutes(row[index])})).filter(item=>item.index>=0&&item.minutes!==null) as {index:number;minutes:number}[];
 if(anchors.length<2)return null;
 const position=Math.max(0,Math.min(1,progress))*Math.max(1,orderedStopNames.length-1);
 const before=[...anchors].filter(item=>item.index<=position).sort((a,b)=>b.index-a.index)[0]??anchors[0];
 const after=[...anchors].filter(item=>item.index>=position).sort((a,b)=>a.index-b.index)[0]??anchors[anchors.length-1];
 if(after.index===before.index)return before.minutes;
 return Math.round(before.minutes+(after.minutes-before.minutes)*(position-before.index)/(after.index-before.index));
}
function timetableStopMinutes(routeId:string,direction:"FORWARD"|"REVERSE",departureTime:string,stopName:string,orderedStopNames:string[]){
 if(routeId!=="61K")return null;
 const chart=SIXTY_ONE_K_TIMETABLE[direction];
 const departure=clockMinutes(departureTime);
 if(departure===null)return null;
 const serviceIndex=chart.times.findIndex(row=>clockMinutes(row[0])===departure);
 if(serviceIndex<0)return null;
 const anchors=chart.stops.map((name,index)=>({name:normalizeStopName(name),index:orderedStopNames.findIndex(value=>normalizeStopName(value)===normalizeStopName(name)),minutes:clockMinutes(chart.times[serviceIndex][index])}));
 const target=orderedStopNames.findIndex(value=>normalizeStopName(value)===normalizeStopName(stopName));
 if(target<0)return null;
 const exact=anchors.find(anchor=>anchor.index===target);
 if(exact)return exact.minutes;
 const before=[...anchors].filter(anchor=>anchor.index>=0&&anchor.index<target).sort((a,b)=>b.index-a.index)[0];
 const after=[...anchors].filter(anchor=>anchor.index>target).sort((a,b)=>a.index-b.index)[0];
 if(!before||!after||before.minutes===null||after.minutes===null||after.index===before.index)return null;
 return Math.round(before.minutes+(after.minutes-before.minutes)*(target-before.index)/(after.index-before.index));
}
export function AppStateProvider({children}:{children:React.ReactNode}){
 const [buses,setBuses]=useState<LiveBus[]>([]),[routes,setRoutes]=useState<Route[]>([]),[trips,setTrips]=useState<Trip[]>([]),[savedBuses,setSavedBuses]=useState<string[]>([]),[savedRoutes,setSavedRoutes]=useState<string[]>([]),[savedStops,setSavedStops]=useState<string[]>([]),[alerts,setAlerts]=useState<Alert[]>([]),[isOffline,setOffline]=useState(false),[demoLocation,setDemoLocation]=useState(false),[hydrated,setHydrated]=useState(false),[remoteReady,setRemoteReady]=useState(false);
 useEffect(()=>{let active=true;const load=async()=>{let localHasData=false;try{const s=await AsyncStorage.getItem(KEY);if(s){const p=JSON.parse(s);localHasData=(p.routes?.length??0)>0||(p.trips?.length??0)>0||(p.buses?.length??0)>0;if(!active)return;setSavedBuses(p.savedBuses??[]);setSavedRoutes(p.savedRoutes??[]);setSavedStops(p.savedStops??[]);setAlerts(p.alerts??[]);setOffline(!!p.isOffline);setDemoLocation(p.demoLocation!==false);setRoutes(p.routes??[]);setTrips((p.trips??[]).map((t:Trip)=>cleanTripStopTimes(t)));setBuses((p.buses??[]).map((b:BusSeed)=>hydrateBus(b)));}}catch{}finally{if(active)setHydrated(true);}try{const response=await fetch(`${API_BASE_URL}/api/transport`,{headers:{Accept:"application/json"}});if(response.ok){const remote=await response.json();if(active&&remote?.exists===true&&Array.isArray(remote.routes)&&Array.isArray(remote.trips)&&Array.isArray(remote.buses)){const remoteHasData=remote.routes.length>0||remote.trips.length>0||remote.buses.length>0;if(remoteHasData||!localHasData){setRoutes(remote.routes);setTrips(remote.trips.map((t:Trip)=>cleanTripStopTimes(t)));setBuses(remote.buses.map((b:BusSeed)=>hydrateBus(b)));}}}}catch{}finally{if(active)setRemoteReady(true);}};void load();return()=>{active=false;}},[]);
 // Passenger clients never invent bus movement.
 const transportSeeds=useMemo(()=>buses.map(({latitude,longitude,currentStop,nextStop,eta,speed,heading,lastUpdated,gpsLive,gpsOffRoute,nearestStop,gpsProgress,directionCandidate,directionVotes,...seed})=>seed),[buses]);
 const transportSignature=useMemo(()=>JSON.stringify({routes,trips,buses:transportSeeds.map(({progress,status,...seed})=>seed)}),[routes,trips,transportSeeds]);
 const lastRemoteSignature=useRef("");
 useEffect(()=>{if(!hydrated)return;const snapshot={savedBuses,savedRoutes,savedStops,alerts,isOffline,demoLocation,routes,trips,buses:transportSeeds};AsyncStorage.setItem(KEY,JSON.stringify(snapshot)).catch(()=>{});},[savedBuses,savedRoutes,savedStops,alerts,isOffline,demoLocation,routes,trips,transportSignature,hydrated]);
 useEffect(()=>{if(!hydrated||!remoteReady||lastRemoteSignature.current===transportSignature)return;let active=true;const save=async()=>{const pin=await getAdminPin();if(!active)return;if(!pin){lastRemoteSignature.current=transportSignature;return;}lastRemoteSignature.current=transportSignature;try{const response=await fetch(`${API_BASE_URL}/api/transport`,{method:"PUT",headers:{"Content-Type":"application/json","X-Admin-Pin":pin},body:JSON.stringify({routes,trips,buses:transportSeeds})});if(!response.ok)lastRemoteSignature.current="";}catch{lastRemoteSignature.current="";}};void save();return()=>{active=false;};},[hydrated,remoteReady,transportSignature,routes,trips,transportSeeds]);
 const busIdsKey=useMemo(()=>buses.map(b=>b.id).sort().join("|"),[buses]);
 const updateBusTelemetry=useCallback((id:string,p:{latitude:number;longitude:number;speed:number;heading:number;updatedAt?:number;offRoute?:boolean;nearestStop?:LiveBus["nearestStop"]})=>setBuses(current=>current.map(bus=>{
  if(bus.id!==id)return bus;
  const route=routes.find(item=>item.id===bus.routeId);
  // 61K always uses one canonical stop sequence. GPS progress is measured in this order.
  const canonical61K=[["Lalbagh","lalbagh"],["Kadri Park","kadri"],["KPT","kpt"],["Nanthoor","nanthoor"],["Mallikatte","mallikatte"],["Bendoor","bendoorwell"],["Kankanady","kankanady"],["Pumpwell","pumpwell"],["Padil","padil"]] as const;
  let stops=route?.id==="61K"
    ? canonical61K.map(([name,id])=>{const aliases:Record<string,string[]>={lalbagh:["lalbagh","lalbagh (ksrtc bus stand)"],kadri:["kadri","kadri park"],kpt:["kpt"],nanthoor:["nanthoor","nantoor"],mallikatte:["mallikatte"],bendoorwell:["bendoor","bendoorwell"],kankanady:["kankanady"],pumpwell:["pumpwell"],padil:["padil","padil junction"]};const saved=(route.routeStops??[]).find(s=>aliases[id].includes(s.name.trim().toLowerCase()));const fallback=STOPS.find(item=>item.id===id)!;return{name,latitude:Number(saved?.latitude??fallback.latitude),longitude:Number(saved?.longitude??fallback.longitude)};})
    : route?.routeStops?.length
      ? route.routeStops.map(stop=>({name:stop.name,latitude:Number(stop.latitude),longitude:Number(stop.longitude)})).filter(stop=>Number.isFinite(stop.latitude)&&Number.isFinite(stop.longitude))
      : [];
  if(!stops.length){
    const names=route?.stopNames?.length?route.stopNames:(bus.stopNames??[]);
    const aliases:Record<string,string>={"lalbagh (ksrtc bus stand)":"lalbagh","kadri park":"kadri","nanthoor":"nanthoor","kpt":"kpt","mallikatte":"mallikatte","bendoor":"bendoorwell","kankanady":"kankanady","pumpwell":"pumpwell","padil":"padil"};
    stops=names.map(name=>{const normalized=name.trim().toLowerCase();const stop=STOPS.find(item=>item.name.toLowerCase()===normalized||item.id===normalized.replace(/[^a-z0-9]+/g,"-")||item.id===aliases[normalized]);return stop?{name,latitude:stop.latitude,longitude:stop.longitude}:null;}).filter((stop):stop is {name:string;latitude:number;longitude:number}=>!!stop);
  }
  let rawProgress=bus.gpsProgress??bus.progress??0,bestDistance=Infinity,bestIndex=0,bestLocal=0;
  if(stops.length>=2){
    const latScale=111320,lonScale=111320*Math.cos(p.latitude*Math.PI/180);
    for(let i=0;i<stops.length-1;i++){
      const a=stops[i],b=stops[i+1],ax=(a.longitude-p.longitude)*lonScale,ay=(a.latitude-p.latitude)*latScale,bx=(b.longitude-p.longitude)*lonScale,by=(b.latitude-p.latitude)*latScale,dx=bx-ax,dy=by-ay,len=dx*dx+dy*dy||1;
      const t=Math.max(0,Math.min(1,-(ax*dx+ay*dy)/len)),dist=(ax+t*dx)**2+(ay+t*dy)**2;
      if(dist<bestDistance){bestDistance=dist;bestIndex=i;bestLocal=t;}
    }
    rawProgress=Math.max(0,Math.min(1,(bestIndex+bestLocal)/(stops.length-1)));
  }
  let direction:"FORWARD"|"REVERSE"=bus.direction??"FORWARD";
  let directionCandidate=bus.directionCandidate,directionVotes=bus.directionVotes??0;
  const distanceMetres=Math.sqrt(bestDistance);
  if(stops.length>=2&&p.speed>=5&&distanceMetres<300){
    const a=stops[bestIndex],b=stops[bestIndex+1];
    const bearing=(Math.atan2((b.longitude-a.longitude)*Math.cos(p.latitude*Math.PI/180),b.latitude-a.latitude)*180/Math.PI+360)%360;
    const angleDiff=(x:number,y:number)=>Math.abs(((x-y+540)%360)-180);
    const forwardDiff=angleDiff(p.heading,bearing),reverseDiff=angleDiff(p.heading,(bearing+180)%360);
    // Use the live GPS heading immediately when it clearly favours one travel direction.
    if(forwardDiff+25<reverseDiff){direction="FORWARD";directionCandidate=undefined;directionVotes=0;}
    else if(reverseDiff+25<forwardDiff){direction="REVERSE";directionCandidate=undefined;directionVotes=0;}
    else if(bus.gpsProgress!==undefined){
      const delta=rawProgress-bus.gpsProgress;
      if(Math.abs(delta)>=0.001){
        const observed:"FORWARD"|"REVERSE"=delta>0?"FORWARD":"REVERSE";
        if(observed===direction){directionCandidate=undefined;directionVotes=0;}
        else if(directionCandidate===observed)directionVotes+=1;
        else{directionCandidate=observed;directionVotes=1;}
        if(directionVotes>=2){direction=observed;directionCandidate=undefined;directionVotes=0;}
      }
    }
  }else if(bus.gpsProgress!==undefined&&stops.length>=2){
    const delta=rawProgress-bus.gpsProgress;
    if(Math.abs(delta)>=0.001){
      const observed:"FORWARD"|"REVERSE"=delta>0?"FORWARD":"REVERSE";
      if(observed===direction){directionCandidate=undefined;directionVotes=0;}
      else if(directionCandidate===observed)directionVotes+=1;
      else{directionCandidate=observed;directionVotes=1;}
      if(directionVotes>=2){direction=observed;directionCandidate=undefined;directionVotes=0;}
    }
  }
  const travelStops=direction==="REVERSE"?[...stops].reverse():stops;
  const travelProgress=direction==="REVERSE"?1-rawProgress:rawProgress;
  const scaled=Math.max(0,Math.min(.999,travelProgress))*Math.max(1,travelStops.length-1);
  const segment=Math.min(Math.floor(scaled),Math.max(0,travelStops.length-2));
  const nearestIndex=p.offRoute&&p.nearestStop?travelStops.findIndex(stop=>normalizeStopName(stop.name)===normalizeStopName(p.nearestStop!.name)):-1;
  const currentStop=nearestIndex>=0?travelStops[nearestIndex].name:(travelStops[segment]?.name??bus.currentStop);
  const nextStop=nearestIndex>=0?travelStops[Math.min(nearestIndex+1,travelStops.length-1)].name:(travelStops[Math.min(segment+1,travelStops.length-1)]?.name??currentStop);
  const targetStop=travelStops[Math.min(segment+1,travelStops.length-1)];
  const scheduledTrip=trips.find(t=>t.id===bus.tripId)??trips.filter(t=>t.busId===bus.id&&t.routeId===bus.routeId&&t.direction===direction).sort((a,b)=>Math.abs((clockMinutes(a.departureTime)??0)-(clockMinutes(bus.departureTime)??0))-Math.abs((clockMinutes(b.departureTime)??0)-(clockMinutes(bus.departureTime)??0)))[0];
  // Estimate distance along the configured route geometry, not a straight line through buildings.
  const routePath=(route?.routePath?.length??0)>=2
    ? route!.routePath!.filter(point=>Number.isFinite(Number(point.latitude))&&Number.isFinite(Number(point.longitude))).map(point=>({latitude:Number(point.latitude),longitude:Number(point.longitude)}))
    : travelStops.map(stop=>({latitude:stop.latitude,longitude:stop.longitude}));
  const travelPath=direction==="REVERSE"?[...routePath].reverse():routePath;
  const metres=(a:{latitude:number;longitude:number},b:{latitude:number;longitude:number})=>{
    const rad=Math.PI/180, x=(b.longitude-a.longitude)*rad*Math.cos((a.latitude+b.latitude)*rad/2), y=(b.latitude-a.latitude)*rad;
    return Math.hypot(x,y)*6371000;
  };
  let routeDistanceMetres=targetStop?metres(p,targetStop):0;
  if(targetStop&&travelPath.length>=2){
    let nearestSegment=0,nearestT=0,nearestDistance=Infinity;
    for(let i=0;i<travelPath.length-1;i++){
      const a=travelPath[i],b=travelPath[i+1],latScale=111320,lonScale=111320*Math.cos(p.latitude*Math.PI/180);
      const ax=(a.longitude-p.longitude)*lonScale,ay=(a.latitude-p.latitude)*latScale,bx=(b.longitude-p.longitude)*lonScale,by=(b.latitude-p.latitude)*latScale;
      const dx=bx-ax,dy=by-ay,t=Math.max(0,Math.min(1,-(ax*dx+ay*dy)/(dx*dx+dy*dy||1)));
      const projected={latitude:p.latitude+(ay+t*dy)/latScale,longitude:p.longitude+(ax+t*dx)/lonScale};
      const d=metres(p,projected);
      if(d<nearestDistance){nearestDistance=d;nearestSegment=i;nearestT=t;}
    }
    let targetIndex=0,targetVertexDistance=Infinity;
    for(let i=0;i<travelPath.length;i++){const d=metres(targetStop,travelPath[i]);if(d<targetVertexDistance){targetVertexDistance=d;targetIndex=i;}}
    if(targetIndex>=nearestSegment+1){
      const a=travelPath[nearestSegment],b=travelPath[nearestSegment+1];
      const projected={latitude:a.latitude+(b.latitude-a.latitude)*nearestT,longitude:a.longitude+(b.longitude-a.longitude)*nearestT};
      routeDistanceMetres=metres(projected,b);
      for(let i=nearestSegment+1;i<targetIndex;i++)routeDistanceMetres+=metres(travelPath[i],travelPath[i+1]);
      routeDistanceMetres+=metres(travelPath[targetIndex],targetStop);
    }else{
      // If the drawn polyline is incomplete or ordered differently, avoid a false long-way estimate.
      routeDistanceMetres=metres(p,targetStop)*1.25;
    }
  }
  // Smooth GPS speed to avoid ETA jumping at traffic signals, while expiring
  // the moving-speed estimate after 90 seconds of confirmed standstill.
  const nowMs=Date.now();
  const movingSpeed=p.speed>=2?Math.max(0,p.speed):0;
  const etaSpeed=movingSpeed>=2
    ? (bus.etaSpeed&&bus.lastMovingAt&&nowMs-bus.lastMovingAt<90000 ? bus.etaSpeed*0.65+movingSpeed*0.35 : movingSpeed)
    : (bus.etaSpeed&&bus.lastMovingAt&&nowMs-bus.lastMovingAt<90000 ? bus.etaSpeed : 0);
  const lastMovingAt=movingSpeed>=2?nowMs:bus.lastMovingAt;
  const liveEta=etaSpeed>=2?Math.max(1,Math.round((routeDistanceMetres/1000)/etaSpeed*60)):0;
  // Published timetable is the primary ETA source. Use exact admin stop-times
  // first; for 61K, use the supplied checkpoint chart and interpolate only between
  // published checkpoints. Live route-speed ETA is a fallback when no chart time exists.
  const scheduledStop=scheduledTrip?.stopTimes?.find(item=>normalizeStopName(item.stopName)===normalizeStopName(nextStop));
  const orderedStopNames=travelStops.map(stop=>stop.name);
  const chartDeparture=scheduledTrip?.departureTime??bus.departureTime;
  const chartMinutes=timetableStopMinutes(bus.routeId,direction,chartDeparture,nextStop,orderedStopNames);
  const scheduledStopMinutes=scheduledStop?clockMinutes(scheduledStop.time):chartMinutes;
  const scheduledCurrentMinutes=timetableProgressMinutes(bus.routeId,direction,chartDeparture,orderedStopNames,travelProgress);
  const now=new Date(),nowMinutes=now.getHours()*60+now.getMinutes();
  // GPS progress tells us where the bus actually is; the timetable tells us
  // how much scheduled time remains from that point to the next stop.
  // This is equivalent to adding the observed delay/early-running offset
  // to the published arrival time, then subtracting the current clock time.
  let scheduledEta=0;
  if(scheduledStopMinutes!==null&&scheduledCurrentMinutes!==null){
    const remaining=(scheduledStopMinutes-scheduledCurrentMinutes+1440)%1440;
    if(remaining>0&&remaining<=180)scheduledEta=remaining;
  }
  const eta=scheduledEta||liveEta||0;
  const scheduledProgressMinutes=timetableProgressMinutes(bus.routeId,direction,chartDeparture,orderedStopNames,travelProgress);
  let delayMinutes=0;
  if(scheduledProgressMinutes!==null){
    let difference=nowMinutes-scheduledProgressMinutes;
    if(difference>720)difference-=1440;
    if(difference< -720)difference+=1440;
    delayMinutes=Math.max(0,Math.round(difference));
  }
  let status:BusSeed["status"]=bus.status==="STOPPED"?"STOPPED":delayMinutes>=3?"DELAYED":"ON TIME";
  return {...bus,latitude:p.latitude,longitude:p.longitude,speed:p.speed,heading:p.heading,lastUpdated:p.updatedAt??nowMs,gpsLive:true,gpsOffRoute:!!p.offRoute,nearestStop:p.nearestStop??bus.nearestStop??null,etaSpeed,lastMovingAt,delayMinutes,direction,progress:travelProgress,gpsProgress:rawProgress,directionCandidate,directionVotes,currentStop,nextStop,eta,status};
})),[routes,trips]);
useEffect(()=>{if(!busIdsKey)return;let active=true;const refresh=async()=>{await Promise.all(busIdsKey.split("|").map(async id=>{try{const response=await fetch(`${GPS_API_BASE_URL}/api/gps?busId=${encodeURIComponent(id)}`,{cache:"no-store"});if(!response.ok)return;const gps=await response.json();if(active&&Number.isFinite(gps.latitude)&&Number.isFinite(gps.longitude))updateBusTelemetry(id,{latitude:gps.latitude,longitude:gps.longitude,speed:Number(gps.speed)||0,heading:Number(gps.heading)||0,updatedAt:Number(gps.updatedAt)||Date.now(),offRoute:!!gps.offRoute,nearestStop:gps.nearestStop??null});}catch{}}));};void refresh();const timer=setInterval(()=>void refresh(),5000);return()=>{active=false;clearInterval(timer);};},[busIdsKey,updateBusTelemetry]);

 const value=useMemo<AppStateValue>(()=>({buses,routes,trips,savedBuses,savedRoutes,savedStops,alerts,isOffline,demoLocation,
 toggleSaved:(k,id)=>{const s=k==="bus"?setSavedBuses:k==="route"?setSavedRoutes:setSavedStops;s(c=>c.includes(id)?c.filter(x=>x!==id):[...c,id]);},
 addAlert:(busId,stopName)=>setAlerts(c=>c.some(x=>x.busId===busId&&x.stopName===stopName)?c:[...c,{id:`${busId}-${stopName}`,busId,stopName,threshold:5,enabled:true}]),
 removeAlert:id=>setAlerts(c=>c.filter(x=>x.id!==id)),setOffline,setDemoLocation,
 addRoute:x=>{const stops=[x.origin.trim(),...x.stopNames.map(s=>s.trim()).filter(Boolean),x.destination.trim()];const r:Route={id:x.id.trim(),label:x.label.trim(),origin:stops[0],destination:stops.at(-1)!,stopNames:stops,stopIds:routeStopIds(stops),duration:Math.max(5,(stops.length-1)*10),fare:Math.max(5,(stops.length-1)*5),frequency:"Scheduled trips",firstBus:"",lastBus:"",color:"#0E7490"};setRoutes(c=>[...c,r]);},
 updateRoute:(id,x)=>{const stops=[x.origin.trim(),...x.stopNames.map(s=>s.trim()).filter(Boolean),x.destination.trim()];setRoutes(c=>c.map(r=>r.id===id?{...r,origin:stops[0],destination:stops.at(-1)!,stopNames:stops,stopIds:routeStopIds(stops),routePath:x.routePath??r.routePath,routeStops:x.routeStops??r.routeStops,duration:Math.max(5,(stops.length-1)*10),fare:Math.max(5,(stops.length-1)*5)}:r));setBuses(c=>c.map(b=>b.routeId===id?hydrateBus({...b,stopNames:stops}):b));},
 removeRoute:id=>{setRoutes(c=>c.filter(r=>r.id!==id));setTrips(c=>c.filter(t=>t.routeId!==id));setBuses(c=>c.filter(b=>b.routeId!==id));},
 addTrip:x=>{const r=routes.find(a=>a.id===x.routeId);if(!r)return;const id=`${r.id}-${x.direction}-${Date.now()}-${Math.floor(Math.random()*100000)}`,from=x.direction==="FORWARD"?r.origin:r.destination,to=x.direction==="FORWARD"?r.destination:r.origin,t:Trip={id,routeId:r.id,busId:x.busId.trim().toUpperCase(),direction:x.direction,fromStop:from,toStop:to,departureTime:x.departureTime.trim(),arrivalTime:x.arrivalTime.trim(),breakMinutes:x.breakMinutes,stopTimes:x.stopTimes};setTrips(c=>[...c,t]);setBuses(c=>c.some(b=>b.id===t.busId)?c:[...c,hydrateBus({id:t.busId,routeId:r.id,vehicle:t.busId,routeName:r.label,stopNames:r.stopNames,direction:t.direction,tripId:t.id,departureTime:t.departureTime,lastTripTime:t.arrivalTime,progress:.05,status:"ON TIME"})]);},
 updateTrip:(id,x)=>{const r=routes.find(a=>a.id===x.routeId);if(!r)return;const from=x.direction==="FORWARD"?r.origin:r.destination,to=x.direction==="FORWARD"?r.destination:r.origin;const normalizedBusId=x.busId.trim().toUpperCase();setTrips(c=>c.map(t=>t.id===id?{...t,routeId:r.id,busId:normalizedBusId,direction:x.direction,fromStop:from,toStop:to,departureTime:x.departureTime.trim(),arrivalTime:x.arrivalTime.trim(),breakMinutes:x.breakMinutes,stopTimes:x.stopTimes}:t));setBuses(c=>{const existing=c.find(b=>b.tripId===id);if(!existing)return [...c,hydrateBus({id:normalizedBusId,routeId:r.id,vehicle:normalizedBusId,routeName:r.label,stopNames:r.stopNames,direction:x.direction,tripId:id,departureTime:x.departureTime.trim(),lastTripTime:x.arrivalTime.trim(),progress:0,status:"ON TIME"})];return c.map(b=>b.tripId===id?hydrateBus({...b,id:normalizedBusId,vehicle:normalizedBusId,routeId:r.id,routeName:r.label,stopNames:r.stopNames,direction:x.direction,departureTime:x.departureTime.trim(),lastTripTime:x.arrivalTime.trim()}):b);});},
 removeTrip:id=>{setTrips(c=>c.filter(t=>t.id!==id));setBuses(c=>c.filter(b=>b.tripId!==id));},
 removeBus:id=>{setBuses(c=>c.filter(b=>b.id!==id));setTrips(c=>c.filter(t=>t.busId!==id));},updateBusTelemetry}),[buses,routes,trips,savedBuses,savedRoutes,savedStops,alerts,isOffline,demoLocation,updateBusTelemetry]);
 return <C.Provider value={value}>{children}</C.Provider>;
}
export function useAppState(){const v=useContext(C);if(!v)throw new Error("useAppState must be used inside AppStateProvider");return v;}
