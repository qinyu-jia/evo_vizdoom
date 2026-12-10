"use strict";

const data = window.REPORT_DATA;
const $ = (id) => document.getElementById(id);
const svgNS = "http://www.w3.org/2000/svg";
const colors = ["#b7cf8b", "#e3aa83", "#a6c7d2", "#f0cf7f", "#afadf4", "#e89d98", "#88c6b3", "#ccd7b6"];
const muted = "#bec8b9";
const grid = "#3f4e3d";
const fmt = new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 2 }).format;
const weightNames = ["撤退血量", "追击意愿", "交战距离", "拾取意愿", "交战横移", "交战跳跃", "探索扫视", "行进跳跃"];

function element(name, attrs = {}, value = "") {
  const node = document.createElementNS(svgNS, name);
  Object.entries(attrs).forEach(([key, attr]) => node.setAttribute(key, attr));
  node.textContent = value;
  return node;
}

function buttonGroup(id, items, select) {
  const target = $(id);
  const buttons = items.map(({ label, value }) => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = label;
    button.addEventListener("click", () => select(value));
    return button;
  });
  target.replaceChildren(...buttons);
  return (current) => buttons.forEach((button, index) => {
    button.setAttribute("aria-pressed", String(items[index].value === current));
  });
}

function buildTable(headers, rows, caption, active) {
  const wrapper = document.createElement("div");
  wrapper.className = "table-wrap";
  const table = document.createElement("table");
  table.setAttribute("aria-label", caption);
  const head = table.createTHead().insertRow();
  headers.forEach((header) => {
    const cell = document.createElement("th");
    cell.scope = "col";
    cell.textContent = header;
    head.append(cell);
  });
  const body = table.createTBody();
  rows.forEach((values, index) => {
    const row = body.insertRow();
    row.dataset.active = String(index === active);
    values.forEach((value, col) => {
      const cell = document.createElement(col === 0 ? "th" : "td");
      if (col === 0) cell.scope = "row";
      cell.textContent = value;
      if (typeof value === "string" && /^[+−]\d/.test(value)) cell.className = value.startsWith("+") ? "pos" : "neg";
      row.append(cell);
    });
  });
  wrapper.append(table);
  return wrapper;
}

function mountPlot(id, height, label, draw) {
  const host = $(id);
  let svg;
  let width;
  function render() {
    width = Math.max(240, Math.floor(host.clientWidth));
    svg = element("svg", { viewBox: [0, 0, width, height].join(" "), role: "group", "aria-label": label });
    host.replaceChildren(svg);
    draw(svg, width, height);
  }
  const observer = new ResizeObserver(() => {
    if (width !== Math.max(240, Math.floor(host.clientWidth))) render();
  });
  observer.observe(host);
  return render;
}

function svgText(x, y, value, options = {}) {
  return element("text", { x, y, fill: muted, "font-size": 12, ...options }, value);
}

