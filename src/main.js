// Utịn opens by default. The earlier builds stay reachable: ?painted (presentation demo), ?classic (free roam).
// Each is loaded on demand so the video game's first load stays small.
const q = new URLSearchParams(location.search);
if (q.has('classic') || q.has('painted')) {
  document.body.classList.add('classic');
  import('./classic.js').then((m) => m.startClassic({ painted: q.has('painted') }));
} else {
  import('./utin/main.js').then((m) => m.startUtin());
}
