import { MaterialIcons } from "@expo/vector-icons";
import React, { useMemo, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { ScreenContainer } from "@/components/screen-container";
import { Card, ScreenHeader } from "@/components/transport-ui";
import { useColors } from "@/hooks/use-colors";
import { useAppState } from "@/lib/app-state";
import type { Route } from "@/lib/transport-data";
export default function FareScreen(){
 const colors=useColors(),{routes}=useAppState();
 const [routeId,setRouteId]=useState("61K"),[from,setFrom]=useState("Lalbagh"),[to,setTo]=useState("Padil");
 const route=routes.find(r=>r.id===routeId)??routes[0];
 const names=route?.stopNames??[];
 const fromIndex=names.findIndex(n=>n.toLowerCase()===from.toLowerCase()),toIndex=names.findIndex(n=>n.toLowerCase()===to.toLowerCase());
 const stops=Math.abs(toIndex-fromIndex),fare=route&&names.length>1&&fromIndex>=0&&toIndex>=0&&fromIndex!==toIndex?Math.max(5,Math.round(route.fare/(names.length-1)*stops)):null;
 const choose=(which:"from"|"to",name:string)=>which==="from"?setFrom(name):setTo(name);
 return <ScreenContainer className="px-5" edges={["top","left","right"]}><ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{paddingBottom:32}}><ScreenHeader title="Fare calculator" subtitle="Estimate a trip fare from the selected route and stops"/>
 {routes.length?<><ScrollView horizontal showsHorizontalScrollIndicator={false} className="mb-4"><View className="flex-row gap-2">{routes.map(r=><Pressable key={r.id} onPress={()=>{setRouteId(r.id);setFrom(r.stopNames[0]??"");setTo(r.stopNames[r.stopNames.length-1]??"");}} style={{backgroundColor:r.id===(route?.id)?colors.primary:colors.surface,borderColor:colors.border}} className="rounded-full border px-4 py-3"><Text style={{color:r.id===route?.id?"#fff":colors.foreground}} className="text-xs font-black">{r.label}</Text></Pressable>)}</View></ScrollView>
 {route?<Card><Text className="mb-3 text-sm font-black text-foreground">Starting stop</Text><ScrollView horizontal showsHorizontalScrollIndicator={false}><View className="flex-row gap-2">{names.map(n=><Pressable key={"f"+n} onPress={()=>choose("from",n)} style={{backgroundColor:from===n?colors.primary:colors.surfaceAlt}} className="rounded-full px-3 py-2"><Text style={{color:from===n?"#fff":colors.foreground}} className="text-xs font-bold">{n.replace(/Padil Junction/gi,"Padil")}</Text></Pressable>)}</View></ScrollView>
 <Text className="mb-3 mt-5 text-sm font-black text-foreground">Destination stop</Text><ScrollView horizontal showsHorizontalScrollIndicator={false}><View className="flex-row gap-2">{names.map(n=><Pressable key={"t"+n} onPress={()=>choose("to",n)} style={{backgroundColor:to===n?colors.primary:colors.surfaceAlt}} className="rounded-full px-3 py-2"><Text style={{color:to===n?"#fff":colors.foreground}} className="text-xs font-bold">{n.replace(/Padil Junction/gi,"Padil")}</Text></Pressable>)}</View></ScrollView>
 </Card>:null}
 <View style={{backgroundColor:colors.primary}} className="mt-5 items-center rounded-[28px] p-7"><MaterialIcons name="currency-rupee" size={32} color="#fff"/><Text className="mt-3 text-xs font-bold uppercase tracking-widest text-white/80">Estimated fare</Text><Text className="mt-1 text-5xl font-black text-white">{fare===null?"—":"₹"+fare}</Text><Text className="mt-2 text-center text-sm text-white/80">{from.replace(/Padil Junction/gi,"Padil")} → {to.replace(/Padil Junction/gi,"Padil")}</Text></View>
 <Text className="mt-4 text-xs leading-5 text-muted">This is an indicative estimate calculated from the route's configured fare and the number of stop segments. It is not an official fare quotation.</Text></>:<Card><Text className="font-bold text-foreground">No routes are published yet.</Text><Text className="mt-1 text-xs text-muted">The fare calculator will become available when Admin publishes routes.</Text></Card>}
 </ScrollView></ScreenContainer>;
}
