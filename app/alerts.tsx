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
export default function AlertsScreen(){
 const c=useColors(),{alerts,buses,removeAlert}=useAppState();
 const[enabled,setEnabled]=useState(false),[message,setMessage]=useState("Enable notifications to receive alerts while this page is active.");
 const sent=useRef(new Set<string>());
 const enable=async()=>{
  try{
   if(Platform.OS==="web"){
    if(!("Notification"in globalThis)){setMessage("This browser does not support web notifications.");return;}
    const permission=await globalThis.Notification.requestPermission();
    setEnabled(permission==="granted");setMessage(permission==="granted"?"Notifications enabled. Keep Find My Bus open for live arrival checks.":"Notification permission was not granted.");
   }else{
    const current=await Notifications.getPermissionsAsync();
    const permission=current.granted?current:await Notifications.requestPermissionsAsync();
    setEnabled(!!permission.granted);setMessage(permission.granted?"Notifications enabled. Keep the app active for live arrival checks.":"Notification permission was not granted.");
   }
  }catch{setMessage("Unable to enable notifications on this device.");}
 };
 useEffect(()=>{
  if(!enabled)return;
  for(const alert of alerts){
   if(!alert.enabled)continue;
   const bus=buses.find(b=>b.id===alert.busId);
   if(!bus||!bus.gpsLive||bus.gpsOffRoute||Date.now()-bus.lastUpdated>45000)continue;
   const atStop=bus.nextStop.trim().toLowerCase()===alert.stopName.trim().toLowerCase();
   if(!atStop||bus.eta>alert.threshold)continue;
   const key=alert.id+":"+bus.lastUpdated;
   if(sent.current.has(key))continue;
   sent.current.add(key);
   const title=bus.eta<=1?"Your bus is arriving":"Your bus is approaching";
   const body=`${bus.id} is about ${bus.eta} minute(s) from ${alert.stopName}.`;
   if(Platform.OS==="web"){if(globalThis.Notification?.permission==="granted")new globalThis.Notification(title,{body,tag:alert.id});}
   else void Notifications.scheduleNotificationAsync({content:{title,body,data:{busId:bus.id,stopName:alert.stopName}},trigger:null});
  }
  for(const bus of buses){
   const key="delay:"+bus.id;
   if(bus.status!=="DELAYED"){sent.current.delete(key);continue;}
   if(!bus.gpsLive||bus.gpsOffRoute||Date.now()-bus.lastUpdated>45000||sent.current.has(key))continue;
   sent.current.add(key);
   const title="Bus delay update",body=`${bus.id} is running behind its published timetable. Check live tracking for the latest position.`;
   if(Platform.OS==="web"){if(globalThis.Notification?.permission==="granted")new globalThis.Notification(title,{body,tag:key});}
   else void Notifications.scheduleNotificationAsync({content:{title,body,data:{busId:bus.id,type:"delay"}},trigger:null});
  }
 },[enabled,alerts,buses]);
 const liveCount=alerts.filter(a=>buses.some(b=>b.id===a.busId&&b.gpsLive&&!b.gpsOffRoute&&Date.now()-b.lastUpdated<45000)).length;
 return <ScreenContainer className="px-5" edges={["top","left","right"]}><ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{paddingBottom:32}}><ScreenHeader title="Arrival alerts" subtitle="Notifications based on actual driver GPS"/>
 <Card style={{backgroundColor:c.primary}}><View className="flex-row items-center gap-3"><MaterialIcons name="notifications-active" size={26} color="#fff"/><View className="flex-1"><Text className="font-black text-white">Live arrival notifications</Text><Text className="mt-1 text-xs leading-4 text-white/80">Alerts trigger when a recent GPS update shows the selected bus approaching your chosen stop.</Text></View></View><PrimaryButton title={enabled?"Notifications enabled":"Enable notifications"} icon="notifications" variant="soft" onPress={()=>void enable()} style={{marginTop:14,backgroundColor:"#fff"}}/></Card>
 <Text className="mt-3 text-xs text-muted">{message}</Text>
 <View className="mt-6"><View className="mb-3 flex-row items-center justify-between"><Text className="text-xl font-black text-foreground">Your alerts</Text><StatusPill label={alerts.length+" saved"} tone="success"/></View>
 {alerts.length?alerts.map(alert=>{const bus=buses.find(b=>b.id===alert.busId),live=!!bus?.gpsLive&&!bus.gpsOffRoute&&Date.now()-bus.lastUpdated<45000;return <Card key={alert.id} className="mb-3"><View className="flex-row items-start"><MaterialIcons name="notifications" size={22} color={c.primary}/><View className="ml-3 flex-1"><Text className="font-black text-foreground">{alert.busId} · {alert.stopName}</Text><Text className="mt-1 text-xs text-muted">Alert threshold: {alert.threshold} minutes</Text><Text style={{color:live?c.success:c.warning}} className="mt-2 text-xs font-bold">{live?"Recent GPS available": "Waiting for recent driver GPS"}</Text>{live&&<Text className="mt-1 text-xs text-muted">Current next stop: {bus?.nextStop} · ETA {bus?.eta} min</Text>}</View><Pressable onPress={()=>removeAlert(alert.id)}><MaterialIcons name="close" size={20} color={c.muted}/></Pressable></View></Card>}) : <EmptyState icon="notifications-none" title="No alerts saved" message="Open a bus tracking page and select Set arrival alert to save one."/>}</View>
 <View className="mt-5"><Text className="mb-2 text-xl font-black text-foreground">Delay updates</Text><Card><Text className="font-bold text-foreground">Live GPS freshness</Text><Text className="mt-1 text-xs leading-5 text-muted">A bus is marked as unavailable when its driver GPS has not updated recently. A reliable delay estimate needs a published timetable and actual arrival observations; this page will not invent delay minutes.</Text><Text className="mt-3 text-xs font-bold text-muted">{liveCount} alert(s) currently have recent GPS data.</Text></Card></View>
 <PrimaryButton title="Track a bus" icon="gps-fixed" onPress={()=>router.push("/(tabs)/track")} style={{marginTop:20}}/>
 <Text className="mt-5 text-center text-xs leading-5 text-muted">Arrival checks run while Find My Bus is open. Background push delivery requires a configured push service and device registration; it is not claimed as active here.</Text>
 </ScrollView></ScreenContainer>;
}