function plotLines(svg, width, height, options) {
  const { domain, range, ticks, yTicks, lines, markers = [], index, onIndex, valueLabel } = options;
  const left = 39;
  const right = width - 18;
  const top = 21;
  const bottom = height - 32;
  const x = (value) => left + (right - left) * (value - domain[0]) / (domain.at(-1) - domain[0]);
  const y = (value) => bottom - (bottom - top) * (value - range[0]) / (range[1] - range[0]);
  for (const tick of yTicks) {
    svg.append(element("line", { x1: left, x2: right, y1: y(tick), y2: y(tick), stroke: grid }));
    svg.append(svgText(left - 7, y(tick) + 4, fmt(tick), { "text-anchor": "end" }));
  }
  for (const tick of ticks) {
    svg.append(svgText(x(tick), bottom + 21, tick, { "text-anchor": "middle", "font-size": width < 420 ? 10 : 12 }));
  }
  for (const mark of markers) {
    const at = x(mark.gen);
    svg.append(element("line", { x1: at, x2: at, y1: top, y2: bottom, stroke: "#bd8b70", "stroke-dasharray": "3 4" }));
    svg.append(element("circle", { cx: at, cy: top, r: 3, fill: "#d1a087" }));
  }
  for (const line of lines) {
    const points = line.values.map((value, i) => [x(domain[i]), y(value)].join(",")).join(" ");
    svg.append(element("polyline", {
      points, fill: "none", stroke: line.color, "stroke-width": 2,
      "stroke-linejoin": "round", "stroke-dasharray": line.dash || "",
      ...(line.name ? { "data-series": line.name } : {})
    }));
  }

  const cursor = element("g", { "pointer-events": "none" });
  let current;
  const target = element("rect", {
    x: left, y: top - 6, width: right - left, height: bottom - top + 12,
    fill: "transparent", tabindex: 0, role: "slider", "aria-orientation": "horizontal",
    "aria-label": "查看横轴数据，使用左右方向键",
    "aria-valuemin": domain[0], "aria-valuemax": domain.at(-1)
  });
  function set(next) {
    if (next === current) return;
    current = next;
    const at = x(domain[next]);
    cursor.replaceChildren(element("line", { x1: at, x2: at, y1: top, y2: bottom, stroke: "#dce6cd", "stroke-opacity": .6 }));
    for (const line of lines) {
      cursor.append(element("circle", {
        cx: at, cy: y(line.values[next]), r: 4, fill: line.color, stroke: "#161b16",
        ...(line.name ? { "data-series": line.name } : {})
      }));
    }
    target.setAttribute("aria-valuenow", domain[next]);
    target.setAttribute("aria-valuetext", valueLabel(next));
    onIndex(next);
  }
  function fromPointer(event) {
    const rect = svg.getBoundingClientRect();
    const value = (event.clientX - rect.left) * width / rect.width;
    const next = Math.round((value - left) / (right - left) * (domain.length - 1));
    set(Math.max(0, Math.min(domain.length - 1, next)));
  }
  target.addEventListener("pointermove", fromPointer);
  target.addEventListener("click", fromPointer);
  target.addEventListener("keydown", (event) => {
    const offsets = { ArrowLeft: -1, ArrowRight: 1, ArrowDown: -1, ArrowUp: 1 };
    if (!(event.key in offsets) && event.key !== "Home" && event.key !== "End") return;
    event.preventDefault();
    const next = event.key === "Home" ? 0 : event.key === "End" ? domain.length - 1 : current + offsets[event.key];
    set(Math.max(0, Math.min(domain.length - 1, next)));
  });
  svg.append(cursor, target);
  set(index);
}

const changes = {
  single: [{ gen: 28, label: "大门常开" }, { gen: 34, label: "局部通行检查" }],
  three: [{ gen: 51, label: "引入第 40 代精英" }, { gen: 80, label: "第 40 代守擂" }, { gen: 100, label: "第 90 代夺擂" }]
};
let run = "single";
let generationIndex = 27;
let markRun;
function evolutionInspect(index) {
  const [gen, top, top4] = data[run][index];
  const change = changes[run].find((mark) => mark.gen === gen);
  return ["第 " + gen + " 代", "冠军 " + fmt(top) + " 分", "前四均分 " + fmt(top4), change?.label].filter(Boolean).join(" · ");
}
const renderEvolution = mountPlot("evolution-plot", 274, "百代冠军和前四均分折线图", (svg, width, height) => {
  const rows = data[run];
  plotLines(svg, width, height, {
    domain: rows.map((row) => row[0]), range: run === "single" ? [14, 26] : [40, 60],
    ticks: width < 460 ? [1, 20, 40, 60, 80, 100] : [1, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100],
    yTicks: run === "single" ? [14, 17, 20, 23, 26] : [40, 45, 50, 55, 60],
    lines: [{ color: colors[0], values: rows.map((row) => row[1]) }, { color: colors[1], dash: "5 4", values: rows.map((row) => row[2]) }],
    markers: changes[run], index: generationIndex, valueLabel: evolutionInspect,
    onIndex(index) {
      generationIndex = index;
      $("evolution-inspect").textContent = evolutionInspect(index);
      markRun?.(rows[index][0]);
    }
  });
});
function updateEvolution() {
  selectRun(run);
  $("evolution-note").textContent = (run === "single" ? "每人一场，每代五桌。" : "每人三场累计，每代十五桌。第 51 代只注入一次第 40 代前十，替换随机席位。") + " 浅绿实线为冠军，锈橙虚线为前四均分。切换轮次时纵轴随计分口径调整。";
  markRun = buttonGroup("milestones", changes[run].map(({ gen, label }) => ({ value: gen, label: gen + " 代 · " + label })), (gen) => {
    generationIndex = gen - 1;
    renderEvolution();
  });
  renderEvolution();
}
const selectRun = buttonGroup("evolution-controls", [
  { value: "single", label: "第一轮 · 单场 100 代" },
  { value: "three", label: "第二轮 · 三轮 100 代" }
], (next) => {
  run = next;
  generationIndex = changes[next][0].gen - 1;
  updateEvolution();
});

