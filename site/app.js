
    (function(){
      "use strict";
      var reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      var finePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
      function $(id){ return document.getElementById(id); }
      function clamp(v,a,b){ return Math.max(a, Math.min(b, v)); }
      function lerp(a,b,t){ return a + (b-a)*t; }
      function jitter(v, amt, min, max){ return clamp(Math.round((v + (Math.random()-0.5)*2*amt)*10)/10, min, max); }
      function qsa(sel, root){ return Array.prototype.slice.call((root||document).querySelectorAll(sel)); }

      /* ---------- view switching ---------- */
      var viewLanding = $("viewLanding"), viewDash = $("viewDash");
      var btnLanding = $("btnLanding"), btnDash = $("btnDash");
      var dashStarted = false;
      function showView(dash){
        viewLanding.classList.toggle("hidden", dash);
        viewDash.classList.toggle("hidden", !dash);
        btnLanding.setAttribute("aria-pressed", String(!dash));
        btnDash.setAttribute("aria-pressed", String(dash));
        window.scrollTo({top:0, behavior: reduced ? "auto" : "smooth"});
        if(dash && !dashStarted){ dashStarted = true; initDashboard(); }
        if(dash){ resizeCharts(); }
        if(!dash){ requestAnimationFrame(function(){ sizeFields(); }); }
      }
      btnLanding.addEventListener("click", function(){ showView(false); });
      btnDash.addEventListener("click", function(){ showView(true); });
      qsa("[data-goto-dash]").forEach(function(b){ b.addEventListener("click", function(){ showView(true); }); });
      qsa("[data-goto-dash-link]").forEach(function(b){ b.addEventListener("click", function(){ showView(true); }); });
      function gotoPilot(){
        showView(false);
        setTimeout(function(){
          $("pilot").scrollIntoView({behavior: reduced ? "auto" : "smooth"});
          var inp = $("pfName"); if(inp) inp.focus({preventScroll:true});
        }, 60);
      }
      $("navPilot").addEventListener("click", gotoPilot);
      $("drawerPilot").addEventListener("click", function(){ closeDrawer(); gotoPilot(); });
      $("heroStart").addEventListener("click", gotoPilot);
      qsa("[data-goto-pilot]").forEach(function(b){ b.addEventListener("click", gotoPilot); });
      $("brandHome").addEventListener("click", function(e){ e.preventDefault(); showView(false); window.scrollTo({top:0, behavior: reduced ? "auto" : "smooth"}); });
      $("brandFoot").addEventListener("click", function(e){ e.preventDefault(); showView(false); window.scrollTo({top:0, behavior: reduced ? "auto" : "smooth"}); });
      $("toTop").addEventListener("click", function(){ window.scrollTo({top:0, behavior: reduced ? "auto" : "smooth"}); });
      /* in-page anchors while dashboard is open */
      qsa('a[href^="#"]').forEach(function(a){
        a.addEventListener("click", function(e){
          var id = a.getAttribute("href").slice(1);
          var target = document.getElementById(id);
          if(!target) return;
          if(!viewDash.classList.contains("hidden") && viewLanding.contains(target)){
            e.preventDefault(); showView(false);
            setTimeout(function(){ target.scrollIntoView({behavior: reduced ? "auto" : "smooth"}); }, 80);
          }
        });
      });

      /* ---------- drawer (focus trap) ---------- */
      var drawer = $("drawer"), lastFocus = null, drawerOpen = false;
      function openDrawer(){
        lastFocus = document.activeElement; drawerOpen = true;
        drawer.classList.add("show");
        requestAnimationFrame(function(){ requestAnimationFrame(function(){ drawer.classList.add("open"); }); });
        $("menuBtn").setAttribute("aria-expanded","true");
        $("drawerClose").focus();
      }
      function closeDrawer(){
        if(!drawerOpen) return; drawerOpen = false;
        drawer.classList.remove("open");
        setTimeout(function(){ if(!drawerOpen) drawer.classList.remove("show"); }, 580);
        $("menuBtn").setAttribute("aria-expanded","false");
        if(lastFocus) lastFocus.focus();
      }
      $("menuBtn").addEventListener("click", openDrawer);
      $("drawerClose").addEventListener("click", closeDrawer);
      qsa("nav a", drawer).forEach(function(a){ a.addEventListener("click", closeDrawer); });
      document.addEventListener("keydown", function(e){
        if(e.key === "Escape"){ closeDrawer(); if(!$("modalBack").classList.contains("hidden")) closeModal(); }
        if(e.key === "Tab" && drawerOpen){
          var f = qsa("a, button", drawer).filter(function(el){ return el.offsetParent !== null; });
          if(!f.length) return;
          var first = f[0], last = f[f.length-1];
          if(e.shiftKey && document.activeElement === first){ e.preventDefault(); last.focus(); }
          else if(!e.shiftKey && document.activeElement === last){ e.preventDefault(); first.focus(); }
        }
      });

      /* ---------- header: progress, hide/return, nav pill ---------- */
      var header = $("siteHeader"), lastY = 0, ticking = false;
      function onScroll(){
        var y = window.scrollY;
        var max = document.documentElement.scrollHeight - window.innerHeight;
        var p = max > 0 ? clamp(y / max, 0, 1) : 0;
        $("scrollProgress").style.transform = "scaleX(" + p + ")";
        scrollP = p;
        if(!drawerOpen){
          if(y > 170 && y > lastY + 4) header.classList.add("hide");
          else if(y < lastY - 4 || y <= 170) header.classList.remove("hide");
        }
        lastY = y; ticking = false;
      }
      var scrollP = 0;
      window.addEventListener("scroll", function(){
        if(ticking) return; ticking = true; requestAnimationFrame(onScroll);
      }, {passive:true});
      var navLinks = qsa("#topNav a"), navPill = $("navPill");
      function movePill(a){
        if(!a){ navPill.style.opacity = "0"; return; }
        navPill.style.width = a.offsetWidth + "px";
        navPill.style.transform = "translateX(" + a.offsetLeft + "px)";
        navPill.style.opacity = "1";
      }
      function setActiveNav(id){
        navLinks.forEach(function(a){ a.classList.toggle("active", a.getAttribute("data-nav") === id); });
        var act = document.querySelector('#topNav a[data-nav="' + id + '"]');
        movePill(act);
      }
      if("IntersectionObserver" in window){
        var navIO = new IntersectionObserver(function(entries){
          entries.forEach(function(en){ if(en.isIntersecting) setActiveNav(en.target.id); });
        }, {rootMargin: "-40% 0px -55% 0px"});
        ["overview","channels","modalities","watch","plans"].forEach(function(id){
          var el = document.getElementById(id); if(el) navIO.observe(el);
        });
      }
      window.addEventListener("resize", function(){ var act = document.querySelector("#topNav a.active"); if(act) movePill(act); });
      setTimeout(function(){ setActiveNav("overview"); }, 60);

      /* ---------- modal ---------- */
      var MODALS = {
        about:{t:"About LHI Cloud", b:"<p>LHI Cloud is the hosted form of Linux Hardware Intelligence, an open-source C11 engine built by Keshav Kumar (z3nGENZ) that reads CPU, GPU, memory, storage, SMART, thermal and network state directly from the kernel.</p><p>The engine runs today on the builder's own workstation, rex. This page is the design prototype for the hosted product — the cloud service itself is in development.</p>"},
        privacy:{t:"Privacy & data", b:"<p>The agent is designed to send hardware metrics and a hardware inventory fingerprint only: temperatures, utilisation, SMART counters, device models, with serials hashed at rest.</p><p>No file contents, no process names, no user data. The exact field list is published in the open-source engine repository, and this prototype page itself sends and stores nothing.</p>"},
        resources:{t:"Resources", b:"<p>The engine source, build instructions and the live dashboard documentation live in the GitHub repository linked in the footer.</p><p>Documentation for the hosted API ships with the beta; pilot members get the first invites.</p>"}
      };
      function openModal(key){
        var m = MODALS[key]; if(!m) return;
        $("modalTitle").textContent = m.t; $("modalBody").innerHTML = m.b;
        $("modalBack").classList.remove("hidden"); $("modalClose").focus();
      }
      function closeModal(){ $("modalBack").classList.add("hidden"); }
      qsa("[data-modal]").forEach(function(b){ b.addEventListener("click", function(){ openModal(b.getAttribute("data-modal")); }); });
      $("modalClose").addEventListener("click", closeModal);
      $("modalBack").addEventListener("click", function(e){ if(e.target === this) closeModal(); });

      /* ---------- copy install ---------- */
      $("copyInstall").addEventListener("click", function(){
        var btn = this;
        function done(){ btn.textContent = "copied"; setTimeout(function(){ btn.textContent = "copy"; }, 1800); }
        var txt = $("installCmd").textContent.trim();
        if(navigator.clipboard && navigator.clipboard.writeText){ navigator.clipboard.writeText(txt).then(done, done); } else { done(); }
      });

      /* ================= HALFTONE ENGINE ================= */
      var NSZ = 256, noiseData = (function(){
        var data = new Float32Array(NSZ * NSZ);
        function hash(x, y){
          var h = (x * 374761393 + y * 668265263) ^ 0x5bf03635;
          h = Math.imul(h ^ (h >>> 13), 1274126177);
          return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
        }
        function vnoise(x, y, period){
          var xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
          var u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
          function h(cx, cy){ return hash(((cx % period) + period) % period, ((cy % period) + period) % period); }
          var a = h(xi, yi), b = h(xi + 1, yi), c = h(xi, yi + 1), d = h(xi + 1, yi + 1);
          return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
        }
        var octaves = [[4, .42], [8, .27], [16, .18], [32, .13]];
        for(var y = 0; y < NSZ; y++) for(var x = 0; x < NSZ; x++){
          var val = 0;
          for(var o = 0; o < octaves.length; o++){
            val += vnoise(x / NSZ * octaves[o][0], y / NSZ * octaves[o][0], octaves[o][0]) * octaves[o][1];
          }
          data[y * NSZ + x] = val;
        }
        return data;
      })();
      function sampleNoise(x, y){
        var xi = ((Math.floor(x) % NSZ) + NSZ) % NSZ, yi = ((Math.floor(y) % NSZ) + NSZ) % NSZ;
        return noiseData[yi * NSZ + xi];
      }
      var RAMP = [];
      (function(){
        for(var i = 0; i < 16; i++){
          var t = i / 15;
          var r = Math.round(lerp(43, 239, t)), g = Math.round(lerp(65, 236, t)), b = Math.round(lerp(104, 224, t));
          RAMP.push("rgb(" + r + "," + g + "," + b + ")");
        }
      })();
      var U = {
        base: { pitch: 6.0, density: .62, balance: .45, drift: .5 },
        cur:  { pitch: 6.0, density: .62, balance: .45, drift: .5 }
      };
      function applyTargets(){
        U.tgt = {
          pitch: U.base.pitch,
          density: U.base.density,
          balance: clamp(U.base.balance + scrollP * .18, 0, 1),
          drift: U.base.drift + scrollP * .35
        };
      }
      applyTargets();
      function Field(canvas, wrap, phase){
        this.cv = canvas; this.ctx = canvas.getContext("2d"); this.wrap = wrap;
        this.phase = phase || 0; this.visible = false; this.w = 0; this.h = 0;
        this.px = -9999; this.py = -9999;
      }
      Field.prototype.resize = function(){
        var r = this.wrap.getBoundingClientRect();
        this.w = Math.max(10, Math.round(r.width)); this.h = Math.max(10, Math.round(r.height));
        var dpr = Math.min(window.devicePixelRatio || 1, 1.5);
        this.cv.width = Math.round(this.w * dpr); this.cv.height = Math.round(this.h * dpr);
        this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      };
      Field.prototype.draw = function(t){
        var ctx = this.ctx, W = this.w, H = this.h;
        if(!W || !H) return;
        ctx.clearRect(0, 0, W, H);
        var p = U.cur.pitch;
        var cols = Math.ceil(W / p), rows = Math.ceil(H / p);
        var driftX = t * .014 * U.cur.drift + this.phase * 61;
        var driftY = t * .005 * U.cur.drift + this.phase * 23;
        var buckets = [];
        for(var b = 0; b < 16; b++) buckets.push(null);
        for(var gy = 0; gy < rows; gy++){
          for(var gx = 0; gx < cols; gx++){
            var cx = gx * p + p / 2, cy = gy * p + p / 2;
            var sx = cx * .34 + driftX * 6, sy = cy * .34 + driftY * 6;
            var n = sampleNoise(sx, sy) * .68 + sampleNoise(sx * 1.9 + 47, sy * 1.9 + 13) * .32;
            var env = .5 + .62 * (cy / H);
            var d = n * U.cur.density * env * 1.5;
            if(this.px > -999){
              var dx = cx - this.px, dy = cy - this.py, dist = Math.sqrt(dx * dx + dy * dy);
              if(dist < 95) d *= (.18 + .82 * (dist / 95));
            }
            if(d < .17) continue;
            var r = Math.min(p * .47, (d - .1) * p * .6);
            if(r < .4) continue;
            var ct = clamp(d * .8 + (U.cur.balance - .5) * .6, 0, 1);
            var bi = Math.round(ct * 15);
            if(!buckets[bi]) buckets[bi] = [];
            buckets[bi].push(cx, cy, r);
          }
        }
        for(var k = 0; k < 16; k++){
          var arr = buckets[k]; if(!arr) continue;
          ctx.beginPath();
          for(var j = 0; j < arr.length; j += 3){ ctx.moveTo(arr[j] + arr[j + 2], arr[j + 1]); ctx.arc(arr[j], arr[j + 1], arr[j + 2], 0, 6.2832); }
          ctx.fillStyle = RAMP[k]; ctx.fill();
        }
      };
      var heroField = new Field($("heroCanvas"), $("heroField"), 0);
      var bandField = new Field($("bandCanvas"), $("apertureBand"), 3.7);
      var fieldsLive = false, bandPaused = false, rafId = null, frameCount = 0;
      function sizeFields(){ heroField.resize(); bandField.resize(); }
      function loop(t){
        rafId = null;
        if(!fieldsLive || document.hidden) return;
        U.cur.pitch = lerp(U.cur.pitch, U.tgt.pitch, .05);
        U.cur.density = lerp(U.cur.density, U.tgt.density, .05);
        U.cur.balance = lerp(U.cur.balance, U.tgt.balance, .05);
        U.cur.drift = lerp(U.cur.drift, U.tgt.drift, .05);
        var tt = t * .001;
        if(heroField.visible) heroField.draw(tt);
        if(bandField.visible && !bandPaused) bandField.draw(tt + 40);
        frameCount++;
        if(frameCount % 20 === 0) updateReadouts();
        rafId = requestAnimationFrame(loop);
      }
      function startFields(){
        if(fieldsLive || reduced) return;
        fieldsLive = true;
        $("heroField").classList.add("live");
        $("apertureBand").classList.add("live");
        sizeFields();
        if(!rafId) rafId = requestAnimationFrame(loop);
      }
      function updateReadouts(){
        var pTxt = U.cur.pitch.toFixed(1) + " PX";
        $("heroTelemetry").innerHTML = "FIELD 01 · PITCH <b>" + pTxt + "</b> · CH <b>" + CHANNELS[curChannel].name.toUpperCase() + "</b> · SAMPLE 30S";
        $("footPitch").textContent = pTxt;
        $("apertureMeta").textContent = "APERTURE · CH " + CHANNELS[curChannel].name.toUpperCase() + " · PITCH " + pTxt;
      }
      if("IntersectionObserver" in window){
        var fIO = new IntersectionObserver(function(entries){
          entries.forEach(function(en){
            if(en.target === $("heroField")) heroField.visible = en.isIntersecting;
            if(en.target === $("apertureBand")) bandField.visible = en.isIntersecting;
          });
          if((heroField.visible || bandField.visible) && fieldsLive && !rafId) rafId = requestAnimationFrame(loop);
        }, {rootMargin: "80px"});
        fIO.observe($("heroField")); fIO.observe($("apertureBand"));
      } else { heroField.visible = true; bandField.visible = true; }
      if(finePointer && !reduced){
        if(document.readyState === "complete") startFields();
        else window.addEventListener("load", function(){ setTimeout(startFields, 350); });
      }
      $("wakeField").addEventListener("click", function(){ startFields(); });
      document.addEventListener("visibilitychange", function(){
        if(!document.hidden && fieldsLive && !rafId) rafId = requestAnimationFrame(loop);
      });
      var rto2;
      window.addEventListener("resize", function(){ clearTimeout(rto2); rto2 = setTimeout(sizeFields, 160); });
      /* pointer parting on the hero field */
      if(finePointer && !reduced){
        var hf = $("heroField");
        hf.addEventListener("pointermove", function(e){
          var r = hf.getBoundingClientRect();
          heroField.px = e.clientX - r.left; heroField.py = e.clientY - r.top;
        });
        hf.addEventListener("pointerleave", function(){ heroField.px = -9999; heroField.py = -9999; });
      }
      $("bandToggle").addEventListener("click", function(){
        bandPaused = !bandPaused;
        this.textContent = bandPaused ? "Resume field" : "Pause field";
        this.setAttribute("aria-pressed", String(!bandPaused));
        if(!bandPaused && fieldsLive && !rafId) rafId = requestAnimationFrame(loop);
        if(bandPaused) bandField.ctx && bandField.ctx.clearRect(0, 0, bandField.w, bandField.h);
      });

      /* ---------- magnetic hero CTA ---------- */
      if(finePointer && !reduced){
        var mag = $("heroStart");
        mag.addEventListener("pointermove", function(e){
          var r = mag.getBoundingClientRect();
          var dx = (e.clientX - r.left) / r.width - .5, dy = (e.clientY - r.top) / r.height - .5;
          mag.style.transform = "translate(" + (dx * 14).toFixed(1) + "px," + (dy * 10).toFixed(1) + "px)";
        });
        mag.addEventListener("pointerleave", function(){ mag.style.transform = ""; });
      }

      /* ================= CHANNELS ================= */
      var CHANNELS = [
        { key:"cpu", name:"CPU", keyLabel:"1", metric:"34% · 57°C", metricSub:"12 threads · package", dots:[1,1,0,1,1,1,0,1,0],
          title:"Load, clocks and silicon thermals",
          body:"Per-core utilisation, frequency scaling and throttling events — the difference between “the server is slow” and “core 7 has been pinned at 100% since the deploy”.",
          src:"reads <b>/proc/stat</b><br /><b>hwmon</b> · <b>drm sysfs</b>",
          stat:"Throttle events flagged the minute they happen — not at the next reboot.",
          preset:{pitch:6.0, density:.62, balance:.45, drift:.5},
          raw:[["22:03:11","cpu0–11 util 31–38% · governor schedutil"],["23:41:52","load avg 0.84 · no throttle flags"],["01:17:03","freq scale 3.9 → 4.4 GHz · build window"],["03:12:07","package 57°C · hottest core 63°C"],["03:58:44","util settles 29% · fans nominal"]],
          brief:[["Sustained load peaked 22:40–23:05 during the nightly build, then settled. No throttle flags raised all night.","hwmon · coretemp · rex"],["Package temperature held a 57°C ceiling — 28°C of headroom under the alert line.","thermal zone 0 · rex"]] },
        { key:"gpu", name:"GPU", keyLabel:"2", metric:"12% · 49°C", metricSub:"Radeon iGPU", dots:[0,1,0,1,1,1,0,1,0],
          title:"Graphics load, without the gaming rig",
          body:"GPU utilisation and temperature on AMD and Intel graphics — enough to know whether the transcode job, the compositor or nothing at all is heating the die.",
          src:"reads <b>drm sysfs</b><br /><b>hwmon</b> · <b>amdgpu</b>",
          stat:"Idle GPUs that aren't idle are how you find runaway jobs at 3 AM.",
          preset:{pitch:5.0, density:.74, balance:.55, drift:.8},
          raw:[["22:03:11","gpu busy 11% · mem clock idle"],["00:26:38","busy 34% · transcode job window"],["00:41:02","busy 9% · job done · temp 51°C"],["02:55:19","busy 12% · compositor only"],["03:58:44","temp 49°C · fan curve nominal"]],
          brief:[["One 15-minute transcode window at 00:26; the iGPU was otherwise idle all night.","drm · amdgpu · rex"],["GPU temperature peaked at 51°C and returned to 49°C — nothing sustained.","hwmon · edge temp"]] },
        { key:"ram", name:"RAM", keyLabel:"3", metric:"61% · 8.6/14 GB", metricSub:"swap 0.2 GB", dots:[1,0,1,0,1,0,1,0,1],
          title:"RAM & swap analytics",
          body:"Real usage vs cache, swap pressure, and DIMM inventory per slot — “we upgraded the RAM” is something the dashboard notices on its own, at the next boot fingerprint.",
          src:"reads <b>/proc/meminfo</b><br /><b>DMI tables</b>",
          stat:"A swap curve that only grows is a leak with a timestamp on it.",
          preset:{pitch:7.0, density:.5, balance:.4, drift:.35},
          raw:[["22:03:11","MemAvailable 5.4 GB · swap 0.2 GB"],["23:58:20","cache grows 1.1 GB · backup window"],["01:44:37","available 5.1 GB · no pressure"],["03:12:07","swap unchanged · 0 swap-ins"],["03:58:44","DIMM map matches fingerprint"]],
          brief:[["Memory pressure never materialised: available RAM stayed above 5 GB and swap didn't move.","/proc/meminfo · rex"],["DIMM inventory matches the boot fingerprint — no silent hardware change.","DMI · slot map"]] },
        { key:"storage", name:"Storage", keyLabel:"4", metric:"26% · 126/476 GB", metricSub:"2 physical devices", dots:[1,1,1,0,1,0,0,1,0],
          title:"Capacity and IO, per device",
          body:"Filesystem usage, IO throughput and latency per physical disk — separated from containers and bind mounts, so the graph shows the drive, not the overlay.",
          src:"reads <b>/proc/diskstats</b><br /><b>statvfs</b>",
          stat:"Growth rate per device turns “disk full” from a surprise into a date.",
          preset:{pitch:8.0, density:.42, balance:.3, drift:.22},
          raw:[["22:03:11","nvme0n1 126 GB used · 26%"],["23:30:54","write burst 41 MB/s · backup"],["01:17:03","io await 0.4 ms · healthy"],["02:48:29","sda mostly idle · 38°C"],["03:58:44","no growth anomalies"]],
          brief:[["The nightly backup wrote 6.2 GB at a healthy 0.4 ms await — no IO distress.","/proc/diskstats · nvme0n1"],["At the current growth rate the system disk fills in roughly 14 months.","statvfs · 30-day trend"]] },
        { key:"smart", name:"SMART", keyLabel:"5", metric:"97% · wear 3%", metricSub:"8,214 power-on hrs", dots:[0,1,1,1,1,0,1,0,1],
          title:"Disk health before the failure",
          body:"Wear percentage, reallocated and pending sectors, power-on hours, unsafe shutdowns. A drive at 61% health pages you weeks early — while it still reads fine.",
          src:"reads <b>NVMe SMART log</b><br /><b>ATA SMART attrs</b>",
          stat:"This is the channel that pays for the whole product: one disk, warned early.",
          preset:{pitch:6.5, density:.58, balance:.68, drift:.4},
          raw:[["22:03:11","nvme0n1 wear 3% · 8,214 h"],["01:30:00","extended self-test started"],["01:47:22","self-test passed · 0 errors"],["03:12:07","reallocated 0 · pending 0"],["03:58:44","sda wear nominal · 19,322 h"]],
          brief:[["NVMe wear is 3% after 8,214 power-on hours — projected end-of-life is years out.","NVMe SMART log · nvme0n1"],["The 01:30 self-test passed with zero errors on both drives.","SMART self-test · rex"]] },
        { key:"thermal", name:"Thermal", keyLabel:"6", metric:"57°C · 42 sensors", metricSub:"hottest core 63°C", dots:[1,0,1,1,1,1,0,1,1],
          title:"Every temperature sensor on the board",
          body:"CPU package, per-core, NVMe composite, board sensors and fan speeds where exposed — with sustained-heat alerts, not just spikes. Dust and dying fans announce themselves here first.",
          src:"reads <b>/sys/class/hwmon</b><br /><b>thermal zones</b>",
          stat:"A fan that stopped on Tuesday shows up as a slope, not a smoke alarm.",
          preset:{pitch:5.5, density:.66, balance:.8, drift:1.0},
          raw:[["22:03:11","42 sensors enumerated"],["23:41:52","fan1 1,180 rpm · nominal"],["01:17:03","package peak 63°C · build"],["02:36:48","nvme composite 44°C"],["03:58:44","all zones cooling · idle floor"]],
          brief:[["Thermals peaked during the 01:17 build and decayed normally — the cooling curve is healthy.","hwmon · 42 sensors"],["All fans held their curves all night; no sensor crossed its sustained-heat line.","thermal zones · rex"]] }
      ];
      var curChannel = 0;
      function dotsHTML(dots){
        var s = '<span class="dots-mark" aria-hidden="true">';
        dots.forEach(function(d){ s += '<i class="' + (d ? "on" : "") + '"></i>'; });
        return s + "</span>";
      }
      var rail = $("chanRail"), apTiles = $("apertureTiles");
      CHANNELS.forEach(function(ch, i){
        var b = document.createElement("button");
        b.type = "button"; b.className = "chan-tile"; b.setAttribute("data-channel", ch.key);
        b.setAttribute("aria-pressed", String(i === 0));
        b.innerHTML = '<span class="ct-top">' + dotsHTML(ch.dots) + '<span class="ct-key">' + ch.keyLabel + '</span></span>'
          + '<span class="ct-name">' + ch.name + '</span>'
          + '<span class="ct-metric">' + ch.metric + '<small>' + ch.metricSub + '</small></span>';
        b.addEventListener("click", function(){ setChannel(i); });
        rail.appendChild(b);
        var t = document.createElement("button");
        t.type = "button"; t.className = "ap-tile"; t.setAttribute("data-channel", ch.key);
        t.setAttribute("aria-pressed", String(i === 0));
        t.innerHTML = '<span class="at-name">' + ch.name + '</span><span class="at-sub">' + ch.metric + '</span>';
        t.addEventListener("click", function(){ setChannel(i); });
        apTiles.appendChild(t);
      });
      function renderDeck(ch){
        var raw = "";
        ch.raw.forEach(function(r){ raw += '<div><span class="rl-t">' + r[0] + '</span> ' + r[1] + '</div>'; });
        $("deckRaw").innerHTML = raw;
        $("deckRawCh").textContent = "CH · " + ch.name.toUpperCase();
        var brief = "";
        ch.brief.forEach(function(br){ brief += '<p>' + br[0] + '<span class="cite">' + br[1] + '</span></p>'; });
        $("deckBrief").innerHTML = brief;
      }
      function setChannel(i, dir){
        if(i === curChannel && dir === undefined) { /* still refresh */ }
        var prev = curChannel;
        curChannel = ((i % CHANNELS.length) + CHANNELS.length) % CHANNELS.length;
        var ch = CHANNELS[curChannel];
        qsa("[data-channel]").forEach(function(el){
          el.setAttribute("aria-pressed", String(el.getAttribute("data-channel") === ch.key));
        });
        qsa("[data-goto-channel]").forEach(function(el){
          el.setAttribute("aria-pressed", String(el.getAttribute("data-goto-channel") === ch.key));
        });
        var det = $("chanDetail");
        $("cdTitle").textContent = ch.title;
        $("cdBody").textContent = ch.body;
        $("cdSrc").innerHTML = ch.src + '<span class="cd-stat">' + ch.stat + '</span>';
        det.classList.remove("fade-swap"); void det.offsetWidth; det.classList.add("fade-swap");
        var deck = $("deck");
        deck.classList.remove("swap-next", "swap-prev"); void deck.offsetWidth;
        deck.classList.add(dir === "prev" || (dir === undefined && curChannel < prev) ? "swap-prev" : "swap-next");
        renderDeck(ch);
        U.base = { pitch: ch.preset.pitch, density: ch.preset.density, balance: ch.preset.balance, drift: ch.preset.drift };
        applyTargets();
        updateReadouts();
      }
      qsa("[data-goto-channel]").forEach(function(b){
        b.addEventListener("click", function(){
          var key = b.getAttribute("data-goto-channel");
          var idx = CHANNELS.map(function(c){ return c.key; }).indexOf(key);
          if(idx >= 0){ setChannel(idx); $("channels").scrollIntoView({behavior: reduced ? "auto" : "smooth"}); }
        });
      });
      document.addEventListener("keydown", function(e){
        if(drawerOpen || !$("modalBack").classList.contains("hidden")) return;
        if(!viewDash.classList.contains("hidden")) return;
        var tag = (e.target && e.target.tagName) || "";
        if(tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
        var mod = $("modalities").getBoundingClientRect(), chr = $("channels").getBoundingClientRect();
        var inZone = (mod.top < window.innerHeight && mod.bottom > 0) || (chr.top < window.innerHeight && chr.bottom > 0);
        if(!inZone) return;
        if(e.key >= "1" && e.key <= "6"){ setChannel(parseInt(e.key, 10) - 1); }
        else if(e.key === "ArrowRight"){ e.preventDefault(); setChannel(curChannel + 1, "next"); }
        else if(e.key === "ArrowLeft"){ e.preventDefault(); setChannel(curChannel - 1, "prev"); }
      });
      setChannel(0);
      window.addEventListener("scroll", function(){ applyTargets(); }, {passive:true});

      /* ---------- hero live values ---------- */
      var heroState = { cpu:34, cpuT:57, gpu:12, gpuT:49 };
      if(!reduced){
        setInterval(function(){
          if(!viewDash.classList.contains("hidden")) return;
          heroState.cpu = jitter(heroState.cpu, 5, 6, 88);
          heroState.cpuT = jitter(heroState.cpuT, 1.6, 44, 82);
          heroState.gpu = jitter(heroState.gpu, 4, 0, 76);
          heroState.gpuT = jitter(heroState.gpuT, 1.2, 40, 74);
          $("hCpu").textContent = Math.round(heroState.cpu);
          $("hCpuT").textContent = Math.round(heroState.cpuT);
          $("hGpu").textContent = Math.round(heroState.gpu);
          $("hGpuT").textContent = Math.round(heroState.gpuT);
          $("hudCpu").textContent = Math.round(heroState.cpu) + "%";
          $("hudGpu").textContent = Math.round(heroState.gpu) + "%";
          $("hudTmp").textContent = Math.round(heroState.cpuT) + "°C";
        }, 2000);
      }

      /* ================= OVERNIGHT WATCH ================= */
      var WATCH_STOPS = [
        { m:0,   phase:"Watch begins",  title:"Baseline taken, lights out", body:"The agent snapshots the full hardware inventory, verifies the boot fingerprint against last night's, and settles into 30-second sampling. Anything that changes from here is an event, not a mystery.", temp:57, load:34, events:0 },
        { m:210, phase:"Deep night",    title:"Self-tests in the quiet hours", body:"01:30 is when the long SMART self-test runs — the disk checks itself while nothing else wants it. Temperatures settle to the idle floor; the only load is the backup window doing its rounds.", temp:49, load:14, events:2 },
        { m:360, phase:"The 04:00 brief", title:"Noise condenses into the brief", body:"Nine hours of samples roll up. Wear trends, thermal peaks and the night's two events are condensed into a one-page health brief — every line citing the sensor log it came from, ready before anyone is awake.", temp:47, load:18, events:5 },
        { m:540, phase:"Dawn handover", title:"You read; it keeps watching", body:"The brief is in your inbox and the fleet is already back under load. If anything had crossed a line in the night, the alert would have paged at the moment it happened — the brief is the summary, not the alarm.", temp:55, load:41, events:5 }
      ];
      var watchSlider = $("watchSlider");
      function fmtClock(v){
        var mins = (22 * 60 + v) % (24 * 60);
        var hh = Math.floor(mins / 60), mm = mins % 60;
        return (hh < 10 ? "0" : "") + hh + ":" + (mm < 10 ? "0" : "") + mm;
      }
      function setWatch(v){
        v = clamp(Math.round(v), 0, 540);
        watchSlider.value = v;
        var a = WATCH_STOPS[0], b = WATCH_STOPS[WATCH_STOPS.length - 1];
        for(var i = 0; i < WATCH_STOPS.length - 1; i++){
          if(v >= WATCH_STOPS[i].m && v <= WATCH_STOPS[i + 1].m){ a = WATCH_STOPS[i]; b = WATCH_STOPS[i + 1]; break; }
        }
        var span = Math.max(b.m - a.m, 1), f = clamp((v - a.m) / span, 0, 1);
        var near = f < .5 ? a : b;
        $("watchClock").textContent = fmtClock(v);
        $("watchPhase").textContent = near.phase;
        $("watchTitle").textContent = near.title;
        $("watchBody").textContent = near.body;
        $("watchTemp").textContent = Math.round(lerp(a.temp, b.temp, f));
        $("watchLoad").textContent = Math.round(lerp(a.load, b.load, f));
        $("watchEvents").textContent = Math.round(lerp(a.events, b.events, f));
        var p = v / 540;
        $("horizon").style.background = "linear-gradient(180deg, color-mix(in srgb, #EFECE0 " + Math.round(p * 55) + "%, #2B4168) 0%, color-mix(in srgb, #EFECE0 " + Math.round(p * 26) + "%, #0A0B0E) 100%)";
        var sun = $("hzSun");
        sun.style.left = (4 + p * 84) + "%";
        sun.style.bottom = (8 + Math.sin(p * Math.PI) * 30) + "px";
        sun.style.opacity = (.25 + p * .75).toFixed(2);
        qsa("[data-stop]").forEach(function(btn){
          btn.setAttribute("aria-pressed", String(parseInt(btn.getAttribute("data-stop"), 10) === near.m && v === near.m));
        });
      }
      watchSlider.addEventListener("input", function(){ setWatch(parseInt(this.value, 10)); });
      qsa("[data-stop]").forEach(function(btn){
        btn.addEventListener("click", function(){ setWatch(parseInt(btn.getAttribute("data-stop"), 10)); });
      });
      setWatch(0);

      /* ================= GUARDRAILS: tilt + count-up ================= */
      if(finePointer && !reduced){
        qsa(".tilt-card").forEach(function(card){
          card.addEventListener("pointermove", function(e){
            var r = card.getBoundingClientRect();
            var px = (e.clientX - r.left) / r.width, py = (e.clientY - r.top) / r.height;
            card.style.setProperty("--mx", (px * 100) + "%");
            card.style.setProperty("--my", (py * 100) + "%");
            card.style.transform = "perspective(900px) rotateX(" + ((py - .5) * -4).toFixed(2) + "deg) rotateY(" + ((px - .5) * 4).toFixed(2) + "deg)";
          });
          card.addEventListener("pointerleave", function(){ card.style.transform = ""; });
        });
      } else {
        qsa(".tilt-card").forEach(function(card){
          card.addEventListener("pointermove", function(e){
            var r = card.getBoundingClientRect();
            card.style.setProperty("--mx", ((e.clientX - r.left) / r.width * 100) + "%");
            card.style.setProperty("--my", ((e.clientY - r.top) / r.height * 100) + "%");
          });
        });
      }
      var counted = false;
      function forceFinalCounts(){
        qsa("[data-count]").forEach(function(el){ el.textContent = el.getAttribute("data-count"); });
      }
      function runCounts(){
        if(counted) return; counted = true;
        qsa("[data-count]").forEach(function(el){
          var target = parseInt(el.getAttribute("data-count"), 10);
          if(reduced || target === 0){ el.textContent = target; return; }
          var t0 = null;
          function step(ts){
            if(!t0) t0 = ts;
            var p = clamp((ts - t0) / 950, 0, 1);
            var e = 1 - Math.pow(1 - p, 3);
            el.textContent = Math.round(target * e);
            if(p < 1) requestAnimationFrame(step);
            else el.textContent = target;
          }
          requestAnimationFrame(step);
        });
        setTimeout(forceFinalCounts, 1400);
      }
      if("IntersectionObserver" in window){
        var cIO = new IntersectionObserver(function(entries){
          entries.forEach(function(en){ if(en.isIntersecting){ runCounts(); cIO.disconnect(); } });
        }, {threshold: .1, rootMargin: "0px 0px -6% 0px"});
        var cc = document.querySelector(".count-row");
        if(cc) cIO.observe(cc);
      } else { runCounts(); }
      /* safety net: the settled values must read correctly even if the animation never runs */
      window.addEventListener("load", function(){ setTimeout(function(){ if(!counted) forceFinalCounts(); }, 2600); });
      /* marquee: duplicate track for the loop */
      var mt = $("marqueeTrack");
      mt.innerHTML += mt.innerHTML;

      /* ================= PRICING SWITCH ================= */
      var annual = false;
      var billNotes = qsa("[data-bill-note]");
      var ANNUAL_NOTES = ["billed annually · $36 per machine / year", "billed annually · $84 per machine / year"];
      function moveThumb(){
        var btn = annual ? $("billAnnual") : $("billMonthly");
        var th = $("billThumb");
        th.style.width = btn.offsetWidth + "px";
        th.style.transform = "translateX(" + (btn.offsetLeft - 3) + "px)";
      }
      function setBilling(isAnnual){
        annual = isAnnual;
        $("billMonthly").setAttribute("aria-pressed", String(!annual));
        $("billAnnual").setAttribute("aria-pressed", String(annual));
        $("tiers").classList.toggle("annual", annual);
        billNotes.forEach(function(n, i){ n.textContent = annual ? ANNUAL_NOTES[i] : "billed monthly"; });
        moveThumb();
      }
      $("billMonthly").addEventListener("click", function(){ setBilling(false); });
      $("billAnnual").addEventListener("click", function(){ setBilling(true); });
      window.addEventListener("resize", moveThumb);
      window.addEventListener("load", moveThumb);
      setTimeout(moveThumb, 80);

      /* ================= PILOT FORM ================= */
      function selectedInterests(){
        return qsa("#interestChips .chip[aria-pressed='true']").map(function(c){ return c.getAttribute("data-interest"); });
      }
      function updateEst(){
        var n = parseInt($("pfMachines").value, 10);
        if(!(n >= 1)) n = 3;
        var c = selectedInterests().length;
        $("pilotEst").innerHTML = "Watching <b>" + n + " machine" + (n === 1 ? "" : "s") + "</b> · <b>" + c + " channel" + (c === 1 ? "" : "s") + "</b> in the brief · first brief lands <b>04:00 UTC</b> after install night.";
      }
      qsa("#interestChips .chip").forEach(function(chip){
        chip.addEventListener("click", function(){
          chip.setAttribute("aria-pressed", String(chip.getAttribute("aria-pressed") !== "true"));
          updateEst();
        });
      });
      ["pfName", "pfEmail", "pfMachines"].forEach(function(id){
        var inp = $(id);
        inp.addEventListener("input", function(){
          inp.classList.toggle("filled", inp.value.trim().length > 0);
          inp.closest(".field").classList.remove("err");
          if(id === "pfMachines") updateEst();
        });
        inp.classList.toggle("filled", inp.value.trim().length > 0);
      });
      updateEst();
      function hashStr(s){
        var h = 0;
        for(var i = 0; i < s.length; i++){ h = (Math.imul(h, 31) + s.charCodeAt(i)) | 0; }
        return Math.abs(h);
      }
      var lastReceipt = null;
      $("pfForm").addEventListener("submit", function(e){
        e.preventDefault();
        var name = $("pfName").value.trim(), email = $("pfEmail").value.trim();
        var machines = parseInt($("pfMachines").value, 10);
        var bad = [];
        if(name.length < 2) bad.push("fldName");
        if(!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) bad.push("fldEmail");
        if(!(machines >= 1 && machines <= 10000)) bad.push("fldMachines");
        ["fldName", "fldEmail", "fldMachines"].forEach(function(id){ $(id).classList.remove("err"); });
        if(bad.length){
          bad.forEach(function(id){
            var f = $(id);
            f.classList.add("err");
            f.classList.remove("shake"); void f.offsetWidth; f.classList.add("shake");
          });
          var firstInput = $(bad[0]).querySelector("input");
          if(firstInput) firstInput.focus();
          return;
        }
        var btn = $("pfSubmit");
        btn.disabled = true;
        btn.innerHTML = '<span class="dots-load" aria-label="Filing"><i></i><i></i><i></i></span>';
        setTimeout(function(){
          var code = "LHI-" + (100000 + (hashStr(email.toLowerCase() + "|" + name.toLowerCase()) % 900000));
          var interests = selectedInterests();
          lastReceipt = { code: code, name: name, email: email, machines: machines, interests: interests };
          $("rcCode").textContent = code;
          $("rcName").textContent = name;
          $("rcEmail").textContent = email;
          $("rcDetail").textContent = machines + " machine" + (machines === 1 ? "" : "s") + " · brief channels: " + (interests.length ? interests.join(", ") : "all six") + " · first brief 04:00 UTC after install night.";
          $("pfForm").classList.add("gone");
          $("receipt").classList.remove("hidden");
          $("btnDownload").focus();
        }, reduced ? 60 : 950);
      });
      $("btnAgain").addEventListener("click", function(){
        $("receipt").classList.add("hidden");
        var form = $("pfForm");
        form.classList.remove("gone");
        var btn = $("pfSubmit");
        btn.disabled = false; btn.textContent = "Request pilot seat";
        $("pfName").focus();
      });
      $("btnDownload").addEventListener("click", function(){
        if(!lastReceipt) return;
        var lines = [
          "LHI CLOUD — PILOT BRIEF (LOCAL RECEIPT)",
          "=======================================",
          "Receipt:   " + lastReceipt.code,
          "Name:      " + lastReceipt.name,
          "Email:     " + lastReceipt.email,
          "Machines:  " + lastReceipt.machines + " (first 3 free)",
          "Channels:  " + (lastReceipt.interests.length ? lastReceipt.interests.join(", ") : "all six"),
          "First brief: 04:00 UTC after install night",
          "",
          "Generated locally by the LHI Cloud prototype.",
          "Nothing was submitted, sent or stored anywhere."
        ];
        var blob = new Blob([lines.join("\n")], {type: "text/plain"});
        var url = URL.createObjectURL(blob);
        var a = document.createElement("a");
        a.href = url; a.download = "lhi-pilot-" + lastReceipt.code.toLowerCase() + ".txt";
        document.body.appendChild(a); a.click(); document.body.removeChild(a);
        setTimeout(function(){ URL.revokeObjectURL(url); }, 800);
      });

      /* ================= DASHBOARD (simulated data) ================= */
      function fitCanvas(cv){
        var r = cv.getBoundingClientRect(), dpr = Math.min(window.devicePixelRatio || 1, 2);
        var w = Math.max(10, Math.round(r.width)), h = Math.max(10, Math.round(r.height));
        if(cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)){ cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
        var ctx = cv.getContext("2d"); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        return {ctx: ctx, w: w, h: h};
      }
      function drawLine(cv, data, color, opts){
        opts = opts || {};
        var f = fitCanvas(cv), ctx = f.ctx, w = f.w, h = f.h;
        var max = opts.max, min = opts.min || 0, i;
        if(max === undefined){ max = 0; for(i = 0; i < data.length; i++) if(data[i] > max) max = data[i]; max = max * 1.15 || 1; }
        ctx.clearRect(0, 0, w, h);
        ctx.strokeStyle = "rgba(10,11,14,.08)"; ctx.lineWidth = 1;
        for(var g = 1; g < 4; g++){ var y = h * g / 4; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
        function X(i){ return data.length < 2 ? w : i / (data.length - 1) * w; }
        function Y(v){ return h - 4 - ((v - min) / (max - min)) * (h - 12); }
        if(opts.fill !== false){
          var grad = ctx.createLinearGradient(0, 0, 0, h);
          grad.addColorStop(0, color.replace(")", ",.16)").replace("rgb", "rgba"));
          grad.addColorStop(1, color.replace(")", ",0)").replace("rgb", "rgba"));
          ctx.beginPath(); ctx.moveTo(0, h);
          for(i = 0; i < data.length; i++) ctx.lineTo(X(i), Y(data[i]));
          ctx.lineTo(w, h); ctx.closePath(); ctx.fillStyle = grad; ctx.fill();
        }
        ctx.beginPath();
        for(i = 0; i < data.length; i++){ if(i === 0) ctx.moveTo(X(i), Y(data[i])); else ctx.lineTo(X(i), Y(data[i])); }
        ctx.strokeStyle = color; ctx.lineWidth = 1.8; ctx.lineJoin = "round"; ctx.stroke();
        ctx.beginPath(); ctx.arc(X(data.length - 1), Y(data[data.length - 1]), 3.2, 0, Math.PI * 2); ctx.fillStyle = color; ctx.fill();
      }
      function walk(seed, n, base, spread, min, max){
        var out = [], v;
        for(var i = 0; i < n; i++){
          v = base + Math.sin(i * 0.55 + seed) * spread * 0.55 + Math.sin(i * 1.7 + seed * 2.3) * spread * 0.4 + Math.sin(i * 0.13 + seed) * spread * 0.45 + Math.sin(i * 0.045 + seed * 0.7) * spread * 0.35;
          out.push(Math.round(clamp(v, min, max) * 10) / 10);
        }
        return out;
      }
      var MACHINES = {
        rex: {
          name:"rex", tag:"real", os:"Debian 13 · kernel 6.12", role:"Workstation / build server",
          health:94, healthSub:"All hardware nominal",
          cpu:34, cpuTemp:57, cpuMeta:"12 threads · Ryzen", gpu:12, gpuTemp:49, gpuMeta:"Radeon iGPU · integrated",
          ramPct:61, ramSub:"8.6 / 14 GB", ramMeta:"swap 0.2 GB · no ECC errors",
          stoPct:26, stoSub:"126 / 476 GB", stoMeta:"2 physical devices",
          tmpMeta:"hottest core 63°C", uptime:"6d 4h", upMeta:"last boot fingerprint matched",
          netDown:182, netUp:46, iface:"eth0 · 1 Gbps link", seed:3,
          base:{cpu:34, ram:61, temp:57, net:210},
          disks:[
            {dev:"/dev/nvme0n1", model:"WD Black SN770 · 500 GB NVMe", health:97, temp:44, hours:"8,214 h", status:"Healthy"},
            {dev:"/dev/sda", model:"Seagate Barracuda · 2 TB HDD", health:89, temp:38, hours:"19,322 h", status:"Healthy"}
          ],
          inventory:[["CPU","AMD Ryzen · 12 threads"],["GPU","AMD Radeon iGPU"],["RAM","14 GB · 2 slots populated"],["Board","AM5 desktop board"],["NIC","Realtek 1 GbE"]],
          events:[
            ["ok","Today 06:12","Boot fingerprint matched — no hardware changes since last boot."],
            ["info","Dec 8, 21:40","<b>SMART self-test</b> completed on /dev/nvme0n1 — no errors found."],
            ["ok","Dec 5, 09:03","Agent updated to v0.9.2 — inventory re-fingerprinted, diff empty."]
          ]
        },
        node01: {
          name:"demo-node-01", tag:"demo", os:"Ubuntu 24.04 · kernel 6.8", role:"VPS · app server",
          health:78, healthSub:"1 disk below comfort zone",
          cpu:57, cpuTemp:66, cpuMeta:"4 vCPU · shared host", gpu:0, gpuTemp:0, gpuMeta:"no GPU on this host",
          ramPct:74, ramSub:"5.9 / 8 GB", ramMeta:"swap 1.1 GB · no ECC (virtual)",
          stoPct:68, stoSub:"54 / 80 GB", stoMeta:"1 physical device (host)",
          tmpMeta:"hottest core 71°C", uptime:"23d 11h", upMeta:"fingerprint matched",
          netDown:96, netUp:210, iface:"ens3 · virtual NIC", seed:11,
          base:{cpu:57, ram:74, temp:66, net:300},
          disks:[{dev:"/dev/vda", model:"Cloud SSD · 80 GB (host-reported)", health:61, temp:41, hours:"31,540 h", status:"Wear warning"}],
          inventory:[["CPU","4 vCPU · host model masked"],["GPU","None"],["RAM","8 GB · virtual DIMM"],["Board","KVM virtual platform"],["NIC","virtio-net · ens3"]],
          events:[
            ["warn","Dec 10, 14:22","<b>Disk wear crossed 60%</b> on /dev/vda — health alert sent to email + webhook."],
            ["info","Dec 9, 03:15","Sustained load above 80% for 22 minutes during a deploy window."],
            ["ok","Dec 2, 11:48","Boot fingerprint matched — no hardware changes."]
          ]
        },
        pilab: {
          name:"demo-lab-pi", tag:"demo", os:"Debian 12 · ARM64", role:"Homelab · Pi-class board",
          health:86, healthSub:"Thermals run warm under load",
          cpu:43, cpuTemp:71, cpuMeta:"4 cores · ARM Cortex", gpu:8, gpuTemp:66, gpuMeta:"VideoCore · integrated",
          ramPct:52, ramSub:"2.1 / 4 GB", ramMeta:"swap 0.0 GB · no ECC",
          stoPct:44, stoSub:"28 / 64 GB", stoMeta:"microSD + USB SSD",
          tmpMeta:"SoC throttled 2× this week", uptime:"2d 19h", upMeta:"fingerprint changed at last boot",
          netDown:38, netUp:12, iface:"wlan0 · Wi-Fi 5", seed:23,
          base:{cpu:43, ram:52, temp:71, net:48},
          disks:[
            {dev:"/dev/sda", model:"Samsung T7 · 500 GB USB SSD", health:95, temp:39, hours:"4,102 h", status:"Healthy"},
            {dev:"/dev/mmcblk0", model:"microSD · 64 GB", health:82, temp:0, hours:"—", status:"Healthy"}
          ],
          inventory:[["CPU","Broadcom SoC · 4× Cortex-A"],["GPU","VideoCore VII"],["RAM","4 GB LPDDR4 · soldered"],["Board","Single-board computer"],["NIC","Wi-Fi 5 + GbE"]],
          events:[
            ["warn","Dec 11, 01:05","<b>RAM changed:</b> boot memory map reports 4 GB — previous fingerprint had a USB-attached swap device, now absent."],
            ["warn","Dec 10, 22:31","<b>Disk swapped:</b> /dev/sda serial changed — Samsung T7 replaced the previous USB drive."],
            ["info","Dec 10, 22:31","New device fingerprinted and added to inventory after owner confirmation."]
          ]
        }
      };
      var METRICS = {
        cpu:{label:"CPU utilisation · %", color:"rgb(43,65,104)", max:100, unit:"%"},
        ram:{label:"Memory usage · %", color:"rgb(10,11,14)", max:100, unit:"%"},
        temp:{label:"CPU package temperature · °C", color:"rgb(91,96,107)", max:100, unit:"°C"},
        net:{label:"Network throughput · Mb/s (down + up)", color:"rgb(120,128,145)", max:null, unit:" Mb/s"}
      };
      var cur = "rex", curMetric = "cpu", curRange = "live";
      var series = [], netSeries = [];
      var live = { cpu:34, cpuTemp:57, netDown:182, netUp:46 };
      function meterClass(pct){ return pct >= 85 ? "high" : (pct >= 65 ? "mid" : ""); }
      function setMeter(id, pct){ var el = $(id); el.style.width = clamp(pct, 0, 100) + "%"; el.className = meterClass(pct); }
      function renderMachineList(){
        var html = "";
        Object.keys(MACHINES).forEach(function(key){
          var m = MACHINES[key];
          var dotCls = m.health >= 90 ? "" : " warn";
          var chip = m.tag === "real" ? '<span class="real-chip">His machine</span>' : '<span class="demo-chip">Demo data</span>';
          html += '<button type="button" class="machine-card" data-machine="' + key + '" aria-pressed="' + (key === cur) + '">'
            + '<span class="mname"><span class="sdot' + dotCls + '"></span>' + m.name + '</span>'
            + '<span class="mos">' + m.os + '</span>'
            + '<span class="mrow"><span>' + m.role + '</span>' + chip + '</span>'
            + '<span class="mrow"><span>health</span><span class="score" style="color:' + (m.health >= 90 ? "var(--cobalt)" : "var(--ink)") + '">' + m.health + '</span></span>'
            + '</button>';
        });
        $("machineList").innerHTML = html;
        qsa(".machine-card", $("machineList")).forEach(function(c){
          c.addEventListener("click", function(){ selectMachine(c.getAttribute("data-machine")); });
        });
      }
      function regenSeries(){
        var m = MACHINES[cur], n = curRange === "live" ? 46 : (curRange === "1h" ? 60 : (curRange === "24h" ? 72 : (curRange === "7d" ? 84 : 90)));
        var spread = curMetric === "temp" ? 5 : (curMetric === "net" ? m.base.net * 0.28 : 13);
        var mn = curMetric === "temp" ? 30 : 2;
        var mx = curMetric === "net" ? m.base.net * 1.7 : 99;
        series = walk(m.seed + curMetric.length * 7 + n, n, m.base[curMetric], spread, mn, mx);
        if(curRange === "live"){
          series[series.length - 1] = curMetric === "cpu" ? live.cpu : (curMetric === "temp" ? live.cpuTemp : (curMetric === "net" ? live.netDown + live.netUp : m.ramPct));
        }
        netSeries = walk(m.seed + 5, 40, m.netDown, m.netDown * 0.3, 1, 950);
        drawAll();
      }
      function stats(){
        var sum = 0, peak = 0, i;
        for(i = 0; i < series.length; i++){ sum += series[i]; if(series[i] > peak) peak = series[i]; }
        var meta = METRICS[curMetric];
        $("lgNow").textContent = (Math.round(series[series.length - 1] * 10) / 10) + meta.unit;
        $("lgAvg").textContent = (Math.round(sum / series.length * 10) / 10) + meta.unit;
        $("lgPeak").textContent = (Math.round(peak * 10) / 10) + meta.unit;
        $("lgUnit").textContent = meta.label;
      }
      function drawAll(){
        var meta = METRICS[curMetric];
        drawLine($("mainChart"), series, meta.color, {max: meta.max || undefined});
        drawLine($("netChart"), netSeries, "rgb(43,65,104)", {});
        stats();
      }
      function resizeCharts(){ if(dashStarted) drawAll(); }
      function selectMachine(key){
        cur = key;
        var m = MACHINES[key];
        live.cpu = m.cpu; live.cpuTemp = m.cpuTemp; live.netDown = m.netDown; live.netUp = m.netUp;
        qsa(".machine-card", $("machineList")).forEach(function(c){ c.setAttribute("aria-pressed", String(c.getAttribute("data-machine") === key)); });
        $("healthNum").textContent = m.health;
        $("healthSub").textContent = m.healthSub;
        var arc = $("healthArc"), C = 351.8;
        arc.style.strokeDashoffset = String(C * (1 - m.health / 100));
        arc.style.stroke = m.health >= 90 ? "#2B4168" : (m.health >= 80 ? "#5B606B" : "#0A0B0E");
        $("gCpu").textContent = Math.round(live.cpu); $("gCpuSub").textContent = Math.round(live.cpuTemp) + "°C";
        $("gCpuMeta").textContent = m.cpuMeta; setMeter("mCpu", live.cpu);
        $("gGpu").textContent = m.gpu; $("gGpuSub").textContent = m.gpuTemp ? m.gpuTemp + "°C" : "—";
        $("gGpuMeta").textContent = m.gpuMeta; setMeter("mGpu", m.gpu);
        $("gRam").textContent = m.ramPct; $("gRamSub").textContent = m.ramSub;
        $("gRamMeta").textContent = m.ramMeta; setMeter("mRam", m.ramPct);
        $("gSto").textContent = m.stoPct; $("gStoSub").textContent = m.stoSub;
        $("gStoMeta").textContent = m.stoMeta; setMeter("mSto", m.stoPct);
        $("gTmp").textContent = Math.round(live.cpuTemp); $("gTmpMeta").textContent = m.tmpMeta;
        setMeter("mTmp", live.cpuTemp);
        $("gUp").textContent = m.uptime; $("gUpMeta").textContent = m.upMeta;
        $("netIface").textContent = m.iface;
        $("netDown").textContent = Math.round(live.netDown);
        $("netUp").textContent = Math.round(live.netUp);
        var sh = "";
        m.disks.forEach(function(d){
          var cls = d.health >= 90 ? "" : (d.health >= 75 ? " mid" : " low");
          var stCls = d.status === "Healthy" ? "ok" : "warn";
          sh += "<tr><td data-k='Device'>" + d.dev + "<br /><span style='color:var(--muted);font-family:var(--font-b);font-size:12px'>" + d.model + "</span></td>"
            + "<td data-k='Health'><span class='hpill" + cls + "'>" + d.health + "%</span></td>"
            + "<td data-k='Temp'>" + (d.temp ? d.temp + "°C" : "—") + "</td>"
            + "<td data-k='Power-on'>" + d.hours + "</td>"
            + "<td data-k='Status'><span class='" + stCls + "'>" + d.status + "</span></td></tr>";
        });
        $("smartBody").innerHTML = sh;
        var ih = "";
        m.inventory.forEach(function(pair){ ih += '<li><span class="ik">' + pair[0] + '</span><span class="iv">' + pair[1] + "</span></li>"; });
        $("invList").innerHTML = ih;
        var eh = "";
        m.events.forEach(function(ev){
          var dc = ev[0] === "warn" ? " warn" : (ev[0] === "info" ? " info" : "");
          eh += '<li><span class="fd' + dc + '"></span><span class="ft">' + ev[1] + "</span><p>" + ev[2] + "</p></li>";
        });
        $("eventFeed").innerHTML = eh;
        regenSeries();
        evalRules();
      }
      function evalRules(){
        var m = MACHINES[cur];
        var tT = parseInt($("ruleTemp").value, 10), tD = parseInt($("ruleDisk").value, 10), tL = parseInt($("ruleLoad").value, 10);
        $("outTemp").textContent = tT + "°C";
        $("outDisk").textContent = tD + "%";
        $("outLoad").textContent = tL + "%";
        var stT = $("stTemp"), stD = $("stDisk"), stL = $("stLoad");
        if(live.cpuTemp >= tT){ stT.textContent = "● WOULD FIRE NOW — " + m.name + " package is at " + Math.round(live.cpuTemp) + "°C"; stT.className = "status fire"; }
        else { stT.textContent = "○ Quiet — currently " + Math.round(live.cpuTemp) + "°C, " + (tT - Math.round(live.cpuTemp)) + "°C of headroom"; stT.className = "status"; }
        var worst = null;
        m.disks.forEach(function(d){ if(worst === null || d.health < worst.health) worst = d; });
        if(worst && worst.health < tD){ stD.textContent = "● WOULD FIRE NOW — " + worst.dev + " is at " + worst.health + "% health"; stD.className = "status fire"; }
        else { stD.textContent = "○ Quiet — weakest disk (" + (worst ? worst.dev : "—") + ") is at " + (worst ? worst.health : "—") + "% health"; stD.className = "status"; }
        if(live.cpu >= tL){ stL.textContent = "● WOULD FIRE if sustained — load is at " + Math.round(live.cpu) + "% right now"; stL.className = "status fire"; }
        else { stL.textContent = "○ Quiet — current load " + Math.round(live.cpu) + "%"; stL.className = "status"; }
      }
      ["ruleTemp", "ruleDisk", "ruleLoad"].forEach(function(id){ $(id).addEventListener("input", evalRules); });
      $("btnTestHook").addEventListener("click", function(){
        var msg = $("chanMsg"), url = $("chHookUrl").value.trim();
        if(!$("chHook").checked){ msg.textContent = "Webhook channel is off — flip the switch first."; msg.className = "chan-msg"; return; }
        if(!/^https:\/\/.+/.test(url)){ msg.textContent = "Enter an https:// webhook URL to test."; msg.className = "chan-msg"; return; }
        msg.textContent = "Test payload composed for " + url + " — prototype only, nothing was actually sent.";
        msg.className = "chan-msg good";
      });
      function segWire(id, attr, cb){
        var seg = $(id), btns = seg.querySelectorAll("button"), i;
        for(i = 0; i < btns.length; i++){
          btns[i].addEventListener("click", function(){
            for(var j = 0; j < btns.length; j++) btns[j].setAttribute("aria-pressed", "false");
            this.setAttribute("aria-pressed", "true");
            cb(this.getAttribute(attr));
          });
        }
      }
      segWire("metricSeg", "data-metric", function(v){ curMetric = v; regenSeries(); });
      segWire("rangeSeg", "data-range", function(v){ curRange = v; regenSeries(); });
      function tickClock(){
        var d = new Date();
        function p(n){ return (n < 10 ? "0" : "") + n; }
        $("dashClock").textContent = "IST " + p(d.getHours()) + ":" + p(d.getMinutes()) + ":" + p(d.getSeconds());
      }
      function initDashboard(){
        renderMachineList();
        selectMachine("rex");
        tickClock();
        setInterval(tickClock, 1000);
        if(reduced) return;
        setInterval(function(){
          if(viewDash.classList.contains("hidden")) return;
          var m = MACHINES[cur];
          live.cpu = jitter(live.cpu, 6, 3, 96);
          live.cpuTemp = jitter(live.cpuTemp, 1.8, 38, 92);
          live.netDown = jitter(live.netDown, m.netDown * 0.25 + 4, 0, 940);
          live.netUp = jitter(live.netUp, m.netUp * 0.25 + 3, 0, 940);
          $("gCpu").textContent = Math.round(live.cpu);
          $("gCpuSub").textContent = Math.round(live.cpuTemp) + "°C";
          setMeter("mCpu", live.cpu);
          $("gTmp").textContent = Math.round(live.cpuTemp);
          setMeter("mTmp", live.cpuTemp);
          $("netDown").textContent = Math.round(live.netDown);
          $("netUp").textContent = Math.round(live.netUp);
          netSeries.push(live.netDown); netSeries.shift();
          if(curRange === "live"){
            var v = curMetric === "cpu" ? live.cpu : (curMetric === "temp" ? live.cpuTemp : (curMetric === "net" ? live.netDown + live.netUp : m.ramPct));
            series.push(v); series.shift();
          }
          drawAll();
          evalRules();
        }, 2000);
      }
      window.addEventListener("resize", function(){
        setTimeout(resizeCharts, 180);
      });
    })();
    