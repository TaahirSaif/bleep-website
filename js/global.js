/* ═══════════════════════════════════════════════════
   BLEEP — GLOBAL JAVASCRIPT
═══════════════════════════════════════════════════ */

document.addEventListener('DOMContentLoaded', () => {

  /* ─── CURSOR ─────────────────────────────────── */
  const cursor = document.getElementById('cursor');
  const ring   = document.getElementById('cursor-ring');
  if (cursor && ring) {
    let mx=0,my=0,rx=0,ry=0;
    document.addEventListener('mousemove', e => { mx=e.clientX; my=e.clientY; });
    (function tick(){
      rx += (mx-rx)*.14; ry += (my-ry)*.14;
      cursor.style.left=mx+'px'; cursor.style.top=my+'px';
      ring.style.left=rx+'px';   ring.style.top=ry+'px';
      requestAnimationFrame(tick);
    })();
    document.querySelectorAll('a,button,.card,.tier-card,.module-card,.member-card,.crypto-card,.stack-layer,.chain-badge,.btn').forEach(el => {
      el.addEventListener('mouseenter',()=>{ cursor.classList.add('grow'); ring.classList.add('grow'); });
      el.addEventListener('mouseleave',()=>{ cursor.classList.remove('grow'); ring.classList.remove('grow'); });
    });
  }

  /* ─── QUANTUM CANVAS ─────────────────────────── */
  const canvas = document.getElementById('qc');
  if (canvas) {
    const ctx = canvas.getContext('2d');
    let W, H;
    const N = 70;
    const particles = [];

    function resize(){
      W = canvas.width  = window.innerWidth;
      H = canvas.height = window.innerHeight;
    }
    resize();
    window.addEventListener('resize', resize);

    for(let i=0;i<N;i++){
      particles.push({
        x: Math.random()*1920, y: Math.random()*1080,
        vx:(Math.random()-.5)*.28, vy:(Math.random()-.5)*.28,
        r: Math.random()*1.4+.4,
        a: Math.random()*.45+.1,
        p: Math.random()*Math.PI*2
      });
    }

    function draw(){
      ctx.clearRect(0,0,W,H);
      particles.forEach(p => {
        p.x+=p.vx; p.y+=p.vy; p.p+=.018;
        if(p.x<0||p.x>W) p.vx*=-1;
        if(p.y<0||p.y>H) p.vy*=-1;
        const a = p.a*(0.65+0.35*Math.sin(p.p));
        ctx.beginPath(); ctx.arc(p.x,p.y,p.r,0,Math.PI*2);
        ctx.fillStyle=`rgba(0,212,255,${a})`; ctx.fill();
      });
      for(let i=0;i<particles.length;i++){
        for(let j=i+1;j<particles.length;j++){
          const dx=particles[i].x-particles[j].x;
          const dy=particles[i].y-particles[j].y;
          const d=Math.sqrt(dx*dx+dy*dy);
          if(d<110){
            ctx.beginPath();
            ctx.moveTo(particles[i].x,particles[i].y);
            ctx.lineTo(particles[j].x,particles[j].y);
            ctx.strokeStyle=`rgba(0,212,255,${(1-d/110)*.12})`;
            ctx.lineWidth=.5; ctx.stroke();
          }
        }
      }
      requestAnimationFrame(draw);
    }
    draw();
  }

  /* ─── SCROLL REVEAL ──────────────────────────── */
  const ro = new IntersectionObserver(entries => {
    entries.forEach(e => {
      if(e.isIntersecting){ e.target.classList.add('visible'); ro.unobserve(e.target); }
    });
  }, { threshold:.08, rootMargin:'0px 0px -50px 0px' });
  document.querySelectorAll('.reveal').forEach(el => ro.observe(el));

  /* ─── ACTIVE NAV ─────────────────────────────── */
  const path = window.location.pathname.split('/').pop() || 'index.html';
  document.querySelectorAll('.nav-links a').forEach(a => {
    const href = a.getAttribute('href');
    if(href === path || (path === '' && href === 'index.html') ||
       (path === 'index.html' && href === 'index.html')) {
      a.classList.add('active');
    }
  });

  /* ─── MOBILE MENU ────────────────────────────── */
  const hamburger = document.querySelector('.nav-hamburger');
  const mobileMenu = document.querySelector('.mobile-menu');
  if(hamburger && mobileMenu){
    hamburger.addEventListener('click',() => {
      mobileMenu.classList.toggle('open');
    });
  }

  /* ─── SMOOTH SCROLL ──────────────────────────── */
  document.querySelectorAll('a[href^="#"]').forEach(a => {
    a.addEventListener('click', e => {
      e.preventDefault();
      const t = document.querySelector(a.getAttribute('href'));
      if(t) t.scrollIntoView({ behavior:'smooth', block:'start' });
    });
  });

  /* ─── COUNTER ANIMATION ──────────────────────── */
  function animateCounter(el, target, duration=2000, prefix='', suffix=''){
    let start=null, current=0;
    function step(ts){
      if(!start) start=ts;
      const p = Math.min((ts-start)/duration,1);
      const ease = 1-Math.pow(1-p,4);
      current = Math.floor(ease*target);
      el.textContent = prefix + current.toLocaleString() + suffix;
      if(p<1) requestAnimationFrame(step);
      else el.textContent = prefix + target.toLocaleString() + suffix;
    }
    requestAnimationFrame(step);
  }
  window.animateCounter = animateCounter;

  /* ─── LIVE BLOCK HEIGHT ──────────────────────── */
  const blockEls = document.querySelectorAll('[data-block-height]');
  if(blockEls.length){
    let h = 14823 + Math.floor(Math.random()*200);
    blockEls.forEach(el => el.textContent = h.toLocaleString());
    setInterval(() => {
      if(Math.random()>.6){ h++; blockEls.forEach(el => el.textContent = h.toLocaleString()); }
    }, 3000);
  }

  /* ─── ARCHIVE COUNTER ────────────────────────── */
  const archiveEl = document.getElementById('archive-count');
  if(archiveEl){
    let count = 0;
    setInterval(() => {
      count += Math.floor(Math.random()*8+3);
      archiveEl.textContent = count.toLocaleString();
    }, 180);
  }

  /* ─── BAR ANIMATION ──────────────────────────── */
  const barObs = new IntersectionObserver(entries => {
    entries.forEach(e => {
      if(e.isIntersecting){
        e.target.querySelectorAll('.bar-fill').forEach(bar => {
          bar.style.width = bar.dataset.w + '%';
        });
        barObs.unobserve(e.target);
      }
    });
  }, { threshold:.3 });
  document.querySelectorAll('.bar-wrapper').forEach(el => barObs.observe(el));

});