let stageIndex = 0;
let groupIndex = 0;
function setGroup(index) {
  groupIndex = index;
  const rows = data.stages[stageIndex].rows;
  $("stage-table").replaceChildren(
    buildTable(["世代", "存活", "击杀分", "总分"], rows.map((r) => ["G" + r.gen, fmt(r.survival), r.kills * 2, fmt(r.total)]), "各代五场累计得分", index),
    buildTable(["G" + rows[index].gen, "第 1 场", "第 2 场", "第 3 场", "第 4 场", "第 5 场"], [
      ["得分", ...rows[index].matches.map(fmt)]
    ], "选中世代的五场得分")
  );
}
const renderStage = mountPlot("stage-plot", 230, "存活分和击杀分堆叠柱图，可选择世代", (svg, width, height) => {
  const rows = data.stages[stageIndex].rows;
  const survivalColor = "#a8bc8b";
  const killsColor = "#c88b6e";
  const left = 37;
  const right = width - 14;
  const bottom = height - 31;
  const top = 32;
  const y = (value) => bottom - (bottom - top) * value / 270;
  const step = (right - left) / rows.length;
  const bar = Math.min(72, step * .58);
  svg.append(element("rect", { x: left, y: 12, width: 10, height: 10, fill: survivalColor }),
    svgText(left + 15, 21, "存活分"),
    element("rect", { x: left + 70, y: 12, width: 10, height: 10, fill: killsColor }),
    svgText(left + 85, 21, "击杀分"));
  for (const tick of [0, 50, 100, 150, 200, 250]) {
    svg.append(element("line", { x1: left, x2: right, y1: y(tick), y2: y(tick), stroke: grid }),
      svgText(left - 6, y(tick) + 4, tick, { "text-anchor": "end" }));
  }
  const groups = rows.map((row, index) => {
    const center = left + step * (index + 0.5);
    const x = center - bar / 2;
    const node = element("g", {
      role: "button", tabindex: 0,
      "aria-label": "第 " + row.gen + " 代，存活 " + row.survival + " 分，击杀 " + row.kills * 2 + " 分，合计 " + row.total + " 分"
    });
    node.append(
      element("rect", { x: x - 4, y: y(row.total) - 4, width: bar + 8, height: bottom - y(row.total) + 8, fill: "transparent" }),
      element("rect", { x, y: y(row.survival), width: bar, height: bottom - y(row.survival), fill: survivalColor }),
      element("rect", { x, y: y(row.total), width: bar, height: y(row.survival) - y(row.total), fill: killsColor }),
      svgText(center, y(row.total) - 6, fmt(row.total), { fill: "#f4ead8", "text-anchor": "middle" }),
      svgText(center, bottom + 20, "G" + row.gen, { "text-anchor": "middle" })
    );
    function choose() {
      setGroup(index);
      updateGroups();
    }
    node.addEventListener("click", choose);
    node.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      choose();
    });
    svg.append(node);
    return node;
  });
  function updateGroups() {
    groups.forEach((node, index) => {
      const active = index === groupIndex;
      node.setAttribute("aria-pressed", String(active));
      node.firstElementChild.setAttribute("stroke", active ? "#b8c4a2" : "none");
    });
  }
  updateGroups();
});
const selectStage = buttonGroup("stage-controls", data.stages.map((stage, i) => ({ label: stage.name, value: i })), (i) => {
  stageIndex = i;
  selectStage(i);
  setGroup(0);
  renderStage();
});

