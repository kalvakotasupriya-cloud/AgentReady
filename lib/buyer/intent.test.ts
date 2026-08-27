import assert from "node:assert/strict";
import test from "node:test";
import { parseIntent } from "./intent.ts";

test("parses running shoes under ₹5000", () => {
  const i = parseIntent("I need running shoes under ₹5000");
  assert.equal(i.maxPrice, 5000);
  assert.equal(i.category, "shoes");
});

test("parses travel under ₹1000", () => {
  const i = parseIntent("I need something for travel under ₹1000");
  assert.equal(i.maxPrice, 1000);
  assert.equal(i.category, "travel");
});

test("parses medium socks", () => {
  const i = parseIntent("I need medium socks");
  assert.equal(i.category, "socks");
});

test("parses water bottle around 800", () => {
  const i = parseIntent("I want a water bottle around ₹800");
  assert.equal(i.maxPrice, 800);
  assert.ok(i.keywords.includes("water") || i.keywords.includes("bottle"));
});

test("clarification for vague request", () => {
  const i = parseIntent("I need something nice");
  assert.equal(i.category, undefined);
  assert.equal(i.maxPrice, undefined);
});
