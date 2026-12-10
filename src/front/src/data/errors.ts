/** Erreur de contrat : liste lisible des chemins fautifs (affichée en mono). */
export class ContractError extends Error {
  readonly issues: string[];
  readonly file: string;
  constructor(file: string, issues: string[]) {
    super(`Le fichier ${file} ne respecte pas le contrat de données.`);
    this.name = 'ContractError';
    this.file = file;
    this.issues = issues;
  }
}