let playerId = 11;
const featuredPlayers = [11, 37].map((id) => data.squad.find((player) => player.id === id));
$("squad-comparison").replaceChildren(buildTable(
  ["五场累计", ...featuredPlayers.map((player) => player.id + " 号")],
  [
    ["撤退阈值", ...featuredPlayers.map((player) => Math.round(player.genome[0] * 100) + "%")],
    ["击杀", ...featuredPlayers.map((player) => player.kills)],
    ["存活分", ...featuredPlayers.map((player) => fmt(player.survival))],
    ["总分", ...featuredPlayers.map((player) => fmt(player.score))]
  ], "11 号和 37 号的阈值及五场累计成绩"
));
const currentPlayer = () => data.squad.find((player) => player.id === playerId);
const renderSquad = mountPlot("squad-plot", 296, "八维基因条形对比图", (svg, width) => {
  const player = currentPlayer();
  const other = data.squad.find((row) => row.id === (playerId === 37 ? 11 : 37));
  const left = 79;
  const right = width - 73;
  const span = right - left;
  svg.append(svgText(10, 18, player.id + " 号", { fill: colors[0] }), svgText(72, 18, "对照 " + other.id + " 号", { fill: colors[1] }));
  for (const [i, name] of weightNames.entries()) {
    const y = 35 + i * 29;
    const value = player.genome[i];
    const compare = other.genome[i];
    const row = element("g");
    row.append(element("title", {}, data.weights[i] + " · " + player.id + " 号 " + value.toFixed(4) + " / " + other.id + " 号 " + compare.toFixed(4)));
    row.append(svgText(10, y + 10, name, { "font-size": 11 }),
      element("rect", { x: left, y, width: span, height: 8, fill: "#354132" }),
      element("rect", { x: left, y, width: span * value, height: 8, fill: colors[0] }),
      element("rect", { x: left, y: y + 11, width: span * compare, height: 4, fill: colors[1] }),
      svgText(right + 5, y + 10, value.toFixed(2), { fill: colors[0], "font-size": 10 }),
      svgText(right + 36, y + 10, compare.toFixed(2), { fill: colors[1], "font-size": 10 }));
    svg.append(row);
  }
  for (const value of [0, 0.5, 1]) {
    svg.append(svgText(left + span * value, 280, value, { "text-anchor": "middle" }));
  }
});
function updateSquad() {
  const player = currentPlayer();
  selectPlayer(playerId);
  $("squad-inspect").textContent = player.id + " 号 · " + fmt(player.score) + " 分 · " + player.kills + " 杀 · 存活 " +
    fmt(player.survival) + " 分 · 逐场 " + player.matches.map(fmt).join(" / ");
  renderSquad();
}
const selectPlayer = buttonGroup("squad-controls", data.squad.map((player) => ({ label: player.id + " 号", value: player.id })), (id) => {
  playerId = id;
  updateSquad();
});

