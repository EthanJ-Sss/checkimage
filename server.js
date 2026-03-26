const http = require("node:http");
const fs = require("node:fs/promises");
const path = require("node:path");

const { parseImageList, removeReviewField, upsertReview } = require("./src/app.js");

const HOST = process.env.HOST || "0.0.0.0";
const PORT = Number(process.env.PORT || 4191);
const ROOT_DIR = __dirname;
const IMAGE_LIST_PATH = path.join(ROOT_DIR, "imageList");
const EMBEDDED_SOURCE_PATH = path.join(ROOT_DIR, "src", "image-data.js");
const REVIEW_DATA_FILE =
  process.env.REVIEW_DATA_FILE || path.join(ROOT_DIR, "data", "reviews.json");

const MIME_TYPES = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
};

function jsonResponse(response, statusCode, payload) {
  response.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-cache",
  });
  response.end(JSON.stringify(payload));
}

async function readJsonBody(request) {
  const chunks = [];

  for await (const chunk of request) {
    chunks.push(chunk);
  }

  if (!chunks.length) {
    return {};
  }

  return JSON.parse(Buffer.concat(chunks).toString("utf-8"));
}

async function loadRecords(filePath = IMAGE_LIST_PATH) {
  try {
    const source = await fs.readFile(filePath, "utf-8");
    const records = parseImageList(source);
    if (records.length) {
      return records;
    }
  } catch (_error) {
    // Fall through to the embedded source fallback.
  }

  try {
    const embedded = await fs.readFile(EMBEDDED_SOURCE_PATH, "utf-8");
    const match = embedded.match(/`([\s\S]*)`;/);
    return parseImageList(match ? match[1] : "");
  } catch (_error) {
    return [];
  }
}

function createReviewStore(filePath = REVIEW_DATA_FILE) {
  let data = {};
  let writeQueue = Promise.resolve();

  async function ensureDirectory() {
    await fs.mkdir(path.dirname(filePath), { recursive: true });
  }

  async function load() {
    await ensureDirectory();

    try {
      const content = await fs.readFile(filePath, "utf-8");
      data = content.trim() ? JSON.parse(content) : {};
    } catch (_error) {
      data = {};
      await persist();
    }
  }

  async function persist() {
    await ensureDirectory();
    const tempFile = `${filePath}.tmp`;
    const snapshot = JSON.stringify(data, null, 2);

    writeQueue = writeQueue.then(async () => {
      await fs.writeFile(tempFile, snapshot, "utf-8");
      await fs.rename(tempFile, filePath);
    });

    return writeQueue;
  }

  function getSnapshot() {
    return JSON.parse(JSON.stringify(data));
  }

  function getRecordReviews(recordId) {
    return data[String(recordId)] || {};
  }

  async function saveReview({ reviewerId, recordId, field, decision }) {
    if (!reviewerId || !recordId || !field) {
      throw new Error("Invalid review payload");
    }

    if (decision === null) {
      data = removeReviewField(data, reviewerId, recordId, field);
    } else {
      data = upsertReview(data, reviewerId, recordId, field, decision);
    }

    await persist();
    return getRecordReviews(recordId);
  }

  return {
    load,
    getSnapshot,
    getRecordReviews,
    saveReview,
  };
}

async function serveStaticFile(response, targetPath, method = "GET") {
  const normalizedPath = path.normalize(targetPath);
  const safePath = path.join(ROOT_DIR, normalizedPath);

  if (!safePath.startsWith(ROOT_DIR)) {
    response.writeHead(403);
    response.end("Forbidden");
    return;
  }

  try {
    const content = await fs.readFile(safePath);
    const extension = path.extname(safePath);
    response.writeHead(200, {
      "Content-Type": MIME_TYPES[extension] || "application/octet-stream",
      "Cache-Control": "no-cache",
    });
    response.end(method === "HEAD" ? undefined : content);
  } catch (_error) {
    response.writeHead(404);
    response.end("Not Found");
  }
}

async function createServer() {
  const records = await loadRecords();
  const store = createReviewStore();
  await store.load();

  const server = http.createServer(async (request, response) => {
    try {
      const url = new URL(request.url || "/", `http://${request.headers.host || "localhost"}`);

      if (request.method === "GET" && url.pathname === "/api/health") {
        jsonResponse(response, 200, { ok: true });
        return;
      }

      if (request.method === "GET" && url.pathname === "/api/bootstrap") {
        jsonResponse(response, 200, {
          records,
          reviews: store.getSnapshot(),
        });
        return;
      }

      if (request.method === "GET" && url.pathname === "/api/reviews") {
        jsonResponse(response, 200, {
          reviews: store.getSnapshot(),
        });
        return;
      }

      if (request.method === "POST" && url.pathname === "/api/reviews") {
        const body = await readJsonBody(request);
        const decision =
          body.decision === null || body.decision === "pass" || body.decision === "fail"
            ? body.decision
            : undefined;

        if (!body.reviewerId || !body.recordId || !body.field || decision === undefined) {
          jsonResponse(response, 400, { error: "Invalid review payload" });
          return;
        }

        if (!["characterfull", "halfbody"].includes(body.field)) {
          jsonResponse(response, 400, { error: "Invalid review field" });
          return;
        }

        await store.saveReview({
          reviewerId: body.reviewerId,
          recordId: body.recordId,
          field: body.field,
          decision,
        });

        jsonResponse(response, 200, {
          reviews: store.getSnapshot(),
        });
        return;
      }

      if (request.method === "GET" || request.method === "HEAD") {
        const targetPath = url.pathname === "/" ? "index.html" : url.pathname.slice(1);
        await serveStaticFile(response, targetPath, request.method);
        return;
      }

      response.writeHead(405);
      response.end("Method Not Allowed");
    } catch (error) {
      jsonResponse(response, 500, {
        error: error instanceof Error ? error.message : "Internal Server Error",
      });
    }
  });

  return { server, records, store };
}

async function startServer() {
  const { server } = await createServer();
  server.listen(PORT, HOST, () => {
    console.log(`checkimage server running at http://${HOST}:${PORT}`);
  });
  return server;
}

module.exports = {
  REVIEW_DATA_FILE,
  createReviewStore,
  createServer,
  loadRecords,
  readJsonBody,
  startServer,
};

if (require.main === module) {
  startServer().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
