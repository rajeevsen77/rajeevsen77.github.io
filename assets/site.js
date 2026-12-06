/* Feature-tree highlighting and the scroll altimeter. */
(function () {
  'use strict';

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