let trend = "top4";
let decadeIndex = 0;
let trendVisibility = [];
let hoveredSeries;
let focusedSeries;
const defaultTrendWeights = {
  top4: ["撤退血量", "交战横移", "探索扫视"],
  top1: ["追击意愿", "交战距离", "拾取意愿"]
};
function allSeries() {
  if (trend === "combos") {
    return data.combos.map((combo, i) => ({ name: combo.label, color: colors[i], values: combo.counts }));
  }
  return weightNames.map((name, i) => ({ name, color: colors[i], values: data[trend].map((decade) => decade[i]) }));
}
function visibleSeries() {
  return allSeries().filter((_, i) => trendVisibility[i]);
}
function trendSummary(index) {
  const unit = trend === "combos" ? " 次" : "";
  return ["第 " + (index * 10 + 1) + "–" + ((index + 1) * 10) + " 代",
    ...visibleSeries().map(({ name, values }) => name + " " + fmt(values[index]) + unit)];
}
function highlightTrend() {
  const visible = visibleSeries();
  const selected = [hoveredSeries, focusedSeries].find((name) => visible.some((line) => line.name === name));
  $("trend-plot").querySelectorAll("[data-series]").forEach((node) => {
    node.toggleAttribute("data-dimmed", Boolean(selected && node.dataset.series !== selected));
  });
}
const renderTrend = mountPlot("trend-plot", 257, "每十代权重均值或组合上榜次数折线图", (svg, width, height) => {
  const domain = Array.from({ length: 10 }, (_, i) => (i + 1) * 10);
  plotLines(svg, width, height, {
    domain, range: trend === "combos" ? [0, 8] : [0, 1],
    ticks: width < 420 ? [10, 30, 50, 70, 90, 100] : domain,
    yTicks: trend === "combos" ? [0, 2, 4, 6, 8] : [0, .25, .5, .75, 1],
    lines: visibleSeries(), index: decadeIndex, valueLabel: (i) => trendSummary(i).join(" · "),
    onIndex(index) {
      decadeIndex = index;
      const results = trendSummary(index);
      const container = document.createElement("div");
      container.className = "selection-list";
      results.forEach((result, i) => {
        const node = document.createElement(i === 0 ? "strong" : "span");
        node.textContent = result;
        container.append(node);
      });
      $("trend-inspect").replaceChildren(container);
      highlightTrend();
    }
  });
});
function updateTrend() {
  selectTrend(trend);
  const series = allSeries();
  trendVisibility = series.map(({ name }) => trend === "combos" || defaultTrendWeights[trend].includes(name));
  hoveredSeries = undefined;
  focusedSeries = undefined;
  $("trend-note").textContent = trend === "combos"
    ? "纵轴为每十代前四名中的符合人次，每段共 40 个席位。高 ≥ 0.67，低 ≤ 0.33。"
    : "第二轮每十代为一段，取该段各代" + (trend === "top4" ? "前四名共 40 人次" : "榜首共 10 人次") + "的八维均值。";
  $("trend-note").textContent += " 悬停图例或用 Tab 聚焦可突出单条曲线，点按可切换显示。";
  if (trend !== "combos") {
    $("trend-note").textContent += " 默认显示 " + defaultTrendWeights[trend].join("、") + "。";
  }
  $("trend-all").disabled = trendVisibility.every(Boolean);
  $("trend-series").replaceChildren(...series.map(({ name, color }, i) => {
    const button = document.createElement("button");
    button.type = "button";
    button.setAttribute("aria-pressed", String(trendVisibility[i]));
    const swatch = document.createElement("span");
    swatch.className = "swatch";
    swatch.style.setProperty("--swatch", color);
    swatch.setAttribute("aria-hidden", "true");
    button.append(swatch, name);
    button.addEventListener("pointerenter", (event) => {
      if (event.pointerType === "touch") return;
      hoveredSeries = name;
      highlightTrend();
    });
    button.addEventListener("pointerleave", () => {
      hoveredSeries = undefined;
      highlightTrend();
    });
    button.addEventListener("focus", () => {
      if (!button.matches(":focus-visible")) return;
      focusedSeries = name;
      highlightTrend();
    });
    button.addEventListener("blur", () => {
      focusedSeries = undefined;
      highlightTrend();
    });
    button.addEventListener("click", () => {
      trendVisibility[i] = !trendVisibility[i];
      button.setAttribute("aria-pressed", String(trendVisibility[i]));
      $("trend-all").disabled = trendVisibility.every(Boolean);
      renderTrend();
    });
    return button;
  }));
  renderTrend();
}
const selectTrend = buttonGroup("trend-controls", [
  { label: "每十代 Top 4 均值", value: "top4" },
  { label: "每十代 Top 1 均值", value: "top1" },
  { label: "六种高频组合", value: "combos" }
], (next) => {
  trend = next;
  updateTrend();
});
$("trend-all").addEventListener("click", () => {
  trendVisibility.fill(true);
  $("trend-series").querySelectorAll("button").forEach((button) => button.setAttribute("aria-pressed", "true"));
  $("trend-all").disabled = true;
  renderTrend();
});

