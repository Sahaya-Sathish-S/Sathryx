// Mobile navigation
const menuButton = document.querySelector(".menu-toggle");
const nav = document.querySelector(".nav-links");
menuButton?.addEventListener("click", () => {
  const open = nav.classList.toggle("open");
  menuButton.setAttribute("aria-expanded", String(open));
});
document.querySelectorAll(".nav-links a").forEach(link => {
  link.addEventListener("click", () => {
    nav.classList.remove("open");
    menuButton?.setAttribute("aria-expanded", "false");
  });
});

// Native smooth scrolling stays on the browser's compositor and does not wait on network assets.
// Keep the browser's built-in reduced-motion preference in control of scroll animation.

// Cinematic typewriter loop
const typedWord = document.getElementById("typed-word");
const words = ["impact.", "possibility.", "tomorrow.", "something new."];
let wordIndex = 0, charIndex = words[0].length, deleting = false;
function typeLoop() {
  if (!typedWord) return;
  const current = words[wordIndex];
  if (!deleting) {
    charIndex++;
    typedWord.textContent = current.slice(0, charIndex);
    if (charIndex >= current.length) {
      deleting = true;
      setTimeout(typeLoop, 1450);
      return;
    }
  } else {
    charIndex--;
    typedWord.textContent = current.slice(0, charIndex);
    if (charIndex <= 0) {
      deleting = false;
      wordIndex = (wordIndex + 1) % words.length;
    }
  }
  setTimeout(typeLoop, deleting ? 48 : 85);
}
setTimeout(typeLoop, 1700);

// Reveal sections as the visitor scrolls
const revealObserver = new IntersectionObserver(entries => {
  entries.forEach(entry => {
    if (entry.isIntersecting) {
      entry.target.classList.add("visible");
      revealObserver.unobserve(entry.target);
    }
  });
}, { threshold: 0.08, rootMargin: "0px 0px 80px 0px" });
document.querySelectorAll(".reveal").forEach(el => revealObserver.observe(el));

// Small cursor glow on desktop
const glow = document.querySelector(".cursor-glow");
if (glow && window.matchMedia("(pointer:fine)").matches) {
  window.addEventListener("pointermove", e => {
    glow.style.left = e.clientX + "px";
    glow.style.top = e.clientY + "px";
  }, { passive: true });
}

// Active navigation section
const sections = document.querySelectorAll("main section[id]");
const navItems = document.querySelectorAll(".nav-links a[href^='#']");
const sectionObserver = new IntersectionObserver(entries => {
  entries.forEach(entry => {
    if (entry.isIntersecting) {
      navItems.forEach(a => a.classList.toggle("active", a.getAttribute("href") === "#" + entry.target.id));
    }
  });
}, { rootMargin: "-35% 0px -55% 0px" });
sections.forEach(section => sectionObserver.observe(section));

// Keep hero video playback resilient on mobile browsers.
document.querySelectorAll(".hero-video").forEach(video => {
  video.muted = true;
  const play = video.play();
  if (play && typeof play.catch === "function") play.catch(() => {});
});


// Header depth and top reading progress.
const header = document.querySelector(".site-header");
const progress = document.querySelector(".scroll-progress");
let chromeFrame = 0;
function updatePageChrome() {
  const scrollable = document.documentElement.scrollHeight - window.innerHeight;
  const percent = scrollable > 0 ? (window.scrollY / scrollable) * 100 : 0;
  if (progress) progress.style.transform = `scaleX(${percent / 100})`;
  if (header) header.classList.toggle("scrolled", window.scrollY > 24);
  chromeFrame = 0;
}
window.addEventListener("scroll", () => {
  if (!chromeFrame) chromeFrame = requestAnimationFrame(updatePageChrome);
}, { passive: true });
updatePageChrome();

// Gentle pointer tilt for purpose and capability cards (desktop only).
if (window.matchMedia("(pointer:fine)").matches) {
  document.querySelectorAll(".purpose-card, .expanded-service-grid .service-card, .loop-card").forEach(card => {
    card.addEventListener("pointermove", e => {
      const r = card.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width - .5;
      const y = (e.clientY - r.top) / r.height - .5;
      card.style.transform = `translateY(-7px) rotateX(${-y * 3}deg) rotateY(${x * 3}deg)`;
    });
    card.addEventListener("pointerleave", () => card.style.transform = "");
  });
}


// SATHRYX playful leaf pointer with shimmering trail and blossom click bursts (desktop only).
(() => {
  if (!window.matchMedia('(pointer:fine)').matches || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  document.body.classList.add('sathryx-cursor-active');
  const leaf = document.createElement('span');
  leaf.className = 'sathryx-leaf-cursor';
  leaf.textContent = '🍃';
  document.body.appendChild(leaf);
  const colors = ['#67f4ff','#ff77df','#b98bff','#ffca73','#7bffbd','#71a5ff'];
  const flowers = ['🌸','✨','🌼','💫','🌺','🍃'];
  let lastTrail = 0;
  let lastScroll = 0;
  window.addEventListener('scroll', () => { lastScroll = performance.now(); }, {passive:true});
  window.addEventListener('pointermove', e => {
    leaf.style.left = e.clientX + 'px';
    leaf.style.top = e.clientY + 'px';
    const now = performance.now();
    if (now - lastScroll < 140) return;
    if (now - lastTrail > 85) {
      lastTrail = now;
      const dot = document.createElement('span');
      dot.className = 'sathryx-trail-dot';
      dot.style.left = e.clientX + 'px';
      dot.style.top = e.clientY + 'px';
      dot.style.setProperty('--trail-color', colors[Math.floor(Math.random()*colors.length)]);
      document.body.appendChild(dot);
      setTimeout(() => dot.remove(), 700);
    }
  }, {passive:true});
  window.addEventListener('pointerdown', e => {
    leaf.classList.add('cursor-click');
    setTimeout(()=>leaf.classList.remove('cursor-click'),180);
    for(let i=0;i<9;i++){
      const particle=document.createElement('span');
      particle.className='sathryx-flower-particle';
      particle.textContent=flowers[Math.floor(Math.random()*flowers.length)];
      particle.style.left=e.clientX+'px';particle.style.top=e.clientY+'px';
      particle.style.setProperty('--burst-x',(Math.cos(i*Math.PI*2/9)*(35+Math.random()*65))+'px');
      particle.style.setProperty('--burst-y',(Math.sin(i*Math.PI*2/9)*(35+Math.random()*65))+'px');
      document.body.appendChild(particle);
      setTimeout(()=>particle.remove(),900);
    }
  }, {passive:true});
})();


// SATHRYX media showcase filters (photo / video / all).
(() => {
  const grid = document.getElementById("showcase-grid");
  const buttons = document.querySelectorAll("[data-showcase-filter]");
  if (!grid || !buttons.length) return;

  const items = grid.querySelectorAll("[data-showcase-type]");
  buttons.forEach(button => {
    button.addEventListener("click", () => {
      const filter = button.dataset.showcaseFilter;
      buttons.forEach(item => {
        const active = item === button;
        item.classList.toggle("is-active", active);
        item.setAttribute("aria-pressed", String(active));
      });
      items.forEach(item => {
        item.hidden = filter !== "all" && item.dataset.showcaseType !== filter;
      });
    });
  });
})();
