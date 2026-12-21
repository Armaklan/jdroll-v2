/**
 * Parse le contenu d'un fichier CSV contenant une seule colonne `id_espritjdr`
 * et retourne la liste des identifiants de campagnes espritjdr à migrer.
 *
 * Format attendu :
 *   id_espritjdr
 *   165
 *   220
 *   ...
 *
 * Les lignes vides sont ignorées, les espaces sont trimmés, les fins de
 * ligne CRLF sont supportées. Un séparateur `;` ou `,` en fin de ligne est
 * toléré (une seule colonne utile).
 *
 * @throws Error si le header est absent, si le fichier est vide, si aucun id
 *   n'est trouvé, ou si un id est invalide (non numérique, négatif ou zéro).
 */
export function parseCampaignIdsFromCsv(content: string): number[] {
  if (content.trim() === '') {
    throw new Error('Le fichier CSV est vide');
  }

  const lines = content.split(/\r?\n/);
  const header = (lines[0] ?? '').trim().split(/[;,]/)[0].trim();

  if (header !== 'id_espritjdr') {
    throw new Error(
      `Header CSV invalide : "${header}" attendu "id_espritjdr"`
    );
  }

  const ids: number[] = [];

  for (let i = 1; i < lines.length; i++) {
    const line = lines[i].trim();
    if (line === '') {
      continue;
    }

    // Une seule colonne : on prend le premier champ avant ; ou ,
    const rawId = line.split(/[;,]/)[0].trim();
    const id = Number(rawId);

    if (!Number.isInteger(id) || id <= 0) {
      throw new Error(
        `Id de campagne invalide à la ligne ${i + 1} : "${rawId}"`
      );
    }

    ids.push(id);
  }

  if (ids.length === 0) {
    throw new Error('Aucun id de campagne trouvé dans le fichier CSV');
  }

  return ids;
}
