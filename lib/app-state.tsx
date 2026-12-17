import AsyncStorage from "@react-native-async-storage/async-storage";
import React,{createContext,useCallback,useContext,useEffect,useMemo,useRef,useState} from "react";
import {Platform} from "react-native";
import {driverApi} from "./driver-auth";
import {advanceBus,hydrateBus,routeStopIds,STOPS,type LiveBus,type BusSeed,type Route,type Trip} from "./transport-data";
import { projectGpsToRoute, distanceBetweenGpsPoints } from "./route-gps";
type Alert={id:string;busId:string;stopName:string;threshold:number;enabled:boolean};
type AppStateValue={driverTripBusId:string|null;driverTripStatus:"READY"|"IN PROGRESS"|"PAUSED";driverGpsStatus:string;startDriverTrip:(busId:string)=>void;pauseDriverTrip:()=>void;endDriverTrip:()=>void;buses:LiveBus[];routes:Route[];trips:Trip[];savedBuses:string[];savedRoutes:string[];savedStops:string[];alerts:Alert[];isOffline:boolean;demoLocation:boolean;toggleSaved:(kind:"bus"|"route"|"stop",id:string)=>void;addAlert:(busId:string,stopName:string)=>void;removeAlert:(id:string)=>void;setOffline:(v:boolean)=>void;setDemoLocation:(v:boolean)=>void;addRoute:(x:{id:string;label:string;origin:string;destination:string;stopNames:string[]})=>void;updateRoute:(id:string,x:{origin:string;destination:string;stopNames:string[];routePath?:{latitude:number;longitude:number}[];routeStops?:{name:string;latitude:number;longitude:number}[]})=>void;removeRoute:(id:string)=>void;addTrip:(x:{routeId:string;busId:string;direction:"FORWARD"|"REVERSE";departureTime:string;arrivalTime:string;breakMinutes?:number})=>void;updateTrip:(id:string,x:{routeId:string;busId:string;direction:"FORWARD"|"REVERSE";departureTime:string;arrivalTime:string;breakMinutes?:number})=>void;removeTrip:(id:string)=>void;removeBus:(id:string)=>void;updateBusTelemetry:(id:string,p:{latitude:number;longitude:number;speed:number;heading:number;gpsUpdatedAt?:number})=>void};
const C=createContext<AppStateValue|null>(null);const KEY="find-my-bus-local-state-v2";
const API_BASE_URL=(process.env.EXPO_PUBLIC_API_BASE_URL||"https://find-my-bus-api-8yqn.onrender.com").replace(/\/$/,"");
export function AppStateProvider({children}:{children:React.ReactNode}){
 const [driverTripBusId,setDriverTripBusId]=useState<string|null>(null),[driverTripStatus,setDriverTripStatus]=useState<"READY"|"IN PROGRESS"|"PAUSED">("READY"),[driverGpsStatus,setDriverGpsStatus]=useState("OFF");
 const [buses,setBuses]=useState<LiveBus[]>([]),[routes,setRoutes]=useState<Route[]>([]),[trips,setTrips]=useState<Trip[]>([]),[savedBuses,setSavedBuses]=useState<string[]>([]),[savedRoutes,setSavedRoutes]=useState<string[]>([]),[savedStops,setSavedStops]=useState<string[]>([]),[alerts,setAlerts]=useState<Alert[]>([]),[isOffline,setOffline]=useState(false),[demoLocation,setDemoLocation]=useState(false),[hydrated,setHydrated]=useState(false),[remoteReady,setRemoteReady]=useState(false);
 useEffect(()=>{let active=true;const load=async()=>{let localHasData=false;try{const s=await AsyncStorage.getItem(KEY);if(s){const p=JSON.parse(s);localHasData=(p.routes?.length??0)>0||(p.trips?.length??0)>0||(p.buses?.length??0)>0;if(!active)return;setSavedBuses(p.savedBuses??[]);setSavedRoutes(p.savedRoutes??[]);setSavedStops(p.savedStops??[]);setAlerts(p.alerts??[]);setOffline(!!p.isOffline);setDemoLocation(false);setRoutes(p.routes??[]);setTrips(p.trips??[]);setBuses((p.buses??[]).map((b:BusSeed)=>hydrateBus(b)));}}catch{}finally{if(active)setHydrated(true);}try{const response=await fetch(`${API_BASE_URL}/api/transport`,{headers:{Accept:"application/json"}});if(response.ok){const remote=await response.json();if(active&&remote?.exists===true&&Array.isArray(remote.routes)&&Array.isArray(remote.trips)&&Array.isArray(remote.buses)){const remoteHasData=remote.routes.length>0||remote.trips.length>0||remote.buses.length>0;if(remoteHasData||!localHasData){setRoutes(remote.routes);setTrips(remote.trips);setBuses(remote.buses.map((b:BusSeed)=>hydrateBus(b)));}}}}catch{}finally{if(active)setRemoteReady(true);}};void load();return()=>{active=false;}},[]);
 // Demo movement is opt-in and must never simulate an Admin-scheduled bus trip. In particular, a passenger session must not animate a bus using fake coordinates while waiting for the driver GPS feed.\n useEffect(()=>{const t=setInterval(()=>{if(!isOffline&&demoLocation)setBuses(c=>c.map(bus=>bus.tripId?bus:advanceBus(bus)));},4000);return()=>clearInterval(t)},[isOffline,demoLocation]);
 useEffect(()=>{if(!hydrated)return;const snapshot={savedBuses,savedRoutes,savedStops,alerts,isOffline,demoLocation,routes,trips,buses:buses.map(({latitude,longitude,currentStop,nextStop,eta,speed,heading,lastUpdated,gpsSource,gpsUpdatedAt,...seed})=>seed)};AsyncStorage.setItem(KEY,JSON.stringify(snapshot)).catch(()=>{});if(remoteReady){fetch(`${API_BASE_URL}/api/transport`,{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({routes,trips,buses:snapshot.buses})}).catch(()=>{});}},[savedBuses,savedRoutes,savedStops,alerts,isOffline,demoLocation,routes,trips,buses,hydrated,remoteReady]);
 const routesRef=useRef(routes),tripsRef=useRef(trips);
 routesRef.current=routes;tripsRef.current=trips;
 const updateBusTelemetry=useCallback((id:string,p:{latitude:number;longitude:number;speed:number;heading:number;gpsUpdatedAt?:number})=>setBuses(current=>current.map(bus=>{
  if(bus.id!==id)return bus;
  const route=routesRef.current.find(item=>item.id===bus.routeId);
  // Keep one canonical stop order (Lalbagh -> Padil). Direction is inferred from GPS progress.
  let stops=route?.routeStops?.length
    ? route.routeStops.map(stop=>({name:stop.name,latitude:Number(stop.latitude),longitude:Number(stop.longitude)})).filter(stop=>Number.isFinite(stop.latitude)&&Number.isFinite(stop.longitude))
    : [];
  if(!stops.length){
    const names=route?.stopNames?.length?route.stopNames:(bus.stopNames??[]);
    const aliases:Record<string,string>={"lalbagh (ksrtc bus stand)":"lalbagh","kadri park":"kadri","nanthoor":"nanthoor","kpt":"kpt","mallikatte":"mallikatte","bendoor":"bendoorwell","kankanady":"kankanady","pumpwell":"pumpwell","padil":"padil"};
    stops=names.map(name=>{const normalized=name.trim().toLowerCase();const stop=STOPS.find(item=>item.name.toLowerCase()===normalized||item.id===normalized.replace(/[^a-z0-9]+/g,"-")||item.id===aliases[normalized]);return stop?{name,latitude:stop.latitude,longitude:stop.longitude}:null;}).filter((stop):stop is {name:string;latitude:number;longitude:number}=>!!stop);
  }
  // Use the Admin-drawn road geometry when available; stop-to-stop chords are only a fallback.
  const routeLine = route?.routePath?.length >= 2
    ? route.routePath
    : stops.map(stop => ({ latitude: stop.latitude, longitude: stop.longitude }));
  const projection = projectGpsToRoute(p, routeLine, 120);
  // Ignore GPS fixes too far from this bus route instead of teleporting the public marker.
  if (routeLine.length >= 2 && !projection) return bus;
  // Reject physically impossible jumps between consecutive accepted GPS fixes.
  if (bus.gpsProgress !== undefined) {
    const elapsedSeconds = Math.max(1, (Date.now() - bus.lastUpdated) / 1000);
    const jumpMeters = distanceBetweenGpsPoints(
      { latitude: bus.latitude, longitude: bus.longitude },
      { latitude: p.latitude, longitude: p.longitude },
    );
    const plausibleMeters = Math.max(120, (Math.max(0, p.speed) / 3.6) * elapsedSeconds * 2.5 + 45);
    if (elapsedSeconds <= 45 && jumpMeters > plausibleMeters) return bus;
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
  let direction: "FORWARD"|"REVERSE"=bus.direction??"FORWARD";
  let directionCandidate=bus.directionCandidate,directionVotes=bus.directionVotes??0;
  const distanceMetres=Math.sqrt(bestDistance);
  if(bus.gpsProgress===undefined&&stops.length>=2&&p.speed>=8&&distanceMetres<250){
    const a=stops[bestIndex],b=stops[bestIndex+1],bearing=(Math.atan2((b.longitude-a.longitude)*Math.cos(p.latitude*Math.PI/180),b.latitude-a.latitude)*180/Math.PI+360)%360;
    const angleDiff=(x:number,y:number)=>Math.abs(((x-y+540)%360)-180);
    const forwardDiff=angleDiff(p.heading,bearing),reverseDiff=angleDiff(p.heading,(bearing+180)%360);
    if(reverseDiff+35<forwardDiff)direction="REVERSE";
  }else if(bus.gpsProgress!==undefined&&p.speed>=3&&distanceMetres<250){
    const delta=rawProgress-bus.gpsProgress;
    if(Math.abs(delta)>=0.004){
      const observed: "FORWARD"|"REVERSE"=delta>0?"FORWARD":"REVERSE";
      if(observed===direction){directionCandidate=undefined;directionVotes=0;}
      else if(directionCandidate===observed){directionVotes+=1;}
      else{directionCandidate=observed;directionVotes=1;}
      // Require three consecutive meaningful GPS movements before reversing the passenger chart.
      if(directionVotes>=3){direction=observed;directionCandidate=undefined;directionVotes=0;}
    }else if(Math.abs(delta)<0.0015){directionCandidate=undefined;directionVotes=0;}
  }
  const travelStops=direction==="REVERSE"?[...stops].reverse():stops;
  const travelProgress=direction==="REVERSE"?1-rawProgress:rawProgress;
  const scaled=Math.max(0,Math.min(.999,travelProgress))*Math.max(1,travelStops.length-1);
  const segment=Math.min(Math.floor(scaled),Math.max(0,travelStops.length-2));
  const currentStop=travelStops[segment]?.name??bus.currentStop;
  const nextStop=travelStops[Math.min(segment+1,travelStops.length-1)]?.name??currentStop;
  const remainingStops=Math.max(0,travelStops.length-1-Math.floor(scaled));
  const eta=Math.max(1,Math.round(remainingStops*4+Math.max(0,1-(scaled%1))*3));
  // Display only the projected point on the Admin-drawn route (or stop-line fallback).
  let displayLatitude = projection?.latitude ?? p.latitude;
  let displayLongitude = projection?.longitude ?? p.longitude;
  // Estimate remaining time from the active scheduled trip's timetable, adjusted by observed GPS progress.
  let calculatedEta=eta;
  const activeTrip=tripsRef.current.find(t=>t.id===bus.tripId)||tripsRef.current.find(t=>t.routeId===bus.routeId&&t.busId===bus.id&&t.direction===direction);
  if(activeTrip){
    const toMinutes=(value:string)=>{const m=value.trim().match(/^(\\d{1,2}):(\\d{2})(?:\\s*(AM|PM))?$/i);if(!m)return null;let h=Number(m[1]),min=Number(m[2]);if(m[3]){const ap=m[3].toUpperCase();h=h%12+(ap==="PM"?12:0);}return h*60+min;};
    const start=toMinutes(activeTrip.departureTime),end=toMinutes(activeTrip.arrivalTime);
    if(start!==null&&end!==null&&end>start){
      const remainingFraction=Math.max(0,1-travelProgress);
      calculatedEta=Math.max(1,Math.round((end-start)*remainingFraction));
    }
  }
  // Only report delay while a scheduled trip is active and GPS is genuinely fresh.
  let delayMinutes: number | undefined;
  let detectedStatus = bus.status === "DELAYED" ? "ON TIME" : bus.status;
  if (activeTrip && bus.gpsProgress !== undefined && Date.now() - bus.lastUpdated <= 120000) {
    const toMinutes = (value:string) => {
      const match = value.trim().match(/^(\d{1,2}):(\d{2})(?:\s*(AM|PM))?$/i);
      if (!match) return null;
      let hours = Number(match[1]), minutes = Number(match[2]);
      if (match[3]) hours = hours % 12 + (match[3].toUpperCase() === "PM" ? 12 : 0);
      if (hours > 23 || minutes > 59) return null;
      return hours * 60 + minutes;
    };
    const scheduledStart = toMinutes(activeTrip.departureTime);
    const scheduledEnd = toMinutes(activeTrip.arrivalTime);
    if (scheduledStart !== null && scheduledEnd !== null && scheduledEnd > scheduledStart) {
      const now = new Date();
      const currentMinutes = now.getHours() * 60 + now.getMinutes();
      // A trip is not considered active before departure or after its scheduled arrival.
      if (currentMinutes >= scheduledStart && currentMinutes <= scheduledEnd + 15) {
        const elapsed = currentMinutes - scheduledStart;
        const scheduledElapsedAtObservedProgress = (scheduledEnd - scheduledStart) * travelProgress;
        delayMinutes = Math.round(elapsed - scheduledElapsedAtObservedProgress);
        if (bus.status !== "STOPPED") detectedStatus = delayMinutes > 2 ? "DELAYED" : "ON TIME";
      }
    }
  }
  return {...bus,...p,latitude:displayLatitude,longitude:displayLongitude,direction,progress:travelProgress,gpsProgress:rawProgress,directionCandidate,directionVotes,currentStop,nextStop,eta:calculatedEta,status:detectedStatus,delayMinutes,gpsSource:"LIVE" as const,gpsUpdatedAt:p.gpsUpdatedAt??Date.now(),lastUpdated:Date.now()};
})),[]);
 // GPS ownership lives at the application root, not inside the Driver screen.
 // Navigating to Passenger therefore does not tear down the driver's location watcher.
 useEffect(()=>{
  if(!driverTripBusId||driverTripStatus!=="IN PROGRESS"){setDriverGpsStatus(driverTripStatus==="PAUSED"?"PAUSED":"OFF");return;}
  let cancelled=false,stop=()=>{};
  setDemoLocation(false);setDriverGpsStatus("REQUESTING");
  const send=async(p:{latitude:number;longitude:number;speed?:number|null;heading?:number|null})=>{
   if(cancelled)return;
   const data={latitude:p.latitude,longitude:p.longitude,speed:Math.max(0,Math.round((p.speed??0)*3.6)),heading:Math.round(p.heading??0),gpsUpdatedAt:Date.now()};
   updateBusTelemetry(driverTripBusId,data);
   try{await driverApi("/api/gps",{method:"POST",body:JSON.stringify({busId:driverTripBusId,...data})});if(!cancelled)setDriverGpsStatus("ACTIVE");}
   catch{if(!cancelled)setDriverGpsStatus("ERROR");}
  };
  const start=async()=>{
   if(Platform.OS==="web"){
    if(!globalThis.navigator?.geolocation){setDriverGpsStatus("ERROR");return;}
    const id=globalThis.navigator.geolocation.watchPosition(
     p=>void send({latitude:p.coords.latitude,longitude:p.coords.longitude,speed:p.coords.speed,heading:p.coords.heading}),
     ()=>{if(!cancelled)setDriverGpsStatus("ERROR");},
     {enableHighAccuracy:true,maximumAge:1000,timeout:15000}
    );
    stop=()=>globalThis.navigator.geolocation.clearWatch(id);
    return;
   }
   try{
    const Location=await import("expo-location");
    const permission=await Location.requestForegroundPermissionsAsync();
    if(permission.status!=="granted"){if(!cancelled)setDriverGpsStatus("ERROR");return;}
    const subscription=await Location.watchPositionAsync(
     {accuracy:Location.Accuracy.High,timeInterval:3000,distanceInterval:3},
     p=>void send({latitude:p.coords.latitude,longitude:p.coords.longitude,speed:p.coords.speed,heading:p.coords.heading})
    );
    if(cancelled)subscription.remove();else stop=()=>subscription.remove();
   }catch{if(!cancelled)setDriverGpsStatus("ERROR");}
  };
  void start();
  return()=>{cancelled=true;stop();};
 },[driverTripBusId,driverTripStatus]);
 const startDriverTrip=useCallback((busId:string)=>{setDriverTripBusId(busId);setDriverTripStatus("IN PROGRESS");setDemoLocation(false);},[]);
 const pauseDriverTrip=useCallback(()=>setDriverTripStatus("PAUSED"),[]);
 const endDriverTrip=useCallback(()=>{setDriverTripStatus("READY");setDriverTripBusId(null);setDriverGpsStatus("OFF");},[]);

 const value=useMemo<AppStateValue>(()=>({driverTripBusId,driverTripStatus,driverGpsStatus,startDriverTrip,pauseDriverTrip,endDriverTrip,buses,routes,trips,savedBuses,savedRoutes,savedStops,alerts,isOffline,demoLocation,
 toggleSaved:(k,id)=>{const s=k==="bus"?setSavedBuses:k==="route"?setSavedRoutes:setSavedStops;s(c=>c.includes(id)?c.filter(x=>x!==id):[...c,id]);},
 addAlert:(busId,stopName)=>setAlerts(c=>c.some(x=>x.busId===busId&&x.stopName===stopName)?c:[...c,{id:`${busId}-${stopName}`,busId,stopName,threshold:5,enabled:true}]),
 removeAlert:id=>setAlerts(c=>c.filter(x=>x.id!==id)),setOffline,setDemoLocation,
 addRoute:x=>{const stops=[x.origin.trim(),...x.stopNames.map(s=>s.trim()).filter(Boolean),x.destination.trim()];const r:Route={id:x.id.trim(),label:x.label.trim(),origin:stops[0],destination:stops.at(-1)!,stopNames:stops,stopIds:routeStopIds(stops),duration:Math.max(5,(stops.length-1)*10),fare:Math.max(5,(stops.length-1)*5),frequency:"Scheduled trips",firstBus:"",lastBus:"",color:"#0E7490"};setRoutes(c=>[...c,r]);},
 updateRoute:(id,x)=>{const stops=[x.origin.trim(),...x.stopNames.map(s=>s.trim()).filter(Boolean),x.destination.trim()];setRoutes(c=>c.map(r=>r.id===id?{...r,origin:stops[0],destination:stops.at(-1)!,stopNames:stops,stopIds:routeStopIds(stops),routePath:x.routePath??r.routePath,routeStops:x.routeStops??r.routeStops,duration:Math.max(5,(stops.length-1)*10),fare:Math.max(5,(stops.length-1)*5)}:r));setBuses(c=>c.map(b=>b.routeId===id?hydrateBus({...b,stopNames:stops}):b));},
 removeRoute:id=>{setRoutes(c=>c.filter(r=>r.id!==id));setTrips(c=>c.filter(t=>t.routeId!==id));setBuses(c=>c.filter(b=>b.routeId!==id));},
 addTrip:x=>{const r=routes.find(a=>a.id===x.routeId);if(!r)return;const id=`${r.id}-${x.direction}-${Date.now()}`,from=x.direction==="FORWARD"?r.origin:r.destination,to=x.direction==="FORWARD"?r.destination:r.origin,t:Trip={id,routeId:r.id,busId:x.busId.trim().toUpperCase(),direction:x.direction,fromStop:from,toStop:to,departureTime:x.departureTime.trim(),arrivalTime:x.arrivalTime.trim(),breakMinutes:x.breakMinutes};setTrips(c=>[...c,t]);setBuses(c=>c.some(b=>b.id===t.busId)?c:[...c,hydrateBus({id:t.busId,routeId:r.id,vehicle:t.busId,routeName:r.label,stopNames:r.stopNames,direction:t.direction,tripId:t.id,departureTime:t.departureTime,lastTripTime:t.arrivalTime,progress:.05,status:"ON TIME"})]);},
 updateTrip:(id,x)=>{const r=routes.find(a=>a.id===x.routeId);if(!r)return;const from=x.direction==="FORWARD"?r.origin:r.destination,to=x.direction==="FORWARD"?r.destination:r.origin;const normalizedBusId=x.busId.trim().toUpperCase();setTrips(c=>c.map(t=>t.id===id?{...t,routeId:r.id,busId:normalizedBusId,direction:x.direction,fromStop:from,toStop:to,departureTime:x.departureTime.trim(),arrivalTime:x.arrivalTime.trim(),breakMinutes:x.breakMinutes}:t));setBuses(c=>{const existing=c.find(b=>b.tripId===id);if(!existing)return [...c,hydrateBus({id:normalizedBusId,routeId:r.id,vehicle:normalizedBusId,routeName:r.label,stopNames:r.stopNames,direction:x.direction,tripId:id,departureTime:x.departureTime.trim(),lastTripTime:x.arrivalTime.trim(),progress:0,status:"ON TIME"})];return c.map(b=>b.tripId===id?hydrateBus({...b,id:normalizedBusId,vehicle:normalizedBusId,routeId:r.id,routeName:r.label,stopNames:r.stopNames,direction:x.direction,departureTime:x.departureTime.trim(),lastTripTime:x.arrivalTime.trim()}):b);});},
 removeTrip:id=>{setTrips(c=>c.filter(t=>t.id!==id));setBuses(c=>c.filter(b=>b.tripId!==id));},
 removeBus:id=>{setBuses(c=>c.filter(b=>b.id!==id));setTrips(c=>c.filter(t=>t.busId!==id));},updateBusTelemetry}),[driverTripBusId,driverTripStatus,driverGpsStatus,startDriverTrip,pauseDriverTrip,endDriverTrip,buses,routes,trips,savedBuses,savedRoutes,savedStops,alerts,isOffline,demoLocation,updateBusTelemetry]);
 return <C.Provider value={value}>{children}</C.Provider>;
}
export function useAppState(){const v=useContext(C);if(!v)throw new Error("useAppState must be used inside AppStateProvider");return v;}
