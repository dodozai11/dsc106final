const SCENARIOS = ["historical", "ssp245", "ssp585"];
const COLOR = d3.scaleOrdinal()
  .domain(SCENARIOS)
  .range(["#555555", "#f28e2b", "#e15759"]);

const SCENARIO_LABELS = {
  historical: "Historical",
  ssp245: "SSP2-4.5",
  ssp585: "SSP5-8.5"
};

let activeScenarios = new Set(SCENARIOS);
let scrollYearEnd = null;

Promise.all([
  d3.csv("data/processed/co2_timeseries.csv"),
  d3.csv("data/processed/tas_timeseries.csv"),
  d3.csv("data/processed/fgco2_timeseries.csv"),
  d3.csv("data/processed/cland_continents.csv"),
  d3.csv("data/processed/npp_amazon_smooth.csv"),
  d3.csv("data/processed/ph_spatial.csv"),
]).then(([co2Raw, tasRaw, fgco2Raw, clandMapRaw, nppAmazonRaw, phSpatialRaw]) => {

  const parse = (rows, valueKey) => rows
    .map(d => ({ year: +d.year, value: +d[valueKey], scenario: d.scenario }))
    .filter(d => Number.isFinite(d.year) && Number.isFinite(d.value) && d.scenario);

  const co2Data   = parse(co2Raw,   "co2mass");
  const tasData   = parse(tasRaw,   "tas");
  const fgco2Data = parse(fgco2Raw, "fgco2");

  const nppAmazonData = nppAmazonRaw.map(d => ({
    year: +d.year,
    value: +d.npp,
    scenario: d.scenario
  })).filter(d => Number.isFinite(d.year) && Number.isFinite(d.value));

  const phSpatialData = phSpatialRaw.map(d => ({
    year: +d.year,
    scenario: d.scenario,
    lat: +d.lat,
    lon: +d.lon,
    ph: +d.ph
  })).filter(d => Number.isFinite(d.ph));

  const mapData = clandMapRaw.map(d => ({
    latitude:  +d.latitude,
    longitude: +d.longitude,
    cLand:     +d.cLand,
    continent: d.continent
  })).filter(d => d.cLand > 0);

  const continentStats = d3.rollup(
    mapData,
    v => ({
      mean: d3.mean(v, d => d.cLand),
      median: d3.median(v, d => d.cLand),
      max: d3.max(v, d => d.cLand)
    }),
    d => d.continent
  );

  const allYears = [...co2Data, ...tasData, ...fgco2Data].map(d => d.year);
  const yearExtent = d3.extent(allYears);

  const getXDomain = () => {
    if (scrollYearEnd !== null) return [yearExtent[0], scrollYearEnd];
    return yearExtent;
  };

  runIntroSequence(co2Data, fgco2Data, mapData, phSpatialData, tasData);

  const co2Chart = buildLineChart("#co2-chart", co2Data, "co2mass", "CO₂ Mass (×10¹⁵ kg)", v => (v / 1e15).toFixed(2));

  const otherCharts = [
    buildLineChart("#tas-chart",   tasData,   "tas",   "Temperature (°C)",        v => v.toFixed(2)),
    buildLineChart("#fgco2-chart", fgco2Data, "fgco2", "Ocean Flux (g m⁻² yr⁻¹)", v => v.toFixed(3)),
  ];

  const allCharts = [co2Chart, ...otherCharts];

  buildMap("#carbon-map", mapData, continentStats);

  const fgco2Filtered = fgco2Data.filter(d => d.scenario !== "historical");
  buildOceanStoryChart("#ocean-story-chart", fgco2Filtered);
  buildAmazonNPPChart("#amazon-npp-chart", nppAmazonData);
  buildOceanPHMap("#ocean-ph-map", phSpatialData);

  d3.selectAll(".toggle-btn").on("click", function () {
    const sc = this.dataset.scenario;
    if (activeScenarios.has(sc)) {
      if (activeScenarios.size === 1) return;
      activeScenarios.delete(sc);
      this.classList.remove("active");
    } else {
      activeScenarios.add(sc);
      this.classList.add("active");
    }
    allCharts.forEach(c => c.updateVisibility());
  });
  
// Timeline
  const YEAR_MIN = 1900;
  const YEAR_MAX = yearExtent[1];
  const TRACK_HEIGHT = 2400;

  const notes = [
    { year: YEAR_MIN, title: "The Pre-Industrial Baseline", text: "Before the Industrial Revolution, atmospheric carbon remained stable — oceans absorbed carbon and forests released it in natural balance." },
    { year: 2000,     title: "20th Century Acceleration",   text: "Post-WWII economic expansion supercharged emissions. Cars, planes, factories. By 2000, CO₂ levels were higher than at any point in human history." },
    { year: 2030,     title: "Carbon Emissions Today",      text: "The historical record ends and projections begin. The path forward is determined by Shared Socioeconomic Pathways (SSPs)." },
    { year: 2100,     title: "Two Very Different Futures",  text: "By 2100, the gap between scenarios is enormous. The choice between these futures is not a matter of technology — it is political and economic will." },
  ];

  function yearToFrac(year) {
    return (year - YEAR_MIN) / (YEAR_MAX - YEAR_MIN);
  }

  const labelsEl = document.getElementById("timeline-labels");
  const tickYears = [];
  const startDecade = Math.ceil(YEAR_MIN / 50) * 50;
  for (let y = startDecade; y <= YEAR_MAX; y += 50) tickYears.push(y);

  tickYears.forEach(y => {
    const frac = yearToFrac(y);
    const el = document.createElement("div");
    el.className = "tl-label";
    el.style.top = `${frac * 100}%`;
    el.textContent = y;
    labelsEl.appendChild(el);
  });

  const notesEl = document.getElementById("timeline-notes");
  const noteDots = [];
  const noteCards = [];

  const trackEl = document.getElementById("timeline-track");
  const progressBar = document.getElementById("timeline-progress");

  const trackStyle = getComputedStyle(trackEl);
  const PADDING_TOP = parseFloat(trackStyle.getPropertyValue("--tl-pad-top"));
  const PADDING_BOTTOM = parseFloat(trackStyle.getPropertyValue("--tl-pad-bottom"));

  notes.forEach(note => {
    const frac = yearToFrac(note.year);
    const topPx = PADDING_TOP + frac * (TRACK_HEIGHT - PADDING_TOP - PADDING_BOTTOM);

    const dot = document.createElement("div");
    dot.className = "tl-dot";
    dot.style.top = `${topPx}px`;
    notesEl.appendChild(dot);
    noteDots.push({ dot, year: note.year });

    const card = document.createElement("div");
    card.className = "tl-note";
    card.style.top = `${topPx}px`;
    card.innerHTML = `<h3>${note.title}</h3><p>${note.text}</p>`;
    notesEl.appendChild(card);
    noteCards.push({ card, year: note.year });
  });

  function onScroll() {
    const trackRect = trackEl.getBoundingClientRect();
    const viewH = window.innerHeight;

    const scrolled = -trackRect.top;
    const scrollable = TRACK_HEIGHT - viewH;
    const progress = Math.max(0, Math.min(1, scrolled / scrollable));

    progressBar.style.setProperty("--progress", `${progress * 100}%`);
    progressBar.querySelector
      ? null
      : null;
      
    progressBar.style.cssText = `
      position: sticky;
      top: 60px;
      left: 0;
      width: 220px;
      margin-top: calc(-100vh + 120px);
      height: calc(100vh - 120px);
      pointer-events: none;
    `;
    
    let fill = progressBar._fill;
    if (!fill) {
      fill = document.createElement("div");
      fill.style.cssText = `
        position: absolute;
        left: 18px;
        top: 0;
        width: 2px;
        background: #1a1a2e;
        transition: height 0.05s linear;
      `;
      progressBar.appendChild(fill);
      progressBar._fill = fill;
    }
    fill.style.height = `${progress * 100}%`;

    const currentYear = Math.round(YEAR_MIN + progress * (YEAR_MAX - YEAR_MIN));
    scrollYearEnd = currentYear;
    co2Chart.redraw();

    let closestIdx = 0;
    let closestDist = Infinity;
    notes.forEach((n, i) => {
      const dist = Math.abs(n.year - currentYear);
      if (dist < closestDist) { closestDist = dist; closestIdx = i; }
    });

    noteCards.forEach(({ card }, i) => {
      card.classList.toggle("is-active", i === closestIdx);
    });
    noteDots.forEach(({ dot }, i) => {
      dot.classList.toggle("is-active", i === closestIdx);
    });
  }

  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll(); 
  // const scroller = scrollama();
  // scroller.setup({
  //   step: "#scroll-story .step",
  //   offset: 0.5,
  // }).onStepEnter(({ element }) => {
  //   document.querySelectorAll(".step").forEach(el => el.classList.remove("is-active"));
  //   element.classList.add("is-active");
  //   scrollYearEnd = +element.dataset.yearEnd;
  //   co2Chart.redraw();
  // }).onStepExit(({ element, direction }) => {
  //   if (direction === "up") element.classList.remove("is-active");
  // });

  // ── Intro Sequence ────────────────────────────────────────────────────────

  function runIntroSequence(co2Data, fgco2Data, mapData, phSpatialData, tasData) {
    const overlay = document.getElementById("intro-overlay");
    const slides = document.querySelectorAll(".intro-slide");
    const dots = document.querySelectorAll(".dot");
    let currentSlide = 0;
    let slideInitialized = new Set();

    function goToSlide(index) {
      if (index >= slides.length) return;
      slides[currentSlide].classList.remove("active");
      dots[currentSlide].classList.remove("active");
      currentSlide = index;
      slides[currentSlide].classList.add("active");
      dots[currentSlide].classList.add("active");

      slides[currentSlide].querySelectorAll(".intro-text, .intro-desc, .intro-label, .intro-subtext, .intro-stat").forEach(el => {
        el.style.animation = "none";
        el.offsetHeight;
        el.style.animation = "";
      });

      if (!slideInitialized.has(currentSlide)) {
        slideInitialized.add(currentSlide);
        if (currentSlide === 1) drawIntroLineChart("#intro-co2-chart", co2Data, false);
        if (currentSlide === 2) drawIntroTASChart("#intro-tas-chart", tasData);
        if (currentSlide === 4) drawIntroPHMap("#intro-ph-map", phSpatialData);
        if (currentSlide === 5) animateCounter(co2Data);
      }
    }

    overlay.addEventListener("click", (e) => {
      const isBtn = e.target.closest("#exit-btn") || e.target.closest("#explore-btn") || e.target.closest(".dot");
      if (isBtn) return;
      if (currentSlide < slides.length - 1) goToSlide(currentSlide + 1);
    });

    dots.forEach(dot => dot.addEventListener("click", () => goToSlide(+dot.dataset.slide)));

    document.getElementById("exit-btn").addEventListener("click", () => {
      overlay.classList.add("hidden");
      setTimeout(() => { overlay.style.display = "none"; }, 1000);
    });

    document.getElementById("explore-btn").addEventListener("click", () => {
      overlay.classList.add("hidden");
      setTimeout(() => { overlay.style.display = "none"; }, 1000);
    });

    document.getElementById("replay-btn").addEventListener("click", () => {
      slideInitialized.clear();
      d3.select("#intro-co2-chart").selectAll("*").remove();
      d3.select("#intro-tas-chart").selectAll("*").remove();
      d3.select("#intro-ph-map").selectAll("*").remove();
      overlay.style.display = "flex";
      setTimeout(() => overlay.classList.remove("hidden"), 50);
      goToSlide(0);
    });

    document.addEventListener("keydown", (e) => {
      if (overlay.style.display === "none") return;
      if (e.key === "ArrowRight" && currentSlide < slides.length - 1) goToSlide(currentSlide + 1);
      if (e.key === "ArrowLeft" && currentSlide > 0) goToSlide(currentSlide - 1);
    });
  }

  // ── Intro Charts ──────────────────────────────────────────────────────────

  function drawIntroLineChart(selector, data, showFull) {
    const W = 600, H = 300;
    const M = { top: 20, right: 40, bottom: 40, left: 70 };
    const iW = W - M.left - M.right;
    const iH = H - M.top - M.bottom;

    const historical = data.filter(d => d.scenario === "historical").sort((a, b) => a.year - b.year);

    const svg = d3.select(selector).append("svg")
      .attr("width", W).attr("height", H)
      .attr("viewBox", `0 0 ${W} ${H}`)
      .style("overflow", "visible");

    const g = svg.append("g").attr("transform", `translate(${M.left},${M.top})`);

    const x = d3.scaleLinear().domain(d3.extent(historical, d => d.year)).range([0, iW]);
    const y = d3.scaleLinear()
      .domain([d3.min(historical, d => d.value) * 0.97, d3.max(historical, d => d.value) * 1.03])
      .range([iH, 0]);

    g.append("g").attr("class", "gridlines").call(d3.axisLeft(y).tickFormat("").tickSize(-iW).ticks(4));
    g.append("g").attr("transform", `translate(0,${iH})`).call(d3.axisBottom(x).tickFormat(d3.format("d")).ticks(6));
    g.append("g").call(d3.axisLeft(y).ticks(4).tickFormat(d3.format(".2s")));

    g.append("text").attr("x", iW / 2).attr("y", iH + 35)
      .attr("text-anchor", "middle").attr("fill", "#aaa").attr("font-size", "11px").text("Year");
    g.append("text").attr("transform", "rotate(-90)").attr("x", -iH / 2).attr("y", -55)
      .attr("text-anchor", "middle").attr("fill", "#aaa").attr("font-size", "11px").text("CO₂ Mass (kg)");

    const lineGen = d3.line().x(d => x(d.year)).y(d => y(d.value)).curve(d3.curveCatmullRom);
    const path = g.append("path").datum(historical)
      .attr("fill", "none").attr("stroke", "#f28e2b")
      .attr("stroke-width", 3).attr("d", lineGen);

    const totalLength = path.node().getTotalLength();
    path.attr("stroke-dasharray", totalLength).attr("stroke-dashoffset", totalLength)
      .transition().duration(2500).ease(d3.easeLinear).attr("stroke-dashoffset", 0);
  }

  function drawIntroTASChart(selector, data) {
    const W = 700, H = 260;
    const M = { top: 20, right: 40, bottom: 40, left: 60 };
    const iW = W - M.left - M.right;
    const iH = H - M.top - M.bottom;

    const svg = d3.select(selector).append("svg")
      .attr("width", W).attr("height", H)
      .attr("viewBox", `0 0 ${W} ${H}`)
      .style("overflow", "visible");

    const g = svg.append("g").attr("transform", `translate(${M.left},${M.top})`);

    const grouped = d3.group(data, d => d.scenario);
    const x = d3.scaleLinear().domain(d3.extent(data, d => d.year)).range([0, iW]);
    const y = d3.scaleLinear().domain(d3.extent(data, d => d.value)).nice().range([iH, 0]);

    g.append("g").attr("class", "gridlines").call(d3.axisLeft(y).tickFormat("").tickSize(-iW).ticks(4));
    g.append("g").attr("transform", `translate(0,${iH})`).call(d3.axisBottom(x).tickFormat(d3.format("d")).ticks(6));
    g.append("g").call(d3.axisLeft(y).ticks(4));

    g.append("text").attr("x", iW / 2).attr("y", iH + 35)
      .attr("text-anchor", "middle").attr("fill", "#aaa").attr("font-size", "11px").text("Year");
    g.append("text").attr("transform", "rotate(-90)").attr("x", -iH / 2).attr("y", -45)
      .attr("text-anchor", "middle").attr("fill", "#aaa").attr("font-size", "11px").text("Temperature (°C)");

    const lineGen = d3.line().x(d => x(d.year)).y(d => y(d.value)).curve(d3.curveCatmullRom);

    ["historical", "ssp245", "ssp585"].forEach(sc => {
      const vals = (grouped.get(sc) || []).sort((a, b) => a.year - b.year);
      if (!vals.length) return;
      const path = g.append("path")
        .datum(vals).attr("fill", "none")
        .attr("stroke", COLOR(sc)).attr("stroke-width", 2.5).attr("d", lineGen);
      const totalLength = path.node().getTotalLength();
      path.attr("stroke-dasharray", totalLength).attr("stroke-dashoffset", totalLength)
        .transition().duration(2500).ease(d3.easeLinear).attr("stroke-dashoffset", 0);
    });

    const ssp585 = (grouped.get("ssp585") || []).sort((a, b) => a.year - b.year);
    const ssp245 = (grouped.get("ssp245") || []).sort((a, b) => a.year - b.year);
    const end585 = ssp585[ssp585.length - 1];
    const end245 = ssp245[ssp245.length - 1];

    setTimeout(() => {
      if (end585) {
        g.append("text").attr("x", x(end585.year) - 5).attr("y", y(end585.value) - 8)
          .attr("text-anchor", "end").attr("font-size", "11px").attr("fill", COLOR("ssp585"))
          .attr("opacity", 0).text("approx. +4°C by 2100")
          .transition().duration(600).attr("opacity", 1);
      }
      if (end245) {
        g.append("text").attr("x", x(end245.year) - 5).attr("y", y(end245.value) - 8)
          .attr("text-anchor", "end").attr("font-size", "11px").attr("fill", COLOR("ssp245"))
          .transition().duration(600).attr("opacity", 1);
      }
    }, 2600);
  }

  function drawIntroPHMap(selector, data) {
    const mapW = 320, mapH = 200;
    const byScenarioYear = d3.group(data, d => d.scenario, d => d.year);
    const allYears = [...new Set(data.map(d => d.year))].sort((a, b) => a - b);

    const phColorScale = d3.scaleSequential().domain([7.5, 8.5]).interpolator(d3.interpolateRdYlBu);

    const thresholds = [
      { ph: 8.1, label: "Ocean chemistry stable coral reefs thriving", color: "#4a90d9" },
      { ph: 8.0, label: "Coral bleaching begins reefs under stress", color: "#f28e2b" },
      { ph: 7.9, label: "Coral reefs collapsing half of species at risk", color: "#e15759" },
      { ph: 7.8, label: "Shellfish cannot form shells food chain collapsing", color: "#8B0000" },
    ];

    function getAnnotation(ph) {
      if (ph >= 8.1) return thresholds[0];
      if (ph >= 8.0) return thresholds[1];
      if (ph >= 7.9) return thresholds[2];
      return thresholds[3];
    }

    const container = d3.select(selector)
      .style("display", "flex").style("flex-direction", "column").style("align-items", "center");

    const infoRow = container.append("div")
      .style("display", "flex").style("gap", "2rem")
      .style("margin-bottom", "0.5rem").style("align-items", "center");

    const yearDisp = infoRow.append("div")
      .style("font-size", "2rem").style("font-weight", "700").style("color", "#fff").text("1850");

    const statusDisp = infoRow.append("div")
      .style("font-size", "0.9rem").style("color", "#4a90d9").style("max-width", "300px")
      .text("Ocean chemistry stable coral reefs thriving");

    const mapsRow = container.append("div").style("display", "flex").style("gap", "1rem");

    function buildMiniMap(parent, label, color) {
      const wrap = parent.append("div").style("text-align", "center");
      wrap.append("div").style("font-size", "0.8rem").style("color", color)
        .style("margin-bottom", "4px").text(label);
      const svg = wrap.append("svg").attr("width", mapW).attr("height", mapH)
        .attr("viewBox", `0 0 ${mapW} ${mapH}`);
      const proj = d3.geoNaturalEarth1().scale(52).translate([mapW / 2, mapH / 2]);
      const path = d3.geoPath().projection(proj);
      svg.append("path").datum({ type: "Sphere" }).attr("d", path)
        .attr("fill", "#0a1128").attr("stroke", "#333").attr("stroke-width", 0.5);
      svg.append("path").datum(d3.geoGraticule()()).attr("d", path)
        .attr("fill", "none").attr("stroke", "#1e3a8a").attr("stroke-width", 0.2).attr("opacity", 0.4);
      const dotsG = svg.append("g");
      return { svg, dotsG, proj };
    }

    const map245 = buildMiniMap(mapsRow, "SSP2-4.5 Moderate", "#f28e2b");
    const map585 = buildMiniMap(mapsRow, "SSP5-8.5 High Emissions", "#e15759");

    const legendDiv = container.append("div")
      .style("display", "flex").style("align-items", "center")
      .style("gap", "8px").style("margin-top", "6px");
    legendDiv.append("span").style("font-size", "0.75rem").style("color", "#aaa").text("pH 7.5 (acidic)");
    const legendSvg = legendDiv.append("svg").attr("width", 150).attr("height", 12);
    const defs = legendSvg.append("defs");
    const grad = defs.append("linearGradient").attr("id", "intro-ph-grad");
    [0, 0.25, 0.5, 0.75, 1].forEach(t => {
      grad.append("stop").attr("offset", `${t * 100}%`).attr("stop-color", phColorScale(7.5 + t));
    });
    legendSvg.append("rect").attr("width", 150).attr("height", 10).attr("fill", "url(#intro-ph-grad)").attr("rx", 2);
    legendDiv.append("span").style("font-size", "0.75rem").style("color", "#aaa").text("pH 8.5 (healthy)");

    function renderDots(map, scenario, year) {
      const yearData = (byScenarioYear.get(scenario) || new Map()).get(year) || [];
      map.dotsG.selectAll("circle")
        .data(yearData, d => `${d.lat}-${d.lon}`)
        .join(
          enter => enter.append("circle").attr("r", 1.8).attr("opacity", 0.85),
          update => update,
          exit => exit.remove()
        )
        .attr("cx", d => map.proj([d.lon > 180 ? d.lon - 360 : d.lon, d.lat])[0])
        .attr("cy", d => map.proj([d.lon > 180 ? d.lon - 360 : d.lon, d.lat])[1])
        .attr("fill", d => phColorScale(d.ph));
    }

    function getMeanPH(scenario, year) {
      const pts = (byScenarioYear.get(scenario) || new Map()).get(year) || [];
      return pts.length ? d3.mean(pts, d => d.ph) : null;
    }

    function updateMaps(year) {
      const sc245 = year <= 2014 ? "historical" : "ssp245";
      const sc585 = year <= 2014 ? "historical" : "ssp585";
      renderDots(map245, sc245, year);
      renderDots(map585, sc585, year);
      yearDisp.text(year);
      const ph = getMeanPH(sc585, year) || getMeanPH("historical", year);
      if (ph) {
        const annot = getAnnotation(ph);
        statusDisp.style("color", annot.color).text(annot.label);
      }
    }

    let yearIdx = 0;
    setTimeout(() => {
      d3.interval(() => {
        updateMaps(allYears[yearIdx]);
        yearIdx++;
        if (yearIdx >= allYears.length) yearIdx = 0;
      }, 150);
    }, 600);
  }

  function animateCounter(co2Data) {
    const historical = co2Data.filter(d => d.scenario === "historical").sort((a, b) => a.year - b.year);
    const finalValue = historical[historical.length - 1].value;
    const counter = document.getElementById("co2-counter");
    const duration = 2500;
    const start = Date.now();
    function update() {
      const elapsed = Date.now() - start;
      const progress = Math.min(elapsed / duration, 1);
      counter.textContent = (finalValue * d3.easeCubicOut(progress) / 1e15).toFixed(3);
      if (progress < 1) requestAnimationFrame(update);
    }
    requestAnimationFrame(update);
  }

  // ── Main Charts ───────────────────────────────────────────────────────────

  function buildLineChart(selector, data, valueKey, yLabel, fmt) {
    const W = 520, H = 280;
    const M = { top: 20, right: 130, bottom: 40, left: 70 };
    const iW = W - M.left - M.right;
    const iH = H - M.top - M.bottom;

    const svg = d3.select(selector).append("svg")
      .attr("width", W).attr("height", H).attr("viewBox", `0 0 ${W} ${H}`).style("overflow", "visible");
    const g = svg.append("g").attr("transform", `translate(${M.left},${M.top})`);

    const clipId = selector.replace("#", "clip-");
    svg.append("defs").append("clipPath").attr("id", clipId)
      .append("rect").attr("width", iW).attr("height", iH + 2).attr("y", -1);

    const x = d3.scaleLinear().range([0, iW]);
    const y = d3.scaleLinear().domain(d3.extent(data, d => d.value)).nice().range([iH, 0]);

    const xAxisG = g.append("g").attr("transform", `translate(0,${iH})`);
    const yAxisG = g.append("g");

    g.append("text").attr("class", "axis-label").attr("x", iW / 2).attr("y", iH + 35)
      .attr("text-anchor", "middle").text("Year");
    g.append("text").attr("class", "axis-label").attr("transform", "rotate(-90)")
      .attr("x", -iH / 2).attr("y", -58).attr("text-anchor", "middle").text(yLabel);

    const lineGen = d3.line().x(d => x(d.year)).y(d => y(d.value));
    const grouped = d3.group(data, d => d.scenario);
    const linesG = g.append("g").attr("clip-path", `url(#${clipId})`);

    const paths = linesG.selectAll(".line").data(SCENARIOS).join("path")
      .attr("class", d => `line sc-${d}`).attr("fill", "none")
      .attr("stroke", d => COLOR(d)).attr("stroke-width", 2.5);

    const legend = g.append("g").attr("transform", `translate(${iW + 12}, 10)`);
    SCENARIOS.forEach((sc, i) => {
      const row = legend.append("g").attr("transform", `translate(0,${i * 22})`);
      row.append("line").attr("x2", 18).attr("stroke", COLOR(sc)).attr("stroke-width", 3);
      row.append("text").attr("x", 24).attr("y", 5).attr("class", "legend-label").text(SCENARIO_LABELS[sc]);
    });

    const annotYear = 2025;
    const annotG = g.append("g").attr("class", "annot-now");
    annotG.append("line").attr("stroke", "#aaa").attr("stroke-dasharray", "3,3").attr("y1", 0).attr("y2", iH);
    annotG.append("text").attr("dy", -4).attr("text-anchor", "middle").attr("class", "annot-text").text("2025");

    const crosshairG = g.append("g").attr("class", "crosshair").style("display", "none");
    crosshairG.append("line").attr("class", "crosshair-line").attr("y1", 0).attr("y2", iH)
      .attr("stroke", "#999").attr("stroke-width", 1).attr("stroke-dasharray", "3,2");

    const tooltip = d3.select(selector).append("div").attr("class", "tooltip");

    g.append("rect").attr("width", iW).attr("height", iH).attr("fill", "none").attr("pointer-events", "all")
      .on("mousemove", function(event) {
        const [mx] = d3.pointer(event);
        const year = Math.round(x.invert(mx));
        crosshairG.style("display", null).select("line").attr("x1", x(year)).attr("x2", x(year));
        const lines = [];
        grouped.forEach((vals, sc) => {
          if (!activeScenarios.has(sc)) return;
          const row = vals.find(d => d.year === year);
          if (row) lines.push(`<span style="color:${COLOR(sc)}">${SCENARIO_LABELS[sc]}:</span> ${fmt(row.value)}`);
        });
        tooltip.style("opacity", 1).style("left", `${event.offsetX + 16}px`).style("top", `${event.offsetY - 10}px`)
          .html(`<strong>${year}</strong><br>${lines.join("<br>")}`);
      })
      .on("mouseleave", () => { crosshairG.style("display", "none"); tooltip.style("opacity", 0); });

    function redraw() {
      const domain = getXDomain();
      x.domain(domain);
      xAxisG.call(d3.axisBottom(x).tickFormat(d3.format("d")).ticks(5));
      yAxisG.call(d3.axisLeft(y).ticks(5).tickFormat(d3.format(".2s")));
      SCENARIOS.forEach(sc => {
        const vals = (grouped.get(sc) || []).filter(d => d.year >= domain[0] && d.year <= domain[1]).sort((a, b) => a.year - b.year);
        paths.filter(d => d === sc).attr("d", vals.length ? lineGen(vals) : null);
      });
      if (annotYear >= domain[0] && annotYear <= domain[1]) {
        annotG.style("display", null).attr("transform", `translate(${x(annotYear)}, 0)`);
      } else {
        annotG.style("display", "none");
      }
    }

    function updateVisibility() {
      paths.attr("opacity", d => activeScenarios.has(d) ? 1 : 0.08)
           .attr("stroke-width", d => activeScenarios.has(d) ? 2.5 : 1);
      legend.selectAll("text.legend-label").attr("opacity", (d, i) => activeScenarios.has(SCENARIOS[i]) ? 1 : 0.3);
    }

    redraw();
    return { redraw, updateVisibility };
  }

  function buildMap(selector, data, stats) {
    const W = 500, H = 500;
    const svg = d3.select(selector).append("svg").attr("width", W).attr("height", H)
      .attr("viewBox", `0 0 ${W} ${H}`).style("cursor", "grab");

    const projection = d3.geoOrthographic().scale(220).translate([W / 2, H / 2]).clipAngle(90);
    const colorScale = d3.scaleSequential(d3.interpolateYlGn).domain(d3.extent(data, d => d.cLand));
    const path = d3.geoPath().projection(projection);

    svg.append("path").datum({ type: "Sphere" }).attr("d", path)
      .attr("fill", "#0a1128").attr("stroke", "#1e3a8a").attr("stroke-width", 1);
    svg.append("path").datum(d3.geoGraticule()()).attr("d", path)
      .attr("fill", "none").attr("stroke", "#1e3a8a").attr("stroke-width", 0.3).attr("opacity", 0.5);

    const dotG = svg.append("g");
    const dots = dotG.selectAll("circle").data(data).join("circle")
      .attr("cx", d => projection([d.longitude, d.latitude])[0])
      .attr("cy", d => projection([d.longitude, d.latitude])[1])
      .attr("r", 1.6).attr("fill", d => colorScale(d.cLand)).attr("opacity", 0.75);

    const mapTip = d3.select("body").append("div").attr("class", "tooltip");

    dots.on("mousemove", function(event, d) {
      d3.select(this).attr("r", 3).attr("opacity", 1);
      const localStat = stats.get(d.continent);
      const statHtml = (localStat && d.continent !== "Ocean/Coast")
        ? `<div style="margin-top:6px;padding-top:6px;border-top:1px solid #ccc;font-size:0.9em;">
            <strong>${d.continent} Statistics</strong><br>
            Mean: ${localStat.mean.toFixed(3)} kg m⁻²<br>
            Median: ${localStat.median.toFixed(3)} kg m⁻²<br>
            Max: ${localStat.max.toFixed(3)} kg m⁻²</div>` : "";
      mapTip.style("opacity", 1).style("left", `${event.pageX + 14}px`).style("top", `${event.pageY - 10}px`)
        .html(`Lat: ${d.latitude.toFixed(1)}° Lon: ${d.longitude.toFixed(1)}°<br>
               <strong>cLand: ${d.cLand.toFixed(3)} kg m⁻²</strong>${statHtml}`);
    }).on("mouseleave", function() {
      const currentZoom = d3.zoomTransform(svg.node()).k;
      d3.select(this).attr("r", 1.6 / currentZoom).attr("opacity", 0.75);
      mapTip.style("opacity", 0);
    });

    let isDragging = false, isHovering = false;
    svg.on("mouseenter", () => isHovering = true).on("mouseleave", () => isHovering = false);

    const drag = d3.drag()
      .on("start", () => { svg.style("cursor", "grabbing"); isDragging = true; })
      .on("drag", (event) => {
        const rotate = projection.rotate();
        const k = 75 / projection.scale();
        projection.rotate([rotate[0] + event.dx * k, rotate[1] - event.dy * k]);
        svg.selectAll("path").attr("d", path);
        svg.selectAll("circle")
          .attr("cx", d => projection([d.longitude, d.latitude])[0])
          .attr("cy", d => projection([d.longitude, d.latitude])[1])
          .attr("display", d => path({ type: "Point", coordinates: [d.longitude, d.latitude] }) ? null : "none");
      })
      .on("end", () => { svg.style("cursor", "grab"); isDragging = false; });
    svg.call(drag);

    d3.timer(() => {
      if (!isDragging && !isHovering) {
        const rotate = projection.rotate();
        projection.rotate([rotate[0] + 0.9, rotate[1], rotate[2]]);
        svg.selectAll("path").attr("d", path);
        svg.selectAll("circle")
          .attr("cx", d => projection([d.longitude, d.latitude])[0])
          .attr("cy", d => projection([d.longitude, d.latitude])[1])
          .attr("display", d => path({ type: "Point", coordinates: [d.longitude, d.latitude] }) ? null : "none");
      }
    });

    const legendW = 160, legendH = 10;
    const legendSvg = d3.select(selector).append("svg").attr("width", legendW + 60).attr("height", 36)
      .style("display", "block").style("margin", "4px auto 0");
    const defs = legendSvg.append("defs");
    const grad = defs.append("linearGradient").attr("id", "map-grad");
    const domain = colorScale.domain();
    [0, 0.25, 0.5, 0.75, 1].forEach(t => {
      grad.append("stop").attr("offset", `${t * 100}%`).attr("stop-color", colorScale(domain[0] + t * (domain[1] - domain[0])));
    });
    legendSvg.append("rect").attr("x", 30).attr("width", legendW).attr("height", legendH).attr("fill", "url(#map-grad)").attr("rx", 2);
    legendSvg.append("text").attr("x", 30).attr("y", 25).attr("class", "legend-label").text(domain[0].toFixed(1));
    legendSvg.append("text").attr("x", 30 + legendW).attr("y", 25).attr("text-anchor", "end").attr("class", "legend-label").text(domain[1].toFixed(1) + " kg m⁻²");
  }

  function buildOceanStoryChart(selector, data) {
    const W = 700, H = 320;
    const M = { top: 40, right: 140, bottom: 40, left: 70 };
    const iW = W - M.left - M.right;
    const iH = H - M.top - M.bottom;

    const svg = d3.select(selector).append("svg").attr("width", W).attr("height", H)
      .attr("viewBox", `0 0 ${W} ${H}`).style("overflow", "visible");
    const g = svg.append("g").attr("transform", `translate(${M.left},${M.top})`);

    const grouped = d3.group(data, d => d.scenario);
    const x = d3.scaleLinear().domain(d3.extent(data, d => d.year)).range([0, iW]);
    const y = d3.scaleLinear().domain([0, d3.max(data, d => d.value)]).nice().range([iH, 0]);

    g.append("g").attr("class", "gridlines").call(d3.axisLeft(y).tickFormat("").tickSize(-iW).ticks(5));
    g.append("g").attr("transform", `translate(0,${iH})`).call(d3.axisBottom(x).tickFormat(d3.format("d")).ticks(6));
    g.append("g").call(d3.axisLeft(y).ticks(5));

    g.append("text").attr("class", "axis-label").attr("x", iW / 2).attr("y", iH + 35).attr("text-anchor", "middle").text("Year");
    g.append("text").attr("class", "axis-label").attr("transform", "rotate(-90)").attr("x", -iH / 2).attr("y", -55).attr("text-anchor", "middle").text("Ocean Flux (g m⁻² yr⁻¹)");

    const lineGen = d3.line().x(d => x(d.year)).y(d => y(d.value)).curve(d3.curveCatmullRom);
    ["ssp245", "ssp585"].forEach(sc => {
      const vals = (grouped.get(sc) || []).sort((a, b) => a.year - b.year);
      g.append("path").attr("fill", "none").attr("stroke", COLOR(sc)).attr("stroke-width", 2.5).attr("d", lineGen(vals));
    });

    const legend = g.append("g").attr("transform", `translate(${iW + 12}, 10)`);
    ["ssp245", "ssp585"].forEach((sc, i) => {
      const row = legend.append("g").attr("transform", `translate(0,${i * 22})`);
      row.append("line").attr("x2", 18).attr("stroke", COLOR(sc)).attr("stroke-width", 3);
      row.append("text").attr("x", 24).attr("y", 5).attr("class", "legend-label").text(SCENARIO_LABELS[sc]);
    });

    const ssp245vals = (grouped.get("ssp245") || []).sort((a, b) => a.year - b.year);
    const peakRow = ssp245vals.reduce((best, d) => d.value > best.value ? d : best, ssp245vals[0]);
    const px = x(peakRow.year), py = y(peakRow.value);
   

    const endRow = (grouped.get("ssp585") || []).find(d => d.year === 2100);
    if (endRow) {
      const ex = x(endRow.year), ey = y(endRow.value);
   

    }

    const tip = d3.select(selector).append("div").attr("class", "tooltip");
    g.append("rect").attr("width", iW).attr("height", iH).attr("fill", "none").attr("pointer-events", "all")
      .on("mousemove", function(event) {
        const [mx] = d3.pointer(event);
        const year = Math.round(x.invert(mx));
        const lines = [];
        grouped.forEach((vals, sc) => {
          if (!["ssp245","ssp585"].includes(sc)) return;
          const row = vals.find(d => d.year === year);
          if (row) lines.push(`<span style="color:${COLOR(sc)}">${SCENARIO_LABELS[sc]}:</span> ${row.value.toFixed(2)} g m⁻² yr⁻¹`);
        });
        tip.style("opacity", 1).style("left", `${event.offsetX + 16}px`).style("top", `${event.offsetY - 10}px`)
          .html(`<strong>${year}</strong><br>${lines.join("<br>")}`);
      })
      .on("mouseleave", () => tip.style("opacity", 0));
  }

  function buildAmazonNPPChart(selector, data) {
    const W = 600, H = 300;
    const M = { top: 50, right: 160, bottom: 50, left: 80 };
    const iW = W - M.left - M.right;
    const iH = H - M.top - M.bottom;

    const svg = d3.select(selector).append("svg").attr("width", W).attr("height", H)
      .attr("viewBox", `0 0 ${W} ${H}`).style("overflow", "visible");
    const g = svg.append("g").attr("transform", `translate(${M.left},${M.top})`);

    const grouped = d3.group(data, d => d.scenario);
    const x = d3.scaleLinear().domain(d3.extent(data, d => d.year)).range([0, iW]);
    const y = d3.scaleLinear().domain([d3.min(data, d => d.value) * 0.95, d3.max(data, d => d.value) * 1.05]).range([iH, 0]);

    g.append("g").attr("class", "gridlines").call(d3.axisLeft(y).tickFormat("").tickSize(-iW).ticks(5));
    g.append("g").attr("transform", `translate(0,${iH})`).call(d3.axisBottom(x).tickFormat(d3.format("d")).ticks(8));
    g.append("g").call(d3.axisLeft(y).ticks(5));

    g.append("text").attr("class", "axis-label").attr("x", iW / 2).attr("y", iH + 40).attr("text-anchor", "middle").text("Year");
    g.append("text").attr("class", "axis-label").attr("transform", "rotate(-90)").attr("x", -iH / 2).attr("y", -65).attr("text-anchor", "middle").text("NPP (kg m⁻² yr⁻¹)");

    const lineGen = d3.line().x(d => x(d.year)).y(d => y(d.value)).curve(d3.curveCatmullRom);
    const ssp245vals = (grouped.get("ssp245") || []).sort((a, b) => a.year - b.year);
    const ssp585vals = (grouped.get("ssp585") || []).sort((a, b) => a.year - b.year);

    const areaGen = d3.area().x(d => x(d.year))
      .y0(d => { const match = ssp585vals.find(v => v.year === d.year); return match ? y(match.value) : y(d.value); })
      .y1(d => y(d.value)).curve(d3.curveCatmullRom);

    g.append("path").datum(ssp245vals).attr("fill", COLOR("ssp245")).attr("fill-opacity", 0.15).attr("d", areaGen);

    ["historical", "ssp245", "ssp585"].forEach(sc => {
      const vals = (grouped.get(sc) || []).sort((a, b) => a.year - b.year);
      g.append("path").attr("fill", "none").attr("stroke", COLOR(sc))
        .attr("stroke-width", sc === "historical" ? 2 : 2.5)
        .attr("stroke-dasharray", sc === "historical" ? "4,2" : null)
        .attr("d", lineGen(vals));
    });

    const legend = g.append("g").attr("transform", `translate(${iW + 12}, 10)`);
    ["historical", "ssp245", "ssp585"].forEach((sc, i) => {
      const row = legend.append("g").attr("transform", `translate(0,${i * 22})`);
      row.append("line").attr("x2", 18).attr("stroke", COLOR(sc)).attr("stroke-width", 3);
      row.append("text").attr("x", 24).attr("y", 5).attr("class", "legend-label").text(SCENARIO_LABELS[sc]);
    });



    const end245 = ssp245vals.find(d => d.year === 2100);
    const end585 = ssp585vals.find(d => d.year === 2100);
    if (end245 && end585) {
      const ex = x(2095);
      const midY = (y(end245.value) + y(end585.value)) / 2;
      g.append("line").attr("x1", ex + 10).attr("y1", y(end245.value)).attr("x2", ex + 10).attr("y2", y(end585.value)).attr("stroke", "#ccc").attr("stroke-width", 1.5);
      g.append("line").attr("x1", ex + 6).attr("y1", y(end245.value)).attr("x2", ex + 14).attr("y2", y(end245.value)).attr("stroke", "#ccc").attr("stroke-width", 1.5);
      g.append("line").attr("x1", ex + 6).attr("y1", y(end585.value)).attr("x2", ex + 14).attr("y2", y(end585.value)).attr("stroke", "#ccc").attr("stroke-width", 1.5);
      g.append("text").attr("x", ex + 18).attr("y", midY - 8).attr("font-size", "11px").attr("fill", "#e15759").text("9% less carbon");
      g.append("text").attr("x", ex + 18).attr("y", midY + 6).attr("font-size", "11px").attr("fill", "#e15759").text("absorbed by 2100");
    }

    g.append("rect").attr("x", x(1850)).attr("y", -40).attr("width", 280).attr("height", 32).attr("fill", "#1a1a2e").attr("rx", 4);
    g.append("text").attr("x", x(1850) + 8).attr("y", -24).attr("font-size", "11px").attr("fill", "#f28e2b").text("🌿 Amazon = 10% of all Earth's species");
    g.append("text").attr("x", x(1850) + 8).attr("y", -12).attr("font-size", "10px").attr("fill", "#aaa").text("Carbon productivity = ecosystem health");

    const tip = d3.select(selector).append("div").attr("class", "tooltip");
    g.append("rect").attr("width", iW).attr("height", iH).attr("fill", "none").attr("pointer-events", "all")
      .on("mousemove", function(event) {
        const [mx] = d3.pointer(event);
        const year = Math.round(x.invert(mx));
        const lines = [];
        grouped.forEach((vals, sc) => {
          const row = vals.find(d => d.year === year);
          if (row) lines.push(`<span style="color:${COLOR(sc)}">${SCENARIO_LABELS[sc]}:</span> ${row.value.toFixed(3)} kg m⁻² yr⁻¹`);
        });
        tip.style("opacity", 1).style("left", `${event.offsetX + 16}px`).style("top", `${event.offsetY - 10}px`)
          .html(`<strong>${year}</strong><br>${lines.join("<br>")}`);
      })
      .on("mouseleave", () => tip.style("opacity", 0));
  }

  function buildOceanPHMap(selector, data) {
    const W = 1100, H = 420;
    const mapW = 440, mapH = 200;
    const M = { top: 20, left: 20 };
    const container = d3.select(selector);
    const byScenarioYear = d3.group(data, d => d.scenario, d => d.year);
    const allYears = [...new Set(data.map(d => d.year))].sort((a, b) => a - b);
    let currentYear = 1850;

    const phColorScale = d3.scaleSequential().domain([7.5, 8.5]).interpolator(d3.interpolateRdYlBu);

    const thresholds = [
      { ph: 8.1, label: "Ocean chemistry stable", sub: "Coral reefs thriving", color: "#4a90d9" },
      { ph: 8.0, label: "Coral bleaching begins", sub: "Reefs under severe stress", color: "#f28e2b" },
      { ph: 7.9, label: "Coral reefs collapsing", sub: "Half of reef species at risk", color: "#e15759" },
      { ph: 7.8, label: "Shellfish cannot form shells", sub: "Marine food chain collapsing", color: "#8B0000" },
    ];

    function getAnnotation(ph) {
      if (ph >= 8.1) return thresholds[0];
      if (ph >= 8.0) return thresholds[1];
      if (ph >= 7.9) return thresholds[2];
      return thresholds[3];
    }

    const svg = container.append("svg").attr("width", W).attr("height", H)
      .attr("viewBox", `0 0 ${W} ${H}`).style("overflow", "visible");

    function makeProjection(translateX) {
      return d3.geoNaturalEarth1().scale(70).translate([translateX + mapW / 2, M.top + mapH / 2]);
    }

    const proj245 = makeProjection(M.left);
    const proj585 = makeProjection(M.left + mapW + 60);
    const path245 = d3.geoPath().projection(proj245);
    const path585 = d3.geoPath().projection(proj585);

    [{ path: path245 }, { path: path585 }].forEach(({ path }) => {
      svg.append("path").datum({ type: "Sphere" }).attr("d", path)
        .attr("fill", "#0a1128").attr("stroke", "#333").attr("stroke-width", 0.5);
      svg.append("path").datum(d3.geoGraticule()()).attr("d", path)
        .attr("fill", "none").attr("stroke", "#1e3a8a").attr("stroke-width", 0.2).attr("opacity", 0.4);
    });

    svg.append("text").attr("x", M.left + mapW / 2).attr("y", M.top - 6)
      .attr("text-anchor", "middle").attr("font-size", "13px")
      .attr("fill", "#f28e2b").attr("font-weight", "600").text("SSP2-4.5 Moderate Emissions");
    svg.append("text").attr("x", M.left + mapW + 60 + mapW / 2).attr("y", M.top - 6)
      .attr("text-anchor", "middle").attr("font-size", "13px")
      .attr("fill", "#e15759").attr("font-weight", "600").text("SSP5-8.5 High Emissions");

    const dots245G = svg.append("g");
    const dots585G = svg.append("g");

    function renderDots(g, proj, scenario, year) {
      const yearData = (byScenarioYear.get(scenario) || new Map()).get(year) || [];
      g.selectAll("circle").data(yearData, d => `${d.lat}-${d.lon}`)
        .join(
          enter => enter.append("circle").attr("r", 2.2).attr("opacity", 0.85),
          update => update,
          exit => exit.remove()
        )
        .attr("cx", d => proj([d.lon > 180 ? d.lon - 360 : d.lon, d.lat])[0])
        .attr("cy", d => proj([d.lon > 180 ? d.lon - 360 : d.lon, d.lat])[1])
        .attr("fill", d => phColorScale(d.ph));
    }

    const annoX = M.left + mapW * 2 + 80;
    const annoG = svg.append("g").attr("transform", `translate(${annoX}, ${M.top + 10})`);

    annoG.append("text").attr("font-size", "12px").attr("fill", "#333").attr("y", 0).text("ECOSYSTEM STATUS");

    const yearLabel = annoG.append("text")
      .attr("font-size", "24px").attr("fill", "#333").attr("font-weight", "700").attr("y", 32);

    const statusBox = annoG.append("rect")
      .attr("y", 40).attr("width", 200).attr("height", 46)
      .attr("rx", 6).attr("fill", "#f0f0f0");

    const statusLabel = annoG.append("text")
      .attr("font-size", "11px").attr("font-weight", "600").attr("y", 56).attr("x", 8).attr("fill", "#333");

    const statusSub = annoG.append("text")
      .attr("font-size", "10px").attr("fill", "#555").attr("y", 72).attr("x", 8);

    annoG.append("text").attr("font-size", "11px").attr("fill", "#555").attr("y", 104).text("Global mean pH:");

    const ph245Label = annoG.append("text")
      .attr("font-size", "13px").attr("fill", COLOR("ssp245")).attr("y", 120);
    const ph585Label = annoG.append("text")
      .attr("font-size", "13px").attr("fill", COLOR("ssp585")).attr("y", 136);

    annoG.append("text").attr("font-size", "11px").attr("fill", "#555").attr("y", 158).text("THRESHOLDS:");

    thresholds.forEach((t, i) => {
      annoG.append("circle").attr("cx", 6).attr("cy", 172 + i * 18).attr("r", 5).attr("fill", phColorScale(t.ph));
      annoG.append("text").attr("x", 16).attr("y", 176 + i * 18)
        .attr("font-size", "10px").attr("fill", "#444").text(`pH ${t.ph} ${t.label}`);
    });

    const legendW = 200, legendH = 10;
    const legendG = svg.append("g").attr("transform", `translate(${M.left}, ${M.top + mapH + 12})`);
    const defs = svg.append("defs");
    const grad = defs.append("linearGradient").attr("id", "ph-grad");
    [0, 0.25, 0.5, 0.75, 1].forEach(t => {
      grad.append("stop").attr("offset", `${t * 100}%`).attr("stop-color", phColorScale(7.5 + t * 1.0));
    });
    legendG.append("rect").attr("width", legendW).attr("height", legendH).attr("fill", "url(#ph-grad)").attr("rx", 2);
    legendG.append("text").attr("y", 22).attr("font-size", "10px").attr("fill", "#555").text("pH 7.5 (acidic)");
    legendG.append("text").attr("x", legendW).attr("y", 22).attr("text-anchor", "end")
      .attr("font-size", "10px").attr("fill", "#555").text("pH 8.5 (healthy)");
    [8.0, 7.8].forEach(threshold => {
      const tx = ((threshold - 7.5) / 1.0) * legendW;
      legendG.append("line").attr("x1", tx).attr("x2", tx).attr("y1", -2).attr("y2", legendH + 2)
        .attr("stroke", "#555").attr("stroke-width", 1.5);
      legendG.append("text").attr("x", tx).attr("y", -5).attr("text-anchor", "middle")
        .attr("font-size", "9px").attr("fill", "#555").text(threshold);
    });

    const sliderG = svg.append("g").attr("transform", `translate(${M.left}, ${M.top + mapH + 50})`);
    sliderG.append("text").attr("font-size", "11px").attr("fill", "#555").attr("y", -5)
      .text("Drag to explore or press Play");

    const sliderW = mapW * 2 + 60;
    const sliderX = d3.scaleLinear().domain(d3.extent(allYears)).range([0, sliderW]).clamp(true);
    sliderG.append("line").attr("x1", 0).attr("x2", sliderW).attr("y1", 10).attr("y2", 10)
      .attr("stroke", "#555").attr("stroke-width", 3).attr("stroke-linecap", "round");

    const splitX = sliderX(2015);
    sliderG.append("line").attr("x1", splitX).attr("x2", splitX).attr("y1", 4).attr("y2", 16)
      .attr("stroke", "#888").attr("stroke-width", 1).attr("stroke-dasharray", "3,2");
    sliderG.append("text").attr("x", splitX).attr("y", 28).attr("text-anchor", "middle")
      .attr("font-size", "9px").attr("fill", "#666").text("2015 projections begin");

    const handle = sliderG.append("circle").attr("cx", 0).attr("cy", 10).attr("r", 8)
      .attr("fill", "#fff").attr("stroke", "#555").attr("stroke-width", 2).style("cursor", "pointer");
    const sliderYearLabel = sliderG.append("text").attr("y", 30).attr("font-size", "11px")
      .attr("fill", "#444").attr("text-anchor", "middle");

    let playing = false, playInterval = null;
    const playBtn = container.append("button")
      .style("margin", "8px 0 0 20px").style("padding", "6px 16px").style("background", "#1a1a2e")
      .style("color", "#fff").style("border", "1px solid #555").style("border-radius", "16px")
      .style("cursor", "pointer").style("font-size", "0.85rem").text("▶ Play");

    playBtn.on("click", () => {
      if (playing) {
        clearInterval(playInterval); playing = false; playBtn.text("▶ Play");
      } else {
        playing = true; playBtn.text("⏹ Stop");
        if (currentYear >= allYears[allYears.length - 1]) currentYear = allYears[0];
        playInterval = setInterval(() => {
          const idx = allYears.indexOf(currentYear);
          if (idx >= allYears.length - 1) { clearInterval(playInterval); playing = false; playBtn.text("▶ Play"); return; }
          currentYear = allYears[idx + 1];
          update(currentYear);
        }, 120);
      }
    });

    function getMeanPH(scenario, year) {
      const pts = (byScenarioYear.get(scenario) || new Map()).get(year) || [];
      return pts.length ? d3.mean(pts, d => d.ph) : null;
    }

    function update(year) {
      currentYear = year;
      const sc245 = year <= 2014 ? "historical" : "ssp245";
      const sc585 = year <= 2014 ? "historical" : "ssp585";
      renderDots(dots245G, proj245, sc245, year);
      renderDots(dots585G, proj585, sc585, year);
      handle.attr("cx", sliderX(year));
      sliderYearLabel.attr("x", sliderX(year)).text(year);
      yearLabel.text(year);
      const ph245 = getMeanPH(sc245, year);
      const ph585 = getMeanPH(sc585, year);
      if (ph245) ph245Label.text(`SSP2-4.5: pH ${ph245.toFixed(3)}`);
      if (ph585) ph585Label.text(`SSP5-8.5: pH ${ph585.toFixed(3)}`);
      const refPH = ph585 || ph245 || 8.1;
      const annot = getAnnotation(refPH);
      statusBox.attr("fill", annot.color + "33").attr("stroke", annot.color).attr("stroke-width", 1);
      statusLabel.attr("fill", annot.color).text(annot.label);
      statusSub.text(annot.sub);
    }

    const drag = d3.drag().on("drag", (event) => {
      if (playing) { clearInterval(playInterval); playing = false; playBtn.text("▶ Play"); }
      const yr = Math.round(sliderX.invert(event.x));
      const snapped = allYears.reduce((a, b) => Math.abs(b - yr) < Math.abs(a - yr) ? b : a);
      update(snapped);
    });

    sliderG.append("rect").attr("x", 0).attr("y", 0).attr("width", sliderW).attr("height", 20)
      .attr("fill", "none").attr("pointer-events", "all").call(drag);

    update(1850);
  }

}).catch(err => {
  console.error("Data load error:", err);
  document.body.insertAdjacentHTML("afterbegin",
    `<div class="load-error">⚠️ Could not load one or more data files. Details: ${err.message}</div>`);
});