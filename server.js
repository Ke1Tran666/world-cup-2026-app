const http = require("http");
const fs = require("fs");
const path = require("path");

const PORT = Number(process.env.PORT) || 5173;
const API_URL = "https://wc26table.vercel.app/api/matches";
const SQUADS_URL =
  "https://en.wikipedia.org/w/api.php?action=parse&page=2026_FIFA_World_Cup_squads&prop=wikitext&format=json&origin=*";
const ROOT = __dirname;
let squadsCache = { timestamp: 0, wikitext: "" };

const contentTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
};

function send(res, status, body, headers = {}) {
  res.writeHead(status, headers);
  res.end(body);
}

function proxyMatches(res) {
  httpsGet(API_URL)
    .then((body) => {
      send(res, 200, body, {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
      });
    })
    .catch((error) => {
      send(
        res,
        502,
        JSON.stringify({ error: "Không tải được dữ liệu World Cup 2026", detail: error.message }),
        { "Content-Type": "application/json; charset=utf-8" }
      );
    });
}

function proxySquad(req, res) {
  const team = new URL(req.url, `http://localhost:${PORT}`).searchParams.get("team");
  if (!team) {
    send(res, 400, JSON.stringify({ error: "Missing team" }), {
      "Content-Type": "application/json; charset=utf-8",
    });
    return;
  }

  getSquadsWikitext()
    .then((wikitext) => {
      const squad = parseSquad(wikitext, team);
      send(res, 200, JSON.stringify(squad), {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "public, max-age=900",
      });
    })
    .catch((error) => {
      send(
        res,
        502,
        JSON.stringify({ error: "Không tải được danh sách cầu thủ", detail: error.message }),
        { "Content-Type": "application/json; charset=utf-8" }
      );
    });
}

function getSquadsWikitext() {
  const cacheAge = Date.now() - squadsCache.timestamp;
  if (squadsCache.wikitext && cacheAge < 15 * 60 * 1000) {
    return Promise.resolve(squadsCache.wikitext);
  }

  return httpsGet(SQUADS_URL).then((body) => {
    const parsed = JSON.parse(body);
    const wikitext = parsed.parse?.wikitext?.["*"] || "";
    squadsCache = { timestamp: Date.now(), wikitext };
    return wikitext;
  });
}

function parseSquad(wikitext, team) {
  const wikiTeam = wikiTeamName(team);
  const escapedTeam = wikiTeam.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const sectionPattern = new RegExp(`===${escapedTeam}===[\\s\\S]*?(?=\\n===|\\n==Statistics==|$)`);
  const section = wikitext.match(sectionPattern)?.[0] || "";
  const coach = cleanWiki(section.match(/Coach:\\s*([^\\n]+)/)?.[1] || "");
  const players = [];

  section.split("\n").forEach((line) => {
    if (!line.startsWith("{{nat fs g player")) return;
    const fields = parseTemplateFields(line);
    players.push({
      no: fields.no || "",
      position: positionVi(fields.pos || ""),
      name: cleanWiki(fields.name || ""),
      caps: fields.caps || "",
      goals: fields.goals || "",
      club: cleanWiki(fields.club || ""),
      clubnat: fields.clubnat || "",
    });
  });

  return {
    team,
    wikiTeam,
    coach,
    source: "Wikipedia - 2026 FIFA World Cup squads",
    updatedAt: new Date().toISOString(),
    players,
  };
}

function wikiTeamName(team) {
  const aliases = {
    "Bosnia-Herzegovina": "Bosnia and Herzegovina",
    Czechia: "Czech Republic",
    Türkiye: "Turkey",
  };
  return aliases[team] || team;
}

function positionVi(position) {
  return (
    {
      GK: "Thủ môn",
      DF: "Hậu vệ",
      MF: "Tiền vệ",
      FW: "Tiền đạo",
    }[position] || position
  );
}

