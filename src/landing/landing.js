// Zendri landing page: entrances, the "what Zendri opens" tabs, and the drive calculator.
// Everything here is an enhancement; the page reads fully without it.
document.documentElement.classList.add("js");

/* Entrances: the parts of each section rise in turn as it comes into view. */
const groups = new Map();
document.querySelectorAll(".rise").forEach((el) => {
  const section = el.closest("section, header, footer") ?? document.body;
  const list = groups.get(section) ?? [];
  el.style.setProperty("--d", `${list.length * 80}ms`);
  list.push(el);
  groups.set(section, list);
});
const io = new IntersectionObserver(
  (entries) =>
    entries.forEach((e) => {
      if (!e.isIntersecting) return;
      e.target.classList.add("in");
      io.unobserve(e.target);
    }),
  { rootMargin: "0px 0px -8% 0px" }
);
document.querySelectorAll(".rise").forEach((el) => io.observe(el));

/* Showcase tabs switch the Zendri window between a photo, a folder and a document. */
const tabs = [...document.querySelectorAll("[data-tab]")];
const panes = [...document.querySelectorAll("[data-pane]")];
const show = (name) => {
  tabs.forEach((t) => t.setAttribute("aria-selected", String(t.dataset.tab === name)));
  panes.forEach((p) => p.classList.toggle("is-shown", p.dataset.pane === name));
};
tabs.forEach((t, i) => {
  t.addEventListener("click", () => show(t.dataset.tab));
  t.addEventListener("keydown", (e) => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    const next = tabs[(i + step + tabs.length) % tabs.length];
    next.focus();
    show(next.dataset.tab);
  });
});

/* Drive calculator: same assumptions as the note under it. */
const PHOTO = 3e6; // bytes per phone photo
const VIDEO_HOUR = 7.8e9; // bytes per hour of 1080p phone video
const RESERVE = 1024 ** 3; // the agent keeps 1 GB free
const fmt = new Intl.NumberFormat("en-US");
const round = (n) => (n >= 100000 ? Math.round(n / 1000) * 1000 : n >= 1000 ? Math.round(n / 100) * 100 : Math.round(n));
const photosOut = document.querySelector('[data-out="photos"]');
const hoursOut = document.querySelector('[data-out="hours"]');
document.querySelectorAll("[data-tb]").forEach((b) =>
  b.addEventListener("click", () => {
    document.querySelectorAll("[data-tb]").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    const usable = Number(b.dataset.tb) * 1e12 - RESERVE;
    photosOut.textContent = `about ${fmt.format(round(usable / PHOTO))}`;
    hoursOut.textContent = `about ${fmt.format(Math.round(usable / VIDEO_HOUR))} hours`;
    [photosOut, hoursOut].forEach((el) => {
      el.classList.remove("flip");
      void el.offsetWidth; // restart the animation
      el.classList.add("flip");
    });
  })
);
