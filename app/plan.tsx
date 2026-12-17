import { MaterialIcons } from "@expo/vector-icons";
import { router, useLocalSearchParams } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { ScreenContainer } from "@/components/screen-container";
import { Card, PrimaryButton, ScreenHeader, StatusPill } from "@/components/transport-ui";
import { useColors } from "@/hooks/use-colors";
import { planJourney } from "@/lib/transport-data";
import { useAppState } from "@/lib/app-state";

const TIME_WINDOWS = [
  { label: "Within 30 min", minutes: 30 },
  { label: "Within 1 hour", minutes: 60 },
  { label: "Within 2 hours", minutes: 120 },
  { label: "Within 3 hours", minutes: 180 },
  { label: "Within 4 hours", minutes: 240 },
  { label: "Within 5 hours", minutes: 300 },
  { label: "Within 6 hours", minutes: 360 },
  { label: "Within 7 hours", minutes: 420 },
  { label: "Within 8 hours", minutes: 480 },
];

function parseClock(value: string) {
  const match = value.trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)?$/i);
  if (!match) return null;
  let hour = Number(match[1]);
  const minute = Number(match[2]);
  if (minute > 59 || hour > 23) return null;
  if (match[3]) {
    hour %= 12;
    if (match[3].toUpperCase() === "PM") hour += 12;
  }
  return hour * 60 + minute;
}

function normalize(value: string) {
  return value.trim().toLowerCase().replace(/[.]/g, "").replace("subramanya", "subrahmanya").replace("uppinangadi", "uppinangady");
}

function getISTDayStart(now: number) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(new Date(now));
  const part = (type: string) => Number(parts.find(item => item.type === type)?.value ?? 0);
  return Date.UTC(part("year"), part("month") - 1, part("day")) - 330 * 60_000;
}

function getPassengerTimes(route: { stopNames: string[] }, trip: { direction: "FORWARD" | "REVERSE"; fromStop: string; toStop: string; departureTime: string; arrivalTime: string; stopTimes?: { stopName: string; time: string }[] }, from: string, to: string, now: number) {
  const tripStart = parseClock(trip.departureTime);
  const tripEnd = parseClock(trip.arrivalTime);
  if (tripStart === null || tripEnd === null) return null;
  const names = trip.direction === "REVERSE" ? [...route.stopNames].reverse() : route.stopNames;
  const find = (name: string) => names.findIndex(stop => normalize(stop) === normalize(name));
  const tripFrom = find(trip.fromStop), tripTo = find(trip.toStop);
  const passengerFrom = find(from), passengerTo = find(to);
  const fullDuration = (tripEnd - tripStart + 1440) % 1440;
  const exactTime = (name: string) => trip.stopTimes?.find(item => normalize(item.stopName) === normalize(name))?.time;
  const exactFrom = exactTime(from), exactTo = exactTime(to);
  if (exactFrom && exactTo) {
    const fromMinutes = parseClock(exactFrom), toMinutes = parseClock(exactTo);
    if (fromMinutes !== null && toMinutes !== null) {
      const istMidnight = getISTDayStart(now);
      let departureAt = istMidnight + fromMinutes * 60_000;
      if (departureAt < now - 60_000) departureAt += 24 * 60 * 60_000;
      return { departureAt, arrivalAt: departureAt + ((toMinutes - fromMinutes + 1440) % 1440) * 60_000 };
    }
  }
  let startFraction = 0, endFraction = 1;
  if (tripFrom >= 0 && tripTo >= 0 && passengerFrom >= 0 && passengerTo >= 0 && tripTo !== tripFrom) {
    const span = tripTo - tripFrom;
    startFraction = Math.max(0, Math.min(1, (passengerFrom - tripFrom) / span));
    endFraction = Math.max(0, Math.min(1, (passengerTo - tripFrom) / span));
    if (endFraction < startFraction) return null;
  }
  const istMidnight = getISTDayStart(now);
  let departureAt = istMidnight + (tripStart + fullDuration * startFraction) * 60_000;
  if (departureAt < now - 60_000) departureAt += 24 * 60 * 60_000;
  return { departureAt, arrivalAt: departureAt + fullDuration * (endFraction - startFraction) * 60_000 };
}

