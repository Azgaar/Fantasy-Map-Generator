import { describe, expect, it } from "vitest";
import type { ClimateInputs, Raster } from "@/types/climate";
import { Climate } from "./climate";
import { Koppen } from "./koppen";
import { CURRENTS } from "./parameters";
import { ClimateRaster } from "./raster";
import { Storms } from "./storms";
import { DEFAULT_WINDS, Winds } from "./winds";

const WIDTH = 720;
const INPUTS: ClimateInputs = {
  temperature: { equator: 27, northPole: -20, southPole: -25 },
  winds: DEFAULT_WINDS,
  monsoons: null, // the model places its own
  gyres: null
};
const BARE: ClimateInputs = { ...INPUTS, monsoons: [], gyres: [] }; // the prevailing winds alone

interface Scene {
  raster: Raster;
  at: (field: Float32Array, lon: number, lat: number) => number;
  toMap: (lon: number, lat: number) => [number, number];
}

/** a hand-made Map: heights by longitude, counted from its west edge, and latitude */
function scene(heightAt: (lon: number, lat: number) => number, latN = 90, latT = 180, lonT = 360): Scene {
  const height = (WIDTH * latT) / lonT;
  const toMap = (lon: number, lat: number): [number, number] => [(lon / lonT) * WIDTH, ((latN - lat) / latT) * height];
  const raster = ClimateRaster.build({ width: WIDTH, height, spacing: 6, latN, latT }, (x, y) => {
    const h = heightAt((x / WIDTH) * lonT, latN - (y / height) * latT);
    return h < 20 ? 0 : (h - 18) ** 2;
  });
  return { raster, at: (field, lon, lat) => ClimateRaster.sample(field, raster, ...toMap(lon, lat)), toMap };
}

const annual = (january: Float32Array, july: Float32Array) => january.map((value, k) => (value + july[k]) / 2);

describe("winds", () => {
  it("blow from the east at 15° and from the west at 45°, in both hemispheres", () => {
    const { raster, at } = scene(() => 0);
    const { january, july } = Climate.solve(raster, INPUTS);
    for (const season of [january, july]) {
      for (const lat of [15, -15]) expect(at(season.wind.east, 180, lat)).toBeLessThan(0);
      for (const lat of [45, -45]) expect(at(season.wind.east, 180, lat)).toBeGreaterThan(0);
    }
  });

  it("are drawn inland by a hot continent", () => {
    const { raster, at } = scene((lon, lat) => (lon > 120 && lon < 240 && lat > 20 && lat < 50 ? 30 : 0));
    const { january, july } = Climate.solve(raster, INPUTS);
    // south of the continent: more to the north in summer
    expect(at(july.wind.south, 180, 16)).toBeLessThan(at(january.wind.south, 180, 16) - 0.2);
  });

  it("keep one flow at every latitude for a single prevailing wind, and are calm halfway between two opposed", () => {
    const single = [{ latitude: 0, direction: 90 }];
    expect(Winds.getPrevailing(single, 60)).toEqual(Winds.getPrevailing(single, -60));

    const [east, south] = Winds.getPrevailing(
      [
        { latitude: 30, direction: 90 },
        { latitude: -30, direction: 270 }
      ],
      0
    );
    expect(Math.hypot(east, south)).toBeCloseTo(0, 5);
  });

  it("turn counter-clockwise into a monsoon in its summer north of the equator, and are unchanged beyond its reach", () => {
    const { raster, at, toMap } = scene(() => 0);
    const [x, y] = toMap(180, 40);
    const reach = (20 / 360) * WIDTH;
    const plain = Climate.solve(raster, BARE).july;
    const low = Climate.solve(raster, { ...BARE, monsoons: [{ x, y, reach, strength: 100 }] }).july;
    const change = (side: "east" | "south", lon: number, lat: number) =>
      at(low.wind[side], lon, lat) - at(plain.wind[side], lon, lat);

    expect(change("south", 190, 40)).toBeLessThan(0); // east of it the air goes north
    expect(change("south", 170, 40)).toBeGreaterThan(0);
    expect(change("east", 190, 40)).toBeLessThan(0); // and inwards
    expect(Math.abs(change("east", 230, 40))).toBeLessThan(1e-6);
  });
});

