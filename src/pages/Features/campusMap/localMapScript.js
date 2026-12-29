import base from '../../../static/campusMap/basemap.json';

// 投影範圍固定，離線圖層由原生端傳入，只包含座標。
export const localMapScript = `
function createLocalMap(canvas, post) {
    const ctx = canvas.getContext('2d');
    const [,west,north] = ${JSON.stringify(base.bounds)};
    const ratio = Math.cos(north * Math.PI / 180);
    const project = ([lng, lat]) => [(lng-west)*100000*ratio,(north-lat)*100000];
    const xy = p => project([p.lng,p.lat]);
    const paths = {};
    function loadBase(layers) {
        for (const key of ['road','building','path']) {
            const path = paths[key] = new Path2D();
            for (const line of layers[key]) {
                path.moveTo(line[0]*ratio,line[1]);
                for (let i=2;i<line.length;i+=2) path.lineTo(line[i]*ratio,line[i+1]);
                if (key === 'building') path.closePath();
            }
        }
    }
    let w=0, h=0, x=0, y=0, scale=1, frame=0, touch, lastTap=0;
    let hits = [];
    const data = {buildings:[],results:[],focus:{target:{bounds:campus}}};
    const zoomScale = z => 512*Math.pow(2,z)/(36000000*ratio);
    const screen = ([a,b]) => [(a-x)*scale+w/2,(b-y)*scale+h/2];
    const limit = value => Math.max(.045,Math.min(zoomScale(20),value));
    let campusView, transition;
    function fit(bounds,inset) {
        const corners = bounds.map(project);
        const xs=corners.map(a=>a[0]), ys=corners.map(a=>a[1]);
        const left=Math.min(...xs), right=Math.max(...xs), top=Math.min(...ys), bottom=Math.max(...ys);
        const zoom=limit(Math.min(zoomScale(18),w*.83/Math.max(1,right-left),(h-inset)*.81/Math.max(1,bottom-top)));
        return {x:(left+right)/2,y:(top+bottom)/2+inset/(2*zoom),scale:zoom};
    }
    function focus(animate=false) {
        transition=null;
        if (!w || !h) return;
        const inset = Math.min(data.covered || 0,h*.9);
        campusView=fit(campus,inset);
        const p = data.focus?.target;
        if (!p) return;
        if (!p.bounds) {
            [x,y]=xy(p);
            scale=limit(zoomScale(p.zoom || 17));
            y+=inset/(2*scale);
            return;
        }
        if (!p.bounds.length) return;
        if (p.overview && animate) {
            transition={x,y,scale,start:performance.now()};
            return;
        }
        ({x,y,scale}=p.overview ? campusView : fit(p.bounds,inset));
    }
    function draw(now) {
        frame=0;
        const c=data.colors;
        if (!c || !paths.road || !w || !h) return;
        if (transition) {
            const t=Math.max(0,Math.min(1,(now-transition.start)/340));
            const remaining=(1-t)**3;
            x=campusView.x+(transition.x-campusView.x)*remaining;
            y=campusView.y+(transition.y-campusView.y)*remaining;
            scale=campusView.scale*(transition.scale/campusView.scale)**remaining;
            if (t<1) redraw();
            else transition=null;
        }
        if (!transition) {
            reportOverview(Math.hypot(x-campusView.x,y-campusView.y)*scale,Math.log2(scale/campusView.scale));
        }
        ctx.setTransform(canvas.width/w,0,0,canvas.height/h,0,0);
        ctx.fillStyle=c.land;
        ctx.fillRect(0,0,w,h);
        ctx.lineJoin='round';
        ctx.lineCap='round';
        ctx.save();
        ctx.translate(w/2-x*scale,h/2-y*scale);
        ctx.scale(scale,scale);
        function stroke(path,color,width) {
            ctx.lineWidth=width/scale;
            ctx.strokeStyle=color;
            ctx.stroke(path);
        }
        if (scale>.35) stroke(paths.path,c.road,Math.max(1,scale*1.5));
        const roadWidth=Math.max(2,scale*6);
        stroke(paths.road,c.edge,roadWidth+1.3);
        stroke(paths.road,c.road,roadWidth);
        ctx.fillStyle=c.building;
        ctx.fill(paths.building);
        stroke(paths.building,c.outline,.8);
        if (data.walk?.length) {
            const route=new Path2D();
            data.walk.forEach((point,i)=>{
                const [a,b]=project(point);
                if (i) route.lineTo(a,b);
                else route.moveTo(a,b);
            });
            stroke(route,c.halo,8);
            stroke(route,c.route,5);
        }
        ctx.restore();
        const dot=(a,b,r,color,border)=>{
            ctx.beginPath();
            ctx.arc(a,b,r,0,Math.PI*2);
            ctx.fillStyle=color;
            ctx.fill();
            if (border) {ctx.lineWidth=2;ctx.strokeStyle=border;ctx.stroke();}
        };
        hits=[];
        const used=[];
        function caption(p, order) {
            const [a,b]=screen(xy(p));
            if (a<0 || b<0 || a>w || b>h) return;
            if (order && data.selected?.id===p.id) return;
            const result=order===1, selected=order===0;
            if (result) {
                const color=['food','shop'].includes(p.category) ? c.food :
                    ['bus','parking','sport'].includes(p.category) ? c.travel : c.blue;
                dot(a,b,6,color,c.paper);
            }
            if (selected) dot(a,b,9,c.pin,c.paper);
            const text=order===2 && scale<1.2 ? p.code : p.label;
            const ty=b-(selected ? 23 : result ? 17 : 0);
            ctx.font=(selected ? 'bold 14px' : '600 12px')+' system-ui, sans-serif';
            ctx.textBaseline='middle';
            ctx.textAlign='center';
            const width=Math.min(ctx.measureText(text).width+6,w*.64);
            const tx=Math.max(width/2,Math.min(w-width/2,a));
            if (!used.some(box=>Math.abs(tx-box.x)<(width+box.width)/2+3 && Math.abs(ty-box.y)<18)) {
                used.push({x:tx,y:ty,width});
                ctx.lineWidth=4;
                ctx.strokeStyle=c.halo;
                ctx.strokeText(text,tx,ty,width);
                ctx.fillStyle=selected ? c.ink : c.label;
                ctx.fillText(text,tx,ty,width);
                if (!selected) hits.push({x:tx,y:ty,r:width/2,id:p.id});
            }
            if (result) hits.push({x:a,y:b,r:13,id:p.id});
        }
        if (data.selected) caption(data.selected,0);
        data.results.forEach(p=>caption(p,1));
        data.buildings.forEach(p=>caption(p,2));
        if (data.location) {
            const [a,b]=screen(xy(data.location));
            ctx.globalAlpha=.16;
            dot(a,b,Math.min(2*Math.max(w,h),Math.max(0,data.location.accuracy || 0)*scale/1.112),c.blue);
            ctx.globalAlpha=1;
            if (Number.isFinite(data.location.heading)) {
                ctx.save();
                ctx.translate(a,b);
                ctx.rotate(data.location.heading*Math.PI/180);
                ctx.beginPath();ctx.moveTo(0,-21);ctx.lineTo(-6,-11);ctx.lineTo(6,-11);ctx.closePath();
                ctx.fillStyle=c.blue;ctx.fill();ctx.restore();
            }
            dot(a,b,7,c.blue,c.paper);
        }
    }
    const redraw=()=>{if (!frame) frame=requestAnimationFrame(draw);};
    function resize() {
        w=canvas.clientWidth; h=canvas.clientHeight;
        const dpr=Math.min(window.devicePixelRatio || 1,3);
        canvas.width=Math.round(w*dpr);
        canvas.height=Math.round(h*dpr);
        focus();redraw();
    }
    const observer=window.ResizeObserver && new ResizeObserver(resize);
    if (observer) observer.observe(canvas);
    else window.addEventListener('resize',resize);
    resize();
    function gesture(touches) {
        const a=touches[0], b=touches[1] || a;
        return {a:(a.clientX+b.clientX)/2,b:(a.clientY+b.clientY)/2,
            d:Math.hypot(b.clientX-a.clientX,b.clientY-a.clientY),x,y,scale};
    }
    function move(a,b,zoom) {
        transition=null;
        scale=limit(zoom);
        x=touch.x+(touch.a-w/2)/touch.scale-(a-w/2)/scale;
        y=touch.y+(touch.b-h/2)/touch.scale-(b-h/2)/scale;
        if (data.focus) {data.focus=null;post('pan');}
        touch.moved=true;redraw();
    }
    canvas.addEventListener('touchstart',e=>{
        e.preventDefault();
        touch=gesture(e.touches);
        touch.moved=e.touches.length>1;
    },{passive:false});
    canvas.addEventListener('touchmove',e=>{
        e.preventDefault();
        if (!touch) return;
        const {a,b,d}=gesture(e.touches);
        if (!touch.moved && Math.hypot(a-touch.a,b-touch.b)<5) return;
        move(a,b,touch.scale*(touch.d && d ? d/touch.d : 1));
    },{passive:false});
    canvas.addEventListener('touchcancel',()=>{touch=null;});
    canvas.addEventListener('touchend',e=>{
        if (!touch) return;
        if (e.touches.length) {touch=gesture(e.touches);touch.moved=true;return;}
        if (!touch.moved) {
            const {a,b}=touch;
            const hit=hits.find(item=>Math.abs(item.x-a)<Math.max(14,item.r) && Math.abs(item.y-b)<14);
            if (hit) post('select',hit.id);
            else if (Date.now()-lastTap<320) move(a,b,scale*2);
            else {lastTap=Date.now();post('deselect');}
        }
        touch=null;
    });
    return {
        update(key,value) {
            if (key==='basemap') loadBase(value);
            data[key]=value;
            if (key==='focus') {
                data.covered=value.covered;
                focus(value.animate);
            }
            if (key==='covered') campusView=fit(campus,Math.min(value,h*.9));
            redraw();
        },
        camera() {
            if (data.focus) return data.focus.target;
            return {lng:west+x/(100000*ratio),lat:north-y/100000,zoom:Math.log2(scale/zoomScale(0)),manual:true};
        },
        dispose() {
            observer?.disconnect();
            window.removeEventListener('resize',resize);
            cancelAnimationFrame(frame);
            canvas.remove();
        }
    };
}
`;
