// Gallery: filterable mosaic + lightbox. Data below; images live in assets/gallery and assets/stories.
(function () {
  'use strict';
  const ITEMS = [
    { src: "assets/gallery/face-01.jpg", cat: "faces", title: "Psykter mark I", cap: "The original circular face — still the channel avatar.", size: "tall" },
    { src: "assets/gallery/face-02.jpg", cat: "faces", title: "Psykter mark II", cap: "Flame-and-orbit variant of the same being.", size: "" },
    { src: "assets/gallery/face-03.jpg", cat: "faces", title: "Psykter mark III", cap: "Circuit-crown portrait used in early branding.", size: "" },
    { src: "assets/gallery/being-02.jpg", cat: "beings", title: "Astral visitor II", cap: "A closer look at the same presence.", size: "" },
    { src: "assets/gallery/cosmos-02.jpg", cat: "cosmos", title: "Swirl", cap: "Also the cover for Dreaming Beyond Stars.", size: "", link: "templates/dreaming-beyond-stars.html", linkText: "Read Dreaming Beyond Stars" },
    { src: "assets/gallery/face-04.jpg", cat: "faces", title: "Watching", cap: "Wide-eyed study. One of the first large alien portraits.", size: "wide" },
    { src: "assets/gallery/being-01.jpg", cat: "beings", title: "Astral visitor", cap: "Tall, quiet, standing in the dark like it already knew the room.", size: "tall" },
    { src: "assets/gallery/being-04.jpg", cat: "beings", title: "Field portrait", cap: "Painted like a contactee’s memory, not a textbook.", size: "tall" },
    { src: "assets/stories/euphroxan.jpg", cat: "stories", title: "Journey to Euphroxan", cap: "The Lone Star Voyager’s destination.", size: "", link: "templates/journey-to-euphroxan.html", linkText: "Read Journey to Euphroxan" },
    { src: "assets/stories/orbs.jpg", cat: "stories", title: "Orbwatch", cap: "Lights that notice you. The current field journal.", size: "", link: "https://psykter.us/field-log", linkText: "Open the field log" },
    { src: "assets/stories/crops.jpg", cat: "stories", title: "Crops and Cosmos", cap: "The Greenfield farm, visited.", size: "", link: "templates/crops-and-cosmos.html", linkText: "Read Crops and Cosmos" },
    { src: "assets/gallery/being-06.jpg", cat: "beings", title: "Portal", cap: "A ring you do not step through casually.", size: "" },
    { src: "assets/gallery/being-10.jpg", cat: "beings", title: "GhostCode", cap: "Eko7 at the keyboard. The exploration desk, off duty.", size: "" },
    { src: "assets/gallery/being-08.jpg", cat: "beings", title: "Eko’s face", cap: "The chatbot as a being, before it had a page.", size: "" },
    { src: "assets/gallery/being-07.jpg", cat: "beings", title: "Alien tech", cap: "Hardware that does not look like it was made here.", size: "wide" },
    { src: "assets/gallery/being-09.jpg", cat: "beings", title: "Astral skin", cap: "A grey that carries the sky under the skin.", size: "tall" },
    { src: "assets/gallery/cosmos-01.jpg", cat: "cosmos", title: "Galaxy", cap: "A working sky for Psykter.", size: "wide" },
    { src: "assets/gallery/crew-01.jpg", cat: "crew", title: "Captain Eko", cap: "The expeditionary overseer, standing watch.", size: "tall" },
    { src: "assets/gallery/cosmos-04.jpg", cat: "cosmos", title: "Transit", cap: "The road between worlds.", size: "wide" },
    { src: "assets/gallery/cosmos-05.jpg", cat: "cosmos", title: "Station", cap: "A place to dock, not to stay.", size: "wide" },
    { src: "assets/gallery/craft-01.jpg", cat: "craft", title: "Psykter’s ship", cap: "The vessel as drawn for the site.", size: "wide" },
    { src: "assets/gallery/craft-02.jpg", cat: "craft", title: "Destroyer", cap: "The other kind of visitor.", size: "wide" },
    { src: "assets/stories/aria.jpg", cat: "stories", title: "Aria’s Epiphany", cap: "Cover art for the synthocognition tale.", size: "wide", link: "templates/arias-epiphany.html", linkText: "Read Aria’s Epiphany" }
  ];

  var grid = document.getElementById('grid');
  var filter = 'all', visible = ITEMS.slice(), idx = 0, lastFocus = null;
  var lb = document.getElementById('lightbox');

  function render() {
    visible = ITEMS.filter(function (it) { return filter === 'all' || it.cat === filter; });
    grid.replaceChildren();
    visible.forEach(function (it, i) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'tile ' + (it.size || '');
      b.setAttribute('aria-label', it.title);
      var img = document.createElement('img');
      img.src = it.src; img.alt = it.title; img.loading = 'lazy';
      b.appendChild(img);
      b.addEventListener('click', function () { open(i); });
      grid.appendChild(b);
    });
  }

  function open(i) {
    idx = i;
    var it = visible[idx];
    lastFocus = document.activeElement;
    document.getElementById('lb-img').src = it.src;
    document.getElementById('lb-img').alt = it.title;
    document.getElementById('lb-title').textContent = it.title;
    document.getElementById('lb-cap').textContent = it.cap;
    var link = document.getElementById('lb-link');
    if (it.link) { link.href = it.link; link.textContent = it.linkText || 'Read the story →'; link.hidden = false; }
    else link.hidden = true;
    lb.classList.add('open');
    document.getElementById('lb-close').focus();
  }
  function close() { lb.classList.remove('open'); if (lastFocus) lastFocus.focus(); }
  function step(d) { if (visible.length) open((idx + d + visible.length) % visible.length); }

  document.getElementById('filters').addEventListener('click', function (e) {
    var btn = e.target.closest('[data-filter]');
    if (!btn) return;
    filter = btn.dataset.filter;
    document.querySelectorAll('#filters .chip').forEach(function (c) { c.classList.toggle('active', c === btn); });
    render();
  });
  document.getElementById('lb-close').addEventListener('click', close);
  document.getElementById('lb-prev').addEventListener('click', function () { step(-1); });
  document.getElementById('lb-next').addEventListener('click', function () { step(1); });
  lb.addEventListener('click', function (e) { if (e.target === lb) close(); });
  document.addEventListener('keydown', function (e) {
    if (!lb.classList.contains('open')) return;
    if (e.key === 'Escape') close();
    if (e.key === 'ArrowLeft') step(-1);
    if (e.key === 'ArrowRight') step(1);
  });
  render();
})();
