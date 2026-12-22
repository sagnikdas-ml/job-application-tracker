import assert from "node:assert/strict";
import test from "node:test";
import { countryForCity } from "../app/hunt/cities.ts";

test("country from a known city: your history first, then the built-in list", () => {
  assert.equal(countryForCity("Amsterdam"), "Netherlands");
  assert.equal(countryForCity("Nürnberg"), "Germany");
  assert.equal(countryForCity("zürich"), "Switzerland");
  assert.equal(countryForCity("Dublin, Ireland"), "Ireland");
  assert.equal(countryForCity("Springfield"), "");
  assert.equal(countryForCity("Springfield", [{ city: "springfield", country: "Other" }]), "Other");
});
