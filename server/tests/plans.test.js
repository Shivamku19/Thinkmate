import test from "node:test";
import assert from "node:assert/strict";
import { plans, findPlanById } from "../configs/plans.js";

test("plans catalog defines non-empty valid pricing tiers", () => {
  assert.ok(Array.isArray(plans));
  assert.equal(plans.length, 3);

  for (const plan of plans) {
    assert.ok(typeof plan._id === "string" && plan._id.length > 0);
    assert.ok(typeof plan.name === "string" && plan.name.length > 0);
    assert.ok(Number.isFinite(plan.price) && plan.price > 0);
    assert.ok(Number.isInteger(plan.credits) && plan.credits > 0);
    assert.ok(Array.isArray(plan.features) && plan.features.length > 0);
  }
});

test("findPlanById returns matching plan for valid ids", () => {
  const pro = findPlanById("pro");
  assert.ok(pro);
  assert.equal(pro.name, "Pro");
  assert.equal(pro.credits, 500);
});

test("findPlanById returns undefined for unknown or invalid ids", () => {
  assert.equal(findPlanById("enterprise"), undefined);
  assert.equal(findPlanById(""), undefined);
  assert.equal(findPlanById(null), undefined);
  assert.equal(findPlanById(123), undefined);
});