function textWithPath(label, path) {
  const p = document.createElement("p");
  const code = document.createElement("code");
  code.textContent = path;
  p.append(label + " ", code);
  return p;
}
$("provenance").replaceChildren(
  textWithPath("第一轮 · 每代榜首分与前四平均分", data.sources.single + "/generation-{001…100}.json"),
  textWithPath("第二轮 · 每代得分以及按十代汇总的八维权重与组合", data.sources.three + "/generation-{001…100}.json"),
  ...data.stages.map((stage) => textWithPath(stage.name + " · 五场比分及存活分、击杀分", stage.source)),
  textWithPath("第 90 代阵容与擂台个人得分 · 依据参赛编号连接逐场计分", data.stages[2].source),
  textWithPath("开启追击", data.sources.pursuitOn),
  textWithPath("关闭追击 · 60 个出场位置按坐标匹配", data.sources.pursuitOff)
);

function groupLabel(generation) {
  return generation === 0 ? "初始种群" : "第 " + generation + " 代";
}
$("pursuit-table").replaceChildren(buildTable(
  ["世代", "开启", "关闭", "变化"],
  [...data.pursuit].sort((a, b) => a.gen - b.gen).map(({ gen, on, off, delta }) => [
    groupLabel(gen), fmt(on), fmt(off), (delta > 0 ? "+" : "−") + fmt(Math.abs(delta))
  ]), "同出生点的追击开关五场累计分"
));

const teamNames = ["红队", "蓝队", "绿队", "黄队"];
const teamColors = ["#e86b63", "#78a9f4", "#81c481", "#e7cc6a"];
$("team-board").replaceChildren(...[...data.team.standings].sort((a, b) => a.team - b.team).map((row) => {
  const card = document.createElement("div");
  card.className = "team-card";
  card.style.setProperty("--team-color", teamColors[row.team]);
  const name = document.createElement("strong");
  name.textContent = teamNames[row.team];
  const stat = document.createElement("p");
  const alive = document.createElement("span");
  alive.textContent = "终场剩 " + row.alive + " 人";
  const kills = document.createElement("span");
  kills.textContent = "击杀 " + row.frags;
  stat.append(alive, kills);
  card.append(name, stat);
  return card;
}));
const requests = data.team.fire.aim_fire_requests;
const blocks = data.team.fire.friendly_fire_blocks;
$("fire-ratio").textContent = "约 " + Math.round(100 * blocks / requests) + "%（" + blocks + " / " + requests + "）";

document.querySelectorAll(".video-frame").forEach((frame) => {
  const video = frame.querySelector("video");
  const button = document.createElement("button");
  const icon = document.createElement("span");
  icon.setAttribute("aria-hidden", "true");
  button.className = "video-play";
  button.type = "button";
  button.setAttribute("aria-label", "播放：" + video.getAttribute("aria-label"));
  button.append(icon);
  frame.append(button);
  button.addEventListener("click", () => video.play().catch(() => video.focus()));
  video.addEventListener("play", () => {
    if (document.activeElement === button) video.focus();
    button.hidden = true;
  });
  video.addEventListener("pause", () => { button.hidden = false; });
  video.addEventListener("ended", () => { button.hidden = false; });
});

const pillarVideo = $("pillar-video");
const seekEvents = ["loadedmetadata", "progress", "canplay", "timeupdate"];
function stopPillarSeek() {
  seekEvents.forEach((event) => pillarVideo.removeEventListener(event, seekPillarWhenReady));
}
function seekPillarWhenReady() {
  const second = 13;
  for (let i = 0; i < pillarVideo.seekable.length; i += 1) {
    if (pillarVideo.seekable.start(i) <= second && pillarVideo.seekable.end(i) > second) {
      stopPillarSeek();
      pillarVideo.currentTime = second;
      return;
    }
  }
}
$("seek-pillar").addEventListener("click", () => {
  seekEvents.forEach((event) => pillarVideo.addEventListener(event, seekPillarWhenReady));
  seekPillarWhenReady();
  pillarVideo.play().catch(() => {
    stopPillarSeek();
    pillarVideo.focus();
  });
});
const appendix = $("appendix");
document.querySelector('nav a[href="#appendix"]').addEventListener("click", () => { appendix.open = true; });
if (location.hash === "#appendix") appendix.open = true;

updateEvolution();
selectStage(stageIndex);
setGroup(groupIndex);
renderStage();
updateSquad();
updateTrend();