function formatTime(timestamp: number) {
  return new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit", hour12: true }).format(new Date(timestamp));
}

export default function PlanScreen() {
  const params = useLocalSearchParams<{ from?: string; to?: string }>();
  const c = useColors();
  const { routes, trips } = useAppState();
  const [from, setFrom] = useState(String(params.from ?? ""));
  const [to, setTo] = useState(String(params.to ?? ""));
  const [searched, setSearched] = useState(!!(params.from && params.to));
  const [timeWindow, setTimeWindow] = useState<number | "ALL" | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  const routeMatches = useMemo(() => searched ? planJourney(routes, trips, from, to) : [], [routes, trips, from, to, searched]);
  const results = useMemo(() => {
    if (timeWindow === null) return [];
    const now = nowMs;
    return routeMatches.map(match => {
      const times = getPassengerTimes(match.route, match.trip, from, to, now);
      return times ? { ...match, ...times } : null;
    }).filter((item): item is NonNullable<typeof item> => !!item && item.departureAt >= now && (timeWindow === "ALL" || item.departureAt <= now + timeWindow * 60_000))
      .sort((a, b) => a.departureAt - b.departureAt);
  }, [routeMatches, from, to, timeWindow, nowMs]);

  const submitSearch = () => {
    setTimeWindow(null);
    setSearched(true);
  };

  return (
    <ScreenContainer className="px-5" edges={["top", "left", "right"]}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 32 }}>
        <ScreenHeader title="Find buses" subtitle="Choose your stops and when you want to travel" />
        <Card>
          <Input value={from} set={setFrom} placeholder="From stop" />
          <View className="h-9 flex-row items-center justify-center">
            <View className="h-full w-px border-l border-dashed border-border" />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Swap starting point and destination"
              onPress={() => {
                setFrom(to);
                setTo(from);
                setTimeWindow(null);
                setSearched(false);
              }}
              style={{ backgroundColor: c.surface, borderColor: c.border }}
              className="absolute right-2 h-9 w-9 items-center justify-center rounded-full border"
            >
              <MaterialIcons name="swap-vert" size={22} color={c.primary} />
            </Pressable>
          </View>
          <Input value={to} set={setTo} placeholder="To stop" />
          <PrimaryButton title="Find buses" icon="search" onPress={submitSearch} style={{ marginTop: 14 }} />
        </Card>

        {searched && (
          <View className="mt-6">
            <Text className="text-lg font-black text-foreground">When do you want to travel?</Text>
            <Text className="mt-1 text-xs leading-5 text-muted">All timetable and arrival times use India Standard Time (IST). Availability refreshes automatically as time moves forward.</Text>
            <View className="mt-3 flex-row flex-wrap gap-2">
              {TIME_WINDOWS.map(option => {
                const selected = timeWindow === option.minutes;
                return (
                  <Pressable key={option.minutes} onPress={() => setTimeWindow(option.minutes)}
                    style={{ backgroundColor: selected ? c.primary : c.surface, borderColor: selected ? c.primary : c.border }}
                    className="rounded-full border px-3 py-2.5">
                    <Text style={{ color: selected ? "#FFFFFF" : c.foreground }} className="text-xs font-extrabold">{option.label}</Text>
                  </Pressable>
                );
              })}
              <Pressable
                key="show-all-buses"
                onPress={() => setTimeWindow("ALL")}
                style={{ backgroundColor: timeWindow === "ALL" ? c.primary : c.surface, borderColor: timeWindow === "ALL" ? c.primary : c.border }}
                className="rounded-full border px-3 py-2.5"
              >
                <Text style={{ color: timeWindow === "ALL" ? "#FFFFFF" : c.foreground }} className="text-xs font-extrabold">
                  Show all buses
                </Text>
              </Pressable>
            </View>
          </View>
        )}

        {searched && timeWindow !== null && (
          <>
            <View className="mt-7 flex-row items-center justify-between">
              <View>
                <Text className="text-xl font-black text-foreground">Available buses</Text>
                <Text className="text-xs text-muted">{from} → {to} · {timeWindow === "ALL" ? "all upcoming scheduled trips" : `next ${timeWindow === 30 ? "30 minutes" : `${timeWindow / 60} hour${timeWindow === 60 ? "" : "s"}`}`} · IST</Text>
              </View>
              <StatusPill label={`${results.length} found`} tone={results.length ? "success" : "warning"} />
            </View>
            <View className="mt-3 gap-4">
              {results.map(({ route, trip, stopCount, fare, departureAt, arrivalAt }) => {
                const names = trip.direction === "REVERSE" ? [...route.stopNames].reverse() : route.stopNames;
                const normalizeStop = (value: string) => normalize(value);
                const fromIndex = names.findIndex(name => normalizeStop(name) === normalizeStop(from));
                const toIndex = names.findIndex(name => normalizeStop(name) === normalizeStop(to));
                const segment = fromIndex >= 0 && toIndex >= 0 ? names.slice(Math.min(fromIndex, toIndex), Math.max(fromIndex, toIndex) + 1) : [from, to];
                const ordered = fromIndex <= toIndex ? segment : [...segment].reverse();
                return (
                  <Card key={trip.id}>
                    <View className="flex-row">
                      <View style={{ backgroundColor: c.primary }} className="mr-3 h-11 w-11 items-center justify-center rounded-xl">
                        <MaterialIcons name="directions-bus" size={23} color="#FFFFFF" />
                      </View>
                      <View className="flex-1">
                        <View className="flex-row items-center justify-between">
                          <Text className="font-black text-foreground">Bus {trip.busId}</Text>
                          <StatusPill label={trip.direction === "FORWARD" ? "→ FORWARD" : "← REVERSE"} tone="success" />
                        </View>
                        <Text className="mt-1 font-black text-foreground">Route {route.label}</Text>
                        <Text className="mt-1 text-xs text-muted">Your journey: {from} → {to} · {stopCount} stop segment{stopCount === 1 ? "" : "s"}</Text>
                        <View className="mt-4 flex-row justify-between">
                          <M label="Board" value={formatTime(departureAt)} />
                          <M label="Reach" value={formatTime(arrivalAt)} />
                          <M label="Stops" value={String(stopCount)} />
                          <M label="Fare" value={`₹${fare}`} />
                        </View>
                        <Pressable onPress={() => router.push({ pathname: "/bus/[id]", params: { id: trip.busId, from, to, routeStops: JSON.stringify(ordered), direction: trip.direction } } as never)}
                          style={{ backgroundColor: c.primarySoft }} className="mt-4 rounded-xl py-3">
                          <Text style={{ color: c.primary }} className="text-center font-black">Track this bus</Text>
                        </Pressable>
                      </View>
                    </View>
                  </Card>
                );
              })}
              {results.length === 0 && (
                <Card>
                  <Text className="text-center font-black text-foreground">No scheduled bus in this time window</Text>
                  <Text className="mt-2 text-center text-sm leading-5 text-muted">No upcoming trip matches these stops. Try Show all buses to see every upcoming scheduled service, or check the Admin timetable.</Text>
                </Card>
              )}
            </View>
          </>
        )}

        {searched && routeMatches.length === 0 && (
          <Card className="mt-6">
            <Text className="text-center font-black text-foreground">No direct route found</Text>
            <Text className="mt-2 text-center text-sm text-muted">There is no published trip covering both selected stops in this direction.</Text>
          </Card>
        )}
      </ScrollView>
    </ScreenContainer>
  );
}

function Input({ value, set, placeholder }: { value: string; set: (value: string) => void; placeholder: string }) {
  const c = useColors();
  return (
    <View style={{ borderColor: c.border }} className="flex-row items-center rounded-xl border px-3">
      <View style={{ backgroundColor: c.primary }} className="h-2.5 w-2.5 rounded-full" />
      <TextInput value={value} onChangeText={set} placeholder={placeholder} placeholderTextColor={c.muted} className="h-12 flex-1 pl-3 text-sm text-foreground" />
    </View>
  );
}

function M({ label, value }: { label: string; value: string }) {
  const c = useColors();
  return (
    <View>
      <Text className="text-[10px] font-bold text-muted">{label}</Text>
      <Text style={{ color: c.primary }} className="text-xs font-black">{value}</Text>
    </View>
  );
}