describe("wind speed", () => {
  it("is highest in the winter storms of the middle latitudes, and lower over land than over the sea", () => {
    const { raster, at } = scene(lon => (lon < 180 ? 30 : 0));
    const { january, july } = Climate.solve(raster, BARE);
    const winter = Storms.solve(raster, january, -1).speed;
    const summer = Storms.solve(raster, july, 1).speed;
    expect(at(winter, 270, 47)).toBeGreaterThan(at(summer, 270, 47));
    expect(at(summer, 270, -47)).toBeGreaterThan(at(winter, 270, -47));
    expect(at(winter, 270, 47)).toBeGreaterThan(at(winter, 270, 15));
    expect(at(winter, 270, 47)).toBeGreaterThan(at(winter, 90, 47));
  });

  it("has calms between the prevailing winds, and near gales where a cold pole meets a warm sea", () => {
    const { raster, at } = scene(() => 0);
    const forceAt = (inputs: ClimateInputs, lat: number) =>
      Winds.getForce(at(Storms.solve(raster, Climate.solve(raster, inputs).january, -1).speed, 180, lat));
    expect(forceAt(BARE, 30)).toBeLessThan(3);
    expect(forceAt(BARE, 30)).toBeLessThan(forceAt(BARE, 15) - 1);
    expect(forceAt(BARE, 47)).toBeGreaterThan(6);

    const even: ClimateInputs = { ...BARE, temperature: { equator: 20, northPole: 18, southPole: 18 } };
    expect(forceAt(even, 47)).toBeLessThan(forceAt(BARE, 47) - 1.5); // nothing feeds the storms
  });

  it("raises hurricanes over a warm sea off the equator alone, and they die inland", () => {
    const { raster, at } = scene(lon => (lon < 180 ? 30 : 0));
    const { hurricanes } = Storms.solve(raster, Climate.solve(raster, BARE).july, 1);
    const most = at(hurricanes, 270, 14);
    expect(most).toBeGreaterThan(2);
    for (const lat of [0, 50]) expect(at(hurricanes, 270, lat)).toBeLessThan(most / 5);
    expect(at(hurricanes, 90, 14)).toBeLessThan(most / 50);
    expect(at(hurricanes, 182, 14)).toBeLessThan(at(hurricanes, 178, 14) * 3); // the coast gets them too

    const gulf = scene(lon => (Math.abs(lon - 180) < 3 ? 0 : 30)); // as warm, but too small for them
    const shut = Storms.solve(gulf.raster, Climate.solve(gulf.raster, BARE).july, 1).hurricanes;
    expect(gulf.at(shut, 180, 14)).toBeLessThan(most / 50);
  });

  it("takes its Beaufort force from the middle of the scale's ranges", () => {
    // m/s in the middle of forces 1, 4, 8 and 11, and far above 12
    expect([0, 0.9, 6.7, 19, 30.5, 90].map(speed => Math.round(Winds.getForce(speed)))).toEqual([0, 1, 4, 8, 11, 12]);
  });

  it("names a wind by where it comes from", () => {
    expect([0, 90, 225, -90].map(direction => Winds.getCompass(direction))).toEqual(["S", "W", "NE", "E"]);
  });
});

describe("terrain in the way of the wind", () => {
  // land under one wind to the east, with or without a range across it from 38° to 42° of longitude, 42° to 58° of latitude
  const windUnder = (peak: number, half = 8) => {
    const { raster, at } = scene(
      (lon, lat) => (Math.abs(lon - 40) < 2 && Math.abs(lat - 50) < half ? peak : 25),
      70,
      40,
      80
    );
    const { july } = Climate.solve(raster, { ...BARE, winds: [{ latitude: 50, direction: 90 }] });
    return {
      speed: (lon: number, lat = 50) => Math.hypot(at(july.wind.east, lon, lat), at(july.wind.south, lon, lat)),
      south: (lon: number, lat: number) => at(july.wind.south, lon, lat)
    };
  };
  const flat = windUnder(25).speed;

  it("a range as high as the heights go stops most of it: the rest goes round its ends and is back far behind it", () => {
    const walled = windUnder(100);
    expect(walled.speed(44)).toBeLessThan(0.25 * flat(44));
    expect(walled.south(36, 56)).toBeLessThan(0); // it parts before the range
    expect(walled.south(36, 44)).toBeGreaterThan(0);
    expect(walled.speed(40, 61)).toBeGreaterThan(1.2 * flat(40, 61)); // and runs faster round its ends
    expect(walled.speed(75)).toBeGreaterThan(0.85 * flat(75));
  });

  it("lets more of it over the lower the range is", () => {
    expect(windUnder(45).speed(44)).toBeGreaterThan(1.5 * windUnder(70).speed(44));
  });

  it("does not send the air it holds back over a range too long to go round", () => {
    expect(windUnder(70, 90).speed(41)).toBeLessThan(0.3 * flat(41));
  });
});

