const API_ENDPOINT = "/api/matches";
const REFRESH_INTERVAL = 30000;

let matches = [];
let selectedGroup = "A";
let selectedTeam = "";
let selectedStatus = "all";
let selectedRosterTeam = "";
let rosterSearchQuery = "";
const squadCache = new Map();
let refreshTimer;

const matchList = document.querySelector("#matchList");
const roundFilter = document.querySelector("#roundFilter");
const statusFilter = document.querySelector("#statusFilter");
const teamSearch = document.querySelector("#teamSearch");
const groupTabs = document.querySelector("#groupTabs");
const groupTable = document.querySelector("#groupTable");
const spotlightGrid = document.querySelector("#spotlightGrid");
const favoritePicker = document.querySelector("#favoritePicker");
const favoriteOutput = document.querySelector("#favoriteOutput");
const bracket = document.querySelector("#bracket");
const teamRosterSearch = document.querySelector("#teamRosterSearch");
const teamRosterList = document.querySelector("#teamRosterList");
const rosterHeader = document.querySelector("#rosterHeader");
const rosterGrid = document.querySelector("#rosterGrid");
const matchModal = document.querySelector("#matchModal");
const matchModalContent = document.querySelector("#matchModalContent");

const statusLabels = {
  notstarted: "Sắp diễn ra",
  finished: "Kết thúc",
  "1h": "Hiệp 1",
  "2h": "Hiệp 2",
  ht: "Nghỉ giữa hiệp",
  et: "Hiệp phụ",
  pens: "Luân lưu",
};

const teamNameVi = {
  Algeria: "Algeria",
  Argentina: "Argentina",
  Australia: "Úc",
  Austria: "Áo",
  Belgium: "Bỉ",
  "Bosnia-Herzegovina": "Bosnia và Herzegovina",
  "Bosnia and Herzegovina": "Bosnia và Herzegovina",
  Brazil: "Brazil",
  Canada: "Canada",
  "Cape Verde": "Cape Verde",
  Chile: "Chile",
  Colombia: "Colombia",
  Croatia: "Croatia",
  Curaçao: "Curaçao",
  Czechia: "Séc",
  Denmark: "Đan Mạch",
  "DR Congo": "CHDC Congo",
  Ecuador: "Ecuador",
  Egypt: "Ai Cập",
  England: "Anh",
  France: "Pháp",
  Germany: "Đức",
  Ghana: "Ghana",
  Greece: "Hy Lạp",
  Haiti: "Haiti",
  Iran: "Iran",
  Iraq: "Iraq",
  "Ivory Coast": "Bờ Biển Ngà",
  Japan: "Nhật Bản",
  Jordan: "Jordan",
  Mexico: "Mexico",
  Morocco: "Ma Rốc",
  Netherlands: "Hà Lan",
  "New Zealand": "New Zealand",
  Nigeria: "Nigeria",
  Norway: "Na Uy",
  Panama: "Panama",
  Paraguay: "Paraguay",
  Peru: "Peru",
  Poland: "Ba Lan",
  Portugal: "Bồ Đào Nha",
  Qatar: "Qatar",
  Scotland: "Scotland",
  "Saudi Arabia": "Ả Rập Xê Út",
  Senegal: "Senegal",
  Serbia: "Serbia",
  "South Africa": "Nam Phi",
  "South Korea": "Hàn Quốc",
  Spain: "Tây Ban Nha",
  Sweden: "Thụy Điển",
  Switzerland: "Thụy Sĩ",
  Tunisia: "Tunisia",
  Türkiye: "Thổ Nhĩ Kỳ",
  "United States": "Hoa Kỳ",
  Uruguay: "Uruguay",
  Uzbekistan: "Uzbekistan",
};

function normalizeText(value) {
  return String(value || "").normalize("NFC");
}

function teamCode(team, iso2) {
  if (iso2) return normalizeText(iso2).toUpperCase();
  return normalizeText(team).slice(0, 3).toUpperCase();
}

