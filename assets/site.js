/* Feature-tree highlighting, status bar, drawn-in reveals and the scroll altimeter. */
(function () {
  'use strict';

  var sbName = document.querySelector('.statusbar .sb-name');
  var sbCoords = document.querySelector('.statusbar .sb-coords');
  if (sbCoords && window.matchMedia('(pointer: fine)').matches) {
    // page position in millimetres at 96 dpi, like a CAD cursor readout
    var mx = 0, my = 0, queued = false;
    document.addEventListener('mousemove', function (e) {
      mx = e.pageX; my = e.pageY;
      if (queued) return;
      queued = true;
      requestAnimationFrame(function () {
        queued = false;
        sbCoords.textContent = 'X ' + (mx * 0.2646).toFixed(1) + ' mm · Y ' + (my * 0.2646).toFixed(1) + ' mm';
      });
    }, { passive: true });
  }

  // dimension lines and images draw in as they scroll into view
  var drawables = document.querySelectorAll('.spec, .media > img, .media-grid img, .evo-grid img, .wide-figure img');
  if ('IntersectionObserver' in window) {
    var drawIO = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (!e.isIntersecting) return;
        e.target.classList.add('is-drawn');
        drawIO.unobserve(e.target);
      });
    }, { rootMargin: '0px 0px -8% 0px' });
    Array.prototype.forEach.call(drawables, function (el) {
      if (el.tagName === 'IMG') el.classList.add('reveal');
      drawIO.observe(el);
    });
  } else {
    Array.prototype.forEach.call(drawables, function (el) { el.classList.add('is-drawn'); });
  }

  var links = Array.prototype.slice.call(document.querySelectorAll('.tree a[href^="#"]'));
  var sections = links.map(function (a) { return document.querySelector(a.getAttribute('href')); })
    .filter(Boolean);

  if (sections.length && 'IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (!e.isIntersecting) return;
        links.forEach(function (a) {
          var on = a.getAttribute('href') === '#' + e.target.id;
          a.classList.toggle('is-current', on);
          if (on) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current');
          if (on && sbName) sbName.textContent = a.textContent.trim();
        });
      });
    }, { rootMargin: '-35% 0px -60% 0px' });
    sections.forEach(function (s) { io.observe(s); });
  }

  var alt = document.querySelector('.altimeter');
  if (!alt) return;
  var rocket = alt.querySelector('.alt-rocket');
  var fill = alt.querySelector('.alt-fill');
  var ticking = false;
  function update() {
    ticking = false;
    var max = document.documentElement.scrollHeight - window.innerHeight;
    var t = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
    rocket.style.bottom = (t * 100) + '%';
    fill.style.height = (t * 100) + '%';
    alt.classList.toggle('at-apogee', t > 0.98);
  }
  window.addEventListener('scroll', function () {
    if (!ticking) { ticking = true; requestAnimationFrame(update); }
  }, { passive: true });
  window.addEventListener('resize', update);
  update();
})();
