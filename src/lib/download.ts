// Téléchargement d'un contenu créé dans le navigateur (export, rapport, réglages) : rien ne quitte l'appareil.

/** Propose un texte en téléchargement sous le nom donné. */
export function download(name: string, body: string, type: string): void {
  const url = URL.createObjectURL(new Blob([body], { type: type + ';charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Nom de fichier sans son extension. */
export function baseName(fileName: string): string {
  return fileName.replace(/\.[^./]+$/, '');
}