describe("what the model places itself", () => {
  const { raster, at, toMap } = scene((lon, lat) => (lon > 120 && lon < 240 && lat > 20 && lat < 70 ? 25 : 0));
  const own = Climate.solve(raster, INPUTS);

  it("is a gyre in every sea the winds turn and a monsoon over the land", () => {
    const north = own.gyres.filter(gyre => gyre.y < toMap(0, 0)[1]);
    for (const sea of [
      north.filter(gyre => gyre.x < toMap(120, 0)[0]),
      north.filter(gyre => gyre.x > toMap(240, 0)[0])
    ]) {
      expect(sea.some(gyre => gyre.strength > 0)).toBe(true); // two belts in each sea
      expect(sea.some(gyre => gyre.strength < 0)).toBe(true);
    }
    expect(own.monsoons.length).toBeGreaterThan(0);
    for (const { x } of own.monsoons) expect(x > toMap(120, 0)[0] && x < toMap(240, 0)[0]).toBe(true);
  });

  it("is as large on the globe whatever the Map shows of it: many on a world, a part of one on a small Map", () => {
    const world = scene(() => 0);
    const gyres = Climate.solve(world.raster, INPUTS).gyres;
    const widest = Math.max(...gyres.map(gyre => gyre.span ?? gyre.reach)) / (WIDTH / 360);
    expect(widest).toBeLessThanOrEqual(CURRENTS.ownWidest + 1);
    expect(gyres.length).toBeGreaterThan(8);

    const small = scene(() => 0, 40, 20, 30); // 20° of latitude
    const few = Climate.solve(small.raster, INPUTS).gyres;
    expect(few.length).toBeGreaterThan(0);
    expect(few.length).toBeLessThan(4);
    const height = (WIDTH * 20) / 30;
    for (const gyre of few) {
      expect(gyre.reach).toBeGreaterThan(height / 3);
      expect(gyre.x >= 0 && gyre.x <= WIDTH && gyre.y >= 0 && gyre.y <= height).toBe(true); // within reach of the editor
    }
  });

  it("gives the same climate when it is handed back as the user's own", () => {
    const handed = Climate.solve(raster, { ...INPUTS, monsoons: own.monsoons, gyres: own.gyres });
    expect(handed.july.air).toEqual(own.july.air);
    expect(handed.current.east).toEqual(own.current.east);
  });

  it("a monsoon draws the wind in in summer and sends it out in winter", () => {
    const [x, y] = toMap(180, 45);
    const monsoons = [{ x, y, reach: (20 / 360) * WIDTH, strength: 100 }];
    const sea = scene(() => 0);
    const plain = Climate.solve(sea.raster, BARE);
    const placed = Climate.solve(sea.raster, { ...BARE, monsoons });
    const change = (season: "january" | "july") =>
      sea.at(placed[season].wind.east, 190, 45) - sea.at(plain[season].wind.east, 190, 45); // east of it
    expect(change("july")).toBeLessThan(-0.05);
    expect(change("january")).toBeGreaterThan(0.05);
  });

  it("places a monsoon over the hot south of the land, and none over its cold north", () => {
    expect(own.monsoons.some(monsoon => monsoon.y > toMap(0, 35)[1])).toBe(true);
    expect(own.monsoons.some(monsoon => monsoon.y < toMap(0, 45)[1])).toBe(false);
  });

  it("a monsoon turns the trade winds onto the land in its summer and brings the rain, and leaves the winter dry", () => {
    const land = scene((lon, lat) => (lon > 120 && lon < 240 && lat > 15 && lat < 50 ? 25 : 0));
    const [x, y] = land.toMap(180, 26);
    const monsoons = [{ x, y, reach: (15 / 360) * WIDTH, strength: 100 }];
    const plain = Climate.solve(land.raster, BARE);
    const placed = Climate.solve(land.raster, { ...BARE, monsoons });
    const coast = (field: Float32Array) => land.at(field, 180, 17);
    expect(coast(plain.july.wind.south)).toBeGreaterThan(0); // the trades blow off the land
    expect(coast(placed.july.wind.south)).toBeLessThan(-0.1);
    expect(coast(placed.july.rain)).toBeGreaterThan(2 * coast(plain.july.rain));
    expect(coast(placed.january.wind.south)).toBeGreaterThan(0);
    expect(coast(placed.january.rain)).toBeLessThan(coast(placed.july.rain) / 4);
  });

  it("its gyres warm the coast the water comes north along, and cool the coast it goes south along", () => {
    const still = Climate.solve(raster, BARE);
    const turned = Climate.solve(raster, { ...BARE, gyres: own.gyres });
    const change = (lon: number) =>
      at(annual(turned.january.air, turned.july.air), lon, 30) - at(annual(still.january.air, still.july.air), lon, 30);
    expect(change(238)).toBeGreaterThan(1); // the western side of the eastern sea
    expect(change(122)).toBeLessThan(0);
  });

  it("cold water rises off the coast the trade winds blow along, on the eastern side of a sea", () => {
    const { january, july } = Climate.solve(raster, BARE);
    const off = (lon: number) => at(annual(january.warmth, july.warmth), lon, 25);
    expect(off(118)).toBeLessThan(-1);
    expect(off(242)).toBeGreaterThan(off(118)); // the western side, the same wind
  });
});

