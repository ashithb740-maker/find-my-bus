import {MaterialIcons} from "@expo/vector-icons";
import {router,useLocalSearchParams} from "expo-router";
import React,{useMemo}from"react";
import{Pressable,ScrollView,Text,View}from"react-native";
import{ScreenContainer}from"@/components/screen-container";
import{BusMap}from"@/components/bus-map";
import{Card,EmptyState,IconButton,PrimaryButton,ScreenHeader,StatusPill}from"@/components/transport-ui";
import{useColors}from"@/hooks/use-colors";
import{useAppState}from"@/lib/app-state";
import{getStop,slug}from"@/lib/transport-data";
export default function StopDetailScreen(){
 const p=useLocalSearchParams<{id:string}>(),id=String(p.id||""),c=useColors(),{buses,routes,savedStops,toggleSaved,addAlert}=useAppState();
 const stop=useMemo(()=>{const fixed=getStop(id);if(fixed)return fixed;for(const route of routes){const found=(route.routeStops||[]).find(s=>slug(s.name)===id);if(found)return{id:slug(found.name),name:found.name,area:route.label,latitude:found.latitude,longitude:found.longitude,facilities:[]};}return undefined;},[id,routes]);
 const arrivals=buses.filter(b=>b.gpsLive&&!b.gpsOffRoute&&Date.now()-b.lastUpdated<45000&&(b.nextStop.toLowerCase()===stop?.name.toLowerCase()||b.currentStop.toLowerCase()===stop?.name.toLowerCase()));
 const served=routes.filter(r=>r.stopNames.some(n=>n.toLowerCase()===stop?.name.toLowerCase())||(r.routeStops||[]).some(s=>s.name.toLowerCase()===stop?.name.toLowerCase()));
 if(!stop)return <ScreenContainer className="px-5"><ScreenHeader title="Bus stop not found"/><EmptyState title="This stop is not configured" message="Search again or ask Admin to add this stop to a published route."/></ScreenContainer>;
 const saved=savedStops.includes(stop.id);
 return <ScreenContainer className="px-5" edges={["top","left","right"]}><ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{paddingBottom:32}}><ScreenHeader title={stop.name} subtitle={stop.area} right={<IconButton icon={saved?"favorite":"favorite-border"} color={saved?c.error:c.muted} onPress={()=>toggleSaved("stop",stop.id)}/>}/><View className="flex-row items-center gap-2"><StatusPill label="BUS STOP" tone="success"/><Text className="text-xs text-muted">{stop.facilities.join(" · ")||"Route stop"}</Text></View><View className="mt-4"><BusMap buses={arrivals}/></View><View className="mt-6"><Text className="mb-3 text-xl font-black text-foreground">Live arrivals</Text>{arrivals.length?arrivals.map(bus=><Pressable key={bus.id} onPress={()=>router.push("/bus/"+encodeURIComponent(bus.id))}><Card className="mb-3"><View className="flex-row items-center"><MaterialIcons name="directions-bus" size={22} color={c.primary}/><View className="ml-3 flex-1"><Text className="font-black text-foreground">{bus.id}</Text><Text className="mt-1 text-xs text-muted">{bus.currentStop} → {bus.nextStop}</Text></View><View className="items-end"><Text className="font-black text-foreground">{bus.eta} min</Text><Text className="text-[10px] text-muted">GPS estimate</Text></View></View></Card></Pressable>):<EmptyState title="No confirmed live arrival" message="Only recent driver GPS updates are displayed here. Check the published timetable for scheduled departures."/ >}</View>
 <View className="mt-6"><Text className="mb-3 text-xl font-black text-foreground">Routes serving this stop</Text>{served.length?served.map(route=><Pressable key={route.id} onPress={()=>router.push("/route/"+encodeURIComponent(route.id))}><Card className="mb-2"><Text className="font-black text-foreground">{route.label}: {route.origin} ↔ {route.destination}</Text></Card></Pressable>):<Text className="text-sm text-muted">No published routes include this stop.</Text>}</View>
 <View className="mt-6 flex-row gap-3"><PrimaryButton title="Set arrival alert" icon="notifications-active" onPress={()=>{if(arrivals.length)addAlert(arrivals[0].id,stop.name);else setTimeout(()=>{},0);router.push("/alerts?stop="+encodeURIComponent(stop.name));}} style={{flex:1}}/><PrimaryButton title="Timetable" icon="schedule" variant="soft" onPress={()=>router.push("/timetable")} style={{flex:1}}/></View>
 </ScrollView></ScreenContainer>;
}