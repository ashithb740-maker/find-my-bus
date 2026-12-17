import { MaterialIcons } from "@expo/vector-icons";
import { router } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
import { Platform, Pressable, ScrollView, Text, View } from "react-native";
import { ScreenContainer } from "@/components/screen-container";
import { Card, EmptyState, SectionTitle, StatusPill } from "@/components/transport-ui";
import { useColors } from "@/hooks/use-colors";
import { useAppState } from "@/lib/app-state";
import { distanceKm, STOPS, slug, type Stop } from "@/lib/transport-data";

type Coordinates = { latitude: number; longitude: number; accuracy: number };
type Arrival = { tripId:string; busId:string; routeId:string; routeLabel:string; direction:string; time:string; minutes:number; stopName:string };
function normalize(value:string){return value.trim().toLowerCase().replace(/padil junction/g,"padil").replace(/[^a-z0-9]/g,"");}
function minutesOf(value:string){const m=value.trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)?$/i);if(!m)return null;let h=Number(m[1])%12;if(m[3]?.toUpperCase()==="PM")h+=12;return h*60+Number(m[2]);}
function formatMinutes(value:number){const h=Math.floor(value/60)%24,m=value%60;return (h%12||12)+":"+String(m).padStart(2,"0")+" "+(h>=12?"PM":"AM");}
export default function NearbyScreen(){
 const colors=useColors(),{buses,routes,trips}=useAppState();
 const [location,setLocation]=useState<Coordinates|null>(null),[message,setMessage]=useState("Share your device location to find the closest bus stop."),[locating,setLocating]=useState(false),[now,setNow]=useState(Date.now());
 useEffect(()=>{const timer=setInterval(()=>setNow(Date.now()),30000);return()=>clearInterval(timer);},[]);
 const stops=useMemo(()=>{
  const all=new Map<string,Stop>(STOPS.map(s=>[s.id,s]));
  for(const route of routes)for(const s of route.routeStops||[]){
   const id=slug(s.name),old=all.get(id);
   all.set(id,{id,name:s.name.replace(/Padil Junction/gi,"Padil"),area:route.label,latitude:Number(s.latitude),longitude:Number(s.longitude),facilities:old?.facilities??[]});
  }
  return [...all.values()].filter(s=>Number.isFinite(s.latitude)&&Number.isFinite(s.longitude));
 },[routes]);
 const nearbyStops=useMemo(()=>location?stops.map(stop=>({stop,distance:distanceKm(location,stop)})).sort((a,b)=>a.distance-b.distance).slice(0,8):[],[stops,location]);
 const nearest=nearbyStops[0];
 const arrivals=useMemo<Arrival[]>(()=>{
  if(!nearest)return [];
  const current=new Date(now),currentMinutes=current.getHours()*60+current.getMinutes();
  const rows:Arrival[]=[];
  for(const trip of trips){
   const route=routes.find(r=>r.id===trip.routeId);if(!route)continue;
   const entry=trip.stopTimes?.find(s=>normalize(s.stopName)===normalize(nearest.stop.name));
   let time=entry?.time;
   if(!time&&normalize(trip.fromStop)===normalize(nearest.stop.name))time=trip.departureTime;
   if(!time)continue;
   const scheduled=minutesOf(time);if(scheduled===null||scheduled<currentMinutes)continue;
   rows.push({tripId:trip.id,busId:trip.busId,routeId:trip.routeId,routeLabel:route.label,direction:trip.direction,time,minutes:scheduled-currentMinutes,stopName:nearest.stop.name});
  }
  return rows.sort((a,b)=>a.minutes-b.minutes);
 },[nearest?.stop.id,trips,routes,now]);
 const liveBuses=useMemo(()=>buses.filter(b=>b.gpsLive&&!b.gpsOffRoute&&now-b.lastUpdated<45000),[buses,now]);
 const liveNear=useMemo(()=>location?liveBuses.map(bus=>({bus,distance:distanceKm(location,bus)})).sort((a,b)=>a.distance-b.distance).slice(0,5):[],[liveBuses,location]);
 const locate=async()=>{
  if(locating)return;
  setLocating(true);setLocation(null);setMessage("Getting a fresh, high-accuracy GPS fix…");
  try{
   let fix:Coordinates|null=null;
   if(Platform.OS==="web"){
    if(typeof window==="undefined"||!("geolocation" in navigator)){setMessage("This browser does not support location. Try Chrome and allow location for this website.");return;}
    if(typeof window.isSecureContext==="boolean"&&!window.isSecureContext){setMessage("Location requires a secure HTTPS connection. Open the official HTTPS website.");return;}
    fix=await new Promise<Coordinates>((resolve,reject)=>{
     let best:Coordinates|null=null,watchId:number|undefined,finished=false;
     const finish=(value?:Coordinates,error?:string)=>{
      if(finished)return;finished=true;
      if(watchId!==undefined)navigator.geolocation.clearWatch(watchId);
      window.clearTimeout(timer);
      if(value)resolve(value);else reject(new Error(error||"Unable to determine an accurate location."));
     };
     const timer=window.setTimeout(()=>{
      if(best&&best.accuracy<=100)finish(best);
      else finish(undefined,best?"GPS accuracy is too low ("+Math.round(best.accuracy)+" m). Turn on device Location/GPS, enable precise location for Chrome, and retry outdoors.":"GPS timed out. Turn on device Location/GPS and retry outdoors.");
     },12000);
     watchId=navigator.geolocation.watchPosition(position=>{
      const candidate={latitude:position.coords.latitude,longitude:position.coords.longitude,accuracy:position.coords.accuracy};
      if(!Number.isFinite(candidate.accuracy))return;
      if(!best||candidate.accuracy<best.accuracy)best=candidate;
      if(candidate.accuracy<=35)finish(candidate);
     },error=>{
      const reasons:Record<number,string>={1:"Location permission was denied. Allow precise location for this website in Chrome site settings.",2:"Your device could not determine its location. Turn on GPS/location services and retry.",3:"Location request timed out. Move outdoors and retry."};
      finish(undefined,reasons[error.code]??"Unable to read your location. Please retry.");
     },{enableHighAccuracy:true,timeout:15000,maximumAge:0});
    });
   }else{
    const L=await import("expo-location");
    const permission=await L.requestForegroundPermissionsAsync();
    if(permission.status!=="granted"){setMessage("Location permission was denied. Enable precise location permission for Find My Bus in device settings.");return;}
    const p=await L.getCurrentPositionAsync({accuracy:L.Accuracy.High});
    const accuracy=p.coords.accuracy??9999;
    if(accuracy>100){setMessage("GPS accuracy is currently "+Math.round(accuracy)+" m. Turn on device GPS, enable precise location, and retry in an open area.");return;}
    fix={latitude:p.coords.latitude,longitude:p.coords.longitude,accuracy};
   }
   if(!fix)return;
   if(!Number.isFinite(fix.latitude)||!Number.isFinite(fix.longitude)||Math.abs(fix.latitude)>90||Math.abs(fix.longitude)>180){setMessage("The device returned invalid coordinates. Check location services and retry.");return;}
   setLocation(fix);
   setMessage("GPS fixed within about "+Math.round(fix.accuracy)+" m. Showing nearby stops using your device's fresh location.");
  }catch(error){setMessage(error instanceof Error?error.message:"Unable to get your location. Please check precise location settings and retry.");}
  finally{setLocating(false);}
 };
  return <ScreenContainer className="px-5" edges={["top","left","right"]}><ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{paddingBottom:32}}>
  <View className="flex-row items-center justify-between pt-2"><View><Text className="text-3xl font-black text-foreground">Nearby</Text><Text className="mt-1 text-sm text-muted">Find the closest stop and the next scheduled buses.</Text></View><MaterialIcons name="my-location" size={24} color={colors.primary}/></View>
  <Card className="mt-5"><View className="flex-row items-center gap-2"><MaterialIcons name="location-on" size={18} color={colors.primary}/><Text className="flex-1 text-sm font-bold text-foreground">{location?"Your location is active":"Location permission is required"}</Text></View><Pressable disabled={locating} onPress={()=>void locate()} style={{backgroundColor:colors.primary,opacity:locating ? 0.65 : 1}} className="mt-3 rounded-xl py-3"><Text className="text-center font-black text-white">{locating?"Finding your location…":location?"Refresh my location":"Use my location"}</Text></Pressable><Text className="mt-2 text-xs leading-5 text-muted">{message}</Text></Card>
  {location&&nearest?<>
   <View className="mt-6"><SectionTitle title="Your nearest bus stop"/><Pressable onPress={()=>router.push("/stop/"+encodeURIComponent(nearest.stop.id))}><Card><View className="flex-row items-center"><MaterialIcons name="place" size={25} color={colors.primary}/><View className="ml-3 flex-1"><Text className="font-black text-foreground">{nearest.stop.name.replace(/Padil Junction/gi,"Padil")}</Text><Text className="mt-1 text-xs text-muted">{Math.round(nearest.distance*1000)} metres away · {nearest.stop.area}</Text></View><MaterialIcons name="chevron-right" size={21} color={colors.muted}/></View></Card></Pressable></View>
   <View className="mt-6"><View className="mb-3 flex-row items-center justify-between"><Text className="text-xl font-black text-foreground">Next buses at this stop</Text><StatusPill label={arrivals.length+" scheduled"} tone="muted"/></View>
    {arrivals.length?arrivals.slice(0,10).map(item=>{const bus=buses.find(b=>b.id===item.busId);const live=!!bus?.gpsLive&&!bus.gpsOffRoute&&now-bus.lastUpdated<45000;return <Card key={item.tripId} className="mb-3"><View className="flex-row items-center"><MaterialIcons name="directions-bus" size={23} color={colors.primary}/><View className="ml-3 flex-1"><Text className="font-black text-foreground">{item.busId}</Text><Text className="mt-1 text-xs text-muted">{item.routeLabel} · {item.direction}</Text><Text className="mt-1 text-xs text-muted">{item.stopName} · {item.time}</Text></View><View className="items-end"><Text className="font-black text-foreground">{item.minutes===0?"Now":item.minutes+" min"}</Text><StatusPill label={live?"LIVE GPS":"SCHEDULED"} tone={live?"success":"muted"}/></View></View><Pressable disabled={!bus} onPress={()=>router.push("/bus/"+encodeURIComponent(item.busId))} style={{backgroundColor:bus?colors.primary:colors.surfaceAlt}} className="mt-3 rounded-xl py-2.5"><Text style={{color:bus?"#fff":colors.muted}} className="text-center text-xs font-black">{bus?"Track this bus":"Live tracking not available yet"}</Text></Pressable></Card>; }):<EmptyState icon="schedule" title="No more scheduled buses today" message={"No published trip has a future stop time for "+nearest.stop.name+". Check another nearby stop or the route timetable."}/>}
   </View>
   <View className="mt-6"><SectionTitle title="Live buses near you"/>{liveNear.length?liveNear.map(({bus,distance})=><Pressable key={bus.id} onPress={()=>router.push("/bus/"+encodeURIComponent(bus.id))}><Card className="mb-3"><View className="flex-row items-center"><MaterialIcons name="gps-fixed" size={22} color={colors.success}/><View className="ml-3 flex-1"><Text className="font-black text-foreground">{bus.id}</Text><Text className="mt-1 text-xs text-muted">{Math.round(distance*1000)} m away · {bus.currentStop} → {bus.nextStop}</Text></View><StatusPill label="LIVE" tone="success"/></View></Card></Pressable>):<Text className="text-sm text-muted">No buses are sharing a recent GPS position near you. Scheduled arrivals above are still shown.</Text>}</View>
   <View className="mt-6"><SectionTitle title="Other nearby stops"/><View className="gap-3">{nearbyStops.slice(1).map(({stop,distance})=><Pressable key={stop.id} onPress={()=>router.push("/stop/"+encodeURIComponent(stop.id))}><Card><View className="flex-row items-center"><MaterialIcons name="place" size={21} color={colors.primary}/><View className="ml-3 flex-1"><Text className="font-black text-foreground">{stop.name.replace(/Padil Junction/gi,"Padil")}</Text><Text className="mt-1 text-xs text-muted">{Math.round(distance*1000)} m · {stop.area}</Text></View><MaterialIcons name="chevron-right" size={20} color={colors.muted}/></View></Card></Pressable>)}</View></View>
  </>:location?<EmptyState title="No configured stops found nearby" message="There are no stops with verified coordinates in the current stop list. Ask Admin to add the nearby stop coordinates."/>:<View className="mt-6"><EmptyState icon="location-off" title="Share location to continue" message="Nearby stops and scheduled arrivals will be calculated from your actual device location. No demo location is used."/></View>}
 </ScrollView></ScreenContainer>;
}
