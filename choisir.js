// Choix des événements d'un digest et apprentissage. Partagé par la page (aperçu) et le serveur (mail).
// L'aperçu ne connaît que les goûts de la personne ; le mail y ajoute le score collectif et l'idée à découvrir.
export const plat = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export const mots = (s) => plat(s).split(',').map((x) => x.trim()).filter(Boolean);
// Le type d'une sortie, qui donne sa couleur sur la page et dans le mail.
const TYPES = { Musique: 'Musique', 'Théâtre et humour': 'Scène', 'Cinéma': 'Scène', Danse: 'Danse', Expositions: 'Expos', 'Conférences et lectures': 'Expos', 'Marchés et fêtes': 'Loisirs', Sport: 'Loisirs', 'Nature et plein air': 'Loisirs', 'Gastronomie et vin': 'Loisirs', 'Bien-être et spiritualité': 'Loisirs', 'Enfants et famille': 'Famille' };
export const type = (cat) => TYPES[cat] || 'Autre';
const borne = (x, m) => Math.max(-m, Math.min(m, x));

// Ce qu'on retient d'un événement, pour que les suivants en profitent : [clé, poids].
export const traits = (e) => [['cat:' + e.cat, 1], ['lieu:' + plat(e.lieu || e.commune), 1], ['reg:' + e.region, 0.5]];

// c = lien ouvert (peut venir d'un antivirus de messagerie : pèse peu), + et - = vote.
export const POIDS = { c: 0.5, '+': 1.5, '-': -1.5 };
export function apprendre(gouts, e, avis, sens = 1) {
  const g = { ...gouts };
  for (const [k, p] of traits(e)) { const v = borne((g[k] || 0) + sens * p * POIDS[avis], 5); if (Math.abs(v) < 0.01) delete g[k]; else g[k] = Math.round(v * 100) / 100; }
  return g;
}
const perso = (e, gouts) => traits(e).reduce((s, [k]) => s + (gouts[k] || 0), 0) / 5;

// Score collectif : réactions rapportées aux vues, ramenées vers la moyenne tant qu'il y a peu de vues (0 = dans la moyenne).
const PRUDENCE = 20;
const bilan = (s) => s.clics + 3 * s.plus - s.moins; // un masquage dit souvent « pas pour moi » : il pèse peu sur les autres
export function collectif(e, scores) {
  const tout = scores.tout; if (!tout || !tout.vues) return 0;
  const moy = bilan(tout) / tout.vues, ecart = (k) => { const s = scores[k]; return s ? (bilan(s) + PRUDENCE * moy) / (s.vues + PRUDENCE) - moy : 0; };
  return borne(ecart('ev:' + e.id) + 0.5 * ecart('lieu:' + plat(e.lieu || e.commune)) + 0.25 * ecart('cat:' + e.cat), 1);
}
const hasard = (s) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; }; // stable : même personne, même tirage

/**
 * choix : { reg: [], cat: [], plus: 'jazz, vin', moins: '' } ; listes vides = tout.
 * appris : { gouts, scores, graine }. Rend [{ e, p, d }] : p = mot-clé prioritaire, d = idée à découvrir.
 */
export function choisir(evenements, choix, du, au, dejaVus = [], { gouts = {}, scores = {}, graine = '' } = {}, n = 6) {
  const P = mots(choix.plus), M = mots(choix.moins), vus = new Set(dejaVus), pris = {}, liste = [];
  const texte = (e) => plat([e.titre, e.cat, e.lieu, e.resume].join(' '));
  let reste = evenements
    .filter((e) => e.debut >= du && e.debut <= au && !['complet', 'annulé', 'à confirmer'].includes(e.statut) // un mail ne donne que des dates sûres
      && !vus.has(e.id)
      && (!choix.reg.length || choix.reg.includes(e.region)) && (!choix.cat.length || choix.cat.includes(e.cat)) && !M.some((m) => texte(e).includes(m)))
    .sort((a, b) => a.debut.localeCompare(b.debut))
    .map((e) => { const p = P.some((m) => texte(e).includes(m)), g = perso(e, gouts); return { e, p, d: false, g, s: (p ? 10 : 0) + 2 * g + collectif(e, scores) }; });
  const vues = (x) => (scores['ev:' + x.e.id] || { vues: 0 }).vues, decouverte = !!(scores.tout && scores.tout.vues) && reste.length > n;
  while (reste.length && liste.length < n - (decouverte ? 1 : 0)) { // le meilleur, en variant les catégories
    const val = (x) => x.s - 0.6 * (pris[x.e.cat] || 0), x = reste.reduce((a, b) => (val(b) > val(a) ? b : a));
    liste.push(x); pris[x.e.cat] = (pris[x.e.cat] || 0) + 1; reste = reste.filter((y) => y.e.titre !== x.e.titre); // un concert donné deux soirs : une seule idée
  }
  if (decouverte) { // une place pour un événement peu montré, sauf si ce genre déplaît à la personne
    const ok = reste.filter((x) => x.g > -0.4), l = ok.length ? ok : reste;
    const x = l.reduce((a, b) => (vues(b) - vues(a) || hasard(graine + b.e.id) - hasard(graine + a.e.id)) < 0 ? b : a);
    liste.push({ ...x, d: true });
  }
  return liste.map(({ e, p, d }) => ({ e, p, d })).sort((a, b) => b.p - a.p || a.e.debut.localeCompare(b.e.debut));
}
