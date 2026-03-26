const test = require("node:test");
const assert = require("node:assert/strict");

const {
  buildResultsRows,
  getIndexAfterOrderChange,
  getOrderedRecords,
  getReviewSummary,
  loadDefaultRecords,
  parseImageList,
  summarizeRecordReviews,
  upsertReview,
} = require("../src/app.js");

const sampleInput = `halfbody_image_path & charcterfull_url
Total records: 2
#	charcterfull_url	halfbody_image_path
1	https://cdn.example.com/full-1.png	https://cdn.example.com/half-1.png
2	https://cdn.example.com/full-2.png	https://cdn.example.com/half-2.png`;

test("parseImageList parses tabular text into records", () => {
  const records = parseImageList(sampleInput);

  assert.equal(records.length, 2);
  assert.deepEqual(records[0], {
    id: 1,
    characterfullUrl: "https://cdn.example.com/full-1.png",
    halfbodyUrl: "https://cdn.example.com/half-1.png",
  });
});

test("upsertReview stores nested per-reviewer review result", () => {
  const first = upsertReview(
    {},
    "reviewer-a",
    1,
    "characterfull",
    "pass",
    "2026-03-25T12:00:00.000Z",
  );
  const second = upsertReview(
    first,
    "reviewer-a",
    1,
    "halfbody",
    "fail",
    "2026-03-25T12:00:01.000Z",
  );

  assert.equal(second["1"]["reviewer-a"].characterfull, "pass");
  assert.equal(second["1"]["reviewer-a"].halfbody, "fail");
  assert.equal(second["1"]["reviewer-a"].updatedAt, "2026-03-25T12:00:01.000Z");
});

test("getOrderedRecords supports descending order", () => {
  const records = parseImageList(sampleInput);
  const ordered = getOrderedRecords(records, "desc");

  assert.equal(ordered[0].id, 2);
  assert.equal(ordered[1].id, 1);
});

test("getIndexAfterOrderChange resets to the first record of the selected order", () => {
  assert.equal(getIndexAfterOrderChange(0, 2, "desc"), 0);
  assert.equal(getIndexAfterOrderChange(1, 2, "desc"), 0);
  assert.equal(getIndexAfterOrderChange(1, 2, "asc"), 0);
  assert.equal(getIndexAfterOrderChange(3, 0, "desc"), 0);
});

test("summarizeRecordReviews separates mine and others", () => {
  const recordReviews = {
    "reviewer-a": {
      characterfull: "pass",
      updatedAt: "2026-03-25T12:00:00.000Z",
    },
    "reviewer-b": {
      characterfull: "fail",
      halfbody: "pass",
      updatedAt: "2026-03-25T12:00:03.000Z",
    },
    "reviewer-c": {
      characterfull: "pass",
      halfbody: "fail",
      updatedAt: "2026-03-25T12:00:02.000Z",
    },
  };

  const summary = summarizeRecordReviews(recordReviews, "reviewer-a");

  assert.deepEqual(summary.myReview, {
    characterfull: "pass",
    halfbody: "pending",
  });
  assert.equal(summary.other.characterfull.pass, 1);
  assert.equal(summary.other.characterfull.fail, 1);
  assert.equal(summary.other.halfbody.pass, 1);
  assert.equal(summary.other.halfbody.fail, 1);
  assert.equal(summary.reviewerCount, 3);
  assert.equal(summary.status, "有分歧");
  assert.equal(summary.updatedAt, "2026-03-25T12:00:03.000Z");
});

test("getReviewSummary calculates collaborative dashboard counts", () => {
  const records = parseImageList(sampleInput);
  const reviews = {
    "1": {
      "reviewer-a": {
        characterfull: "pass",
        halfbody: "fail",
        updatedAt: "2026-03-25T12:00:00.000Z",
      },
      "reviewer-b": {
        characterfull: "fail",
        halfbody: "fail",
        updatedAt: "2026-03-25T12:00:03.000Z",
      },
    },
    "2": {
      "reviewer-b": {
        characterfull: "pass",
        updatedAt: "2026-03-25T12:00:01.000Z",
      },
    },
  };

  const summary = getReviewSummary(records, reviews, "reviewer-a");

  assert.deepEqual(summary, {
    totalRecords: 2,
    myCompletedRecords: 1,
    sharedReviewedRecords: 2,
    conflictedRecords: 1,
    otherReviewedRecords: 2,
  });
});

test("buildResultsRows returns collaborative row data", () => {
  const records = parseImageList(sampleInput);
  const reviews = {
    "1": {
      "reviewer-a": {
        characterfull: "pass",
        updatedAt: "2026-03-25T12:00:00.000Z",
      },
      "reviewer-b": {
        characterfull: "fail",
        halfbody: "pass",
        updatedAt: "2026-03-25T12:00:03.000Z",
      },
      "reviewer-c": {
        characterfull: "pass",
        halfbody: "fail",
        updatedAt: "2026-03-25T12:00:02.000Z",
      },
    },
  };

  const rows = buildResultsRows(records, reviews, "reviewer-a");

  assert.equal(rows.length, 2);
  assert.deepEqual(rows[0], {
    id: 1,
    characterfullUrl: "https://cdn.example.com/full-1.png",
    halfbodyUrl: "https://cdn.example.com/half-1.png",
    myCharacterfullDecision: "pass",
    myHalfbodyDecision: "pending",
    otherCharacterfullSummary: "1 过关 / 1 不过关",
    otherHalfbodySummary: "1 过关 / 1 不过关",
    reviewerCount: 3,
    status: "有分歧",
    updatedAt: "2026-03-25T12:00:03.000Z",
  });
  assert.equal(rows[1].status, "待评审");
  assert.equal(rows[1].otherCharacterfullSummary, "无人评审");
});

test("loadDefaultRecords parses source text and returns records", () => {
  const records = loadDefaultRecords(sampleInput);

  assert.equal(records.length, 2);
  assert.equal(records[1].id, 2);
});
