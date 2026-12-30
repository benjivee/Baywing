// Where the data about the real Earth comes from. All of it is free to use and needs no account and no key.
export const S3 = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium', OVERTURE = 'https://overturemaps-extras-us-west-2.s3.us-west-2.amazonaws.com';
export const ELEV = { url: (z, x, y) => `${S3}/${z}/${x}/${y}.png`, max: 13 };
import { PHOTOS } from './photos.js';
// Satellite pictures of the whole world, best first. When one does not answer, the next takes its place. fine: may be made crisper
export const IMAGERY = [
  { id: 'eox', name: 'Sentinel-2 cloudless 2024', fine: true, url: (z, x, y) => `https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2024_3857/default/g/${z}/${y}/${x}.jpg`, max: 14 },
  { id: 'gibs', name: 'Blue Marble', url: (z, x, y) => `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/BlueMarble_NextGeneration/default/GoogleMapsCompatible_Level8/${z}/${y}/${x}.jpeg`, max: 8 },
];
export const CREDIT = [
  ['Satellite pictures', 'EOxCloudless by EOX IT Services GmbH (contains modified Copernicus Sentinel data 2024), CC BY-NC-SA 4.0', 'https://cloudless.eox.at'],
  ...PHOTOS.map(p => ['Aerial photos', ...p.credit]),
  ['Satellite pictures, fallback', 'Blue Marble, NASA Earth Observatory and NASA EOSDIS GIBS', 'https://earthdata.nasa.gov/gibs'],
  ['Ground height', 'Terrain Tiles on AWS: Mapzen, with data from USGS 3DEP and SRTM, GMTED2010, ETOPO1, EU-DEM and others', 'https://github.com/tilezen/joerd/blob/master/docs/attribution.md'],
  ['Airports and runways', 'OurAirports, public domain', 'https://ourairports.com/data/'],
  ['Taxiways, aprons, gates, buildings, roads and water', '© OpenStreetMap contributors, Overture Maps Foundation, ODbL', 'https://www.openstreetmap.org/copyright'],
  ['Land cover', 'ESA WorldCover 2021 through Overture Maps, CC BY 4.0', 'https://esa-worldcover.org'],
  ['Cities, countries and coasts', 'Natural Earth, public domain', 'https://www.naturalearthdata.com'],
  ['Routes of the simulated air traffic', 'OpenFlights (June 2014), ODbL', 'https://openflights.org/data'],
  ['Live air traffic', 'adsb.fi and adsb.lol (ODbL), from volunteers with ADS-B receivers', 'https://adsb.lol'],
  ['Routes of live flights', 'adsbdb.com', 'https://www.adsbdb.com'],
  ['Live weather', 'Open-Meteo, CC BY 4.0', 'https://open-meteo.com'],
  ['Geodesy, sun position and request scheduling', 'CesiumJS, Apache 2.0', 'https://cesium.com/platform/cesiumjs/'],
];
