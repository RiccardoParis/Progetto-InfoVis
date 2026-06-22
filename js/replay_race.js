let replayData = [];
let currentLapIndex = 0;
let replayTimer;
let isReplayPlaying = false;
let currentReplayYear = null;  // Aggiunto per evitare errori di riferimento
let currentReplayRound = null; // Aggiunto per evitare errori di riferimento

function renderRaceReplay(year, round, raceName) {
    currentReplayYear = year;
    currentReplayRound = round;

    d3.select("#replay-race-title").text(raceName.toUpperCase());
    d3.select("#replay-race-subtitle").text(`Stagione ${year} - Round ${round}`);
    
    const container = d3.select("#replay-container");
    container.html("<p style='text-align:center; padding:50px; color:#666;'>Caricamento dati telemetrici in corso...</p>");

    clearInterval(replayTimer);
    isReplayPlaying = false;
    d3.select("#btn-play-replay").text("▶ Play");

    // FIX CACHE: Aggiungiamo un timestamp per forzare il download del nuovo JSON
    const url = `data/replays/${year}_${round}.json`;

    d3.json(url).then(data => {
        replayData = data;
        currentLapIndex = 0;
        
        const slider = d3.select("#lap-slider")
            .attr("max", replayData.length - 1)
            .property("value", 0);

        slider.on("input", function() {
            currentLapIndex = +this.value;
            updateReplay(currentLapIndex);
            if(isReplayPlaying) toggleReplayPlay(); 
        });

        d3.select("#btn-play-replay").on("click", toggleReplayPlay);

        setupReplaySVG();
        updateReplay(currentLapIndex);

    }).catch(error => {
        console.error("Errore caricamento Replay:", error);
        container.html(`<p style='text-align:center; padding:50px; color:#e10600;'>Dati telemetrici non disponibili per questa gara (${year}).</p>`);
    });
}

function setupReplaySVG() {
    const container = d3.select("#replay-container");
    container.selectAll("*").remove();

    const margin = { top: 30, right: 120, bottom: 20, left: 180 };
    const width = container.node().getBoundingClientRect().width - margin.left - margin.right;
    const height = 650 - margin.top - margin.bottom;

    const svg = container.append("svg")
        .attr("width", width + margin.left + margin.right)
        .attr("height", height + margin.top + margin.bottom)
        .append("g")
        .attr("transform", `translate(${margin.left},${margin.top})`);
        
    svg.append("g").attr("class", "x-axis");
    
    svg.append("line")
        .attr("class", "finish-line")
        .attr("x1", width)
        .attr("x2", width)
        .attr("y1", 0)
        .attr("y2", height)
        .attr("stroke", "#15151e")
        .attr("stroke-width", 4)
        .attr("stroke-dasharray", "10,10"); 
}

