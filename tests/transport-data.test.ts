import { describe, expect, it } from "vitest";
import { BUS_SEEDS, hydrateBus, planJourney, searchTransport, advanceBus, getRoute, progressFromCoordinates, getStop } from "../lib/transport-data";

describe("Find My Bus transport data", () => {
  it("hydrates a bus on its configured route with a next stop and ETA", () => {
    const bus = hydrateBus(BUS_SEEDS[0], 1_700_000_000_000);
    expect(bus.id).toBe("BUS-101");
    expect(bus.currentStop).toBeTruthy();
    expect(bus.nextStop).toBeTruthy();
    expect(bus.eta).toBeGreaterThan(0);
    expect(bus.latitude).toBeGreaterThan(12.8);
    expect(bus.longitude).toBeGreaterThan(74.7);
  });

  it("advances a moving bus along its route instead of teleporting randomly", () => {
    const before = hydrateBus({ ...BUS_SEEDS[0], progress: 0.2 }, 1_700_000_000_000);
    const after = advanceBus(before, 4);
    expect(after.progress).toBeGreaterThan(before.progress);
    expect(after.routeId).toBe(before.routeId);
    expect(after.lastUpdated).toBeGreaterThanOrEqual(before.lastUpdated);
  });

  it("keeps stopped buses stationary", () => {
    const stopped = hydrateBus({ ...BUS_SEEDS[0], status: "STOPPED", progress: 0.2 }, 1_700_000_000_000);
    const after = advanceBus(stopped, 4);
    expect(after.progress).toBe(stopped.progress);
    expect(after.speed).toBe(0);
  });

  it("finds buses, routes, and stops from one search interface", () => {
    const results = searchTransport("Udupi");
    expect(results.buses.some((bus) => bus.id === "BUS-101")).toBe(true);
    expect(results.routes.some((route) => route.destination === "Udupi")).toBe(true);
    expect(results.stops.some((stop) => stop.name === "Udupi")).toBe(true);
  });

  it("plans a direct Kottara to Surathkal journey with an estimated fare", () => {
    const results = planJourney("kottara", "surathkal");
    expect(results.length).toBeGreaterThan(0);
    expect(results[0].route.id).toBe("101");
    expect(results[0].stopCount).toBeGreaterThan(0);
    expect(results[0].fare).toBeGreaterThan(0);
  });

  it("keeps route stop references valid", () => {
    const route = getRoute("102");
    expect(route?.stopIds.length).toBeGreaterThan(3);
  });

  it("projects driver GPS coordinates onto the configured route", () => {
    const kottara = getStop("kottara");
    expect(kottara).toBeTruthy();
    const progress = progressFromCoordinates("101", kottara!.latitude, kottara!.longitude);
    expect(progress).toBeCloseTo(0.2, 1);
  });
});

describe("GPS route projection", () => {
  it("snaps GPS drift onto the configured road geometry", async () => {
    const { projectGpsToRoute } = await import("../lib/route-gps");
    const path = [
      { latitude: 12.8800, longitude: 74.8500 },
      { latitude: 12.8810, longitude: 74.8500 },
    ];
    const projected = projectGpsToRoute(
      { latitude: 12.8805, longitude: 74.8503 },
      path,
      120,
    );
    expect(projected).not.toBeNull();
    expect(projected!.longitude).toBeCloseTo(74.8500, 4);
    expect(projected!.latitude).toBeCloseTo(12.8805, 4);
  });

  it("rejects a GPS spike far away from the configured route", async () => {
    const { projectGpsToRoute } = await import("../lib/route-gps");
    const path = [
      { latitude: 12.8800, longitude: 74.8500 },
      { latitude: 12.8810, longitude: 74.8500 },
    ];
    expect(projectGpsToRoute(
      { latitude: 12.9000, longitude: 74.8700 },
      path,
      120,
    )).toBeNull();
  });
});


describe("live GPS versus demo movement", () => {
  it("does not overwrite a bus after real GPS has been received", async () => {
    const { advanceBus } = await import("../lib/transport-data");
    const liveBus = { id: "LIVE-1", routeId: "r1", vehicle: "LIVE-1", departureTime: "07:00", lastTripTime: "08:00", progress: 0.5, status: "ON TIME" as const, latitude: 12.87, longitude: 74.88, currentStop: "Padil", nextStop: "Pumpwell", eta: 5, speed: 20, heading: 90, lastUpdated: Date.now(), gpsSource: "LIVE" as const, gpsUpdatedAt: Date.now() };
    expect(advanceBus(liveBus)).toBe(liveBus);
  });
});
