import assert from "node:assert/strict";
import {foldName} from "../dist/js/destination-search.js";

// Derive a small lookup for the playable catalog from the gazetteer already
// shipped for the guessing map. Browsing a destination needs no city database.
export function destinationNames(places, english, scenes, regions) {
  const countries = Object.entries(regions).map(([code,row]) => {
    const names = [...new Set([code,row.en,row.vi,...row.aliases].filter(Boolean))];
    return {names,keys:names.map(foldName)};
  });
  for (const place of places) {
    const translation = english[place.id];
    const alternatives = new Set(place.country.split("/").map(name=>name.trim()));
    for (const name of translation.country.split("/")) {
      const matches = countries.filter(country=>country.keys.includes(foldName(name)));
      assert.equal(matches.length,1,"Gazetteer region for "+place.id+": "+name);
      for (const alias of matches[0].names) alternatives.add(alias);
    }
    place.search = {names:[...new Set([place.name,translation.name])],countries:[...alternatives],vehicle:scenes[place.id].vehicle};
  }
  return places;
}