function displayTeam(team) {
  const normalized = normalizeText(team);
  return teamNameVi[normalized] || normalized;
}

function flagUrl(iso2) {
  const code = normalizeText(iso2).toLowerCase();
  if (!code) return "";
  if (code === "eng") return "https://flagcdn.com/w80/gb-eng.png";
  if (code === "sco") return "https://flagcdn.com/w80/gb-sct.png";
  return `https://flagcdn.com/w80/${code}.png`;
}

function flagMarkup(team, iso2) {
  const url = flagUrl(iso2);
  if (!url) return `<span class="flag fallback">${teamCode(team, iso2)}</span>`;

  return `
    <span class="flag">
      <img src="${url}" alt="Cờ ${displayTeam(team)}" loading="lazy" onerror="this.parentElement.classList.add('fallback'); this.remove();" />
      <span>${teamCode(team, iso2)}</span>
    </span>
  `;
}

function parseLocalDate(match) {
  const [datePart, timePart = "00:00"] = normalizeText(match.local_date).split(" ");
  const [day, month, year] = datePart.split("/").map(Number);
  const [hour, minute] = timePart.split(":").map(Number);
  return new Date(year, month - 1, day, hour, minute);
}

function formatDate(match) {
  return normalizeText(match.local_date || "").replace(" ", " - ");
}

function statusText(match) {
  if (match.finished || match.status === "finished") return "Kết thúc";
  if (match.status === "notstarted") return "Sắp diễn ra";
  if (match.time_elapsed && match.time_elapsed !== "notstarted") {
    return `${statusLabels[match.status] || "Đang đá"} • ${match.time_elapsed}'`;
  }
  return statusLabels[match.status] || normalizeText(match.status);
}

function isLive(match) {
  return !match.finished && match.status && match.status !== "notstarted";
}

function scoreMarkup(match) {
  if (match.status === "notstarted") return `<span class="versus">VS</span>`;
  return `<span class="score">${match.home_score} - ${match.away_score}</span>`;
}

function matchCard(match) {
  return `
    <article class="match-card ${isLive(match) ? "is-live" : ""}" data-match-id="${match.match_id}" tabindex="0" role="button" aria-label="Xem thống kê trận ${displayTeam(match.home_team_name)} và ${displayTeam(match.away_team_name)}">
      <div class="match-teams">
        <div class="team team-home">${flagMarkup(match.home_team_name, match.home_team_iso2)}${displayTeam(match.home_team_name)}</div>
        <div class="score-box">${scoreMarkup(match)}</div>
        <div class="team team-away">${flagMarkup(match.away_team_name, match.away_team_iso2)}${displayTeam(match.away_team_name)}</div>
      </div>
      <div class="venue">
        <span class="status-pill">${statusText(match)}</span>
        <strong>#${match.match_id} • ${formatDate(match)}</strong>
        <div class="match-meta">${match.stage_label}${match.group ? ` - Bảng ${match.group}` : ""}</div>
        <div class="match-meta">${match.stadium_name}, ${match.stadium_city}</div>
      </div>
    </article>
  `;
}

function openMatchModal(matchId) {
  const match = matches.find((item) => item.match_id === String(matchId));
  if (!match) return;

  matchModalContent.innerHTML = matchStatsMarkup(match);
  matchModal.classList.add("open");
  matchModal.setAttribute("aria-hidden", "false");
  document.body.classList.add("modal-open");
}

function closeMatchModal() {
  matchModal.classList.remove("open");
  matchModal.setAttribute("aria-hidden", "true");
  document.body.classList.remove("modal-open");
}

