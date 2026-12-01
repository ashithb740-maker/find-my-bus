import { MaterialIcons } from "@expo/vector-icons";
import { router, useLocalSearchParams } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { ScreenContainer } from "@/components/screen-container";
import { BusMap } from "@/components/bus-map";
import { Card, EmptyState, IconButton, PrimaryButton, RouteTimeline, ScreenHeader, StatusPill } from "@/components/transport-ui";
import { useColors } from "@/hooks/use-colors";
import { useAppState } from "@/lib/app-state";
import { getRoute, getStop } from "@/lib/transport-data";

const API_BASE_URL = (process.env.EXPO_PUBLIC_API_BASE_URL || "https://find-my-bus-api-8yqn.onrender.com").replace(/\/$/, "");

export default function BusDetailScreen() {
  const params = useLocalSearchParams<{ id?: string | string[]; from?: string | string[]; to?: string | string[]; routeStops?: string | string[]; direction?: string | string[] }>();
  const id = Array.isArray(params.id) ? params.id[0] : params.id;
  const from = Array.isArray(params.from) ? params.from[0] : params.from;
  const to = Array.isArray(params.to) ? params.to[0] : params.to;
  const routeStopsParam = Array.isArray(params.routeStops) ? params.routeStops[0] : params.routeStops;
  const routeStopNames = useMemo(() => { try { const parsed = routeStopsParam ? JSON.parse(routeStopsParam) : []; return Array.isArray(parsed) ? parsed.filter((name): name is string => typeof name === "string") : []; } catch { return []; } }, [routeStopsParam]);
  const colors = useColors();
  const { buses, routes, savedBuses, toggleSaved, addAlert, isOffline, updateBusTelemetry } = useAppState();
  const [gpsUpdatedAt, setGpsUpdatedAt] = useState<number | null>(null);
  useEffect(() => {
    if (!id) return;
    let active = true;
    const refresh = async () => {
      try {
        const response = await fetch(`${API_BASE_URL}/api/gps?busId=${encodeURIComponent(String(id))}`, { cache: "no-store" });
        if (!response.ok) return;
        const gps = await response.json();
        if (!active || !Number.isFinite(gps.latitude) || !Number.isFinite(gps.longitude)) return;
        updateBusTelemetry(String(id), { latitude: gps.latitude, longitude: gps.longitude, speed: Number(gps.speed) || 0, heading: Number(gps.heading) || 0, updatedAt: Number(gps.updatedAt) || Date.now(), offRoute: !!gps.offRoute, nearestStop: gps.nearestStop ?? null });
        setGpsUpdatedAt(Number(gps.updatedAt) || Date.now());
      } catch { /* Keep the last known location if temporarily offline. */ }
    };
    void refresh();
    const timer = setInterval(refresh, 5000);
    return () => { active = false; clearInterval(timer); };
  }, [id, updateBusTelemetry]);
  const bus = useMemo(() => id ? buses.find((item) => item.id.toLowerCase() === decodeURIComponent(id).toLowerCase()) : undefined, [buses, id]);
  if (!bus) return <ScreenContainer className="px-5" edges={["top", "left", "right"]}><ScreenHeader title="Bus tracking" subtitle="No active bus selected" /><View className="flex-1 justify-center"><EmptyState icon="directions-bus" title="No live bus yet" message="The selected bus could not be loaded. Go back to the journey results and try again, or ask the Administrator to check that the scheduled trip has a matching bus." /><PrimaryButton title="Back to live status" icon="arrow-back" variant="soft" onPress={() => router.replace("/(tabs)/track" as never)} style={{ marginTop: 16 }} /></View></ScreenContainer>;
  const gpsFresh = !!bus.gpsLive && Date.now() - bus.lastUpdated < 45000;
  const route = routes.find((item) => item.id === bus.routeId) ?? getRoute(bus.routeId);
  const canonicalRouteStops = route?.routeStops?.length ? route.routeStops.map((stop, index) => ({ id: `manual-${index}`, name: stop.name })) : (Array.isArray(route?.stopIds) ? route.stopIds : []).map((stopId) => getStop(stopId)).filter(Boolean) as { id: string; name: string }[];
  const routeStops = bus.direction === "REVERSE" ? [...canonicalRouteStops].reverse() : canonicalRouteStops;
  const isLalbaghPadilRoute = /lalbagh/i.test(bus.currentStop) || /lalbagh/i.test(bus.routeName ?? "") || /61k/i.test(bus.id);
  const canonicalDisplayStops = route?.routeStops?.length ? route.routeStops.map(stop => stop.name) : routeStopNames.length ? routeStopNames : route?.stopNames?.length ? route.stopNames : isLalbaghPadilRoute ? ["Lalbagh (KSRTC Bus Stand)", "Kadri Park", "KPT", "Nanthoor", "Mallikatte", "Bendoor", "Kankanady", "Pumpwell", "Padil"] : [];
  const displayRouteStops = bus.direction === "REVERSE" ? [...canonicalDisplayStops].reverse() : canonicalDisplayStops;
  const displayRouteLabel = route?.label || (isLalbaghPadilRoute ? "Lalbagh → Padil" : "");
  const saved = savedBuses.includes(bus.id);
  const progress = Math.round((Number.isFinite(bus.progress) ? bus.progress : 0) * 100);
  const trackingOffline = isOffline || !gpsFresh;
  return <ScreenContainer className="px-5" edges={["top", "left", "right"]}><ScrollView style={{flex:1,minHeight:0}} showsVerticalScrollIndicator contentContainerStyle={{ paddingBottom: 48, flexGrow: 1 }}><ScreenHeader title={bus.id} subtitle={bus.vehicle} right={<IconButton icon={saved ? "favorite" : "favorite-border"} color={saved ? colors.error : colors.muted} onPress={() => toggleSaved("bus", bus.id)} />} /><View className="flex-row items-center gap-2"><StatusPill label={trackingOffline ? "GPS UNAVAILABLE" : bus.status === "DELAYED" ? "DELAYED" : "LIVE"} tone={trackingOffline || bus.status === "DELAYED" ? "warning" : "success"} /><Text className="flex-1 text-sm text-muted">Route {displayRouteLabel} · {bus.direction === "REVERSE" ? (to || route?.destination || "Padil") : (from || route?.origin || (isLalbaghPadilRoute ? "Lalbagh" : ""))} → {bus.direction === "REVERSE" ? (from || route?.origin || "Lalbagh") : (to || route?.destination || (isLalbaghPadilRoute ? "Padil" : ""))}{gpsUpdatedAt ? ` · GPS updated ${Math.max(0, Math.round((Date.now() - gpsUpdatedAt) / 1000))}s ago` : " · Waiting for driver GPS"}</Text></View><Card className="mt-3"><View className="flex-row items-center justify-between"><View className="flex-1"><Text className="text-[10px] font-extrabold uppercase tracking-widest text-muted">GPS direction detected</Text><Text className="mt-1 text-lg font-black text-foreground">{!gpsFresh ? "WAITING FOR DRIVER GPS" : bus.direction === "REVERSE" ? "RETURN · PADIL → KSRTC" : "OUTBOUND · KSRTC → PADIL"}</Text><Text className="mt-1 text-xs text-muted">{gpsFresh ? "The stop list below follows the current GPS direction automatically." : "Direction will be detected after the driver starts sharing GPS."}</Text></View><View className="rounded-full bg-surfaceAlt p-3"><MaterialIcons name={bus.direction === "REVERSE" ? "south-west" : "north-east"} size={26} color={colors.primary} /></View></View></Card><View className="mt-4">{gpsFresh ? <BusMap buses={[bus]} selectedBusId={bus.id} routeStopNames={displayRouteStops} routePath={route?.routePath} routeStops={route?.routeStops} /> : <Card><Text className="font-black text-foreground">Waiting for live bus location</Text><Text className="mt-1 text-xs leading-5 text-muted">The map will show the bus only after the assigned driver starts a trip and sends GPS.</Text></Card>}</View><Card className="mt-4"><View className="flex-row items-center"><View className="flex-1"><Text className="text-xs font-bold uppercase tracking-wider text-muted">Current location</Text><Text className="mt-1 text-xl font-black text-foreground">{gpsFresh ? bus.currentStop : "Waiting for GPS"}</Text></View><MaterialIcons name="arrow-forward" size={22} color={colors.primary} /><View className="flex-1 items-end"><Text className="text-xs font-bold uppercase tracking-wider text-muted">Next stop</Text><Text className="mt-1 text-right text-xl font-black text-foreground">{gpsFresh ? bus.nextStop : "—"}</Text></View></View><View className="mt-5 flex-row justify-between border-t border-border pt-4"><Metric icon="schedule" label="ETA" value={`${bus.eta} min`} /><Metric icon="speed" label="Speed" value={`${bus.speed} km/h`} /><Metric icon="update" label="Updated" value={!gpsFresh ? "Unavailable" : bus.gpsOffRoute ? "Route exit" : "Live"} /></View></Card>{bus.gpsOffRoute ? <Card className="mt-4"><Text className="font-black text-foreground">Bus left its published route</Text><Text className="mt-1 text-xs text-muted">Passenger tracking is frozen at the last valid route position for driver privacy.</Text>{bus.nearestStop ? <Text className="mt-2 text-xs font-bold text-foreground">Last known nearby stop: {bus.nearestStop.name} ({bus.nearestStop.distanceMetres} m)</Text> : null}</Card> : null}<View className="mt-5"><View className="mb-2 flex-row items-center justify-between"><View><Text className="font-bold text-foreground">Route progress</Text><Text className="mt-1 text-xs text-muted">{bus.direction === "REVERSE" ? "Return journey · Padil → KSRTC" : "Outbound journey · KSRTC → Padil"}</Text></View><Text style={{ color: colors.primary }} className="font-black">{gpsFresh ? `${progress}% complete` : "Waiting for GPS"}</Text></View><View className="h-2 overflow-hidden rounded-full bg-surfaceAlt">{gpsFresh ? <View style={{ width: `${Math.max(5, progress)}%`, backgroundColor: colors.primary }} className="h-full rounded-full" /> : null}</View><View className="mt-2 flex-row justify-between"><Text className="text-xs text-muted">{from || route?.origin}</Text><Text className="text-xs text-muted">{to || route?.destination}</Text></View></View>{gpsFresh && routeStops.length ? <View className="mt-5"><RouteTimeline stops={routeStops} currentStop={bus.currentStop} nextStop={bus.nextStop} /></View> : null}<View className="mt-6 gap-3"><PrimaryButton title="Set arrival alert" icon="notifications-active" onPress={() => { if (gpsFresh && bus.nextStop) addAlert(bus.id, bus.nextStop); router.push("/alerts"); }} disabled={!gpsFresh} /><View className="flex-row gap-3"><PrimaryButton title="View route" icon="map" variant="soft" onPress={() => router.push(`/route/${bus.routeId}`)} style={{ flex: 1 }} /><PrimaryButton title="Seat layout" icon="event-seat" variant="outline" onPress={() => router.push(`/seats?busId=${encodeURIComponent(bus.id)}` as never)} style={{ flex: 1 }} /></View><PrimaryButton title="Share" icon="share" variant="outline" onPress={() => { const url = typeof window !== "undefined" ? window.location.href : `Find My Bus · ${bus.id}`; void import("react-native").then(({ Share }) => Share.share({ message: url })); }} /></View><Text className="mt-6 text-center text-xs leading-5 text-muted">Map marker and route timeline update together as the driver’s GPS position changes.</Text></ScrollView></ScreenContainer>;
}
function Metric({ icon, label, value }: { icon: keyof typeof MaterialIcons.glyphMap; label: string; value: string }) { const colors = useColors(); return <View className="flex-1 items-center"><MaterialIcons name={icon} size={18} color={colors.primary} /><Text className="mt-1 text-[10px] font-bold uppercase tracking-wide text-muted">{label}</Text><Text className="mt-0.5 text-sm font-black text-foreground">{value}</Text></View>; }