describe("a giant lake", () => {
  // a lake 14° by 10° in a continent, 6° off the sea to its east, and one too small for a current
  const isLake = (lon: number, lat: number) =>
    (lon > 160 && lon < 174 && lat > 35 && lat < 45) || (lon > 140 && lon < 142 && lat > 39 && lat < 41);
  const { raster, at, toMap } = scene((lon, lat) =>
    lon > 120 && lon < 180 && lat > 20 && lat < 60 && !isLake(lon, lat) ? 30 : 0
  );
  const own = Climate.solve(raster, INPUTS);
  const [x, y] = toMap(167, 40);
  const isItsOwn = (gyre: { x: number; y: number }) => Math.hypot(gyre.x - x, gyre.y - y) < 5;

  it("has a gyre of its own, counter-clockwise in the north, and a small one has none", () => {
    expect(at(own.current.south, 162, 40)).toBeGreaterThan(0.02); // south along its western shore
    expect(at(own.current.south, 172, 40)).toBeLessThan(-0.02);
    expect(own.gyres.filter(isItsOwn)).toHaveLength(1);
    expect(at(own.current.south, 141, 40)).toBe(0);
  });

  it("turns apart from the sea beside it", () => {
    const without = Climate.solve(raster, { ...INPUTS, gyres: own.gyres.filter(gyre => !isItsOwn(gyre)) });
    raster.sea.forEach((water, k) => {
      if (raster.lakes[k]) expect(without.current.south[k]).toBeCloseTo(0, 5);
      else if (water) expect(without.current.south[k]).toBeCloseTo(own.current.south[k], 5);
    });
  });
});

describe("a gyre's heat", () => {
  // a sea 24° wide and a gyre that fills it; the coast its western side runs to the pole along
  const warms = (latitude: number, strength: number) => {
    const { raster, at, toMap } = scene(lon => (lon > 168 && lon < 192 ? 0 : 30));
    const [x, y] = toMap(180, latitude);
    const gyre = { x, y, reach: 12 * (WIDTH / 360), strength };
    const turned = Climate.solve(raster, { ...BARE, gyres: [gyre] });
    const still = Climate.solve(raster, BARE);
    const year = ({ january, july }: typeof still, lat: number) => at(annual(january.air, july.air), 166, lat);
    return Math.max(
      ...[2, 4, 6, 8, 10, 12].map(north => year(turned, latitude + north) - year(still, latitude + north))
    );
  };

  it("warms the coast by its strength, about 10 °C at 100, in the tropics as in the middle latitudes", () => {
    for (const latitude of [15, 45]) {
      const full = warms(latitude, 100);
      expect(full).toBeGreaterThan(6);
      expect(full).toBeLessThan(16);
      const half = warms(latitude, 50);
      expect(half).toBeGreaterThan(full / 4);
      expect(half).toBeLessThan(full * 0.75);
    }
  });
});

