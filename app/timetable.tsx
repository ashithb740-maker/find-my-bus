import { MaterialIcons } from "@expo/vector-icons";
import { useLocalSearchParams } from "expo-router";
import React, { useMemo, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { ScreenContainer } from "@/components/screen-container";
import { Card, ScreenHeader, StatusPill } from "@/components/transport-ui";
import { useColors } from "@/hooks/use-colors";
import { useAppState } from "@/lib/app-state";

export default function TimetableScreen() {
  const params = useLocalSearchParams<{ route?: string }>();
  const colors = useColors();
  const { routes, trips } = useAppState();
  const [selectedId, setSelectedId] = useState(String(params.route ?? ""));
  const route = routes.find((item) => item.id === selectedId) ?? routes[0];
  const scheduledTrips = useMemo(
    () => trips.filter((trip) => trip.routeId === route?.id).sort((a, b) => a.departureTime.localeCompare(b.departureTime)),
    [trips, route?.id],
  );

  return (
    <ScreenContainer className="px-5" edges={["top", "left", "right"]}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 30 }}>
        <ScreenHeader title="Timetable" subtitle="Admin-published scheduled trips" />
        {routes.length > 0 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} className="mb-5">
            <View className="flex-row gap-2">
              {routes.map((item) => (
                <Pressable key={item.id} onPress={() => setSelectedId(item.id)} style={{ backgroundColor: item.id === route?.id ? colors.primary : colors.surface }} className="rounded-full border border-border px-4 py-2.5">
                  <Text style={{ color: item.id === route?.id ? "#FFFFFF" : colors.foreground }} className="text-xs font-black">Route {item.label}</Text>
                </Pressable>
              ))}
            </View>
          </ScrollView>
        ) : null}
        {!route ? (
          <Card>
            <MaterialIcons name="schedule" size={28} color={colors.primary} />
            <Text className="mt-3 font-black text-foreground">No routes published yet</Text>
            <Text className="mt-1 text-sm leading-5 text-muted">The Admin must create a route and add its scheduled trips before timetable departures can appear here.</Text>
          </Card>
        ) : (
          <>
            <Card>
              <View className="flex-row items-center">
                <View style={{ backgroundColor: route.color }} className="mr-3 h-12 w-12 items-center justify-center rounded-2xl">
                  <Text className="text-lg font-black text-white">{route.label}</Text>
                </View>
                <View className="flex-1">
                  <Text className="text-lg font-black text-foreground">{route.origin} → {route.destination}</Text>
                  <Text className="mt-1 text-xs text-muted">{route.stopNames.length} stops · {route.frequency}</Text>
                </View>
              </View>
            </Card>
            <View className="mt-6">
              <View className="mb-3 flex-row items-center justify-between">
                <Text className="text-xl font-black text-foreground">Scheduled trips</Text>
                <StatusPill label={`${scheduledTrips.length} trips`} tone="muted" />
              </View>
              {scheduledTrips.length ? (
                <View className="gap-3">
                  {scheduledTrips.map((trip) => (
                    <Card key={trip.id}>
                      <View className="flex-row items-center">
                        <View className="flex-1">
                          <Text className="font-black text-foreground">{trip.busId}</Text>
                          <Text className="mt-1 text-xs text-muted">{trip.direction === "FORWARD" ? "Outbound" : "Return"} · {trip.fromStop} → {trip.toStop}</Text>
                        </View>
                        <View className="items-end">
                          <Text className="text-base font-black text-foreground">{trip.departureTime}</Text>
                          <Text className="mt-1 text-xs text-muted">Arrives {trip.arrivalTime}</Text>
                        </View>
                      </View>
                    </Card>
                  ))}
                </View>
              ) : (
                <Card><Text className="font-bold text-foreground">No trips scheduled for this route</Text><Text className="mt-1 text-sm text-muted">The Admin can add outbound and return trips in the Admin console.</Text></Card>
              )}
            </View>
          </>
        )}
        <View className="mt-6">
          <Text className="mb-3 text-xl font-black text-foreground">Live ETA</Text>
          <Card>
            <View className="flex-row items-center gap-3">
              <MaterialIcons name="info-outline" size={20} color={colors.primary} />
              <Text className="flex-1 text-sm leading-5 text-muted">Live arrival estimates are shown on each bus tracking page. Scheduled departure and arrival times above come from the Admin timetable.</Text>
            </View>
          </Card>
        </View>
      </ScrollView>
    </ScreenContainer>
  );
}
