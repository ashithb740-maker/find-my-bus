import { MaterialIcons } from "@expo/vector-icons";
import { router } from "expo-router";
import React,{useEffect,useState}from"react";
import {Pressable,ScrollView,Text,View}from"react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {ScreenContainer}from"@/components/screen-container";
import{Card,SectionTitle}from"@/components/transport-ui";
import{useColors}from"@/hooks/use-colors";
import{useAppState}from"@/lib/app-state";
import{useThemeContext}from"@/lib/theme-provider";
type Language="English"|"Kannada"|"Hindi";
export default function MoreScreen(){
 const colors=useColors(),{colorScheme,setColorScheme}=useThemeContext();
 const{savedBuses,savedRoutes,savedStops,alerts,isOffline,setOffline}=useAppState();
 const[language,setLanguage]=useState<Language>("English");
 useEffect(()=>{AsyncStorage.getItem("find-my-bus-language").then(value=>{if(value==="English"||value==="Kannada"||value==="Hindi")setLanguage(value);}).catch(()=>{});},[]);
 const chooseLanguage=(value:Language)=>{setLanguage(value);AsyncStorage.setItem("find-my-bus-language",value).catch(()=>{});};
 return <ScreenContainer className="px-5" edges={["top","left","right"]}><ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{paddingBottom:30}}>
 <View className="pt-2"><Text className="text-3xl font-black text-foreground">More</Text><Text className="mt-1 text-sm text-muted">Passenger tools and app preferences.</Text></View>
 <Card style={{backgroundColor:colors.primary}} className="mt-5"><View className="flex-row items-center gap-3"><View className="h-11 w-11 items-center justify-center rounded-xl bg-white/15"><MaterialIcons name="directions-bus" size={22} color="#fff"/></View><View className="flex-1"><Text className="text-lg font-black text-white">Find My Bus</Text><Text className="mt-1 text-xs text-white/80">Browse routes, track buses, and plan trips.</Text></View><View className="rounded-full bg-white/15 px-2.5 py-1"><Text className="text-[10px] font-black text-white">PUBLIC</Text></View></View></Card>
 <View className="mt-6"><SectionTitle title="Passenger tools"/><View className="gap-3">
 <MoreRow icon="favorite" title="Saved items" subtitle={`${savedBuses.length} buses · ${savedRoutes.length} routes · ${savedStops.length} stops`} onPress={()=>router.push("/saved")}/>
 <MoreRow icon="notifications-active" title="Arrival alerts" subtitle={alerts.length?`${alerts.length} active alerts`:"Set bus arrival notifications"} onPress={()=>router.push("/alerts")}/>
 <MoreRow icon="schedule" title="Timetables" subtitle="Scheduled departures by route" onPress={()=>router.push("/timetable")}/>
 <MoreRow icon="currency-rupee" title="Fare calculator" subtitle="Choose stops and estimate a trip fare" onPress={()=>router.push("/fare")}/>
 <MoreRow icon="event-seat" title="Bus seating layout" subtitle="Explore seat positions in a typical bus" onPress={()=>router.push("/seats")}/>
 </View></View>
 <View className="mt-6"><SectionTitle title="App settings"/>
 <Card className="mb-3"><View className="flex-row items-center"><MaterialIcons name="language" size={21} color={colors.primary}/><View className="ml-3 flex-1"><Text className="font-black text-foreground">Language preference</Text><Text className="mt-1 text-xs text-muted">Selected: {language}</Text></View></View><View className="mt-3 flex-row gap-2">{(["English","Kannada","Hindi"] as Language[]).map(item=><Pressable key={item} onPress={()=>chooseLanguage(item)} style={{backgroundColor:language===item?colors.primary:colors.surfaceAlt}} className="flex-1 rounded-xl py-2.5"><Text style={{color:language===item?"#fff":colors.foreground}} className="text-center text-xs font-black">{item}</Text></Pressable>)}</View><Text className="mt-2 text-[10px] leading-4 text-muted">Your language preference is saved on this device. Full translation of every screen is not yet available.</Text></Card>
 <Card className="mb-3"><View className="flex-row items-center"><MaterialIcons name="dark-mode" size={21} color={colors.primary}/><View className="ml-3 flex-1"><Text className="font-black text-foreground">Theme</Text><Text className="mt-1 text-xs text-muted">Current: {colorScheme==="dark"?"Dark":"Light"}</Text></View></View><View className="mt-3 flex-row gap-2">{(["light","dark"] as const).map(item=><Pressable key={item} onPress={()=>setColorScheme(item)} style={{backgroundColor:colorScheme===item?colors.primary:colors.surfaceAlt}} className="flex-1 rounded-xl py-2.5"><Text style={{color:colorScheme===item?"#fff":colors.foreground}} className="text-center text-xs font-black">{item==="light"?"Light theme":"Dark theme"}</Text></Pressable>)}</View></Card>
 <MoreRow icon={isOffline?"cloud-off":"wifi"} title="Connection mode" subtitle={isOffline?"Offline — last known information":"Online mode"} onPress={()=>setOffline(!isOffline)}/>
 </View>
 <View className="mt-6"><SectionTitle title="Operations"/><Pressable onPress={()=>router.push("/admin-lock" as never)}><Card><View className="flex-row items-center"><View style={{backgroundColor:colors.warningSoft}} className="mr-3 h-11 w-11 items-center justify-center rounded-xl"><MaterialIcons name="lock" size={21} color={colors.warning}/></View><View className="flex-1"><Text className="font-black text-foreground">Admin access</Text><Text className="mt-1 text-xs text-muted">Restricted bus and fleet management</Text></View><MaterialIcons name="chevron-right" size={21} color={colors.muted}/></View></Card></Pressable></View>
 <Text className="mt-7 text-center text-xs leading-5 text-muted">No passenger profile or login is needed. Timetable estimates depend on the schedules published by Admin.</Text>
 </ScrollView></ScreenContainer>;
}
function MoreRow({icon,title,subtitle,onPress}:{icon:keyof typeof MaterialIcons.glyphMap;title:string;subtitle:string;onPress:()=>void}){const colors=useColors();return <Pressable onPress={onPress} className="flex-row items-center rounded-2xl bg-surface px-4 py-3"><View style={{backgroundColor:colors.surfaceAlt}} className="mr-3 h-10 w-10 items-center justify-center rounded-xl"><MaterialIcons name={icon} size={20} color={colors.primary}/></View><View className="flex-1"><Text className="font-bold text-foreground">{title}</Text><Text className="mt-1 text-xs text-muted">{subtitle}</Text></View><MaterialIcons name="chevron-right" size={21} color={colors.muted}/></Pressable>}