describe("currents", () => {
  // a closed sea between 10° and 75° north
  const basin = scene((lon, lat) => (lon > 120 && lon < 240 && lat > 10 && lat < 75 ? 0 : 30));
  const result = Climate.solve(basin.raster, INPUTS);

  it("turn clockwise in the subtropical gyre and run fastest on its western side", () => {
    const { at } = basin;
    expect(at(result.current.east, 180, 40)).toBeGreaterThan(0);
    expect(at(result.current.east, 180, 20)).toBeLessThan(0);
    expect(at(result.current.south, 124, 30)).toBeLessThan(0); // northwards in the west
    expect(Math.abs(at(result.current.south, 124, 30))).toBeGreaterThan(
      2 * Math.abs(at(result.current.south, 236, 30))
    );
  });

  it("cross no coast and have no sources or sinks", () => {
    const { raster } = basin;
    const { east: u, south: v } = result.current;
    let fastest = 0;
    let leak = 0;
    for (let j = 1; j < raster.ny - 1; j++) {
      for (let i = 1; i < raster.nx - 1; i++) {
        const k = j * raster.nx + i;
        if (raster.land[k]) expect(Math.hypot(u[k], v[k])).toBe(0);
        fastest = Math.max(fastest, Math.hypot(u[k], v[k]));
        const open = [k, k - 1, k + 1, k - raster.nx, k + raster.nx].every(n => raster.sea[n]);
        if (open) leak = Math.max(leak, Math.abs(u[k + 1] - u[k - 1] + v[k + raster.nx] - v[k - raster.nx]));
      }
    }
    expect(fastest).toBeGreaterThan(0.05);
    expect(leak).toBeLessThan(fastest * 0.01);
  });

  it("carry heat: the west of the sea is warmer at 30° and colder at 55°", () => {
    const { at } = basin;
    const sea = annual(result.january.sea, result.july.sea);
    expect(at(sea, 128, 30)).toBeGreaterThan(at(sea, 232, 30) + 0.5);
    expect(at(sea, 128, 55)).toBeLessThan(at(sea, 232, 55) - 0.5);
  });

  it("are shown where no gyre turns the sea: the wind drives them, along the coasts and not into them", () => {
    const { raster, at } = scene((lon, lat) => (lon > 120 && lon < 240 && lat > -8 && lat < 8 ? 0 : 30));
    const { current, surface } = Climate.solve(raster, BARE);
    expect(Math.max(...current.east.map(Math.abs))).toBe(0);
    expect(at(surface.east, 180, 0)).toBeLessThan(-0.05); // west, with the trade winds
    expect(Math.abs(at(surface.east, 121, 0))).toBeLessThan(Math.abs(at(surface.east, 180, 0)) / 2);
    raster.land.forEach((land, k) => {
      if (land) expect(Math.hypot(surface.east[k], surface.south[k])).toBe(0);
    });
  });

  it("turn clockwise in a positive gyre the user placed, and ignore one placed on land", () => {
    const { raster, at, toMap } = scene((lon, lat) => (lon > 300 && lat > -30 && lat < 30 ? 30 : 0));
    const reach = (15 / 360) * WIDTH;
    const plain = Climate.solve(raster, BARE);
    const [x, y] = toMap(150, 0);
    const placed = Climate.solve(raster, { ...BARE, gyres: [{ x, y, reach, strength: 100 }] });
    const change = (lon: number, lat: number) => at(placed.current.east, lon, lat) - at(plain.current.east, lon, lat);
    expect(change(150, 8)).toBeGreaterThan(0.05); // eastwards on its northern side
    expect(change(150, -8)).toBeLessThan(-0.05);
    expect(Math.abs(change(150, 40))).toBeLessThan(0.1 * change(150, 8)); // and fades away from it

    const [landX, landY] = toMap(330, 0);
    const onLand = Climate.solve(raster, {
      ...BARE,
      gyres: [{ x: landX, y: landY, reach: reach / 2, strength: 100 }]
    });
    expect(onLand.current.east).toEqual(plain.current.east);
  });
});

