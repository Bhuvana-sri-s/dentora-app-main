/* eslint-disable @typescript-eslint/no-require-imports */
const { app, BrowserWindow, dialog, ipcMain } = require("electron");
const path = require("path");
const fs = require("fs");
const http = require("node:http");
const { createDentoraDatabase } = require("./database.cjs");

const DATA_DIR_NAME = "data";
const DB_FILE_NAME = "dentora.db";
const LEGACY_DB_FILE_NAME = "dentora-db.json";
const EXPORT_DIR = path.resolve(__dirname, "..", "out");
const MIME_TYPES = {
  ".avif": "image/avif",
  ".css": "text/css; charset=utf-8",
  ".gif": "image/gif",
  ".html": "text/html; charset=utf-8",
  ".ico": "image/x-icon",
  ".jpeg": "image/jpeg",
  ".jpg": "image/jpeg",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".otf": "font/otf",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".txt": "text/plain; charset=utf-8",
  ".ttf": "font/ttf",
  ".wasm": "application/wasm",
  ".webp": "image/webp",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
};
let dentoraDatabase;
let staticServer;
let staticServerUrl;
let staticServerCloseStarted = false;

function getDataPath(fileName) {
  const dir = path.join(app.getPath("userData"), DATA_DIR_NAME);
  return path.join(dir, fileName);
}

function isWithinDirectory(directory, filePath) {
  const relativePath = path.relative(directory, filePath);
  return (
    relativePath === "" ||
    (relativePath !== ".." &&
      !relativePath.startsWith(`..${path.sep}`) &&
      !path.isAbsolute(relativePath))
  );
}

function sendTextResponse(response, statusCode, message, extraHeaders = {}) {
  response.writeHead(statusCode, {
    "Content-Type": "text/plain; charset=utf-8",
    "X-Content-Type-Options": "nosniff",
    ...extraHeaders,
  });
  response.end(message);
}

async function serveExportRequest(request, response, exportRoot) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    sendTextResponse(response, 405, "Method not allowed.", {
      Allow: "GET, HEAD",
    });
    return;
  }

  let requestPath;
  try {
    requestPath = decodeURIComponent(
      new URL(request.url || "/", "http://127.0.0.1").pathname,
    );
  } catch {
    sendTextResponse(response, 400, "Invalid request path.");
    return;
  }

  if (requestPath.includes("\0")) {
    sendTextResponse(response, 400, "Invalid request path.");
    return;
  }

  const requestedPath =
    requestPath === "/"
      ? path.join(EXPORT_DIR, "index.html")
      : path.resolve(EXPORT_DIR, `.${requestPath}`);
  const candidates =
    requestPath === "/"
      ? [requestedPath]
      : path.extname(requestedPath)
        ? [requestedPath]
        : [`${requestedPath}.html`, path.join(requestedPath, "index.html")];

  let filePath;
  let fileStats;
  for (const candidate of candidates) {
    if (!isWithinDirectory(EXPORT_DIR, candidate)) {
      sendTextResponse(response, 403, "Forbidden.");
      return;
    }

    let resolvedPath;
    try {
      resolvedPath = await fs.promises.realpath(candidate);
    } catch (error) {
      if (error.code === "ENOENT" || error.code === "ENOTDIR") {
        continue;
      }
      throw error;
    }

    if (!isWithinDirectory(exportRoot, resolvedPath)) {
      sendTextResponse(response, 403, "Forbidden.");
      return;
    }

    const stats = await fs.promises.stat(resolvedPath);
    if (stats.isFile()) {
      filePath = resolvedPath;
      fileStats = stats;
      break;
    }
  }

  if (!filePath || !fileStats) {
    sendTextResponse(response, 404, "Not found.");
    return;
  }

  const extension = path.extname(filePath).toLowerCase();
  response.writeHead(200, {
    "Content-Length": fileStats.size,
    "Content-Type": MIME_TYPES[extension] || "application/octet-stream",
    "X-Content-Type-Options": "nosniff",
  });

  if (request.method === "HEAD") {
    response.end();
    return;
  }

  const stream = fs.createReadStream(filePath);
  stream.once("error", (error) => {
    console.error("Failed to stream exported website file:", error);
    if (!response.headersSent) {
      sendTextResponse(response, 500, "Internal server error.");
    } else {
      response.destroy();
    }
  });
  stream.pipe(response);
}

