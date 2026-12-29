import maplibre from '../../../static/campusMap/maplibre.json';
import {localMapScript} from './localMapScript';

export const CAMPUS_BOUNDS = [[113.5398, 22.1206], [113.5476, 22.1364]];

// 把主題與資料分開傳送，切換深淺色時保留視野。
export function campusMapPalette(theme) {
    return {
        land: theme.bg_color,
        green: theme.coastCalendar.recessBg,
        water: theme.serviceCoast.day.deep,
        building: theme.homeCoast.deep,
        outline: theme.themeColorLight,
        road: theme.isLight ? theme.trueWhite : theme.themeColorUltraLight,
        edge: theme.homeCoast.wetSand,
        label: theme.accentForeground,
        halo: theme.white,
        ink: theme.black.second,
        paper: theme.trueWhite,
        blue: theme.themeColor,
        route: theme.isLight ? theme.themeColor : theme.accentForeground,
        pin: theme.featureIconTones.pink.foreground,
        food: theme.featureIconTones.orange.foreground,
        travel: theme.featureIconTones.green.foreground,
    };
}

export function campusMapHtml() {
    return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<meta name="referrer" content="no-referrer">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; worker-src blob:; child-src blob:; connect-src https://tiles.openfreemap.org blob:; img-src data: blob:">
<style>${maplibre.css}</style>
<style>
html,body,#map{width:100%;height:100%;margin:0;overflow:hidden;user-select:none;-webkit-user-select:none}
#local{position:absolute;inset:0;width:100%;height:100%;touch-action:none;z-index:2}
.pin-anchor,.destination,.position{pointer-events:none}
@keyframes pin-enter{
    from{opacity:0;transform:var(--pin-start,translateY(6px) scale(.92))}
    to{opacity:1;transform:var(--pin-end,translateY(0) scale(1))}
}
#map[data-reduced]{--pin-start:none;--pin-end:none}
@media (prefers-reduced-motion:reduce){#map{--pin-start:none;--pin-end:none}}
.destination{display:flex;flex-direction:column;align-items:center;padding-bottom:4px;gap:5px;
  transform-origin:bottom center;animation:pin-enter 180ms cubic-bezier(.23,1,.32,1)}
.destination span{max-width:55vw;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;
  border-radius:10px;padding:4px 8px;background:var(--halo);color:var(--ink);font:600 13px system-ui}
.destination::after{content:"";width:12px;height:12px;box-sizing:content-box;background:var(--paper);
  border:8px solid var(--pin);outline:2px solid var(--paper);border-radius:50% 50% 0 50%;transform:rotate(45deg)}
.position{width:18px;height:18px;border-radius:50%;background:var(--blue);border:3px solid var(--paper);
  box-sizing:border-box;display:grid;place-items:center}
.position i,.position b{position:absolute;pointer-events:none}
.position i{border-radius:50%;width:var(--diameter);height:var(--diameter);border:1px solid var(--blue);
  background:var(--blue);opacity:.16}
.position b{width:14px;height:9px;bottom:17px;transform-origin:50% 20px;
  clip-path:polygon(50% 0,100% 100%,0 100%);background:var(--blue)}
</style>
</head>
<body>
<div id="map"></div>
<canvas id="local"></canvas>
<script>${maplibre.script}
</script>
<script>
(function(){
    const post = (type, id) => window.ReactNativeWebView.postMessage(JSON.stringify({type, id}));
    const canvas = document.getElementById("map");
    const campus = ${JSON.stringify(CAMPUS_BOUNDS)};
    let overview;
    function reportOverview(distance,zoomDelta) {
        // 容許輕微的手勢偏移及投影誤差，只在按鈕需要顯隱時通知原生端。
        const current = distance < 8 && Math.abs(zoomDelta) < .04;
        if (current === overview) return;
        overview = current;
        post("overview",current);
    }
    ${localMapScript}
    let lib, planet, timer, local, online = false;
    let stage = "local", resourceError;
    const state = {};
    function fallback(reason) {
        if (stage === "offline") return;
        stage = "offline";
        clearTimeout(timer);
        online = false;
        if (map) {
            const old = map;
            map = null;
            old.remove();
        }
        if (!local) {
            const surface = document.createElement("canvas");
            surface.id = "local";
            document.body.appendChild(surface);
            local = createLocalMap(surface,post);
            for (const key of Object.keys(state)) local.update(key,state[key]);
        }
        post("offline",reason);
    }
    async function loadOnline() {
        stage = "library";
        timer = setTimeout(()=>fallback(resourceError || stage+"-timeout"),15000);
        try {
            lib = window.maplibregl;
            if (!lib) return fallback("library");
            if (typeof lib.supported === "function" && !lib.supported()) return fallback("webgl");
            stage = "tile-metadata";
            const response = await fetch("https://tiles.openfreemap.org/planet");
            if (!response.ok) throw new Error();
            const {tiles,maxzoom} = await response.json();
            if (stage === "offline") return;
            planet = {type:"vector",tiles,maxzoom};
            stage = "webgl";
            configure(state.colors);
        } catch { fallback(stage); }
    }
    const empty = () => ({type:"FeatureCollection",features:[]});
    const geojsonSource = () => ({type:"geojson",data:empty()});
    const pair = p => [p.lng,p.lat];
    const points = list => ({
        type:"FeatureCollection",
        features:list.map(p => ({type:"Feature",properties:{id:p.id, label:p.label, code:p.code, category:p.category},
            geometry:{type:"Point",coordinates:pair(p)}}))
    });
    function layers(c) {
        const layer = (id, sourceLayer, type, paint, filter) => ({
            id, source:"planet", "source-layer":sourceLayer, type, paint, ...(filter ? {filter} : {})
        });
        const width = (a,b) => ["interpolate",["exponential",2],["zoom"],13,a,18,b];
        const paths = ["class","path","track","pedestrian","footway","steps","cycleway"];
        const labels = (id,source,layout,color) => ({
            id,source,type:"symbol",
            layout:{"text-font":["Noto Sans Regular"],"text-size":["interpolate",["linear"],["zoom"],13,11,18,15],
                "text-line-height":1.2,"text-max-width":9,"text-padding":4,...layout},
            paint:{"text-color":color,"text-halo-color":c.halo,"text-halo-width":1.7}
        });
        const line = (id, color, size) => ({
            id,source:"walk",type:"line",layout:{"line-cap":"round","line-join":"round"},
            paint:{"line-color":color,"line-width":size,"line-opacity":walkVisible ? 1 : 0,
                "line-opacity-transition":{duration:200,delay:0}}
        });
        return [
            {id:"land",type:"background",paint:{"background-color":c.land}},
            layer("green","landcover","fill",{"fill-color":c.green}),
            layer("park","park","fill",{"fill-color":c.green}),
            layer("garden","landuse","fill",{"fill-color":c.green},
                ["in","class","grass","park","garden","recreation_ground","forest"]),
            layer("water","water","fill",{"fill-color":c.water}),
            layer("edge","transportation","line",{"line-color":c.edge,"line-width":width(1.5,24)},["!in",...paths]),
            layer("road","transportation","line",{"line-color":c.road,"line-width":width(.8,21)},["!in",...paths]),
            layer("building","building","fill",{"fill-color":c.building,"fill-outline-color":c.outline}),
            line("walk-edge",c.halo,8),
            line("walk-line",c.route,5),
            labels("codes","campus",{"text-field":["step",["zoom"],["get","code"],16.6,["get","label"]]},c.label),
            {id:"dots",type:"circle",source:"results",paint:{
                "circle-color":["match",["get","category"],["food","shop"],c.food,
                    ["bus","parking","sport"],c.travel,c.blue],
                "circle-radius":["interpolate",["linear"],["zoom"],13,5,18,8],
                "circle-stroke-color":c.paper,"circle-stroke-width":2}},
            labels("names","results",{"text-field":["get","label"],"text-radial-offset":1,
                "text-variable-anchor":["top","bottom","left","right"]},c.ink)
        ];
    }

    let map, buildings = [], destination, position, accuracy = 0, walkVisible = false;
    let target = {bounds:campus};
    function fitOptions() {
        const inset = Math.min(state.focus?.covered || 0, canvas.clientHeight * .9);
        const pad = Math.min(36,Math.floor(Math.min(canvas.clientWidth,canvas.clientHeight-inset)*.16));
        return {padding:{left:pad,right:pad,bottom:pad+inset,top:Math.min(pad*2,72)},maxZoom:18};
    }
    function updateOverview() {
        if (!online || !map || !canvas.clientWidth || !canvas.clientHeight) return;
        const view = map.cameraForBounds(campus,fitOptions());
        if (!view) return;
        const distance = map.project(view.center).dist(map.project(map.getCenter()));
        reportOverview(distance,map.getZoom()-view.zoom);
    }
    function move(next, animate) {
        target = next;
        const w = canvas.clientWidth;
        const inset = next?.manual ? 0 : Math.min(state.focus?.covered || 0, canvas.clientHeight * .9);
        const h = canvas.clientHeight - inset;
        if (!next || !w || !h) { return; }
        const duration = animate ? 340 : 0;
        if (next.bounds && next.bounds.length) {
            const bounds = new lib.LngLatBounds();
            next.bounds.forEach(p => bounds.extend(p));
            map.fitBounds(bounds,{...fitOptions(),linear:true,duration});
        } else if (Number.isFinite(next.lng) && Number.isFinite(next.lat)) {
            map.easeTo({center:pair(next),zoom:next.zoom ?? map.getZoom(),offset:[0,-inset/2],duration});
        }
    }
    function selectAt({point}) {
        const {x,y} = point;
        const box = [[x-14,y-14],[x+14,y+14]];
        const hits = map.queryRenderedFeatures(box,{layers:["dots","names","codes"]});
        const rank = f => (f.layer.id === "codes" ? 10000 : 0) + map.project(f.geometry.coordinates).dist(point);
        if (hits.length) {
            hits.sort((a,b) => rank(a) - rank(b));
            post("select",hits[0].properties.id);
            return;
        }
        // 樓號可能因碰撞而隱藏，點到建築輪廓時仍可選取範圍內最近的樓號。
        const shape = map.queryRenderedFeatures(point,{layers:["building"]})[0];
        if (shape && shape.geometry.type === "Polygon") {
            const bounds = new lib.LngLatBounds();
            shape.geometry.coordinates[0].forEach(p => bounds.extend(p));
            const near = buildings.filter(p => bounds.contains(pair(p)));
            near.sort((a,b) => map.project(pair(a)).dist(point) - map.project(pair(b)).dist(point));
            if (near.length) { post("select",near[0].id); return; }
        }
        post("deselect");
    }
    function scaleAccuracy() {
        if (!position) { return; }
        const scale = lib.MercatorCoordinate.fromLngLat(position.getLngLat()).meterInMercatorCoordinateUnits();
        const diameter = 2 * accuracy * scale * 512 * Math.pow(2,map.getZoom());
        position.getElement().style.setProperty("--diameter",diameter+"px");
    }
    function locate(p) {
        if (!p) {
            if (position) { position.remove(); position = null; }
            return;
        }
        if (!position) {
            const el = document.createElement("div");
            el.className = "position";
            el.append(document.createElement("i"),document.createElement("b"));
            position = new lib.Marker({element:el}).setLngLat(pair(p)).addTo(map);
        }
        position.setLngLat(pair(p));
        const arrow = position.getElement().lastChild;
        arrow.hidden = !Number.isFinite(p.heading) || p.heading < 0;
        arrow.style.transform = "rotate("+p.heading+"deg)";
        accuracy = Math.max(0,p.accuracy || 0);
        scaleAccuracy();
    }
    function pin(p) {
        if (p && destination && destination.getElement().dataset.id === p.id) {
            destination.getElement().querySelector("span").textContent = p.label;
            destination.setLngLat(pair(p));
            return;
        }
        if (destination) { destination.remove(); destination = null; }
        if (!p) { return; }
        // MapLibre 需要用外層的 transform 定位，入場動效只套在內層。
        const anchor = document.createElement("div");
        anchor.className = "pin-anchor";
        anchor.dataset.id = p.id;
        const el = document.createElement("div");
        el.className = "destination";
        const name = document.createElement("span");
        name.textContent = p.label;
        el.append(name);
        anchor.append(el);
        destination = new lib.Marker({element:anchor,anchor:"bottom"}).setLngLat(pair(p)).addTo(map);
    }
    function showWalk(value) {
        const visible = Boolean(value && value.length > 1);
        const source = map.getSource("walk");
        if (visible) {
            source.setData({type:"Feature",properties:{},geometry:{type:"LineString",coordinates:value}});
        }
        if (walkVisible === visible) return;
        walkVisible = visible;
        for (const id of ["walk-edge","walk-line"]) {
            map.setPaintProperty(id,"line-opacity",visible ? 1 : 0);
        }
        // 等淡出完成才清走座標。期間若已重新選路，保留新路線。
        if (!visible) map.once("idle",()=>{
            if (map && !walkVisible) source.setData(empty());
        });
    }
    function configure(colors) {
        Object.entries(colors).forEach(([key,value]) => canvas.style.setProperty("--"+key,value));
        if (map) {
            layers(colors).forEach(layer => Object.entries(layer.paint).forEach(([key,value]) =>
                map.setPaintProperty(layer.id,key,value)));
            return;
        }
        map = new lib.Map({
            container:canvas,bounds:campus,fitBoundsOptions:{padding:12},maxZoom:20,minZoom:10,
            maxPitch:0,dragRotate:false,touchPitch:false,pitchWithRotate:false,
            attributionControl:false,renderWorldCopies:false,
            style:{version:8,glyphs:"https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
                sources:{planet,
                    campus:geojsonSource(),results:geojsonSource(),walk:geojsonSource()},layers:layers(colors)}
        });
        map.touchZoomRotate.disableRotation();
        map.keyboard?.disableRotation();
        stage = "tiles";
        let loaded = false;
        map.on("error",event=>{
            // 只保留類別，避免把圖磚座標及完整網址寫入日誌。
            if (!resourceError) resourceError = event.sourceId === "planet" ? "tile-request" : "map-render";
        });
        // 個別圖磚失敗可重試，待畫面確實有底圖才收起本機圖層。
        function reveal() {
            if (!map || !loaded || online) return;
            if (!map.queryRenderedFeatures({layers:["building","road","water"]}).length) return;
            try {
                clearTimeout(timer);
                const camera = local.camera();
                for (const key of ["colors","buildings","results","walk","selected","location"]) {
                    if (key in state) apply(key,state[key]);
                }
                move(camera,false);
                online = true;
                updateOverview();
                stage = "online";
                map.off("idle",reveal);
                local.dispose();
                local = null;
                post("online");
            } catch { fallback("layers"); }
        }
        map.on("webglcontextlost",()=>fallback("webgl-lost"));
        map.on("idle",reveal);
        map.once("load",() => {
            if (!map) return;
            loaded = true;
            map.resize();
            reveal();
        });
        map.on("click",selectAt);
        map.on("zoom",scaleAccuracy);
        map.on("moveend",updateOverview);
        map.on("movestart",e => {
            if (e.originalEvent) { target = null; post("pan"); }
        });
        const resize = () => {
            if (!map) return;
            map.resize();
            if (online && target) { move(target,false); }
            updateOverview();
        };
        const observer=window.ResizeObserver && new ResizeObserver(resize);
        if (observer) observer.observe(canvas);
        else window.addEventListener("resize",resize);
        map.once("remove",()=>{
            observer?.disconnect();
            window.removeEventListener("resize",resize);
        });
    }
    function apply(key,value) {
            if (key === "colors") { configure(value); }
            if (key === "buildings") {
                buildings = value;
                map.getSource("campus").setData(points(value));
            }
            if (key === "results") { map.getSource("results").setData(points(value)); }
            if (key === "selected") { pin(value); }
            if (key === "location") { locate(value); }
            if (key === "walk") { showWalk(value); }
            if (key === "focus") { move(value.target,value.animate); }
    }
    window.arkCampus = (key,value) => {
        if (key === "reducedMotion") {
            canvas.toggleAttribute("data-reduced",value);
            return;
        }
        if (key === "covered") {
            if (state.focus) state.focus.covered = value;
            if (online) updateOverview();
            else local.update(key,value);
            return;
        }
        state[key] = value;
        if (online) {
            try { apply(key,value); }
            catch { fallback("update-"+key); }
            return;
        }
        local.update(key,value);
        if (key === "colors" && stage === "local") {
            post("ready");
            loadOnline();
        }
    };
    function init() {
        if (window.ReactNativeWebView?.postMessage) post("init");
    }
    try {
        local = createLocalMap(document.getElementById("local"),post);
        init();
        window.addEventListener("load",init,{once:true});
    } catch { post("error","local"); }
})();
</script>
</body>
</html>`;
}
