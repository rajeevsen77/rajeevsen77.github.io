/* 3D part viewer: loads STL exports from SolidWorks and shows them with
   orbit controls, view presets and an explode slider. Each .viewer element
   names one or more model sets in data-models; extra sets become a toggle. */
(function () {
  'use strict';

  var M = 'assets/models/';
  var SETS = {
    'bai-v2': {
      label: 'Second iteration',
      parts: ['bai-v2-gripper', 'bai-v2-bottom-clamp', 'bai-v2-top-clamp'],
      offsets: { 'bai-v2-bottom-clamp': [0, 1, 0], 'bai-v2-top-clamp': [0, 2, 0] }
    },
    'bai-final': {
      label: 'Final pin joint',
      parts: ['bai-final-static-b', 'bai-final-rb1', 'bai-final-rt1'],
      offsets: { 'bai-final-rb1': [0, 1, 0], 'bai-final-rt1': [0, 2, 0] }
    },
    'bai-final-set': {
      label: 'All four grippers',
      parts: ['bai-final-static-a', 'bai-final-lb1', 'bai-final-lt1',
              'bai-final-static-b', 'bai-final-rb1', 'bai-final-rt1',
              'bai-final-sliding-a', 'bai-final-lb2', 'bai-final-lt2',
              'bai-final-sliding-b', 'bai-final-rb2', 'bai-final-rt2'],
      // every clamp lifts straight up along its pin
      offsets: {
        'bai-final-rb1': [0, 1, 0], 'bai-final-rt1': [0, 2, 0],
        'bai-final-rb2': [0, 1, 0], 'bai-final-rt2': [0, 2, 0],
        'bai-final-lb1': [0, 1, 0], 'bai-final-lt1': [0, 2, 0],
        'bai-final-lb2': [0, 1, 0], 'bai-final-lt2': [0, 2, 0]
      },
      unit: 0.35
    },
    'bai-stand': { label: 'Assembly stand', parts: ['bai-assembly-stand'], noExplode: true },
    'albatross': { label: 'Layout', parts: ['albatross-layout'], noExplode: true, view: 'side', fit: 0.6 },
    'steadysip': {
      label: 'SteadySip',
      parts: ['steadysip-body', 'steadysip-inner-wall', 'steadysip-electronics'],
      // the mug axis is +Z in the export; stand it upright. The explode
      // plays the bayonet mount: the walls twist clockwise, then lift off
      // the electronics compartment
      rotateX: -Math.PI / 2,
      bayonet: { turn: ['steadysip-body', 'steadysip-inner-wall'], about: 'steadysip-body', angle: 8 * Math.PI / 180, lift: 0.6 },
      view: 'low'
    }
  };

  var COLORS = [0xc3c9d3, 0x9aa4b4, 0xaab3c1];
  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  var cache = {};

  function hasWebGL() {
    try {
      var c = document.createElement('canvas');
      return !!(window.WebGLRenderingContext && (c.getContext('webgl') || c.getContext('experimental-webgl')));
    } catch (e) { return false; }
  }

  function loadGeometry(name) {
    if (!cache[name]) {
      cache[name] = new Promise(function (resolve, reject) {
        new THREE.STLLoader().load(M + name + '.stl', resolve, undefined, reject);
      });
    }
    return cache[name];
  }

  function button(label, title) {
    var b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    if (title) { b.title = title; b.setAttribute('aria-label', title); }
    return b;
  }

  function Viewer(el) {
    this.el = el;
    this.sets = el.dataset.models.split(',');
    this.current = null;
    this.explode = 0;
    this.hero = el.hasAttribute('data-hero');
    this.active = !coarse && !this.hero;
    this.visible = false;
    this.build();
  }

  Viewer.prototype.build = function () {
    var self = this, el = this.el;

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.canvas = this.renderer.domElement;
    this.canvas.className = 'viewer-canvas';
    el.insertBefore(this.canvas, el.firstChild);
    el.classList.add('is-3d');

    this.scene = new THREE.Scene();
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x5d6878, 0.85));
    var key = new THREE.DirectionalLight(0xffffff, 0.75);
    key.position.set(1, 2, 1.4);
    this.scene.add(key);
    var rim = new THREE.DirectionalLight(0xffffff, 0.25);
    rim.position.set(-1.5, 0.5, -1);
    this.scene.add(rim);

    this.camera = new THREE.PerspectiveCamera(30, 1, 0.1, 1000);
    this.controls = new THREE.OrbitControls(this.camera, this.canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.enableZoom = false;
    this.controls.enablePan = false;
    this.controls.autoRotate = !reduceMotion;
    this.controls.autoRotateSpeed = 1.2;
    this.controls.enabled = this.active;
    this.controls.addEventListener('start', function () { self.controls.autoRotate = false; });

    if (this.hero) {
      // hero viewport: no controls, just a slow turn and an explode cycle
      this.controls.enabled = false;
      this.controls.autoRotateSpeed = 0.9;
      this.resize();
      window.addEventListener('resize', function () { self.resize(); });
      this.show(this.sets[0]);
      this.loop();
      return;
    }

    // toolbar: view presets and zoom
    var bar = document.createElement('div');
    bar.className = 'viewer-bar';
    [['Iso', 'iso', 'Isometric view'], ['Front', 'front', 'Front view'], ['Top', 'top', 'Top view']]
      .forEach(function (v) {
        var b = button(v[0], v[2]);
        b.addEventListener('click', function () { self.setView(v[1]); });
        bar.appendChild(b);
      });
    var zin = button('+', 'Zoom in'), zout = button('−', 'Zoom out');
    zin.addEventListener('click', function () { self.zoom(0.8); });
    zout.addEventListener('click', function () { self.zoom(1.25); });
    bar.appendChild(zin);
    bar.appendChild(zout);
    el.appendChild(bar);

    // set toggle
    if (this.sets.length > 1) {
      var tog = document.createElement('div');
      tog.className = 'viewer-toggle';
      tog.setAttribute('role', 'group');
      tog.setAttribute('aria-label', 'Choose model');
      this.toggleButtons = this.sets.map(function (key) {
        var b = button(SETS[key].label);
        b.addEventListener('click', function () { self.show(key); });
        tog.appendChild(b);
        return b;
      });
      el.appendChild(tog);
    }

    // explode slider
    var ex = document.createElement('label');
    ex.className = 'viewer-explode';
    ex.innerHTML = '<span>Explode</span>';
    this.slider = document.createElement('input');
    this.slider.type = 'range';
    this.slider.min = 0; this.slider.max = 100; this.slider.value = 0;
    this.slider.addEventListener('input', function () {
      self.explode = self.slider.value / 100;
      self.applyExplode();
    });
    ex.appendChild(this.slider);
    el.appendChild(ex);
    this.explodeLabel = ex;

    // on touch screens the canvas would swallow page scrolling, so 3D
    // interaction starts only after a tap
    if (coarse) {
      this.tap = button('Tap to rotate in 3D');
      this.tap.className = 'viewer-tap';
      this.tap.addEventListener('click', function () { self.setActive(true); });
      el.appendChild(this.tap);
    }

    this.resize();
    window.addEventListener('resize', function () { self.resize(); });
    this.show(this.sets[0]);
    this.loop();
  };

  Viewer.prototype.setActive = function (on) {
    this.active = on;
    this.controls.enabled = on;
    this.el.classList.toggle('is-active', on);
    if (this.tap) this.tap.hidden = on;
  };

  Viewer.prototype.resize = function () {
    var w = this.el.clientWidth, h = this.el.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  };

  Viewer.prototype.show = function (key) {
    var self = this, set = SETS[key];
    this.current = key;
    if (this.toggleButtons) {
      this.toggleButtons.forEach(function (b, i) {
        b.setAttribute('aria-pressed', self.sets[i] === key ? 'true' : 'false');
      });
    }
    if (this.explodeLabel) this.explodeLabel.hidden = !!set.noExplode;
    this.el.classList.add('is-loading');
    Promise.all(set.parts.map(loadGeometry)).then(function (geos) {
      if (self.current !== key) return;
      if (self.group) self.scene.remove(self.group);
      var group = new THREE.Group();
      var inner = new THREE.Group();
      if (set.rotateX) inner.rotation.x = set.rotateX;
      group.add(inner);
      self.parts = geos.map(function (geo, i) {
        if (!geo.attributes.normal) geo.computeVertexNormals();
        var mesh = new THREE.Mesh(geo, self.hero
          ? new THREE.MeshStandardMaterial({ color: 0x1d3150, metalness: 0.1, roughness: 0.8, flatShading: true,
              transparent: true, opacity: 0.55, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 })
          : new THREE.MeshStandardMaterial({ color: COLORS[i % COLORS.length], metalness: 0.35, roughness: 0.55, flatShading: true }));
        var edges = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 25),
          self.hero
            ? new THREE.LineBasicMaterial({ color: 0xa9c7ea, transparent: true, opacity: 0.9 })
            : new THREE.LineBasicMaterial({ color: 0x1a2333, transparent: true, opacity: 0.55 }));
        var part = new THREE.Group();
        part.add(mesh); part.add(edges);
        inner.add(part);
        return { obj: part, name: set.parts[i] };
      });
      // centre the assembly on the origin and size the explode offsets to it
      var box = new THREE.Box3().setFromObject(group);
      var c = box.getCenter(new THREE.Vector3());
      inner.position.sub(c);
      group.updateMatrixWorld(true);
      var size = box.getSize(new THREE.Vector3());
      self.radius = size.length() / 2;
      self.parts.forEach(function (p) {
        var pc = new THREE.Box3().setFromObject(p.obj).getCenter(new THREE.Vector3());
        var dir;
        if (set.offsets) {
          var o = set.offsets[p.name] || [0, 0, 0];
          dir = new THREE.Vector3(o[0], o[1], o[2]).multiplyScalar(size.y * (set.unit || 0.5));
        } else {
          dir = pc.clone();
          dir.y *= 2.2;
          dir.multiplyScalar(0.9);
        }
        // offsets are in world space; convert to the rotated parent's space
        var inv = new THREE.Matrix4().copy(inner.matrixWorld).invert();
        var a = new THREE.Vector3().applyMatrix4(inv);
        var b = dir.clone().applyMatrix4(inv);
        p.base = p.obj.position.clone();
        p.dir = b.sub(a);
      });
      if (set.bayonet) {
        var bz = set.bayonet;
        var ref = geos[set.parts.indexOf(bz.about)];
        ref.computeBoundingBox();
        var rc = ref.boundingBox.getCenter(new THREE.Vector3());
        self.bayonet = {
          turn: bz.turn, angle: bz.angle,
          centre: new THREE.Vector3(rc.x, rc.y, 0),
          lift: (ref.boundingBox.max.z - ref.boundingBox.min.z) * bz.lift
        };
        self.parts.forEach(function (p) { p.dir.set(0, 0, 0); });
      } else {
        self.bayonet = null;
      }
      var reach = self.bayonet ? self.bayonet.lift : 0;
      self.parts.forEach(function (p) { reach = Math.max(reach, p.dir.length()); });
      self.radius += reach * 0.6;
      self.radius *= (set.fit || 1) * (self.hero ? 0.72 : 1);
      self.group = group;
      self.scene.add(group);
      self.applyExplode();
      self.setView(set.view || 'iso');
      self.el.classList.remove('is-loading');
    }).catch(function () {
      self.el.classList.remove('is-3d', 'is-loading');
      self.el.classList.add('is-failed');
    });
  };

  Viewer.prototype.applyExplode = function () {
    var t = this.explode, bz = this.bayonet;
    (this.parts || []).forEach(function (p) {
      p.obj.position.copy(p.base).addScaledVector(p.dir, t);
      if (bz && bz.turn.indexOf(p.name) !== -1) {
        // first half of the slider twists about the mug axis, second half lifts
        var a = bz.angle * Math.min(1, t * 2);
        var lift = bz.lift * Math.max(0, t * 2 - 1);
        var c = bz.centre, cos = Math.cos(a), sin = Math.sin(a);
        p.obj.rotation.z = a;
        p.obj.position.set(c.x - (c.x * cos - c.y * sin), c.y - (c.x * sin + c.y * cos), lift);
      }
    });
  };

  Viewer.prototype.setView = function (v) {
    // distance that fits the bounding sphere in the narrower field of view
    var vfov = this.camera.fov * Math.PI / 180;
    var hfov = 2 * Math.atan(Math.tan(vfov / 2) * this.camera.aspect);
    var d = (this.radius || 50) / Math.sin(Math.min(vfov, hfov) / 2) * 1.05;
    var dirs = { iso: [1, 0.75, 1.15], front: [0, 0, 1], top: [0, 1, 0.0001], side: [0.15, 0.3, 1], low: [1, 0.35, 1.2] };
    var dir = new THREE.Vector3().fromArray(dirs[v]).normalize();
    this.camera.near = d / 100;
    this.camera.far = d * 20;
    this.camera.updateProjectionMatrix();
    this.camera.position.copy(dir.multiplyScalar(d));
    this.controls.target.set(0, 0, 0);
    this.controls.update();
  };

  Viewer.prototype.zoom = function (f) {
    this.camera.position.multiplyScalar(f);
    this.controls.update();
  };

  Viewer.prototype.loop = function () {
    var self = this;
    (function tick() {
      requestAnimationFrame(tick);
      if (!self.visible) return;
      if (self.hero && !reduceMotion && self.parts) {
        // hold assembled, ease apart, hold exploded, ease back: 10 s cycle
        var k = (performance.now() / 10000) % 1, e;
        if (k < 0.3) e = 0; else if (k < 0.45) e = (k - 0.3) / 0.15;
        else if (k < 0.8) e = 1; else if (k < 0.95) e = 1 - (k - 0.8) / 0.15; else e = 0;
        self.explode = e * e * (3 - 2 * e);
        self.applyExplode();
      }
      self.controls.update();
      self.renderer.render(self.scene, self.camera);
    })();
  };

  function init() {
    var els = document.querySelectorAll('.viewer[data-models]');
    if (!els.length) return;
    if (!hasWebGL() || !window.THREE || !THREE.STLLoader || !THREE.OrbitControls) {
      document.documentElement.classList.add('no-3d');
      return;
    }
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        var el = e.target;
        if (e.isIntersecting && !el._viewer) el._viewer = new Viewer(el);
        if (el._viewer) {
          el._viewer.visible = e.isIntersecting;
          if (!e.isIntersecting && coarse) el._viewer.setActive(false);
        }
      });
    }, { rootMargin: '200px 0px' });
    els.forEach(function (el) { io.observe(el); });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