function parseTemplateFields(line) {
  const inner = line.replace(/^\{\{nat fs g player\|/, "").replace(/\}\}$/, "");
  return splitTopLevel(inner, "|").reduce((fields, part) => {
    const index = part.indexOf("=");
    if (index === -1) return fields;
    const key = part.slice(0, index).trim();
    const value = part.slice(index + 1).trim();
    fields[key] = value;
    return fields;
  }, {});
}

function splitTopLevel(value, separator) {
  const parts = [];
  let current = "";
  let linkDepth = 0;
  let templateDepth = 0;

  for (let index = 0; index < value.length; index += 1) {
    const two = value.slice(index, index + 2);
    if (two === "[[") {
      linkDepth += 1;
      current += two;
      index += 1;
      continue;
    }
    if (two === "]]") {
      linkDepth = Math.max(0, linkDepth - 1);
      current += two;
      index += 1;
      continue;
    }
    if (two === "{{") {
      templateDepth += 1;
      current += two;
      index += 1;
      continue;
    }
    if (two === "}}") {
      templateDepth = Math.max(0, templateDepth - 1);
      current += two;
      index += 1;
      continue;
    }
    if (value[index] === separator && linkDepth === 0 && templateDepth === 0) {
      parts.push(current);
      current = "";
      continue;
    }
    current += value[index];
  }

  parts.push(current);
  return parts;
}

function cleanWiki(value) {
  return String(value || "")
    .replace(/<ref[\s\S]*?<\/ref>/g, "")
    .replace(/<ref[^>]*\/>/g, "")
    .replace(/\{\{#invoke:flag\|icon\|[^}]+\}\}/g, "")
    .replace(/\{\{[^}]+\}\}/g, "")
    .replace(/\[\[[^\]|]+\|([^\]]+)\]\]/g, "$1")
    .replace(/\[\[([^\]]+)\]\]/g, "$1")
    .replace(/&nbsp;/g, " ")
    .replace(/''/g, "")
    .trim();
}

function httpsGet(url) {
  const https = require("https");
  return new Promise((resolve, reject) => {
    const request = https.get(
      url,
      { headers: { "User-Agent": "world-cup-2026-dashboard/1.0" } },
      (response) => {
        let data = "";
        response.setEncoding("utf8");
        response.on("data", (chunk) => {
          data += chunk;
        });
        response.on("end", () => {
          if (response.statusCode >= 200 && response.statusCode < 300) {
            resolve(data);
          } else {
            reject(new Error(`Upstream status ${response.statusCode}`));
          }
        });
      }
    );
    request.on("error", reject);
    request.setTimeout(15000, () => {
      request.destroy(new Error("Upstream timeout"));
    });
  });
}

function serveFile(req, res) {
  const urlPath = decodeURIComponent(new URL(req.url, `http://localhost:${PORT}`).pathname);
  const safePath = urlPath === "/" ? "/index.html" : urlPath;
  const filePath = path.join(ROOT, safePath);
  const relative = path.relative(ROOT, filePath);

  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    send(res, 403, "Forbidden", { "Content-Type": "text/plain; charset=utf-8" });
    return;
  }

  fs.readFile(filePath, (error, data) => {
    if (error) {
      send(res, 404, "Not found", { "Content-Type": "text/plain; charset=utf-8" });
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    send(res, 200, data, {
      "Content-Type": contentTypes[ext] || "application/octet-stream",
      "Cache-Control": "no-store",
    });
  });
}

const server = http.createServer((req, res) => {
  if (req.url.startsWith("/api/matches")) {
    proxyMatches(res);
    return;
  }

  if (req.url.startsWith("/api/squad")) {
    proxySquad(req, res);
    return;
  }

  serveFile(req, res);
});

function listen(port) {
  server.once("error", (error) => {
    if (error.code === "EADDRINUSE") {
      console.log(`Port ${port} đang bận, thử cổng ${port + 1}...`);
      listen(port + 1);
      return;
    }

    throw error;
  });

  server.listen(port, () => {
    console.log(`World Cup 2026 app: http://localhost:${port}`);
  });
}

listen(PORT);
