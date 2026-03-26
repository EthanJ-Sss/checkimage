const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");

const { createReviewStore } = require("../server.js");

test("review store persists reviews to disk", async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "checkimage-"));
  const filePath = path.join(tempDir, "reviews.json");
  const store = createReviewStore(filePath);

  await store.load();
  await store.saveReview({
    reviewerId: "reviewer-a",
    recordId: 12,
    field: "characterfull",
    decision: "pass",
  });

  const snapshot = store.getSnapshot();
  assert.equal(snapshot["12"]["reviewer-a"].characterfull, "pass");

  const secondStore = createReviewStore(filePath);
  await secondStore.load();
  const secondSnapshot = secondStore.getSnapshot();
  assert.equal(secondSnapshot["12"]["reviewer-a"].characterfull, "pass");
});

test("review store removes field when decision is null", async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "checkimage-"));
  const filePath = path.join(tempDir, "reviews.json");
  const store = createReviewStore(filePath);

  await store.load();
  await store.saveReview({
    reviewerId: "reviewer-a",
    recordId: 3,
    field: "halfbody",
    decision: "fail",
  });
  await store.saveReview({
    reviewerId: "reviewer-a",
    recordId: 3,
    field: "halfbody",
    decision: null,
  });

  const snapshot = store.getSnapshot();
  assert.equal(snapshot["3"], undefined);
});
