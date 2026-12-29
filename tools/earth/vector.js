// Reading of map tiles from one large file on a web server. Rebuild with:
//   npm i pmtiles @mapbox/vector-tile pbf esbuild && npx esbuild tools/earth/vector.js --bundle --format=esm --minify --outfile=vendor/pmtiles/vector.js
export { PMTiles } from 'pmtiles';
export { VectorTile } from '@mapbox/vector-tile';
export { PbfReader } from 'pbf';
