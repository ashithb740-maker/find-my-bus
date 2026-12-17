import AsyncStorage from "@react-native-async-storage/async-storage";
import { Platform } from "react-native";
import * as Location from "expo-location";
import * as TaskManager from "expo-task-manager";


const TASK_NAME = "find-my-bus-driver-location";
const SESSION_KEY = "fmb-active-driver-gps";
let webWatchId: number | null = null;

type GpsSession = { busId: string; heading: number };
type LocationPayload = { latitude: number; longitude: number; speed?: number | null; heading?: number | null };

async function publishLocation(session: GpsSession, coords: LocationPayload) {
  const payload = {
    busId: session.busId,
    latitude: coords.latitude,
    longitude: coords.longitude,
    speed: Math.max(0, Math.round((coords.speed ?? 0) * 3.6)),
    heading: Math.round(coords.heading ?? session.heading),
  };
  // Web previews must talk to their own deployment API; APK builds use production.\n  const gpsApiUrl = Platform.OS === "web" && typeof window !== "undefined"\n    ? `${window.location.origin}/api/gps`\n    : "https://find--my--bus.vercel.app/api/gps";\n  const response = await fetch(gpsApiUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) { let message = "Could not send bus location to the live tracking service."; try { const result = await response.json(); if (typeof result?.error === "string") message = result.error; } catch {} throw new Error(message); }
}

// Task registration must happen at module scope so Android can invoke it while the UI is closed.
if (Platform.OS !== "web" && !TaskManager.isTaskDefined(TASK_NAME)) {
  TaskManager.defineTask(TASK_NAME, async ({ data, error }) => {
    if (error) return;
    const locations = (data as { locations?: Location.LocationObject[] } | undefined)?.locations;
    if (!locations?.length) return;
    const stored = await AsyncStorage.getItem(SESSION_KEY);
    if (!stored) return;
    const session = JSON.parse(stored) as GpsSession;
    const latest = locations[locations.length - 1];
    try {
      await publishLocation(session, {
        latitude: latest.coords.latitude,
        longitude: latest.coords.longitude,
        speed: latest.coords.speed,
        heading: latest.coords.heading,
      });
    } catch {
      // Keep the native location service alive; the next location event retries the upload.
    }
  });
}

export async function isDriverLocationTracking(): Promise<boolean> {
  if (Platform.OS === "web") return webWatchId !== null;
  return TaskManager.isTaskRegisteredAsync(TASK_NAME);
}

export async function startDriverLocationTracking(busId: string, heading: number): Promise<void> {
  const session: GpsSession = { busId, heading };

  if (Platform.OS === "web") {
    if (!globalThis.navigator?.geolocation) throw new Error("This browser does not support location sharing.");
    if (webWatchId !== null) globalThis.navigator.geolocation.clearWatch(webWatchId);
    await new Promise<void>((resolve, reject) => {
      let firstFix = true;
      let settled = false;
      const watchId = globalThis.navigator.geolocation.watchPosition(
        async (position) => {
          try {
            await publishLocation(session, {
              latitude: position.coords.latitude,
              longitude: position.coords.longitude,
              speed: position.coords.speed,
              heading: position.coords.heading,
            });
            if (firstFix && !settled) { settled = true; firstFix = false; resolve(); }
          } catch (error) {
            if (firstFix && !settled) {
              settled = true;
              globalThis.navigator.geolocation.clearWatch(watchId);
              webWatchId = null;
              reject(error instanceof Error ? error : new Error("Unable to publish GPS location."));
            }
          }
          firstFix = false;
        },
        (error) => {
          if (!settled) {
            settled = true;
            globalThis.navigator.geolocation.clearWatch(watchId);
            webWatchId = null;
            reject(new Error(error.code === 1
              ? "Location permission is blocked. Allow location access for this website in browser settings."
              : error.code === 2
                ? "Your phone could not determine its location. Turn on GPS and try again."
                : "GPS request timed out. Move to an open area and try again."));
          } else {
            console.warn("Driver GPS error:", error.message);
          }
        },
        { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 },
      );
      webWatchId = watchId;
    });
    return;
  }

  const foreground = await Location.requestForegroundPermissionsAsync();
  if (foreground.status !== "granted") throw new Error("Allow location access to start sharing your bus location.");

  const background = await Location.requestBackgroundPermissionsAsync();
  if (background.status !== "granted") {
    throw new Error("Allow Find My Bus location access all the time in Android Settings to keep GPS running when the app is minimized.");
  }

  await AsyncStorage.setItem(SESSION_KEY, JSON.stringify(session));
  if (await TaskManager.isTaskRegisteredAsync(TASK_NAME)) {
    await Location.stopLocationUpdatesAsync(TASK_NAME);
  }

  await Location.startLocationUpdatesAsync(TASK_NAME, {
    accuracy: Location.Accuracy.High,
    timeInterval: 5000,
    distanceInterval: 5,
    foregroundService: {
      notificationTitle: "Find My Bus — trip in progress",
      notificationBody: "Your bus location is being shared with passengers.",
      notificationColor: "#D92332",
    },
    pausesUpdatesAutomatically: false,
    showsBackgroundLocationIndicator: true,
  });
}

export async function stopDriverLocationTracking(): Promise<void> {
  if (Platform.OS === "web") {
    if (webWatchId !== null && globalThis.navigator?.geolocation) {
      globalThis.navigator.geolocation.clearWatch(webWatchId);
    }
    webWatchId = null;
    return;
  }
  if (await TaskManager.isTaskRegisteredAsync(TASK_NAME)) {
    await Location.stopLocationUpdatesAsync(TASK_NAME);
  }
  await AsyncStorage.removeItem(SESSION_KEY);
}