describe("precipitation", () => {
  // a Map of the middle latitudes under one wind: the sea upwind, then land with a range across the wind
  const rainUnder = (direction: number, ridge: boolean) => {
    const angle = (direction * Math.PI) / 180;
    const along = (lon: number, lat: number) => (lon - 40) * Math.sin(angle) + (50 - lat) * -Math.cos(angle);
    const { raster, at } = scene(
      (lon, lat) => (along(lon, lat) < -14 ? 0 : ridge && Math.abs(along(lon, lat)) < 2 ? 75 : 25),
      70,
      40,
      80
    );
    const { january, july } = Climate.solve(raster, { ...BARE, winds: [{ latitude: 50, direction }] });
    const rain = annual(january.rain, july.rain);
    return (distance: number) => at(rain, 40 + distance * Math.sin(angle), 50 + distance * Math.cos(angle));
  };

  it.each([90, 135, 180])(
    "is heavier before a range and lighter behind it than on flat land, wind to %i°",
    direction => {
      const ranged = rainUnder(direction, true);
      const flat = rainUnder(direction, false);
      expect(ranged(-3)).toBeGreaterThan(flat(-3));
      expect(ranged(4)).toBeLessThan(flat(4));
    }
  );

  it("is heavier on a coast the wind blows onto, and still falls on the coast it leaves", () => {
    const { raster, at } = scene(lon => (lon > 30 && lon < 50 ? 25 : 0), 70, 40, 80);
    const { january, july } = Climate.solve(raster, { ...BARE, winds: [{ latitude: 50, direction: 90 }] });
    const rain = annual(january.rain, july.rain);
    expect(at(rain, 32, 50)).toBeGreaterThan(1.2 * at(rain, 48, 50));
    expect(at(rain, 48, 50)).toBeGreaterThan(0.1 * at(rain, 32, 50));
  });

  it("leaves the air drier the further the wind has come over land", () => {
    const { raster, at } = scene(lon => (lon > 30 && lon < 70 ? 25 : 0), 70, 40, 80);
    const { july } = Climate.solve(raster, { ...BARE, winds: [{ latitude: 50, direction: 90 }] });
    expect(at(july.humidity, 20, 50)).toBeGreaterThan(at(july.humidity, 40, 50));
    expect(at(july.humidity, 40, 50)).toBeGreaterThan(at(july.humidity, 66, 50));
  });

  it("reaches the middle of an island and not the middle of a continent", () => {
    const land = (across: number) => {
      const { raster, at } = scene((lon, lat) =>
        Math.abs(lon - 180) < across / 2 && Math.abs(lat - 40) < across / 2 ? 25 : 0
      );
      const { january, july } = Climate.solve(raster, INPUTS);
      return at(annual(january.rain, july.rain), 180, 40);
    };
    expect(land(6)).toBeGreaterThan(2 * land(40));
  });
});

describe("west and east of a continent", () => {
  const { raster, at } = scene((lon, lat) => (lon > 120 && lon < 240 && Math.abs(lat) < 70 ? 25 : 0));
  const { january, july } = Climate.solve(raster, INPUTS);

  it("the east coast is wetter than the west at 30°", () => {
    const rain = annual(january.rain, july.rain);
    expect(at(rain, 236, 30)).toBeGreaterThan(at(rain, 124, 30));
  });

  it("the west coast is warmer in winter than the east at 50°", () => {
    expect(at(january.air, 124, 50)).toBeGreaterThan(at(january.air, 236, 50) + 2);
  });
});

describe("land and sea through the year", () => {
  // a continent from 20° to 70°N under one wind from the west, and nothing else
  const { raster, at } = scene((lon, lat) => (lon > 120 && lon < 240 && lat > 20 && lat < 70 ? 25 : 0));
  const { january, july } = Climate.solve(raster, { ...BARE, winds: [{ latitude: 45, direction: 90 }] });
  const year = annual(january.air, july.air);

  it("deep inland is colder than the sea at 60° and hotter at 25°", () => {
    expect(at(year, 180, 60)).toBeLessThan(at(year, 60, 60) - 2);

    // further from the southern coast, where this wind draws cold water up
    const wide = scene((lon, lat) => (lon > 120 && lon < 240 && lat > -10 && lat < 70 ? 25 : 0));
    const solved = Climate.solve(wide.raster, { ...BARE, winds: [{ latitude: 45, direction: 90 }] });
    const hot = annual(solved.january.air, solved.july.air);
    expect(wide.at(hot, 180, 25)).toBeGreaterThan(wide.at(hot, 60, 25) + 1);
  });

  it("the coast the wind comes ashore on has the milder year at 60°", () => {
    expect(at(year, 124, 60)).toBeGreaterThan(at(year, 236, 60) + 1);
  });
});

