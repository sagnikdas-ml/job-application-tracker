// City coordinates for the application maps and the city autocomplete.
export const CITY_COORDS: Record<string, { lon: number; lat: number }> = {
  berlin: { lon: 13.405, lat: 52.52 }, hamburg: { lon: 9.9937, lat: 53.5511 }, munich: { lon: 11.582, lat: 48.1351 },
  munchen: { lon: 11.582, lat: 48.1351 }, nuremberg: { lon: 11.0767, lat: 49.4521 }, nurnberg: { lon: 11.0767, lat: 49.4521 },
  frankfurt: { lon: 8.6821, lat: 50.1109 }, "frankfurt am main": { lon: 8.6821, lat: 50.1109 }, cologne: { lon: 6.9603, lat: 50.9375 }, koln: { lon: 6.9603, lat: 50.9375 },
  stuttgart: { lon: 9.1829, lat: 48.7758 }, dusseldorf: { lon: 6.7735, lat: 51.2277 },
  leipzig: { lon: 12.3731, lat: 51.3397 }, dresden: { lon: 13.7373, lat: 51.0504 }, hannover: { lon: 9.732, lat: 52.3759 },
  bremen: { lon: 8.8017, lat: 53.0793 }, karlsruhe: { lon: 8.4037, lat: 49.0069 }, mannheim: { lon: 8.466, lat: 49.4875 },
  walldorf: { lon: 8.6432, lat: 49.3064 }, bonn: { lon: 7.0982, lat: 50.7374 }, dortmund: { lon: 7.4653, lat: 51.5136 },
  aachen: { lon: 6.0839, lat: 50.7753 }, augsburg: { lon: 10.8978, lat: 48.3705 }, bielefeld: { lon: 8.5325, lat: 52.0302 },
  bochum: { lon: 7.2162, lat: 51.4818 }, braunschweig: { lon: 10.5268, lat: 52.2689 }, chemnitz: { lon: 12.9204, lat: 50.8278 },
  darmstadt: { lon: 8.6512, lat: 49.8728 }, duisburg: { lon: 6.7623, lat: 51.4344 }, erfurt: { lon: 11.0299, lat: 50.9848 },
  essen: { lon: 7.0123, lat: 51.4556 }, freiburg: { lon: 7.8421, lat: 47.999 }, "freiburg im breisgau": { lon: 7.8421, lat: 47.999 },
  gottingen: { lon: 9.9352, lat: 51.5413 }, heidelberg: { lon: 8.6724, lat: 49.3988 }, heilbronn: { lon: 9.2187, lat: 49.1427 },
  jena: { lon: 11.5892, lat: 50.9271 }, kaiserslautern: { lon: 7.768, lat: 49.4401 }, kiel: { lon: 10.1228, lat: 54.3233 },
  koblenz: { lon: 7.5889, lat: 50.3569 }, lubeck: { lon: 10.6866, lat: 53.8655 }, mainz: { lon: 8.2473, lat: 49.9929 },
  munster: { lon: 7.6261, lat: 51.9607 }, oldenburg: { lon: 8.2146, lat: 53.1435 }, osnabruck: { lon: 8.0472, lat: 52.2799 },
  potsdam: { lon: 13.0645, lat: 52.3906 }, regensburg: { lon: 12.0956, lat: 49.0134 }, rostock: { lon: 12.0991, lat: 54.0924 },
  saarbrucken: { lon: 6.9969, lat: 49.2402 }, ulm: { lon: 9.9876, lat: 48.4011 }, wolfsburg: { lon: 10.7865, lat: 52.4227 },
  wurzburg: { lon: 9.9534, lat: 49.7913 }, magdeburg: { lon: 11.6276, lat: 52.1205 }, paderborn: { lon: 8.7544, lat: 51.7189 },
  schwerin: { lon: 11.4075, lat: 53.6355 }, cottbus: { lon: 14.334, lat: 51.7563 },
  halle: { lon: 11.9688, lat: 51.4969 }, "halle saale": { lon: 11.9688, lat: 51.4969 }, zwickau: { lon: 12.4961, lat: 50.7189 },
  weimar: { lon: 11.329, lat: 50.9795 }, gera: { lon: 12.076, lat: 50.877 }, dessau: { lon: 12.243, lat: 51.831 },
  flensburg: { lon: 9.4469, lat: 54.7937 }, neumunster: { lon: 9.984, lat: 54.0729 }, wilhelmshaven: { lon: 8.112, lat: 53.5299 },
  bremerhaven: { lon: 8.5809, lat: 53.5396 }, gutersloh: { lon: 8.3834, lat: 51.9069 },
  hamm: { lon: 7.815, lat: 51.6739 }, hagen: { lon: 7.4702, lat: 51.3671 }, herne: { lon: 7.2197, lat: 51.5369 },
  gelsenkirchen: { lon: 7.1003, lat: 51.5177 }, oberhausen: { lon: 6.8516, lat: 51.4963 }, mulheim: { lon: 6.8845, lat: 51.418 },
  moers: { lon: 6.6267, lat: 51.4516 }, krefeld: { lon: 6.5657, lat: 51.3388 }, monchengladbach: { lon: 6.4428, lat: 51.1805 },
  wuppertal: { lon: 7.1508, lat: 51.2562 }, solingen: { lon: 7.0831, lat: 51.1652 }, leverkusen: { lon: 6.9838, lat: 51.0459 },
  siegen: { lon: 8.0243, lat: 50.8748 }, trier: { lon: 6.6371, lat: 49.7499 }, offenbach: { lon: 8.7761, lat: 50.0956 },
  wiesbaden: { lon: 8.2398, lat: 50.0782 }, hanau: { lon: 8.928, lat: 50.1264 }, kassel: { lon: 9.4797, lat: 51.3127 },
  marburg: { lon: 8.7676, lat: 50.8074 }, fulda: { lon: 9.6748, lat: 50.5558 }, landau: { lon: 8.1169, lat: 49.1989 },
  ludwigshafen: { lon: 8.4353, lat: 49.4774 }, "ludwigshafen am rhein": { lon: 8.4353, lat: 49.4774 }, speyer: { lon: 8.4412, lat: 49.3173 },
  pforzheim: { lon: 8.6946, lat: 48.8922 }, reutlingen: { lon: 9.2043, lat: 48.4914 }, tubingen: { lon: 9.0576, lat: 48.5216 },
  konstanz: { lon: 9.1732, lat: 47.6779 }, offenburg: { lon: 7.9498, lat: 48.4735 }, freidrichshafen: { lon: 9.4797, lat: 47.6511 },
  friedrichshafen: { lon: 9.4797, lat: 47.6511 }, ingolstadt: { lon: 11.4257, lat: 48.7665 }, furth: { lon: 10.9887, lat: 49.4771 },
  erlangen: { lon: 11.005, lat: 49.5897 }, bamberg: { lon: 10.886, lat: 49.8988 }, bayreuth: { lon: 11.5789, lat: 49.9456 },
  coburg: { lon: 10.9649, lat: 50.2612 }, rosenheim: { lon: 12.128, lat: 47.8564 }, passau: { lon: 13.4319, lat: 48.5667 },
  landshut: { lon: 12.15, lat: 48.5442 }, kempten: { lon: 10.3139, lat: 47.7267 }, freising: { lon: 11.748, lat: 48.4029 },
  "ramstein-miesenbach": { lon: 7.555, lat: 49.4453 },
  amsterdam: { lon: 4.9041, lat: 52.3676 }, brussels: { lon: 4.3517, lat: 50.8503 }, vienna: { lon: 16.3738, lat: 48.2082 },
  wien: { lon: 16.3738, lat: 48.2082 }, paris: { lon: 2.3522, lat: 48.8566 }, madrid: { lon: -3.7038, lat: 40.4168 },
  barcelona: { lon: 2.1734, lat: 41.3851 }, lisbon: { lon: -9.1393, lat: 38.7223 }, rome: { lon: 12.4964, lat: 41.9028 },
  milan: { lon: 9.19, lat: 45.4642 }, zurich: { lon: 8.5417, lat: 47.3769 },
  prague: { lon: 14.4378, lat: 50.0755 }, warsaw: { lon: 21.0122, lat: 52.2297 }, copenhagen: { lon: 12.5683, lat: 55.6761 },
  stockholm: { lon: 18.0686, lat: 59.3293 }, helsinki: { lon: 24.9384, lat: 60.1699 }, dublin: { lon: -6.2603, lat: 53.3498 },
  cork: { lon: -8.4756, lat: 51.8985 }, galway: { lon: -9.0568, lat: 53.2707 }, limerick: { lon: -8.6305, lat: 52.6638 },
  waterford: { lon: -7.1119, lat: 52.2593 }, kilkenny: { lon: -7.2523, lat: 52.6541 }, sligo: { lon: -8.4761, lat: 54.2766 },
  drogheda: { lon: -6.3478, lat: 53.7179 }, dundalk: { lon: -6.405, lat: 54.0009 }, athlone: { lon: -7.9407, lat: 53.4239 },
  bray: { lon: -6.1111, lat: 53.2028 }, wexford: { lon: -6.457, lat: 52.3369 }, letterkenny: { lon: -7.734, lat: 54.95 },
  killarney: { lon: -9.5044, lat: 52.0599 }, tralee: { lon: -9.7026, lat: 52.2713 }, ennis: { lon: -8.986, lat: 52.8436 },
  shannon: { lon: -8.8642, lat: 52.7038 }, navan: { lon: -6.6814, lat: 53.6528 }, naas: { lon: -6.6669, lat: 53.2158 },
  carlow: { lon: -6.9261, lat: 52.8365 }, mullingar: { lon: -7.3381, lat: 53.5259 }, tullamore: { lon: -7.4889, lat: 53.2739 },
  castlebar: { lon: -9.3008, lat: 53.8568 }, westport: { lon: -9.5167, lat: 53.8 }, clonmel: { lon: -7.7039, lat: 52.355 },
  wicklow: { lon: -6.0446, lat: 52.9808 }, greystones: { lon: -6.0639, lat: 53.144 }, swords: { lon: -6.2197, lat: 53.4597 },
  maynooth: { lon: -6.5939, lat: 53.3813 }, ballina: { lon: -9.1551, lat: 54.1149 }, monaghan: { lon: -6.968, lat: 54.249 },
  donegal: { lon: -8.11, lat: 54.65 }, longford: { lon: -7.798, lat: 53.727 }, portlaoise: { lon: -7.2998, lat: 53.0344 },
  newbridge: { lon: -6.802, lat: 53.181 },
  london: { lon: -0.1276, lat: 51.5072 }, budapest: { lon: 19.0402, lat: 47.4979 }, bucharest: { lon: 26.1025, lat: 44.4268 },
  sofia: { lon: 23.3219, lat: 42.6977 }, athens: { lon: 23.7275, lat: 37.9838 }, tallinn: { lon: 24.7536, lat: 59.437 },
  riga: { lon: 24.1052, lat: 56.9496 }, vilnius: { lon: 25.2797, lat: 54.6872 }, ljubljana: { lon: 14.5058, lat: 46.0569 },
  zagreb: { lon: 15.9819, lat: 45.815 }, bratislava: { lon: 17.1077, lat: 48.1486 }, luxembourg: { lon: 6.1319, lat: 49.6116 },
  rotterdam: { lon: 4.4777, lat: 51.9244 }, "the hague": { lon: 4.3007, lat: 52.0705 }, "den haag": { lon: 4.3007, lat: 52.0705 },
  utrecht: { lon: 5.1214, lat: 52.0907 }, eindhoven: { lon: 5.4697, lat: 51.4416 }, groningen: { lon: 6.5665, lat: 53.2194 },
  maastricht: { lon: 5.6909, lat: 50.8514 }, delft: { lon: 4.3571, lat: 52.0116 }, leiden: { lon: 4.497, lat: 52.1601 },
  antwerp: { lon: 4.4025, lat: 51.2194 }, antwerpen: { lon: 4.4025, lat: 51.2194 }, ghent: { lon: 3.7174, lat: 51.0543 },
  gent: { lon: 3.7174, lat: 51.0543 }, leuven: { lon: 4.7005, lat: 50.8798 }, liege: { lon: 5.5797, lat: 50.6326 }, bruges: { lon: 3.2247, lat: 51.2093 },
  strasbourg: { lon: 7.7521, lat: 48.5734 }, lyon: { lon: 4.8357, lat: 45.764 }, lille: { lon: 3.0573, lat: 50.6292 },
  bordeaux: { lon: -0.5792, lat: 44.8378 }, toulouse: { lon: 1.4442, lat: 43.6047 }, nantes: { lon: -1.5536, lat: 47.2184 },
  grenoble: { lon: 5.7245, lat: 45.1885 }, nice: { lon: 7.262, lat: 43.7102 }, geneva: { lon: 6.1432, lat: 46.2044 },
  geneve: { lon: 6.1432, lat: 46.2044 }, basel: { lon: 7.5886, lat: 47.5596 }, bern: { lon: 7.4474, lat: 46.948 },
  lausanne: { lon: 6.6323, lat: 46.5197 }, zug: { lon: 8.5155, lat: 47.1662 }, "st gallen": { lon: 9.3767, lat: 47.4245 }, winterthur: { lon: 8.7241, lat: 47.4988 },
  graz: { lon: 15.4395, lat: 47.0707 }, linz: { lon: 14.2858, lat: 48.3069 }, salzburg: { lon: 13.055, lat: 47.8095 },
  innsbruck: { lon: 11.4041, lat: 47.2692 }, klagenfurt: { lon: 14.305, lat: 46.6247 }, brno: { lon: 16.6068, lat: 49.1951 },
  ostrava: { lon: 18.2625, lat: 49.8209 }, pilsen: { lon: 13.3776, lat: 49.7384 }, plzen: { lon: 13.3776, lat: 49.7384 },
  krakow: { lon: 19.945, lat: 50.0647 }, wroclaw: { lon: 17.0385, lat: 51.1079 }, poznan: { lon: 16.9252, lat: 52.4064 },
  gdansk: { lon: 18.6466, lat: 54.352 }, katowice: { lon: 19.0238, lat: 50.2649 }, lodz: { lon: 19.456, lat: 51.7592 },
  szczecin: { lon: 14.5528, lat: 53.4285 }, aarhus: { lon: 10.2039, lat: 56.1629 }, odense: { lon: 10.4024, lat: 55.4038 },
  aalborg: { lon: 9.9217, lat: 57.0488 }, esbjerg: { lon: 8.4594, lat: 55.4765 },
};

