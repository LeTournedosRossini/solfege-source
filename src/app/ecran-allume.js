// Copie de shared/ecran-allume.js du portail (v92).
// Garde l'écran allumé tant qu'un outil (métronome, accordeur) travaille : API « Screen Wake Lock » (Chrome/Edge Android 84+,
// Safari iOS 16.4+, HTTPS obligatoire -- déjà le cas). Aucune interface : si l'API manque ou refuse (économie d'énergie, page
// masquée), on continue sans rien dire. Le navigateur libère le verrou tout seul quand la page est masquée ; on le redemande
// au retour sur la page tant que l'outil est actif.

export class EcranAllume {
  constructor() { this._verrou = null; this._voulu = false; this._surVisibilite = this._surVisibilite.bind(this); }

  get actif() { return !!this._verrou; }

  async activer() {
    this._voulu = true;
    document.addEventListener("visibilitychange", this._surVisibilite);
    await this._demander();
  }

  async desactiver() {
    this._voulu = false;
    document.removeEventListener("visibilitychange", this._surVisibilite);
    const verrou = this._verrou;
    this._verrou = null;
    if (verrou) { try { await verrou.release(); } catch {} }
  }

  async _demander() {
    if (!this._voulu || this._verrou || !navigator.wakeLock || document.visibilityState !== "visible") return;
    try {
      const verrou = await navigator.wakeLock.request("screen");
      if (!this._voulu) { try { await verrou.release(); } catch {} return; } // désactivé pendant l'attente
      this._verrou = verrou;
      verrou.addEventListener("release", () => { if (this._verrou === verrou) this._verrou = null; });
    } catch { /* refusé ou non disponible : sans conséquence */ }
  }

  _surVisibilite() { if (document.visibilityState === "visible") this._demander(); }
}
