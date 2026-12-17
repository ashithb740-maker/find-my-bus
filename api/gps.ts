import type { VercelRequest, VercelResponse } from "@vercel/node";
import { MongoClient } from "mongodb";

type Point = { latitude: number; longitude: number };
type StopPoint = Point & { name: string };
type PublicGps = {
  busId: string;
  latitude: number;
  longitude: number;
  speed: number;
  heading: number;
  updatedAt: number;
  offRoute: boolean;
  nearestStop: (StopPoint & { distanceMetres: number }) | null;
};
let clientPromise: Promise<MongoClient> | undefined;

function database() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI is not configured");
  if (!clientPromise) clientPromise = new MongoClient(uri).connect();
  return clientPromise.then((client) => client.db(process.env.MONGODB_DATABASE || "findmybus"));
}
function distanceMetres(a: Point, b: Point) {
  const rad = Math.PI / 180, x = (b.longitude - a.longitude) * rad * Math.cos((a.latitude + b.latitude) * rad / 2);
  const y = (b.latitude - a.latitude) * rad;
  return Math.hypot(x, y) * 6371000;
}
function projectToSegment(p: Point, a: Point, b: Point): Point {
  const latScale = 111320, lonScale = 111320 * Math.cos(p.latitude * Math.PI / 180);
  const ax = (a.longitude - p.longitude) * lonScale, ay = (a.latitude - p.latitude) * latScale;
  const bx = (b.longitude - p.longitude) * lonScale, by = (b.latitude - p.latitude) * latScale;
  const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)));
  return { latitude: p.latitude + (ay + t * dy) / latScale, longitude: p.longitude + (ax + t * dx) / lonScale };
}
const canonical61K: StopPoint[] = [
  { name: "Lalbagh", latitude: 12.88524, longitude: 74.84168 },
  { name: "Kadri Park", latitude: 12.882, longitude: 74.859 },
  { name: "KPT", latitude: 12.8912, longitude: 74.8594 },
  { name: "Nanthoor", latitude: 12.8888, longitude: 74.8662 },
  { name: "Mallikatte", latitude: 12.8798, longitude: 74.8642 },
  { name: "Bendoor", latitude: 12.88, longitude: 74.848 },
  { name: "Kankanady", latitude: 12.861, longitude: 74.855 },
  { name: "Pumpwell", latitude: 12.8625, longitude: 74.8705 },
  { name: "Padil", latitude: 12.8715, longitude: 74.8834 },
];
function getRouteStops(route: any): StopPoint[] {
  const saved = Array.isArray(route?.routeStops) ? route.routeStops.filter((s: any) =>
    typeof s?.name === "string" && Number.isFinite(Number(s.latitude)) && Number.isFinite(Number(s.longitude))
  ).map((s: any) => ({ name: s.name.replace(/Padil Junction/gi, "Padil"), latitude: Number(s.latitude), longitude: Number(s.longitude) })) : [];
  // Never substitute approximate hard-coded stop coordinates: they can move the
  // public marker to the wrong part of town. Only administrator-configured stops
  // are valid for privacy snapping.
  return saved.length >= 2 ? saved : [];
}
function protectLocation(raw: Point, route: any, speed: number, heading: number, busId: string): PublicGps | null {
  const stops = getRouteStops(route);
  if (stops.length < 2) return null;
  const path: Point[] = Array.isArray(route?.routePath)
    ? route.routePath.filter((p: any) => Number.isFinite(Number(p.latitude)) && Number.isFinite(Number(p.longitude))).map((p: any) => ({ latitude: Number(p.latitude), longitude: Number(p.longitude) }))
    : [];
  if (path.length < 2) return null;
  let closest = { point: stops[0] as Point, distance: Infinity };
  for (let i = 0; i < path.length - 1; i++) {
    const projected = projectToSegment(raw, path[i], path[i + 1]);
    const d = distanceMetres(raw, projected);
    if (d < closest.distance) closest = { point: projected, distance: d };
  }
  let nearest = stops[0], nearestDistance = distanceMetres(raw, stops[0]);
  for (const stop of stops.slice(1)) {
    const d = distanceMetres(raw, stop);
    if (d < nearestDistance) { nearest = stop; nearestDistance = d; }
  }
  const offRoute = closest.distance > 120;
  const publicPoint = offRoute ? nearest : closest.point;
  return {
    busId, latitude: publicPoint.latitude, longitude: publicPoint.longitude,
    speed: offRoute ? 0 : speed, heading, updatedAt: Date.now(), offRoute,
    nearestStop: offRoute ? { ...nearest, distanceMetres: Math.round(nearestDistance) } : null,
  };
}
export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader("Cache-Control", "no-store, max-age=0");
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  if (req.method === "OPTIONS") return res.status(204).end();
  try {
    const db = await database();
    const collection = db.collection<PublicGps>("live_gps");
    if (req.method === "GET") {
      const busId = String(req.query.busId || "").trim().toUpperCase();
      if (!busId) return res.status(400).json({ error: "busId is required" });
      const location = await collection.findOne({ busId }, { projection: { _id: 0 } });
      return location ? res.status(200).json(location) : res.status(404).json({ error: "No GPS update for this bus yet" });
    }
    if (req.method === "POST") {
      const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body;
      const busId = typeof body?.busId === "string" ? body.busId.trim().toUpperCase() : "";
      const latitude = Number(body?.latitude), longitude = Number(body?.longitude);
      const speed = Number(body?.speed), heading = Number(body?.heading);
      if (!busId || busId.length > 40 || !Number.isFinite(latitude) || latitude < -90 || latitude > 90 || !Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
        return res.status(400).json({ error: "Valid busId, latitude and longitude are required" });
      }
      const state = await db.collection("transport_state").findOne({ _id: "main" });
      const bus = state?.buses?.find((item: any) => String(item.id).trim().toUpperCase() === busId);
      if (!bus) return res.status(404).json({ error: "Bus is not configured in the transport system." });
      const route = state?.routes?.find((item: any) => item.id === bus.routeId);
      const safe = protectLocation({ latitude, longitude }, route, Number.isFinite(speed) ? Math.max(0, speed) : 0, Number.isFinite(heading) ? heading : 0, busId);
      if (!safe) return res.status(422).json({ error: "This bus route has no configured stop coordinates. Add route stops before enabling live tracking." });
      await collection.updateOne({ busId }, { $set: safe }, { upsert: true });
      return res.status(200).json({ ok: true, location: safe });
    }
    res.setHeader("Allow", "GET, POST, OPTIONS");
    return res.status(405).json({ error: "Method not allowed" });
  } catch (error) {
    console.error("[gps-api]", error);
    return res.status(503).json({ error: "GPS service unavailable. Check MongoDB environment configuration." });
  }
}