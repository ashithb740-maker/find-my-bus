import {MaterialIcons}from"@expo/vector-icons";
import{router}from"expo-router";
import React,{useEffect,useRef,useState}from"react";
import{Platform,Pressable,ScrollView,Text,View}from"react-native";
import*as Notifications from"expo-notifications";
import{ScreenContainer}from"@/components/screen-container";
import{Card,EmptyState,PrimaryButton,ScreenHeader,StatusPill}from"@/components/transport-ui";
import{useColors}from"@/hooks/use-colors";
import{useAppState}from"@/lib/app-state";
Notifications.setNotificationHandler({handleNotification:async()=>({shouldShowAlert:true,shouldShowBanner:true,shouldShowList:true,shouldPlaySound:true,shouldSetBadge:false})});
function normalize(v:string){return v.trim().toLowerCase().replace(/padil junction/g,"padil").replace(/[^a-z0-9]/g,"");}
function clockMinutes(v:string){const m=v.trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)?$/i);if(!m)return null;let h=Number(m[1])%12;if(m[3]?.toUpperCase()==="PM")h+=12;return h*60+Number(m[2]);}
function minutesUntil(v:string,now:Date){const target=clockMinutes(v);if(target===null)return null;const current=now.getHours()*60+now.getMinutes();let diff=target-current;if(diff<0)diff+=1440;return diff;}
export default function AlertsScreen(){
 const c=useColors(),{alerts,buses,trips,removeAlert}=useAppState();
 const[enabled,setEnabled]=useState(false),[message,setMessage]=useState("Enable notifications to receive scheduled and live arrival alerts while this page is active."),[now,setNow]=useState(new Date());
 const sent=useRef(new Set<string>());
 const enable=async()=>{
  try{
   if(Platform.OS==="web"){
    if(!("Notification"in globalThis)){setMessage("This browser does not support web notifications.");return;}
    const permission=await globalThis.Notification.requestPermission();
    setEnabled(permission==="granted");setMessage(permission==="granted"?"Notifications enabled. Keep this page open for scheduled and live arrival checks.":"Notification permission was not granted.");
   }else{
    const current=await Notifications.getPermissionsAsync();
    const permission=current.granted?current:await Notifications.requestPermissionsAsync();
    setEnabled(!!permission.granted);setMessage(permission.granted?"Notifications enabled. Keep the app active for scheduled and live arrival checks.":"Notification permission was not granted.");
   }
  }catch{setMessage("Unable to enable notifications on this device.");}
 };
 useEffect(()=>{const timer=setInterval(()=>setNow(new Date()),15000);return()=>clearInterval(timer);},[]);
 useEffect(()=>{
  if(!enabled)return;
  const notify=(key:string,title:string,body:string,data:Record<string,string>)=>{
   if(sent.current.has(key))return;
   sent.current.add(key);
   if(Platform.OS==="web"){if(globalThis.Notification?.permission==="granted")new globalThis.Notification(title,{body,tag:key});}
   else void Notifications.scheduleNotificationAsync({content:{title,body,data},trigger:null});
  };
  for(const alert of alerts){
   if(!alert.enabled)continue;
   const bus=buses.find(b=>b.id===alert.busId);
   const live=!!bus?.gpsLive&&!bus.gpsOffRoute&&Date.now()-bus.lastUpdated<45000;
   if(live&&normalize(bus!.nextStop)===normalize(alert.stopName)&&bus!.eta<=alert.threshold){
    notify("live:"+alert.id,"Your bus is approaching",alert.busId+" is about "+bus!.eta+" minute(s) from "+alert.stopName+".",{busId:alert.busId,stopName:alert.stopName,type:"live-arrival"});
    continue;
   }
   const nowMinutes=now.getHours()*60+now.getMinutes();
   const candidates=trips.flatMap(trip=>{
    if(trip.busId!==alert.busId)return [];
    const match=trip.stopTimes?.find(s=>normalize(s.stopName)===normalize(alert.stopName));
    const time=match?.time??(normalize(trip.fromStop)===normalize(alert.stopName)?trip.departureTime:null);
    if(!time)return [];
    const target=clockMinutes(time);if(target===null)return [];
    let diff=target-nowMinutes;if(diff<0)diff+=1440;
    return diff<=alert.threshold?[{trip,time,diff}]:[];
   }).sort((a,b)=>a.diff-b.diff);
   const next=candidates[0];
   if(next&&next.diff<=alert.threshold){
    const dayKey=now.toISOString().slice(0,10);
    notify("scheduled:"+alert.id+":"+dayKey+":"+next.time,"Scheduled bus arrival",alert.busId+" is scheduled at "+alert.stopName+" at "+next.time+" (in about "+next.diff+" minute(s)).",{busId:alert.busId,stopName:alert.stopName,type:"scheduled-arrival"});
   }
  }
  for(const bus of buses){
   const baseKey="delay:"+bus.id;
   if(bus.status!=="DELAYED"||!bus.delayMinutes){for(const key of [...sent.current])if(key.startsWith(baseKey+":"))sent.current.delete(key);continue;}
   if(!bus.gpsLive||bus.gpsOffRoute||Date.now()-bus.lastUpdated>45000)continue;
   const delayBucket=Math.floor(bus.delayMinutes/5)*5;
   const key=baseKey+":"+delayBucket;
   if(sent.current.has(key))continue;
   notify(key,"⚠️ Bus running late",bus.id+" is approximately "+bus.delayMinutes+" minutes behind its timetable. Next stop: "+bus.nextStop+". Estimated arrival: "+bus.eta+" minute(s).",{busId:bus.id,type:"delay",delayMinutes:String(bus.delayMinutes)});
  }
 },[enabled,alerts,buses,trips,now]);
 const liveCount=alerts.filter(a=>buses.some(b=>b.id===a.busId&&b.gpsLive&&!b.gpsOffRoute&&Date.now()-b.lastUpdated<45000)).length;
 return <ScreenContainer className="px-5" edges={["top","left","right"]}><ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{paddingBottom:32}}><ScreenHeader title="Arrival alerts" subtitle="Scheduled-time and live GPS notifications"/>
 <Card style={{backgroundColor:c.primary}}><View className="flex-row items-center gap-3"><MaterialIcons name="notifications-active" size={26} color="#fff"/><View className="flex-1"><Text className="font-black text-white">Bus arrival notifications</Text><Text className="mt-1 text-xs leading-4 text-white/80">Get an alert shortly before your selected bus reaches your stop, using its published time or recent driver GPS.</Text></View></View><PrimaryButton title={enabled?"Notifications enabled":"Enable notifications"} icon="notifications" variant="soft" onPress={()=>void enable()} style={{marginTop:14,backgroundColor:"#fff"}}/></Card>
 <Text className="mt-3 text-xs text-muted">{message}</Text>
 <View className="mt-6"><View className="mb-3 flex-row items-center justify-between"><Text className="text-xl font-black text-foreground">Your alerts</Text><StatusPill label={alerts.length+" saved"} tone="success"/></View>
 {alerts.length?alerts.map(alert=>{const bus=buses.find(b=>b.id===alert.busId),live=!!bus?.gpsLive&&!bus.gpsOffRoute&&Date.now()-bus.lastUpdated<45000;const next=trips.filter(t=>t.busId===alert.busId).flatMap(t=>{const s=t.stopTimes?.find(x=>normalize(x.stopName)===normalize(alert.stopName));const time=s?.time??(normalize(t.fromStop)===normalize(alert.stopName)?t.departureTime:null);return time?[{time,diff:minutesUntil(time,now)}]:[];}).filter(x=>x.diff!==null).sort((a,b)=>(a.diff??99999)-(b.diff??99999))[0];return <Card key={alert.id} className="mb-3"><View className="flex-row items-start"><MaterialIcons name="notifications" size={22} color={c.primary}/><View className="ml-3 flex-1"><Text className="font-black text-foreground">{alert.busId} · {alert.stopName.replace(/Padil Junction/gi,"Padil")}</Text><Text className="mt-1 text-xs text-muted">Alert threshold: {alert.threshold} minutes</Text><Text style={{color:live?c.success:c.warning}} className="mt-2 text-xs font-bold">{live?"Recent driver GPS available":next?"Next scheduled time: "+next.time:"Waiting for the next published trip"}</Text>{live?<Text className="mt-1 text-xs text-muted">Next stop: {bus?.nextStop} · ETA {bus?.eta} min</Text>:null}</View><Pressable onPress={()=>removeAlert(alert.id)}><MaterialIcons name="close" size={20} color={c.muted}/></Pressable></View><Pressable onPress={()=>router.push("/bus/"+encodeURIComponent(alert.busId))} className="mt-3 rounded-xl py-2.5" style={{backgroundColor:c.surfaceAlt}}><Text className="text-center text-xs font-black" style={{color:c.primary}}>Open bus tracking</Text></Pressable></Card>}) : <EmptyState icon="notifications-none" title="No alerts saved" message="Open a bus tracking page or stop page and select Set arrival alert to save one."/>}</View>
 <View className="mt-5"><Text className="mb-2 text-xl font-black text-foreground">How alerts work</Text><Card><Text className="font-bold text-foreground">Scheduled and live alerts</Text><Text className="mt-1 text-xs leading-5 text-muted">Scheduled alerts use the exact stop time saved in the timetable and trigger when the bus is within your alert window. Live alerts use recent driver GPS and ETA. Keep this page open for checks. Background push delivery requires a configured push service and is not active yet.</Text><Text className="mt-3 text-xs font-bold text-muted">{liveCount} saved alert(s) currently have recent GPS data.</Text></Card></View>
 <PrimaryButton title="Track a bus" icon="gps-fixed" onPress={()=>router.push("/(tabs)/track")} style={{marginTop:20}}/>
 </ScrollView></ScreenContainer>;
}