async function startStaticServer() {
  const exportRoot = await fs.promises.realpath(EXPORT_DIR);
  const server = http.createServer((request, response) => {
    serveExportRequest(request, response, exportRoot).catch((error) => {
      console.error("Failed to serve exported website request:", error);
      if (response.destroyed || response.writableEnded) {
        return;
      }
      if (!response.headersSent) {
        sendTextResponse(response, 500, "Internal server error.");
      } else {
        response.destroy();
      }
    });
  });

  await new Promise((resolve, reject) => {
    const onError = (error) => reject(error);
    server.once("error", onError);
    server.listen(0, "127.0.0.1", () => {
      server.removeListener("error", onError);
      resolve();
    });
  });

  const address = server.address();
  if (!address || typeof address === "string") {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
    throw new Error("The local website server did not receive a TCP address.");
  }

  server.on("error", (error) => {
    console.error("Local website server error:", error);
  });
  staticServer = server;
  staticServerUrl = `http://127.0.0.1:${address.port}`;
  console.log("Serving exported website at", staticServerUrl);
  return staticServerUrl;
}

function registerDatabaseHandlers(database) {
  ipcMain.handle("db:collection:exists", (_event, name) =>
    database.collectionExists(name),
  );
  ipcMain.handle("db:collection:read", (_event, name) =>
    database.readCollection(name),
  );
  ipcMain.handle("db:collection:replace", (_event, name, records) =>
    database.replaceCollection(name, records),
  );
  ipcMain.handle("db:record:upsert", (_event, name, id, record) =>
    database.upsertRecord(name, id, record),
  );
  ipcMain.handle("db:visit-payments:save", (_event, visit, payments) =>
    database.saveVisitAndPayments(visit, payments),
  );
  ipcMain.handle("db:record:delete", (_event, name, id) =>
    database.deleteRecord(name, id),
  );
  ipcMain.handle("db:document:read", (_event, key) =>
    database.readDocument(key),
  );
  ipcMain.handle("db:document:write", (_event, key, value) =>
    database.writeDocument(key, value),
  );
}

function createWindow(serverUrl) {
  const mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  const indexPath = path.join(EXPORT_DIR, "index.html");

  if (!fs.existsSync(indexPath)) {
    dialog.showErrorBox(
      "Build files not found",
      "Could not find the Next.js export output. Run 'npm run build:web' first.",
    );
    app.quit();
    return;
  }

  mainWindow.loadURL(`${serverUrl}/`).catch((error) => {
    console.error("Failed to load exported website:", error);
    dialog.showErrorBox(
      "Website failed to load",
      error instanceof Error ? error.message : String(error),
    );
    app.quit();
  });
}

app.whenReady().then(async () => {
  try {console.log("DENTORA DATABASE PATH:", getDataPath(DB_FILE_NAME));
    dentoraDatabase = createDentoraDatabase({
      databasePath: getDataPath(DB_FILE_NAME),
      legacyJsonPath: getDataPath(LEGACY_DB_FILE_NAME),
    });
    registerDatabaseHandlers(dentoraDatabase);
  } catch (error) {
    console.error("Failed to initialize SQLite database:", error);
    dialog.showErrorBox(
      "Database initialization failed",
      error instanceof Error ? error.message : String(error),
    );
    app.quit();
    return;
  }

  try {
    await startStaticServer();
  } catch (error) {
    console.error("Failed to start local website server:", error);
    dialog.showErrorBox(
      "Website server failed to start",
      error instanceof Error ? error.message : String(error),
    );
    app.quit();
    return;
  }

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow(staticServerUrl);
    }
  });

  app.on("before-quit", (event) => {
    if (staticServer && !staticServerCloseStarted) {
      event.preventDefault();
      staticServerCloseStarted = true;
      const server = staticServer;
      server.close((error) => {
        if (error) {
          console.error("Failed to close local website server:", error);
        }
        staticServer = undefined;
        app.quit();
      });
      server.closeAllConnections();
      return;
    }

    dentoraDatabase?.close();
    dentoraDatabase = undefined;
  });

  createWindow(staticServerUrl);
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});