function matchStatsMarkup(match) {
  const homeScore = match.status === "notstarted" ? "-" : match.home_score;
  const awayScore = match.status === "notstarted" ? "-" : match.away_score;
  const halftime = match.match_score?.halftime || "Chưa có";
  const fulltime = match.match_score?.fulltime || (match.finished ? `${match.home_score}-${match.away_score}` : "Chưa có");
  return `
    <div class="modal-match-header">
      <span class="badge">${match.stage_label}${match.group ? ` • Bảng ${match.group}` : ""}</span>
      <h3 id="matchModalTitle">
        ${flagMarkup(match.home_team_name, match.home_team_iso2)}
        ${displayTeam(match.home_team_name)}
        <strong>${homeScore} - ${awayScore}</strong>
        ${displayTeam(match.away_team_name)}
        ${flagMarkup(match.away_team_name, match.away_team_iso2)}
      </h3>
      <p>${formatDate(match)} • ${statusText(match)}</p>
    </div>

    <div class="stats-grid">
      <article>
        <span>Mã trận</span>
        <strong>#${match.match_id}</strong>
      </article>
      <article>
        <span>Hiệp 1</span>
        <strong>${halftime}</strong>
      </article>
      <article>
        <span>Cả trận</span>
        <strong>${fulltime}</strong>
      </article>
      <article>
        <span>Thời gian</span>
        <strong>${match.time_elapsed === "notstarted" ? "Chưa bắt đầu" : `${match.time_elapsed}'`}</strong>
      </article>
    </div>

  `;
}

function matchSection(title, items, emptyText) {
  return `
    <section class="match-section">
      <div class="match-section-heading">
        <h3>${title}</h3>
        <span>${items.length} trận</span>
      </div>
      <div class="match-section-list">
        ${
          items.length
            ? items.map(matchCard).join("")
            : `<article class="match-card state-card">${emptyText}</article>`
        }
      </div>
    </section>
  `;
}

function setLoading(message) {
  matchList.innerHTML = `<article class="match-card state-card">${message}</article>`;
  spotlightGrid.innerHTML = `<article class="spotlight-card">Đang tải dữ liệu...</article>`;
  groupTabs.innerHTML = "";
  groupTable.innerHTML = "";
  favoritePicker.innerHTML = "";
  favoriteOutput.innerHTML = "";
  bracket.innerHTML = "";
}

async function loadMatches() {
  try {
    const response = await fetch(`${API_ENDPOINT}?t=${Date.now()}`, { cache: "no-store" });
    if (!response.ok) throw new Error(`API status ${response.status}`);

    const data = await response.json();
    matches = data
      .map((match) => ({
        ...match,
        home_team_name: normalizeText(match.home_team_name),
        away_team_name: normalizeText(match.away_team_name),
        stage_label: normalizeText(match.stage_label),
        stadium_name: normalizeText(match.stadium_name),
        stadium_city: normalizeText(match.stadium_city),
        stadium_country: normalizeText(match.stadium_country),
      }))
      .sort((a, b) => parseLocalDate(a) - parseLocalDate(b));

    selectedTeam = selectedTeam || getTeams()[0] || "";
    selectedRosterTeam = selectedRosterTeam || getTeams()[0] || "";
    renderAll();
    updateSourceStatus();
  } catch (error) {
    console.error(error);
    setLoading(
      "Không tải được dữ liệu thời gian thực. Hãy chạy bằng `node server.js` để dùng proxy API."
    );
  }
}

function updateSourceStatus() {
  const footer = document.querySelector(".footer span:last-child");
  if (!footer) return;
  footer.textContent = `Dữ liệu thật từ wc26table.vercel.app/api/matches • cập nhật ${new Date().toLocaleTimeString("vi-VN")}`;
}

function getTeams() {
  return Array.from(
    new Set(
      matches
        .filter((match) => match.phase === "group")
        .flatMap((match) => [match.home_team_name, match.away_team_name])
        .filter(Boolean)
    )
  ).sort((a, b) => a.localeCompare(b));
}

function getTeamIsoMap() {
  return matches.reduce((map, match) => {
    if (match.home_team_name && match.home_team_iso2) map[match.home_team_name] = match.home_team_iso2;
    if (match.away_team_name && match.away_team_iso2) map[match.away_team_name] = match.away_team_iso2;
    return map;
  }, {});
}

function getTeamGroupMap() {
  return matches.reduce((map, match) => {
    if (match.group && match.home_team_name) map[match.home_team_name] = match.group;
    if (match.group && match.away_team_name) map[match.away_team_name] = match.group;
    return map;
  }, {});
}

function renderMatches() {
  const round = roundFilter.value;
  const status = selectedStatus;
  const query = teamSearch.value.trim().toLowerCase();
  const filtered = matches.filter((match) => {
    const roundMatch = round === "all" || match.stage_key === round || match.phase === round;
    const statusMatch =
      status === "all" ||
      (status === "upcoming" && match.status === "notstarted") ||
      (status === "finished" && (match.finished || match.status === "finished")) ||
      (status === "live" && isLive(match));
    const haystack = [
      match.home_team_name,
      match.away_team_name,
      displayTeam(match.home_team_name),
      displayTeam(match.away_team_name),
    ]
      .join(" ")
      .toLowerCase();
    return roundMatch && statusMatch && (!query || haystack.includes(query));
  });

  if (!filtered.length) {
    matchList.innerHTML = `<article class="match-card state-card">Không tìm thấy trận phù hợp.</article>`;
    return;
  }

  const live = filtered.filter(isLive);
  const finished = filtered.filter((match) => match.finished || match.status === "finished");
  const upcoming = filtered.filter((match) => match.status === "notstarted");

  if (status === "upcoming") {
    matchList.innerHTML = matchSection(
      "Trận đấu sắp diễn ra",
      upcoming,
      "Không có trận sắp diễn ra trong bộ lọc này."
    );
    return;
  }

  if (status === "finished") {
    matchList.innerHTML = matchSection(
      "Trận đấu đã diễn ra",
      finished,
      "Chưa có trận đã diễn ra trong bộ lọc này."
    );
    return;
  }

  if (status === "live") {
    matchList.innerHTML = matchSection(
      "Trận đấu đang diễn ra",
      live,
      "Không có trận đang diễn ra trong bộ lọc này."
    );
    return;
  }

  matchList.innerHTML = [
    live.length ? matchSection("Trận đấu đang diễn ra", live, "") : "",
    upcoming.length
      ? matchSection("Trận đấu sắp diễn ra", upcoming, "Không có trận sắp diễn ra trong bộ lọc này.")
      : "",
    finished.length
      ? matchSection("Trận đấu đã diễn ra", finished, "Chưa có trận đã diễn ra trong bộ lọc này.")
      : "",
  ].join("");
}

function renderSpotlight() {
  const now = new Date();
  const live = matches.filter(isLive);
  const upcoming = matches.filter((match) => parseLocalDate(match) >= now && match.status === "notstarted");
  const final = matches.find((match) => match.stage_key === "final");
  const featured = [...live, ...upcoming.slice(0, 3), final].filter(Boolean).slice(0, 4);

  spotlightGrid.innerHTML = featured
    .map(
      (match) => `
        <article class="spotlight-card ${isLive(match) ? "is-live" : ""}">
          <span class="badge">${statusText(match)}</span>
          <div class="spotlight-matchup">
            <div class="spotlight-team home">
              ${flagMarkup(match.home_team_name, match.home_team_iso2)}
              <strong>${displayTeam(match.home_team_name)}</strong>
            </div>
            <span class="spotlight-vs">VS</span>
            <div class="spotlight-team away">
              ${flagMarkup(match.away_team_name, match.away_team_iso2)}
              <strong>${displayTeam(match.away_team_name)}</strong>
            </div>
            <p class="match-meta">${formatDate(match)} - ${match.stadium_city}</p>
          </div>
        </article>
      `
    )
    .join("");
}

function buildStandings() {
  const standings = {};

  matches
    .filter((match) => match.phase === "group")
    .forEach((match) => {
      standings[match.group] ||= {};
      [match.home_team_name, match.away_team_name].forEach((team) => {
        standings[match.group][team] ||= {
          team,
          played: 0,
          won: 0,
          draw: 0,
          lost: 0,
          goalsFor: 0,
          goalsAgainst: 0,
          points: 0,
        };
      });

      if (!match.finished && match.status !== "finished") return;

      const home = standings[match.group][match.home_team_name];
      const away = standings[match.group][match.away_team_name];
      const homeScore = Number(match.home_score) || 0;
      const awayScore = Number(match.away_score) || 0;

      home.played += 1;
      away.played += 1;
      home.goalsFor += homeScore;
      home.goalsAgainst += awayScore;
      away.goalsFor += awayScore;
      away.goalsAgainst += homeScore;

      if (homeScore > awayScore) {
        home.won += 1;
        away.lost += 1;
        home.points += 3;
      } else if (homeScore < awayScore) {
        away.won += 1;
        home.lost += 1;
        away.points += 3;
      } else {
        home.draw += 1;
        away.draw += 1;
        home.points += 1;
        away.points += 1;
      }
    });

  return standings;
}

function renderGroupTabs() {
  const groups = Object.keys(buildStandings()).sort();
  selectedGroup = groups.includes(selectedGroup) ? selectedGroup : groups[0];
  groupTabs.innerHTML = groups
    .map(
      (group) =>
        `<button class="${group === selectedGroup ? "active" : ""}" data-group="${group}">Bảng ${group}</button>`
    )
    .join("");
}

function renderGroup() {
  const standings = buildStandings()[selectedGroup] || {};
  const isoMap = getTeamIsoMap();
  const rows = Object.values(standings).sort((a, b) => {
    const gdA = a.goalsFor - a.goalsAgainst;
    const gdB = b.goalsFor - b.goalsAgainst;
    return b.points - a.points || gdB - gdA || b.goalsFor - a.goalsFor || a.team.localeCompare(b.team);
  });

  groupTable.innerHTML = rows
    .map((row) => {
      const goalDiff = row.goalsFor - row.goalsAgainst;
      return `
        <tr>
          <td>
            <div class="standing-team">${flagMarkup(row.team, isoMap[row.team])}<strong>${displayTeam(row.team)}</strong></div>
            <div class="standing-sub">Bảng ${selectedGroup}</div>
          </td>
          <td>${row.played}</td>
          <td>${row.won}</td>
          <td>${row.draw}</td>
          <td>${row.lost}</td>
          <td>${goalDiff > 0 ? "+" : ""}${goalDiff}</td>
          <td><strong>${row.points}</strong></td>
        </tr>
      `;
    })
    .join("");
}

function renderFavorites() {
  const teams = getTeams();
  selectedTeam = teams.includes(selectedTeam) ? selectedTeam : teams[0] || "";

  favoritePicker.innerHTML = teams
    .slice(0, 18)
    .map((team) => `<button class="${team === selectedTeam ? "active" : ""}" data-team="${team}">${flagMarkup(team, getTeamIsoMap()[team])}</button>`)
    .join("");

  const teamMatches = matches.filter(
    (match) => match.home_team_name === selectedTeam || match.away_team_name === selectedTeam
  );

  favoriteOutput.innerHTML = teamMatches.length
    ? teamMatches
        .map(
          (match) => `
            <article class="match-card">
              <strong class="favorite-match-title">
                ${flagMarkup(match.home_team_name, match.home_team_iso2)}
                ${displayTeam(match.home_team_name)} vs ${displayTeam(match.away_team_name)}
                ${flagMarkup(match.away_team_name, match.away_team_iso2)}
              </strong>
              <span class="match-meta">${formatDate(match)} - ${statusText(match)}</span>
            </article>
          `
        )
        .join("")
    : `<article class="match-card state-card">Chưa có trận cho đội đã chọn.</article>`;
}

function renderBracket() {
  const rounds = matches
    .filter((match) => match.phase === "knockout")
    .reduce((acc, match) => {
      acc[match.stage_key] ||= { label: match.stage_label, games: [] };
      acc[match.stage_key].games.push(match);
      return acc;
    }, {});

  const order = ["round32", "round16", "quarterfinal", "semifinal", "third_place", "final"];

  bracket.innerHTML = order
    .filter((key) => rounds[key])
    .map(
      (key) => `
        <div class="round">
          <h3>${rounds[key].label}</h3>
          ${rounds[key].games
            .map(
              (match) => `
                <div class="bracket-match">
                  <strong>
                    #${match.match_id} • ${flagMarkup(match.home_team_name, match.home_team_iso2)}
                    ${displayTeam(match.home_team_name)} vs ${displayTeam(match.away_team_name)}
                    ${flagMarkup(match.away_team_name, match.away_team_iso2)}
                  </strong>
                  <span class="match-meta">${formatDate(match)} - ${match.stadium_city}</span>
                </div>
              `
            )
            .join("")}
        </div>
      `
    )
    .join("");
}

function renderTeamRosterList() {
  const isoMap = getTeamIsoMap();
  const groupMap = getTeamGroupMap();
  const query = rosterSearchQuery.toLowerCase();
  const teams = getTeams().filter((team) => {
    const text = `${team} ${displayTeam(team)}`.toLowerCase();
    return !query || text.includes(query);
  });

  teamRosterList.innerHTML = teams
    .map(
      (team) => `
        <button class="${team === selectedRosterTeam ? "active" : ""}" type="button" data-team="${team}">
          ${flagMarkup(team, isoMap[team])}
          <span>
            <strong>${displayTeam(team)}</strong>
            <small>Bảng ${groupMap[team] || "-"}</small>
          </span>
        </button>
      `
    )
    .join("");
}

async function renderRoster(team = selectedRosterTeam) {
  if (!team) return;
  selectedRosterTeam = team;
  renderTeamRosterList();

  const isoMap = getTeamIsoMap();
  rosterHeader.innerHTML = `
    <div class="roster-team-title">
      ${flagMarkup(team, isoMap[team])}
      <div>
        <h3>${displayTeam(team)}</h3>
        <span>Đang tải danh sách cầu thủ...</span>
      </div>
    </div>
  `;
  rosterGrid.innerHTML = `<article class="player-card state-card">Đang tải dữ liệu cầu thủ...</article>`;

  try {
    const squad = squadCache.get(team) || (await fetchSquad(team));
    squadCache.set(team, squad);
    const players = squad.players || [];
    rosterHeader.innerHTML = `
      <div class="roster-team-title">
        ${flagMarkup(team, isoMap[team])}
        <div>
          <h3>${displayTeam(team)}</h3>
          <span>${players.length ? `${players.length} cầu thủ` : "Chưa có danh sách cầu thủ"}${
            squad.coach ? ` • HLV: ${squad.coach}` : ""
          }</span>
        </div>
      </div>
      <span class="roster-source">${squad.source}</span>
    `;

    rosterGrid.innerHTML = players.length
      ? groupedPlayerSections(players)
      : `<article class="player-card state-card">Đội này chưa có danh sách cầu thủ công khai trong nguồn dữ liệu.</article>`;
    rosterGrid.dataset.loadedTeam = team;
  } catch (error) {
    console.error(error);
    rosterGrid.innerHTML = `<article class="player-card state-card">Không tải được danh sách cầu thủ. Hãy kiểm tra server proxy.</article>`;
    rosterGrid.dataset.loadedTeam = "";
  }
}

async function fetchSquad(team) {
  const response = await fetch(`/api/squad?team=${encodeURIComponent(team)}`, { cache: "no-store" });
  if (!response.ok) throw new Error(`Squad API status ${response.status}`);
  return response.json();
}

function playerCard(player) {
  return `
    <article class="player-card">
      <div class="player-number">${player.no || "-"}</div>
      <div>
        <strong>${player.name}</strong>
        <span>${player.position || "Chưa rõ vị trí"}</span>
      </div>
      <dl>
        <div><dt>CLB</dt><dd>${player.club || "-"}</dd></div>
        <div><dt>Trận</dt><dd>${player.caps || "0"}</dd></div>
        <div><dt>Bàn</dt><dd>${player.goals || "0"}</dd></div>
      </dl>
    </article>
  `;
}

function groupedPlayerSections(players) {
  const order = ["Thủ môn", "Hậu vệ", "Tiền vệ", "Tiền đạo"];
  const grouped = players.reduce((acc, player) => {
    const position = player.position || "Khác";
    acc[position] ||= [];
    acc[position].push(player);
    return acc;
  }, {});

  return [
    ...order.filter((position) => grouped[position]),
    ...Object.keys(grouped).filter((position) => !order.includes(position)).sort(),
  ]
    .map(
      (position) => `
        <section class="player-group">
          <div class="player-group-heading">
            <h4>${position}</h4>
            <span>${grouped[position].length} cầu thủ</span>
          </div>
          <div class="player-group-grid">
            ${grouped[position].map(playerCard).join("")}
          </div>
        </section>
      `
    )
    .join("");
}

function renderRoundOptions() {
  const options = [
    ["all", "Tất cả"],
    ["group", "Vòng bảng"],
    ["round32", "Vòng 32 đội"],
    ["round16", "Vòng 16 đội"],
    ["quarterfinal", "Tứ kết"],
    ["semifinal", "Bán kết"],
    ["third_place", "Hạng ba"],
    ["final", "Chung kết"],
  ];

  roundFilter.innerHTML = options
    .map(([value, label]) => `<option value="${value}">${label}</option>`)
    .join("");
}

function renderAll() {
  renderMatches();
  renderSpotlight();
  renderGroupTabs();
  renderGroup();
  renderFavorites();
  renderBracket();
  renderTeamRosterList();
  if (!rosterGrid.dataset.loadedTeam) {
    renderRoster(selectedRosterTeam);
  }
}

roundFilter.addEventListener("change", renderMatches);
statusFilter.addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (!button) return;
  selectedStatus = button.dataset.status;
  statusFilter.querySelectorAll("button").forEach((item) => item.classList.remove("active"));
  button.classList.add("active");
  renderMatches();
});
teamSearch.addEventListener("input", renderMatches);

groupTabs.addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (!button) return;
  selectedGroup = button.dataset.group;
  renderGroupTabs();
  renderGroup();
});

favoritePicker.addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (!button) return;
  selectedTeam = button.dataset.team;
  renderFavorites();
});

teamRosterSearch.addEventListener("input", (event) => {
  rosterSearchQuery = event.target.value.trim();
  renderTeamRosterList();
});

teamRosterList.addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (!button) return;
  renderRoster(button.dataset.team);
});

matchList.addEventListener("click", (event) => {
  const card = event.target.closest("[data-match-id]");
  if (!card) return;
  openMatchModal(card.dataset.matchId);
});

matchList.addEventListener("keydown", (event) => {
  if (event.key !== "Enter" && event.key !== " ") return;
  const card = event.target.closest("[data-match-id]");
  if (!card) return;
  event.preventDefault();
  openMatchModal(card.dataset.matchId);
});

matchModal.addEventListener("click", (event) => {
  if (event.target.closest("[data-close-modal]")) closeMatchModal();
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && matchModal.classList.contains("open")) {
    closeMatchModal();
  }
});

renderRoundOptions();
setLoading("Đang tải dữ liệu thời gian thực...");
loadMatches();
refreshTimer = window.setInterval(loadMatches, REFRESH_INTERVAL);