describe("the model", () => {
  it("gives the same arrays for the same inputs, with or without an input added and removed", () => {
    const { raster } = scene((lon, lat) => (lon > 100 && lon < 200 && lat > -20 && lat < 60 ? 40 : 0));
    const first = Climate.solve(raster, INPUTS);
    Climate.solve(raster, { ...INPUTS, monsoons: [{ x: 300, y: 100, reach: 80, strength: 60 }] });
    const again = Climate.solve(raster, INPUTS);
    expect(again.july.rain).toEqual(first.july.rain);
    expect(again.january.air).toEqual(first.january.air);
    expect(again.current.east).toEqual(first.current.east);
  });

  it("is in its extremes on 15 July and 15 January", () => {
    expect(Climate.getPhase(195)).toBe(1);
    expect(Climate.getPhase(14)).toBeCloseTo(-1, 2);
  });
});

describe("Köppen classes", () => {
  // real stations, by their published class; approximate normals
  it.each([
    [
      "Af",
      "Singapore",
      [26.5, 27.1, 27.5, 28, 28.3, 28.3, 27.9, 27.9, 27.6, 27.6, 27, 26.4],
      [235, 113, 170, 155, 171, 131, 155, 148, 157, 155, 258, 318]
    ],
    ["BWh", "Cairo", [14, 15, 18, 21.5, 25, 27.5, 28, 28, 26.5, 24, 19, 15], [5, 4, 4, 1, 0.5, 0, 0, 0, 0, 1, 4, 6]],
    [
      "Csa",
      "Rome",
      [7.5, 8.2, 10.2, 12.6, 17.2, 21.1, 24.1, 24.5, 20.8, 16.4, 11.4, 8.4],
      [67, 73, 58, 81, 53, 34, 19, 37, 73, 113, 115, 81]
    ],
    [
      "Cfb",
      "London",
      [5.2, 5.3, 7.6, 9.9, 13.3, 16.5, 18.7, 18.5, 15.7, 12, 8, 5.5],
      [55, 41, 42, 44, 49, 45, 45, 50, 49, 69, 59, 55]
    ],
    [
      "Dfb",
      "Moscow",
      [-6.5, -6.7, -1, 6.7, 13.2, 17, 19.2, 17, 11.3, 5.6, -1.2, -5.2],
      [52, 41, 35, 37, 49, 80, 85, 82, 68, 71, 55, 52]
    ],
    [
      "Dfd",
      "Yakutsk",
      [-38.6, -33.8, -20.1, -4.8, 7.5, 16.4, 19.5, 15.2, 6.1, -7.8, -27, -37.6],
      [9, 8, 7, 8, 20, 35, 39, 38, 31, 18, 16, 10]
    ],
    [
      "Am",
      "Miami",
      [20.1, 21.1, 22.4, 24.3, 26.3, 27.8, 28.6, 28.7, 28, 26.3, 23.6, 21.2],
      [46, 55, 62, 85, 146, 267, 188, 241, 259, 178, 89, 57]
    ],
    [
      "Aw",
      "Mumbai",
      [24, 24.6, 27, 28.5, 30, 29, 27.5, 27.2, 27.5, 28.5, 27.5, 25.5],
      [0.6, 1.5, 0.1, 0.6, 13, 523, 800, 530, 312, 56, 17, 5]
    ],
    [
      "BWk",
      "Kyzylorda",
      [-7, -5, 3, 13, 20, 26, 28, 25.5, 18.5, 10, 2, -4.5],
      [16, 14, 16, 14, 13, 7, 5, 3, 4, 9, 16, 17]
    ],
    [
      "BSh",
      "Niamey",
      [24.5, 27.5, 31.5, 34.5, 34.5, 32, 29.5, 28.5, 29.5, 31, 28.5, 25.5],
      [0, 0, 4, 6, 28, 73, 145, 180, 85, 15, 0.5, 0]
    ],
    [
      "BSk",
      "Denver",
      [-0.5, 1, 5, 9, 14.5, 20, 23.5, 22.5, 17.5, 10.5, 4, -0.5],
      [10, 10, 23, 43, 54, 50, 55, 43, 24, 26, 15, 9]
    ],
    [
      "Csb",
      "San Francisco",
      [10.5, 12, 13, 14, 15, 16, 16.5, 17, 17.5, 16.5, 13.5, 10.7],
      [114, 113, 83, 37, 18, 4, 0, 2, 5, 28, 80, 116]
    ],
    [
      "Csb",
      "Cape Town, where summer is in January",
      [21, 21.2, 20, 17.5, 15, 13, 12.5, 13, 14.5, 16.5, 18.5, 20],
      [15, 17, 20, 41, 69, 93, 82, 77, 40, 30, 14, 17]
    ],
    [
      "Cwa",
      "Hong Kong",
      [16.5, 17, 19.5, 23, 26, 28, 29, 28.8, 27.9, 25.7, 22, 18],
      [33, 39, 75, 153, 290, 490, 385, 453, 321, 120, 39, 29]
    ],
    [
      "Cwa",
      "Herberton, dry in both halves: the example of Peel et al.",
      [23.2, 22.8, 21.9, 20, 17.9, 16, 15.5, 16.5, 18.6, 21, 22.4, 23.3],
      [238.4, 229.7, 214.4, 86, 46.9, 33.3, 22, 18.2, 16.5, 25.3, 77.3, 137.9]
    ],
    [
      "Cwb",
      "Addis Ababa",
      [16, 17, 18, 18, 18.5, 17, 16, 16, 16.5, 16, 15.5, 15.5],
      [13, 30, 58, 82, 84, 138, 280, 290, 149, 27, 7, 7]
    ],
    [
      "Cfa",
      "Tokyo",
      [5.4, 6.1, 9.4, 14.3, 18.8, 21.9, 25.7, 26.9, 23.3, 18, 12.5, 7.7],
      [60, 57, 116, 134, 140, 168, 156, 155, 225, 235, 96, 58]
    ],
    [
      "Cfc",
      "Tórshavn",
      [3.5, 3.6, 3.8, 5, 7, 9, 10.7, 11, 9.5, 7.5, 5, 4],
      [150, 115, 130, 90, 65, 60, 70, 95, 125, 155, 140, 145]
    ],
    [
      "Dfa",
      "Chicago",
      [-4, -2, 3.5, 9.5, 15.5, 21, 23.5, 22.5, 18.5, 12, 5, -1.5],
      [50, 48, 65, 90, 105, 105, 95, 105, 80, 82, 70, 57]
    ],
    [
      "Dfc",
      "Arkhangelsk",
      [-12.7, -11.5, -5.5, 0.9, 7.5, 13.3, 16.3, 13.5, 8.4, 2.4, -4, -9.3],
      [38, 30, 30, 32, 47, 62, 70, 72, 62, 62, 52, 45]
    ],
    [
      "Dwa",
      "Seoul",
      [-2, 0.7, 6.1, 12.6, 18.2, 22.7, 25.3, 26.1, 21.6, 14.9, 7.2, 0.2],
      [17, 28, 37, 73, 104, 130, 415, 348, 141, 53, 51, 23]
    ],
    [
      "Dwb",
      "Vladivostok",
      [-12, -8.5, -1.5, 5, 9.9, 13.5, 18, 20, 16, 9, -0.5, -9],
      [14, 15, 27, 48, 81, 104, 160, 177, 105, 67, 36, 18]
    ],
    [
      "ET",
      "Nuuk",
      [-8, -8.5, -8, -3.5, 1, 4.5, 7, 6.5, 3.5, -0.5, -4, -6.5],
      [40, 45, 45, 45, 55, 60, 80, 85, 90, 65, 75, 55]
    ],
    [
      "EF",
      "the South Pole",
      [-28, -41, -54, -57, -58, -58, -60, -60, -59, -51, -38, -28],
      [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
    ]
  ] as const)("%s for %s", (koppen, _place, temperature, precipitation) => {
    expect(Koppen.classify([...temperature], [...precipitation])).toBe(koppen);
  }); // prettier-ignore
});
