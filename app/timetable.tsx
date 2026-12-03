import { MaterialIcons } from "@expo/vector-icons";
import { useLocalSearchParams, router } from "expo-router";
import React, { useMemo, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { ScreenContainer } from "@/components/screen-container";
import { Card, EmptyState, ScreenHeader, StatusPill } from "@/components/transport-ui";
import { useColors } from "@/hooks/use-colors";
import { useAppState } from "@/lib/app-state";

function uniqueConsecutive(values:string[]){return values.filter((value,index)=>index===0||value.trim().toLowerCase().replace(/padil junction/g,"padil")!==values[index-1].trim().toLowerCase().replace(/padil junction/g,"padil"));}
function timeMinutes(value:string){const m=value.trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)?$/i);if(!m)return Number.MAX_SAFE_INTEGER;let h=Number(m[1])%12;if(m[3]?.toUpperCase()==="PM")h+=12;return h*60+Number(m[2]);}
export default function TimetableScreen() {
 const params=useLocalSearchParams<{route?:string}>(),colors=useColors();
 const {routes,trips,buses}=useAppState();
 const [selected,setSelected]=useState(String(params.route||""));
 const activeRoute=routes.find(r=>r.id===selected)??routes[0];
 const scheduled=useMemo(()=>trips.filter(t=>!activeRoute||t.routeId===activeRoute.id).sort((a,b)=>timeMinutes(a.departureTime)-timeMinutes(b.departureTime)),[trips,activeRoute?.id]);
 const live=useMemo(()=>buses.filter(b=>(!activeRoute||b.routeId===activeRoute.id)&&b.gpsLive&&Date.now()-b.lastUpdated<45000),[buses,activeRoute?.id]);
 return <ScreenContainer className="px-5" edges={["top","left","right"]}><ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{paddingBottom:32}}>
 <ScreenHeader title="Timetable" subtitle="Admin-published departures and live bus status"/>
 {routes.length>0?<ScrollView horizontal showsHorizontalScrollIndicator={false} className="mb-4"><View className="flex-row gap-2">{routes.map(r=><Pressable key={r.id} onPress={()=>setSelected(r.id)} style={{backgroundColor:(activeRoute?.id===r.id)?colors.primary:colors.surface,borderColor:colors.border}} className="rounded-full border px-4 py-2.5"><Text style={{color:activeRoute?.id===r.id?"#fff":colors.foreground}} className="text-xs font-black">{r.label}</Text></Pressable>)}</View></ScrollView>:null}
 {activeRoute?<Card><Text className="text-lg font-black text-foreground">{activeRoute.origin.replace(/Padil Junction/gi,"Padil")} → {activeRoute.destination.replace(/Padil Junction/gi,"Padil")}</Text><Text className="mt-1 text-xs text-muted">Route {activeRoute.label} · {uniqueConsecutive(activeRoute.stopNames).map(name=>name.replace(/Padil Junction/gi,"Padil")).join(" → ")}</Text></Card>:<EmptyState icon="route" title="No published routes" message="Timetables will appear after the Admin creates routes and scheduled trips."/>}
 <View className="mt-6"><View className="mb-3 flex-row items-center justify-between"><Text className="text-xl font-black text-foreground">Scheduled trips</Text><StatusPill label={scheduled.length+" trips"} tone="muted"/></View>
 {scheduled.length?scheduled.map(t=><Pressable key={t.id} onPress={()=>router.push("/search?q="+encodeURIComponent(t.busId))}><Card className="mb-3"><View className="flex-row items-center"><MaterialIcons name="directions-bus" size={22} color={colors.primary}/><View className="ml-3 flex-1"><Text className="font-black text-foreground">{t.busId}</Text><Text className="mt-1 text-xs text-muted">{t.fromStop.replace(/Padil Junction/gi,"Padil")} → {t.toStop.replace(/Padil Junction/gi,"Padil")}</Text><Text className="mt-1 text-xs text-muted">{t.departureTime} – {t.arrivalTime}</Text>{t.stopTimes?.length?<View className="mt-3 border-t border-border pt-2">{t.stopTimes.map((stop,index)=><View key={t.id+"-"+index} className="flex-row justify-between py-1"><Text className="flex-1 pr-3 text-xs text-muted">{index+1}. {stop.stopName.replace(/Padil Junction/gi,"Padil")}</Text><Text className="text-xs font-bold text-foreground">{stop.time}</Text></View>)}</View>:null}</View><StatusPill label={t.direction} tone="success"/></View></Card></Pressable>):activeRoute?<EmptyState icon="schedule" title="No trips scheduled" message="The Admin has not published departures for this route yet."/>:null}
 </View>
 <View className="mt-5"><Text className="mb-3 text-xl font-black text-foreground">Live bus updates</Text>{live.length?live.map(b=><Pressable key={b.id} onPress={()=>router.push("/bus/"+encodeURIComponent(b.id))}><Card className="mb-3"><View className="flex-row items-center"><MaterialIcons name="gps-fixed" size={21} color={colors.primary}/><View className="ml-3 flex-1"><Text className="font-black text-foreground">{b.id}</Text><Text className="mt-1 text-xs text-muted">{b.currentStop} → {b.nextStop}</Text></View><View className="items-end"><Text className="font-black text-foreground">{b.eta} min</Text><Text className="text-[10px] text-muted">estimated</Text></View></View></Card></Pressable>):<EmptyState icon="gps-off" title="No live buses" message="Live status appears when an approved driver starts a trip and shares GPS. Scheduled times are shown separately above."/>}</View>
 <Text className="mt-5 text-center text-xs text-muted">Every published trip shows its stop-by-stop timings. Admin can edit any departure, arrival, or individual stop time.</Text>
 </ScrollView></ScreenContainer>;
}