function updateReplay(index) {
    if (!replayData || !replayData[index]) return;

    const lapData = replayData[index];
    const topDrivers = lapData.standings.slice(0, 20);
    
    // AGGIUNGI QUESTA RIGA PER IL DEBUG:
    console.log(`Disegnando Giro ${lapData.lap}`, topDrivers);
    
    d3.select("#lap-display").text(`Giro ${lapData.lap} / ${replayData[replayData.length - 1].lap}`);
    d3.select("#lap-slider").property("value", index);

    const svg = d3.select("#replay-container svg g");
    const width = +d3.select("#replay-container svg").attr("width") - 180 - 120;
    const height = +d3.select("#replay-container svg").attr("height") - 50;

    const currentMaxGap = d3.max(topDrivers, d => d.gap_leader) || 1; 
    const x = d3.scaleLinear().domain([currentMaxGap, 0]).range([0, width]);

    const y = d3.scaleBand()
        .domain(topDrivers.sort((a,b) => a.position - b.position).map(d => d.driver))
        .range([0, height])
        .padding(0.2);

    svg.select(".x-axis")
        .transition().duration(400).ease(d3.easeLinear)
        .call(d3.axisTop(x).tickFormat(d => d === 0 ? "Leader" : `+${d}s`).ticks(6));

    const t = d3.transition().duration(500).ease(d3.easeLinear);

    const cars = svg.selectAll(".car-group")
        .data(topDrivers, d => d.driver);

    // FASE ENTER: Impostazione iniziale (Giro 0)
    const carsEnter = cars.enter()
        .append("g")
        .attr("class", "car-group")
        .attr("transform", d => `translate(0, ${y(d.driver)})`);

    carsEnter.append("rect")
        .attr("class", "car-bar")
        .attr("height", y.bandwidth())
        .attr("x", 0)
        .attr("width", d => x(d.gap_leader || 0))
        .attr("fill", d => teamColors[d.team] || "#cccccc")
        .attr("opacity", 0.7);

    carsEnter.append("image")
        .attr("class", "car-avatar")
        .attr("width", y.bandwidth() * 1.5)
        .attr("height", y.bandwidth() * 1.5)
        .attr("y", -y.bandwidth() * 0.25)
        .attr("clip-path", "circle(40%)")
        .attr("href", d => `assets/img/drivers/${d.driver}.jpg`)
        .on("error", function() { d3.select(this).attr("href", "assets/img/default-helmet.png"); });

    carsEnter.append("text")
        .attr("class", "car-name")
        .attr("x", -10)
        .attr("y", y.bandwidth() / 2)
        .attr("text-anchor", "end")
        .attr("alignment-baseline", "middle")
        .style("font-weight", "bold")
        .style("font-size", "12px");

    carsEnter.append("text")
        .attr("class", "car-gap")
        .attr("y", y.bandwidth() / 2)
        .attr("alignment-baseline", "middle")
        .style("font-size", "12px")
        .style("font-weight", "bold")
        .style("fill", "#333");

    // FASE UPDATE: Animazione fluida tra i giri
    const carsUpdate = carsEnter.merge(cars);

    carsUpdate.transition(t)
        .attr("transform", d => `translate(0, ${y(d.driver)})`);

    carsUpdate.select(".car-bar")
        .transition(t)
        .attr("width", d => x(d.gap_leader || 0));

    carsUpdate.select(".car-avatar")
        .transition(t)
        .attr("x", d => x(d.gap_leader || 0) - y.bandwidth() * 1.2)
        .attr("class", d => {
            const gapAhead = d.gap_to_ahead || 0;
            return (lapData.lap !== 0 && gapAhead > 0 && gapAhead <= 1.0) ? "car-avatar battle-glow" : "car-avatar";
        });

    carsUpdate.select(".car-name")
        .text(d => `${d.position}. ${d.driver.replace("_", " ").toUpperCase()}`);

    carsUpdate.select(".car-gap")
        .transition(t)
        .attr("x", d => x(d.gap_leader || 0) + 10)
        .attr("class", d => {
            const gapAhead = d.gap_to_ahead || 0;
            return (lapData.lap !== 0 && gapAhead > 0 && gapAhead <= 1.0) ? "car-gap gap-battle-text" : "car-gap";
        })
        .text(d => {
            if (lapData.lap === 0) return "In Griglia";
            if (d.position === 1) return "Leader";
            const gapAhead = d.gap_to_ahead || 0;
            return `+${gapAhead.toFixed(3)}s`;
        });

    cars.exit()
        .transition(t)
        .attr("opacity", 0)
        .remove();
}

function toggleReplayPlay() {
    isReplayPlaying = !isReplayPlaying;
    const btn = d3.select("#btn-play-replay");
    
    if (isReplayPlaying) {
        btn.text("⏸ Pausa");
        
        if (currentLapIndex >= replayData.length - 1) {
            currentLapIndex = 0;
            updateReplay(currentLapIndex);
        }
        
        replayTimer = setInterval(() => {
            if (currentLapIndex < replayData.length - 1) {
                currentLapIndex++;
                updateReplay(currentLapIndex);
            } else {
                toggleReplayPlay(); 
            }
        }, 600); 
    } else {
        btn.text("▶ Play");
        clearInterval(replayTimer);
    }
}