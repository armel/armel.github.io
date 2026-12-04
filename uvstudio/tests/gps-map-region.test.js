'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const regionApi = require('../js/gps-map-region.js');

const R = regionApi.REGIONS;

test('selects the regional Dresel endpoint for representative world cities', () => {
  const places = [
    ['Paris', 48.8566, 2.3522, R.EUROPE],
    ['Reykjavik', 64.1466, -21.9426, R.EUROPE],
    ['Moscow', 55.7558, 37.6173, R.EUROPE],
    ['New York', 40.7580, -73.9855, R.NORTH_AMERICA],
    ['Mexico City', 19.4326, -99.1332, R.NORTH_AMERICA],
    ['Honolulu', 21.3099, -157.8581, R.NORTH_AMERICA],
    ['Guatemala City', 14.6349, -90.5069, R.CENTRAL_AMERICA],
    ['Panama City', 8.9824, -79.5199, R.CENTRAL_AMERICA],
    ['Bogota', 4.7110, -74.0721, R.SOUTH_AMERICA],
    ['Sao Paulo', -23.5505, -46.6333, R.SOUTH_AMERICA],
    ['Nairobi', -1.2864, 36.8172, R.AFRICA],
    ['Cape Town', -33.9249, 18.4241, R.AFRICA],
    ['Cairo', 30.0444, 31.2357, R.AFRICA],
    ['Kazan', 55.7879, 49.1233, R.ASIA],
    ['Dubai', 25.2048, 55.2708, R.ASIA],
    ['Tokyo', 35.6812, 139.7671, R.ASIA],
    ['Jakarta', -6.2088, 106.8456, R.ASIA],
    ['Port Moresby', -9.4438, 147.1803, R.OCEANIA],
    ['Sydney', -33.8688, 151.2093, R.OCEANIA],
    ['Auckland', -36.8509, 174.7645, R.OCEANIA]
  ];

  for (const [name, latitude, longitude, expected] of places) {
    assert.equal(regionApi.regionForCoordinates(latitude, longitude), expected, name);
  }
});

test('maps every region to its dedicated Overpass database', () => {
  assert.equal(regionApi.endpointForRegion(R.EUROPE), 'https://ovp.dresel.systems/api/interpreter');
  assert.equal(regionApi.endpointForRegion(R.NORTH_AMERICA), 'https://ovp.dresel.systems/api-na/interpreter');
  assert.equal(regionApi.endpointForRegion(R.CENTRAL_AMERICA), 'https://ovp.dresel.systems/api-ca/interpreter');
  assert.equal(regionApi.endpointForRegion(R.SOUTH_AMERICA), 'https://ovp.dresel.systems/api-sa/interpreter');
  assert.equal(regionApi.endpointForRegion(R.ASIA), 'https://ovp.dresel.systems/api-as/interpreter');
  assert.equal(regionApi.endpointForRegion(R.AFRICA), 'https://ovp.dresel.systems/api-af/interpreter');
  assert.equal(regionApi.endpointForRegion(R.OCEANIA), 'https://ovp.dresel.systems/api-oc/interpreter');
});

test('finds the regional endpoint from bounds crossing the date line', () => {
  const bounds = { north: -15, south: -20, west: 178, east: -178 };
  assert.equal(regionApi.centerOfBounds(bounds).longitude, -180);
  assert.equal(regionApi.regionForBounds(bounds), R.OCEANIA);
  assert.equal(regionApi.endpointForBounds(bounds), regionApi.ENDPOINTS[R.OCEANIA]);
});

test('falls back to Europe for invalid coordinates or unknown region names', () => {
  assert.equal(regionApi.regionForCoordinates('invalid', null), R.EUROPE);
  assert.equal(regionApi.endpointForRegion('unknown'), regionApi.ENDPOINTS[R.EUROPE]);
});