export function cityKey(value: string) {
  return value.trim().toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "").split(",")[0].replace(/\s+/g, " ");
}

// Display-name overrides for CITY_COORDS keys whose accent-stripped spelling isn't a clean title-case of itself.
const CITY_DISPLAY_OVERRIDES: Record<string, string> = {
  munchen: "München", nurnberg: "Nürnberg", koln: "Köln", dusseldorf: "Düsseldorf",
  "frankfurt am main": "Frankfurt am Main", gottingen: "Göttingen", lubeck: "Lübeck",
  wurzburg: "Würzburg", saarbrucken: "Saarbrücken", munster: "Münster", osnabruck: "Osnabrück",
  wien: "Wien (Vienna)", "freiburg im breisgau": "Freiburg im Breisgau",
  geneve: "Genève", "den haag": "Den Haag", antwerpen: "Antwerpen", gent: "Gent",
  plzen: "Plzeň", "st gallen": "St. Gallen", ghent: "Ghent",
  neumunster: "Neumünster", gutersloh: "Gütersloh", mulheim: "Mülheim", monchengladbach: "Mönchengladbach",
  tubingen: "Tübingen", furth: "Fürth",
};

export function cityDisplayName(key: string) {
  return CITY_DISPLAY_OVERRIDES[key] || key.replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export const CITY_SUGGESTIONS = Object.keys(CITY_COORDS).map(cityDisplayName).sort((a, b) => a.localeCompare(b));

// Country of each known city (keys as in CITY_COORDS). Cities not listed here are in Germany.
const COUNTRY_CITIES: Record<string, string[]> = {
  Netherlands: ["amsterdam", "rotterdam", "the hague", "den haag", "utrecht", "eindhoven", "groningen", "maastricht", "delft", "leiden"],
  Belgium: ["brussels", "antwerp", "antwerpen", "ghent", "gent", "leuven", "liege", "bruges"],
  Austria: ["vienna", "wien", "graz", "linz", "salzburg", "innsbruck", "klagenfurt"],
  Switzerland: ["zurich", "geneva", "geneve", "basel", "bern", "lausanne", "zug", "st gallen", "winterthur"],
  France: ["paris", "strasbourg", "lyon", "lille", "bordeaux", "toulouse", "nantes", "grenoble", "nice"],
  Spain: ["madrid", "barcelona"], Portugal: ["lisbon"], Italy: ["rome", "milan"],
  Czechia: ["prague", "brno", "ostrava", "pilsen", "plzen"],
  Poland: ["warsaw", "krakow", "wroclaw", "poznan", "gdansk", "katowice", "lodz", "szczecin"],
  Denmark: ["copenhagen", "aarhus", "odense", "aalborg", "esbjerg"], Sweden: ["stockholm"], Finland: ["helsinki"],
  Ireland: ["dublin", "cork", "galway", "limerick", "waterford", "kilkenny", "sligo", "drogheda", "dundalk", "athlone", "bray", "wexford", "letterkenny", "killarney", "tralee", "ennis", "shannon", "navan", "naas", "carlow", "mullingar", "tullamore", "castlebar", "westport", "clonmel", "wicklow", "greystones", "swords", "maynooth", "ballina", "monaghan", "donegal", "longford", "portlaoise", "newbridge"],
  "United Kingdom": ["london"], Hungary: ["budapest"], Romania: ["bucharest"], Bulgaria: ["sofia"], Greece: ["athens"],
  Estonia: ["tallinn"], Latvia: ["riga"], Lithuania: ["vilnius"], Slovenia: ["ljubljana"], Croatia: ["zagreb"], Slovakia: ["bratislava"], Luxembourg: ["luxembourg"],
};
const CITY_COUNTRY = new Map(Object.entries(COUNTRY_CITIES).flatMap(([country, cities]) => cities.map((city) => [city, country] as const)));

/** The country of a city: your own past applications first, then the built-in list. Empty when unknown. */
export function countryForCity(city: string, history: { city: string; country: string }[] = []) {
  const key = cityKey(city);
  if (!key) return "";
  const counts = new Map<string, number>();
  for (const entry of history) if (entry.country && cityKey(entry.city) === key) counts.set(entry.country, (counts.get(entry.country) || 0) + 1);
  const mine = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  if (mine) return mine;
  if (CITY_COUNTRY.has(key)) return CITY_COUNTRY.get(key)!;
  return CITY_COORDS[key] ? "Germany" : "";
}
